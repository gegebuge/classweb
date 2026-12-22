/**
 * Cloudflare Pages Function：POST /api/save
 * 线上版本没有 Python，server.py 不会运行；这个函数接管保存接口：
 * 校验密码和内容后，用 GitHub API 把 data.txt 提交回仓库，Cloudflare 会自动重新部署。
 *
 * 需要在 Cloudflare Pages 项目里配置环境变量：
 *   GITHUB_TOKEN   必填。GitHub Fine-grained PAT，仅授权该仓库，权限 Contents: Read and write
 *   GITHUB_REPO    必填。仓库全名，如 "yourname/class-site"
 *   GITHUB_BRANCH  可选。默认 main
 *   ADMIN_PASSWORD 可选。仅当 data.txt 的 @info 没写「密码」时作为兜底
 * 管理员密码优先取仓库里 data.txt 的 @info「密码」（可在管理后台修改）
 */

const DEFAULT_PASSWORD = 'admin';
const REQUIRED_TAGS = ['@info', '@notice', '@schedule', '@members', '@rep', '@duty', '@students', '@contact'];
const MAX_BODY = 1024 * 1024;
const DATA_PATH = 'data.txt';

function json(data, status) {
    return new Response(JSON.stringify(data), {
        status: status || 200,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        }
    });
}

function toBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
}

function decodeBase64Utf8(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
}

// 从 data.txt 的 @info 区块取出「密码」字段；没写返回空串
function extractPassword(text) {
    const lines = String(text).split(/\r?\n/);
    let inInfo = false;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith('###')) continue;
        if (line.startsWith('##')) {
            inInfo = /\(@info\)/.test(line);
            continue;
        }
        if (!inInfo || !line || line.startsWith('#')) continue;
        const m = /^密码\s*[:：]\s*(.*)$/.exec(line);
        if (m) return m[1].trim();
    }
    return '';
}

async function github(url, token, init) {
    const headers = Object.assign({
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'class-site-pages-function'
    }, (init && init.headers) || {});
    return fetch(url, Object.assign({}, init, { headers: headers }));
}

export async function onRequest(context) {
    if (context.request.method !== 'POST') {
        return json({ ok: false, error: '只支持 POST' }, 405);
    }
    const env = context.env || {};
    const token = env.GITHUB_TOKEN;
    const repo = env.GITHUB_REPO;
    const branch = env.GITHUB_BRANCH || 'main';
    if (!token || !repo) {
        return json({ ok: false, error: '线上保存未配置：缺少 GITHUB_TOKEN 或 GITHUB_REPO 环境变量' }, 500);
    }

    let payload;
    try {
        payload = await context.request.json();
    } catch (e) {
        return json({ ok: false, error: '请求不是合法 JSON' }, 400);
    }
    if (!payload || typeof payload !== 'object') {
        return json({ ok: false, error: '请求格式不正确' }, 400);
    }

    const content = payload.content;
    if (typeof content !== 'string' || !content.trim()) {
        return json({ ok: false, error: '内容为空' }, 400);
    }
    if (content.length > MAX_BODY) {
        return json({ ok: false, error: '内容过大' }, 413);
    }
    const missing = REQUIRED_TAGS.filter(function (t) { return content.indexOf(t) === -1; });
    if (missing.length) {
        return json({ ok: false, error: '数据缺少区块标识：' + missing.join('、') }, 400);
    }

    const apiBase = 'https://api.github.com/repos/' + repo + '/contents/' + DATA_PATH;
    const text = content.endsWith('\n') ? content : content + '\n';

    // 最多尝试两次：并发编辑时远程 sha 会变，拿到 409 后重新取 sha 再提交
    // 第一次取文件时顺带读取仓库里 data.txt 的当前密码，保证后台改密后仍可保存
    for (let attempt = 0; attempt < 2; attempt++) {
        let sha;
        let remoteText = null;
        const head = await github(apiBase + '?ref=' + encodeURIComponent(branch), token, { method: 'GET' });
        if (head.status === 200) {
            const meta = await head.json();
            sha = meta.sha;
            if (attempt === 0 && typeof meta.content === 'string') {
                try { remoteText = decodeBase64Utf8(meta.content); } catch (e) { remoteText = null; }
            }
        } else if (head.status === 404) {
            sha = undefined; // 文件不存在则新建
        } else {
            const detail = await head.text().catch(function () { return ''; });
            return json({ ok: false, error: '读取仓库文件失败（GitHub HTTP ' + head.status + '）' + (head.status === 401 ? '，GITHUB_TOKEN 无效或已过期' : head.status === 403 ? '，Token 没有 Contents 写入权限' : '') + (detail ? '：' + detail.slice(0, 120) : '') }, 502);
        }

        if (attempt === 0) {
            const expected = (remoteText !== null ? extractPassword(remoteText) : '') || env.ADMIN_PASSWORD || DEFAULT_PASSWORD;
            if (payload.password !== expected) {
                return json({ ok: false, error: '管理员密码不正确' }, 403);
            }
        }

        const putRes = await github(apiBase, token, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: '更新班级网站数据 (data.txt)',
                content: toBase64(text),
                branch: branch,
                sha: sha
            })
        });
        if (putRes.status === 200 || putRes.status === 201) {
            const result = await putRes.json();
            return json({
                ok: true,
                bytes: text.length,
                commit: result.commit && result.commit.sha,
                commitUrl: result.commit && result.commit.html_url
            });
        }
        if (putRes.status === 409 && attempt === 0) continue;
        const detail = await putRes.text().catch(function () { return ''; });
        return json({ ok: false, error: '写入 GitHub 失败（HTTP ' + putRes.status + '）' + (detail ? '：' + detail.slice(0, 120) : '') }, 502);
    }
    return json({ ok: false, error: '写入 GitHub 失败（多次冲突）' }, 502);
}
