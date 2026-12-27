(function () {
    'use strict';

    /* ---------- 交互 ---------- */

    var header = document.querySelector('.site-header');
    function onScroll() {
        header.classList.toggle('scrolled', window.scrollY > 10);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    var reveals = document.querySelectorAll('.reveal');
    if ('IntersectionObserver' in window) {
        var observer = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.01 });
        reveals.forEach(function (el) { observer.observe(el); });
    } else {
        reveals.forEach(function (el) { el.classList.add('visible'); });
    }

    /* ---------- 基础工具 ---------- */

    var WEEKDAYS = ['周一', '周二', '周三', '周四', '周五'];
    var DAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    var today = new Date().getDay();
    var activeDay = (today >= 1 && today <= 5) ? today : 1;
    var term = 'summer';
    var doc = null;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function set(id, value) {
        var el = document.getElementById(id);
        if (el) el.textContent = value == null ? '' : value;
    }
    function fetchText(path) {
        return fetch(path, { cache: 'no-store' }).then(function (res) {
            if (!res.ok) throw new Error(path + ' → HTTP ' + res.status);
            return res.text();
        });
    }
    function splitNames(value) {
        return String(value == null ? '' : value).split(/[、,，\/／;；\s]+/).filter(Boolean);
    }

    /* ---------- 解析 data.txt ----------
       语法：
         ## 名称 (@标识)   区块开始，@ 后面的标识决定区块类型
         ### 标题          一条记录（公告 / 课程 / 联系）
         键: 值            一个字段（半角或全角冒号都行）
         # 开头            注释
    ------------------------------------------------------------ */

    function parseDoc(text) {
        var d = { info: {}, notice: [], schedule: [], members: [], rep: [], duty: [], students: [], contact: [] };
        var section = null;
        var rec = null;

        function flush() {
            if (!rec) return;
            if (section === 'notice' || section === 'schedule' || section === 'contact') d[section].push(rec);
            rec = null;
        }

        text.split(/\r?\n/).forEach(function (raw) {
            var line = raw.trim();
            if (!line) return;

            if (line.slice(0, 3) === '###') {
                flush();
                rec = { title: line.replace(/^#+\s*/, '').trim() };
                return;
            }
            if (line.slice(0, 2) === '##') {
                flush();
                var m = /\(@([\w-]+)\)/.exec(line);
                section = m ? m[1] : line.replace(/^#+\s*/, '').trim();
                return;
            }
            if (line.charAt(0) === '#') return;
            if (!section) return;

            var i = line.search(/[:：]/);
            if (i <= 0) return;
            var key = line.slice(0, i).trim();
            var val = line.slice(i + 1).trim();
            if (!key) return;

            if (rec) { rec[key] = val; return; }
            if (Array.isArray(d[section])) d[section].push([key, val]);
            else if (d[section]) d[section][key] = val;
        });
        flush();
        return d;
    }

    // 花名册按顺序自动编号，座号不用手写
    function buildRoster(list) {
        var seen = {};
        return list.map(function (pair, i) {
            var name = pair[0];
            if (seen[name]) console.warn('[班级网站] 花名册姓名重复：' + name);
            seen[name] = true;
            return { 座号: String(i + 1), 姓名: name, 状态: (pair[1] || '').trim() };
        });
    }

    // 班委 / 值日班长写纯数字时，当作花名册座号取名字
    function resolveNames(value, roster) {
        return splitNames(value).map(function (n) {
            var t = String(n).trim();
            if (!/^\d+$/.test(t)) return t;
            var s = roster[parseInt(t, 10) - 1];
            if (!s) {
                console.warn('[班级网站] 座号 ' + t + ' 超出花名册范围');
                return '（缺座号' + t + '）';
            }
            return s.姓名;
        });
    }

    // 班委 / 值日里的名字必须能在花名册找到，否则就是错字，提示到控制台
    function checkAgainstRoster(names, where, roster) {
        var set = {};
        roster.forEach(function (s) { set[s['姓名']] = true; });
        names.forEach(function (n) {
            if (set[n]) return;
            if (String(n).indexOf('（缺座号') === 0) return;
            console.warn('[班级网站] ' + where + '里的「' + n + '」不在花名册，检查是否写错字');
        });
    }

    /* ---------- 渲染 ---------- */

    function renderInfo(d) {
        if (d['班名']) document.title = d['班名'] + ' · 班级网站';
        set('brand-name', d['班名']);
        set('hero-title', d['班名']);
        set('footer-text', d['页脚']);
        set('contact-hint', d['群提示']);

        // 门面上的学校名直接从页脚「班级 · 学校」里取最后一段，不额外加字段
        var footer = String(d['页脚'] || '');
        var parts = footer.split('·');
        var school = parts.length > 1 ? parts[parts.length - 1].trim() : '';
        var heroSchool = document.getElementById('hero-school');
        if (heroSchool) {
            heroSchool.textContent = school;
            heroSchool.hidden = !school;
        }

        var keys = ['班主任', '班长', '人数'];
        document.getElementById('overview').innerHTML = keys.map(function (k) {
            return '<div class="overview-item"><span class="k">' + esc(k) + '</span><span class="v">' + esc(d[k] || '—') + '</span></div>';
        }).join('') + '<div class="overview-item is-today"><span class="k">今天</span><span class="v" id="today-text">' + DAY_NAMES[today] + '</span></div>';
    }

    function renderNotice(list) {
        document.getElementById('notice-list').innerHTML = list.map(function (r) {
            var tag = r['类型'] || '其他';
            return '<li class="notice-item"><span class="tag' + (tag === '重要' ? ' important' : '') + '">' + esc(tag) + '</span>' +
                '<div class="notice-body"><strong>' + esc(r['标题']) + '</strong><p>' + esc(r['内容']) + '</p></div><time>' + esc(r['日期']) + '</time></li>';
        }).join('');
        // 更新时间直接取公告里最新的日期，不用单独维护
        var best = 0, label = '';
        list.forEach(function (r) {
            var m = String(r['日期']).match(/(\d{1,2})\s*[.\-\/月]\s*(\d{1,2})/);
            if (!m) return;
            var key = (+m[1]) * 100 + (+m[2]);
            if (key > best) { best = key; label = (+m[1]) + '月' + (+m[2]) + '日更新'; }
        });
        set('notice-note', label);
    }

    function shiftTime(str, minutes) {
        return String(str).replace(/\d{2}:\d{2}/g, function (t) {
            var p = t.split(':');
            var total = parseInt(p[0], 10) * 60 + parseInt(p[1], 10) + minutes;
            var h = Math.floor(total / 60), m = total % 60;
            return (h < 10 ? '0' + h : h) + ':' + (m < 10 ? '0' + m : m);
        });
    }

    // 直接改时间文字：桌面表格与窄屏按天列表都覆盖，不依赖数据是否加载成功。
    // 只有下午（时段 pm）参与冬令时提前，上午不动。
    function applyTerm() {
        var cells = document.querySelectorAll('.schedule-table td.time, .day-row .d-time');
        Array.prototype.forEach.call(cells, function (c) {
            if (c.dataset.base === undefined) c.dataset.base = c.textContent.trim();
            var isPm = (c.dataset.seg || '').toLowerCase() === 'pm';
            c.textContent = (term === 'winter' && isPm) ? shiftTime(c.dataset.base, -20) : c.dataset.base;
        });
        set('term-label', term === 'winter' ? '（冬令时）' : '（夏令时）');
    }

    function courseCell(text, day) {
        var m = /^(.+?)[(（](.+)[)）]$/.exec(text);
        if (m) {
            return '<td data-day="' + day + '"><strong>' + esc(m[1]) + '</strong><small>' + esc(m[2]) + '</small></td>';
        }
        return '<td data-day="' + day + '">' + esc(text) + '</td>';
    }

    function renderScheduleDay() {
        if (!doc || !doc.schedule.length) return;
        var tabs = document.getElementById('day-tabs');
        var list = document.getElementById('day-list');
        if (!tabs || !list) return;
        tabs.innerHTML = WEEKDAYS.map(function (d, i) {
            var n = i + 1;
            var cls = [];
            if (n === activeDay) cls.push('active');
            if (n === today) cls.push('is-today');
            return '<button type="button" role="tab" data-day-btn="' + n + '"' +
                (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' + d + '</button>';
        }).join('');
        set('day-caption', WEEKDAYS[activeDay - 1] + (activeDay === today ? ' · 今天' : ''));
        list.innerHTML = doc.schedule.map(function (r) {
            var text = r.days[activeDay - 1] || '';
            var m = /^(.+?)[(（](.+)[)）]$/.exec(text);
            var course = m
                ? '<strong>' + esc(m[1]) + '</strong> <small>' + esc(m[2]) + '</small>'
                : esc(text);
            return '<div class="day-row' + (r.same ? ' is-merged' : '') + '">' +
                '<span class="d-no">' + esc(r['节次']) + '</span>' +
                '<span class="d-time" data-seg="' + esc((r['时段'] || 'am').toLowerCase()) + '">' + esc(r['时间']) + '</span>' +
                '<span class="d-course">' + course + '</span></div>';
        }).join('');
    }

    function renderSchedule() {
        if (!doc || !doc.schedule.length) return;
        document.getElementById('schedule-head').innerHTML = '<tr><th>节次</th><th>时间</th>' + WEEKDAYS.map(function (d, i) {
            return '<th data-day="' + (i + 1) + '">' + d + '</th>';
        }).join('') + '</tr>';
        document.getElementById('schedule-body-rows').innerHTML = doc.schedule.map(function (r) {
            var body = r.same
                ? '<td colspan="5" class="merged">' + esc(r.days[0]) + '</td>'
                : r.days.map(function (c, i) { return courseCell(c, i + 1); }).join('');
            return '<tr><th>' + esc(r['节次']) + '</th><td class="time" data-seg="' + esc((r['时段'] || 'am').toLowerCase()) + '">' + esc(r['时间']) + '</td>' + body + '</tr>';
        }).join('');
        highlightToday();
        renderScheduleDay();
        applyTerm();
    }

    // 班委：一个职务一张卡，卡内可放多人
    function renderRoleCards(groups, gridId, noteId, unit) {
        var total = 0;
        var grid = document.getElementById(gridId);
        if (!grid) return 0;
        var html = groups.map(function (item) {
            total += item.people.length;
            var people = item.people.map(function (n) {
                return '<span class="person">' + esc(n) + '</span>';
            }).join('');
            return '<div class="member-role"><span class="role-title">' + esc(item.role) + '</span>' +
                '<div class="role-people">' + people + '</div></div>';
        }).join('');
        grid.innerHTML = html || '<p class="grid-empty">未填写</p>';
        set(noteId, total ? groups.length + unit + ' · ' + total + '人' : '');
        return total;
    }

    // 一段「键: 值」按角色分组，同角色多行会合并
    function groupPairs(list, roster, where) {
        var order = [], map = {};
        list.forEach(function (pair) {
            var role = pair[0];
            if (!map[role]) { map[role] = []; order.push(role); }
            resolveNames(pair[1], roster).forEach(function (n) { map[role].push(n); });
        });
        var groups = order.map(function (role) { return { role: role, people: map[role] }; });
        groups.forEach(function (g) { checkAgainstRoster(g.people, where + '「' + g.role + '」', roster); });
        return groups;
    }

    function renderDuty(list) {
        var todayName = DAY_NAMES[today];
        var perDay = 0;
        document.getElementById('duty-grid').innerHTML = list.map(function (item) {
            if (item.people.length > perDay) perDay = item.people.length;
            var people = item.people.map(function (n) {
                return '<span class="person">' + esc(n) + '</span>';
            }).join('');
            return '<div class="duty-day' + (item.day === todayName ? ' is-today' : '') + '">' +
                '<span class="duty-label">' + esc(item.day) + '</span>' +
                '<div class="role-people">' + people + '</div></div>';
        }).join('');
        set('duty-note', list.length + '天 · 每天' + perDay + '人');
    }

    // 花名册按座号顺序展示；点每个人复制「24号黄振翔（寄宿）」这样的文本
    function renderRoster(list) {
        var walk = 0, board = 0;
        document.getElementById('roster-grid').innerHTML = list.map(function (s) {
            var status = s['状态'] || '';
            if (status === '走读') walk++;
            if (status === '寄宿') board++;
            var no = String(s['座号']);
            var label = status === '?' ? '待定' : status;
            var copy = no + '号' + s['姓名'] + (label ? '（' + label + '）' : '');
            var stCls = status === '走读' ? ' is-walk' : (status === '寄宿' ? ' is-board' : ' is-pending');
            return '<button type="button" class="student-item" data-copy="' + esc(copy) + '" data-copy-toast="已复制 ' + esc(copy) + '" title="点击复制：' + esc(copy) + '">' +
                '<span class="student-no">' + esc(no) + '</span>' +
                '<span class="student-name">' + esc(s['姓名']) + '</span>' +
                (label ? '<span class="student-status' + stCls + '">' + esc(label) + '</span>' : '') +
                '</button>';
        }).join('');
        set('roster-note', list.length + '人 · 走读' + walk + ' / 寄宿' + board);
    }

    function renderContact(list) {
        document.getElementById('contact-list').innerHTML = list.map(function (r) {
            var icon = '<span class="c-icon">' + esc(r['图标']) + '</span>';
            var phone = (r['手机号'] || '').trim();
            var note = (r['说明'] || '').trim();
            var extra = '';
            if (phone) extra += '<span class="c-copy">' + esc(phone) + '</span>';
            if (note) extra += '<span class="c-note">' + esc(note) + '</span>';
            var cls = 'contact-card';
            var inner = icon + '<span class="c-text"><strong>' + esc(r.title) + '</strong><small>' + esc(r['副标题']) + '</small>' + extra + '</span>';
            if (phone) {
                return '<button type="button" class="' + cls + ' copy-card" data-copy="' + esc(phone) + '">' + inner + '</button>';
            }
            var url = (r['链接'] || '').trim();
            if (/^https?:\/\//i.test(url)) {
                return '<a class="' + cls + '" href="' + esc(url) + '" target="_blank" rel="noopener">' + inner + '</a>';
            }
            return '<div class="' + cls + '">' + inner + '</div>';
        }).join('');
    }

    function highlightToday() {
        set('today-text', DAY_NAMES[today]);
        if (today >= 1 && today <= 5) {
            document.querySelectorAll('[data-day="' + today + '"]').forEach(function (el) {
                el.classList.add('is-today');
            });
        }
    }

    /* ---------- 时令切换 ---------- */

    // 5月1日—9月30日夏令时，10月1日—次年4月30日冬令时。刷新按当天日期自动判断。
    var SUMMER_START = 501;
    var WINTER_START = 1001;
    function autoTerm() {
        var now = new Date();
        var md = (now.getMonth() + 1) * 100 + now.getDate();
        return (md >= SUMMER_START && md < WINTER_START) ? 'summer' : 'winter';
    }
    term = autoTerm();
    var switcher = document.getElementById('term-switch');
    function syncTerm() {
        if (switcher) {
            switcher.querySelectorAll('button').forEach(function (b) {
                b.classList.toggle('active', b.getAttribute('data-term') === term);
            });
        }
        applyTerm();
    }
    syncTerm();
    if (switcher) {
        switcher.addEventListener('click', function (e) {
            var btn = e.target.closest('button[data-term]');
            if (!btn) return;
            term = btn.getAttribute('data-term');
            syncTerm();
        });
    }

    /* ---------- 窄屏课表星期切换 ---------- */

    var dayTabs = document.getElementById('day-tabs');
    if (dayTabs) {
        dayTabs.addEventListener('click', function (e) {
            var btn = e.target.closest('button[data-day-btn]');
            if (!btn) return;
            activeDay = parseInt(btn.getAttribute('data-day-btn'), 10);
            renderScheduleDay();
            applyTerm();
        });
    }

    /* ---------- 可折叠栏目：课程表默认展开，其余默认收起；点标题展开（同时只开一个） ---------- */

    var collapsibles = Array.prototype.slice.call(document.querySelectorAll('.panel-collapsible'));

    function setPanel(panel, open) {
        var head = panel.querySelector('.panel-head');
        if (!head) return;
        panel.classList.toggle('is-open', open);
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    // 初始化：保留 HTML 标记的 is-open（#schedule），其余默认收起，不覆盖默认展开状态
    var DEFAULT_OPEN_IDS = ['schedule'];
    collapsibles.forEach(function (panel) {
        var open = panel.classList.contains('is-open') || DEFAULT_OPEN_IDS.indexOf(panel.id) !== -1;
        setPanel(panel, open);
    });

    function togglePanel(panel) {
        var open = !panel.classList.contains('is-open');
        if (open) collapsibles.forEach(function (p) { if (p !== panel) setPanel(p, false); });
        setPanel(panel, open);
    }

    collapsibles.forEach(function (panel) {
        var head = panel.querySelector('.panel-head');
        if (!head) return;
        head.addEventListener('click', function (e) {
            // 时令切换按钮属于操作，不触发折叠
            if (e.target.closest('.term-switch')) return;
            togglePanel(panel);
        });
        head.addEventListener('keydown', function (e) {
            if (e.target !== head) return;
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            togglePanel(panel);
        });
    });

    // 带锚点直接打开时，对应栏目展开（同时收起其他栏目，保持只开一个）
    function openFromHash() {
        if (!location.hash) return;
        var target;
        try { target = document.querySelector(location.hash); } catch (err) { return; }
        if (!target || !target.classList.contains('panel-collapsible')) return;
        collapsibles.forEach(function (p) { if (p !== target) setPanel(p, false); });
        setPanel(target, true);
    }
    openFromHash();
    window.addEventListener('hashchange', openFromHash);

    /* ---------- 整卡点击复制 + 气泡提示 ---------- */

    var toastTimer = null;
    document.addEventListener('click', function (e) {
        var el = e.target.closest('[data-copy]');
        if (!el) return;
        var text = el.getAttribute('data-copy');
        if (!text) return;
        var toastMsg = el.getAttribute('data-copy-toast') || '已复制群主手机号';
        e.preventDefault();
        function done() {
            var toast = document.getElementById('copy-toast');
            if (toast) {
                toast.textContent = toastMsg;
                toast.classList.add('show');
                clearTimeout(toastTimer);
                toastTimer = setTimeout(function () { toast.classList.remove('show'); }, 1800);
            }
        }
        function fallback() {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); done(); } catch (err) {}
            document.body.removeChild(ta);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(fallback);
        } else {
            fallback();
        }
    });

    /* ---------- 启动：只读一个文件 ---------- */

    var DATA_FILE = 'data.txt';

    function showError(id, path) {
        var el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = '<p class="data-error">读取 <code>' + esc(path) + '</code> 失败。请确认文件存在，并通过本地服务打开页面。</p>';
    }

    function failAll() {
        var hs = document.getElementById('hero-school');
        if (hs) hs.hidden = true;
        set('hero-title', '');
        showError('overview', DATA_FILE);
        set('footer-text', '数据读取失败');
        showError('notice-list', DATA_FILE);
        var tw = document.querySelector('.schedule-table-wrap');
        var sm = document.getElementById('schedule-mobile');
        if (tw) tw.style.display = 'none';
        if (sm) sm.style.display = 'none';
        showError('schedule-error', DATA_FILE);
        showError('member-list', DATA_FILE);
        showError('duty-grid', DATA_FILE);
        showError('rep-list', DATA_FILE);
        showError('roster-grid', DATA_FILE);
        showError('contact-list', DATA_FILE);
    }

    function prepareDoc(d) {
        // 花名册要先建好，班委和值日的座号引用要查它
        d.roster = buildRoster(d.students);

        // 课程：把「每天」或逐天字段拍成五天数组
        d.schedule.forEach(function (r) {
            r['节次'] = r.title;
            r.days = WEEKDAYS.map(function (day) {
                return (r[day] || r['每天'] || '').trim();
            });
            r.same = r.days.every(function (c) { return c === r.days[0]; });
        });

        // 公告：标题行「日期 类型」拆开
        d.notice.forEach(function (r) {
            var m = /^(\S+)\s*(.*)$/.exec(r.title || '');
            r['日期'] = m ? m[1] : '';
            r['类型'] = (m && m[2]) ? m[2] : '其他';
        });
        return d;
    }

    function renderAll() {
        if (Object.keys(doc.info).length) renderInfo(doc.info);
        else { showError('overview', DATA_FILE); set('footer-text', '数据读取失败'); }

        if (doc.notice.length) renderNotice(doc.notice);
        else showError('notice-list', DATA_FILE);

        if (doc.schedule.length) renderSchedule();
        else {
            var tw = document.querySelector('.schedule-table-wrap');
            var sm = document.getElementById('schedule-mobile');
            if (tw) tw.style.display = 'none';
            if (sm) sm.style.display = 'none';
            showError('schedule-error', DATA_FILE);
        }

        // 班委 / 课代表 / 值日班长 各自独立面板
        var groups = groupPairs(doc.members, doc.roster, '班委');
        if (groups.length) renderRoleCards(groups, 'member-list', 'members-note', '个职务');
        else showError('member-list', DATA_FILE);

        // 课代表允许为空（还没填），只显示「未填写」，不算读取失败
        var reps = groupPairs(doc.rep, doc.roster, '课代表');
        renderRoleCards(reps, 'rep-list', 'rep-note', '科');

        var duty = doc.duty.map(function (pair) {
            return { day: pair[0], people: resolveNames(pair[1], doc.roster) };
        });
        duty.forEach(function (d) { checkAgainstRoster(d.people, '值日班长「' + d.day + '」', doc.roster); });
        if (duty.length) renderDuty(duty);
        else showError('duty-grid', DATA_FILE);

        if (doc.roster.length) renderRoster(doc.roster);
        else showError('roster-grid', DATA_FILE);

        if (doc.contact.length) renderContact(doc.contact);
        else showError('contact-list', DATA_FILE);

        highlightToday();
    }

    fetchText(DATA_FILE).then(function (text) {
        doc = prepareDoc(parseDoc(text));
        renderAll();
    }).catch(function (err) {
        console.warn('[班级网站] 读取 data.txt 失败', err);
        failAll();
    });

    /* ---------- 管理员模式：密码确认后可可视化修改全部 data.txt 内容 ---------- */

    var adminOn = false;
    var adminPass = '';
    function currentAdminPassword() {
        var p = (doc && doc.info && doc.info['密码']) ? String(doc.info['密码']).trim() : '';
        return p || 'admin';
    }
    var adminArea = document.getElementById('admin-area');
    var adminBar = document.getElementById('admin-bar');
    var adminStatus = document.getElementById('admin-status');
    var adminModal = document.getElementById('admin-modal');
    var adminEntry = document.getElementById('admin-entry');
    var adminPwd = document.getElementById('admin-password');
    var adminError = document.getElementById('admin-error');

    function aText(el) {
        return el ? String(el.value == null ? '' : el.value).replace(/\s*\n\s*/g, ' ').trim() : '';
    }
    function aField(row, f) {
        return aText(row.querySelector('[data-f="' + f + '"]'));
    }
    function delBtn() {
        return '<button type="button" class="arow-del" data-del title="删除这一行">删除</button>';
    }
    function adminSection(title, note, body) {
        return '<section class="panel admin-section"><div class="panel-head"><h2>' + esc(title) + '</h2>' +
            '<span class="panel-note">' + esc(note || '') + '</span></div>' + body + '</section>';
    }

    // ---- 各区块的行模板（渲染与新增共用） ----

    function noticeRow(r) {
        r = r || {};
        return '<div class="arow" data-row="notice">' +
            '<div class="arow-top">' +
            '<label class="afield sm"><span>日期</span><input type="text" data-f="日期" value="' + esc(r['日期'] || '') + '" placeholder="如 12.11"></label>' +
            '<label class="afield sm"><span>类型</span><input type="text" data-f="类型" list="notice-types" value="' + esc(r['类型'] || '其他') + '" placeholder="重要 / 班务 / 其他"></label>' +
            delBtn() + '</div>' +
            '<label class="afield"><span>标题</span><input type="text" data-f="标题" value="' + esc(r['标题'] || '') + '"></label>' +
            '<label class="afield"><span>内容</span><textarea rows="2" data-f="内容">' + esc(r['内容'] || '') + '</textarea></label>' +
            '</div>';
    }

    function segOptions(seg) {
        seg = String(seg || 'am').toLowerCase() === 'pm' ? 'pm' : 'am';
        return '<option value="am"' + (seg === 'am' ? ' selected' : '') + '>上午 am</option>' +
            '<option value="pm"' + (seg === 'pm' ? ' selected' : '') + '>下午 pm</option>';
    }

    function scheduleRow(r) {
        r = r || {};
        var daily = !!r.same;
        var days = r.days || ['', '', '', '', ''];
        var five = WEEKDAYS.map(function (d, i) {
            return '<label class="afield sm"><span>' + d + '</span><input type="text" data-f="' + d + '" value="' + esc(days[i] || '') + '"></label>';
        }).join('');
        return '<div class="arow" data-row="schedule">' +
            '<div class="arow-top">' +
            '<label class="afield xs"><span>节次</span><input type="text" data-f="节次" value="' + esc(r['节次'] || '') + '" placeholder="如 1"></label>' +
            '<label class="afield sm"><span>时间</span><input type="text" data-f="时间" value="' + esc(r['时间'] || '') + '" placeholder="07:45-08:25"></label>' +
            '<label class="afield xs"><span>时段</span><select data-f="时段">' + segOptions(r['时段']) + '</select></label>' +
            '<label class="acheck"><input type="checkbox" data-f="daily"' + (daily ? ' checked' : '') + '><span>每天</span></label>' +
            delBtn() + '</div>' +
            '<div class="adays" data-daily' + (daily ? '' : ' hidden') + '><label class="afield"><span>每天课程</span><input type="text" data-f="每天" value="' + esc(days[0] || '') + '"></label></div>' +
            '<div class="adays is-five"' + (daily ? ' hidden' : '') + '>' + five + '</div>' +
            '<p class="ahint">课程写成「课程(老师)」会自动拆成两行显示；时段选下午(pm)冬令时会自动提前 20 分钟。</p>' +
            '</div>';
    }

    function pairRow(tag, keyLabel, valLabel, pair) {
        pair = pair || ['', ''];
        return '<div class="arow arow-compact" data-row="' + tag + '">' +
            '<label class="afield sm"><span>' + esc(keyLabel) + '</span><input type="text" data-f="key" value="' + esc(pair[0]) + '"></label>' +
            '<label class="afield"><span>' + esc(valLabel) + '</span><input type="text" data-f="val" value="' + esc(pair[1]) + '" placeholder="多人用顿号隔开，可填座号"></label>' +
            delBtn() + '</div>';
    }

    function studentRow(pair) {
        pair = pair || ['', '走读'];
        var st = String(pair[1] || '').trim();
        var opts = [['走读', '走读'], ['寄宿', '寄宿'], ['?', '?（待定）'], ['', '未填']].map(function (o) {
            return '<option value="' + o[0] + '"' + (st === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('');
        return '<div class="rrow" data-row="students">' +
            '<span class="rno"></span>' +
            '<input type="text" data-f="key" value="' + esc(pair[0]) + '" placeholder="姓名">' +
            '<select data-f="val">' + opts + '</select>' + delBtn() + '</div>';
    }

    function contactRow(r) {
        r = r || {};
        return '<div class="arow" data-row="contact">' +
            '<div class="arow-top">' +
            '<label class="afield sm"><span>卡片标题</span><input type="text" data-f="title" value="' + esc(r.title || '') + '"></label>' +
            '<label class="afield xs"><span>图标字</span><input type="text" data-f="图标" value="' + esc(r['图标'] || '') + '" placeholder="微"></label>' +
            delBtn() + '</div>' +
            '<div class="agrid-3">' +
            '<label class="afield sm"><span>副标题</span><input type="text" data-f="副标题" value="' + esc(r['副标题'] || '') + '"></label>' +
            '<label class="afield sm"><span>手机号（填了整卡可复制）</span><input type="text" data-f="手机号" value="' + esc(r['手机号'] || '') + '"></label>' +
            '<label class="afield sm"><span>链接（填了整卡跳转）</span><input type="text" data-f="链接" value="' + esc(r['链接'] || '') + '"></label>' +
            '</div>' +
            '<label class="afield"><span>说明</span><textarea rows="2" data-f="说明">' + esc(r['说明'] || '') + '</textarea></label>' +
            '</div>';
    }

    function newRowHTML(type) {
        if (type === 'notice') return noticeRow();
        if (type === 'schedule') return scheduleRow();
        if (type === 'members') return pairRow('members', '职务', '人员');
        if (type === 'rep') return pairRow('rep', '科目', '人员');
        if (type === 'duty') return pairRow('duty', '星期', '人员');
        if (type === 'students') return studentRow();
        if (type === 'contact') return contactRow();
        return '';
    }

    function buildAdminForm() {
        var html = '';

        var infoKeys = ['班名', '班主任', '人数', '班长', '页脚', '群提示', '密码'];
        Object.keys(doc.info).forEach(function (k) { if (infoKeys.indexOf(k) < 0) infoKeys.push(k); });
        html += adminSection('基本信息', '班名、概览、页脚、群提示；「密码」是管理员登录密码，明文保存在 data.txt', '<div class="agrid">' +
            infoKeys.map(function (k) {
                var wide = (k === '页脚' || k === '群提示') ? ' wide' : '';
                var v = doc.info[k] || '';
                var ctrl = k === '群提示'
                    ? '<textarea rows="2" data-info="' + esc(k) + '">' + esc(v) + '</textarea>'
                    : '<input type="text" data-info="' + esc(k) + '" value="' + esc(v) + '"' + (k === '密码' ? ' autocomplete="off" spellcheck="false"' : '') + '>';
                return '<label class="afield' + wide + '"><span>' + esc(k) + '</span>' + ctrl + '</label>';
            }).join('') + '</div>');

        html += adminSection('班级公告', '「重要」类型会高亮；右上角更新时间按最新日期自动算',
            '<datalist id="notice-types"><option value="重要"><option value="班务"><option value="图书"><option value="电脑"><option value="其他"></datalist>' +
            '<div class="alist" data-list="notice">' + doc.notice.map(noticeRow).join('') + '</div>' +
            '<button type="button" class="admin-add" data-add="notice">＋ 添加公告</button>');

        html += adminSection('课程表', '节次 / 时间 / 时段 / 每天或逐天',
            '<div class="alist" data-list="schedule">' + doc.schedule.map(scheduleRow).join('') + '</div>' +
            '<button type="button" class="admin-add" data-add="schedule">＋ 添加一节</button>');

        html += adminSection('班委', '一个职务一行；写姓名或花名册座号都行；多人用顿号隔开',
            '<div class="alist" data-list="members">' + doc.members.map(function (p) { return pairRow('members', '职务', '人员', p); }).join('') + '</div>' +
            '<button type="button" class="admin-add" data-add="members">＋ 添加职务</button>');

        html += adminSection('课代表', '科目名完全自定义（如 语文、道法）',
            '<div class="alist" data-list="rep">' + doc.rep.map(function (p) { return pairRow('rep', '科目', '人员', p); }).join('') + '</div>' +
            '<button type="button" class="admin-add" data-add="rep">＋ 添加科目</button>');

        html += adminSection('值日班长', '一天一行，周几自己写，写几天显示几天',
            '<div class="alist" data-list="duty">' + doc.duty.map(function (p) { return pairRow('duty', '星期', '人员', p); }).join('') + '</div>' +
            '<button type="button" class="admin-add" data-add="duty">＋ 添加一天</button>');

        html += adminSection('花名册', '共 ' + doc.students.length + ' 人 · 座号按顺序自动编号',
            '<div class="alist roster-edit" data-list="students">' + doc.students.map(studentRow).join('') + '</div>' +
            '<button type="button" class="admin-add" data-add="students">＋ 添加学生</button>');

        html += adminSection('联系方式', '填了手机号 → 整卡点击复制；填了 https 链接 → 整卡跳转',
            '<div class="alist" data-list="contact">' + doc.contact.map(contactRow).join('') + '</div>' +
            '<button type="button" class="admin-add" data-add="contact">＋ 添加卡片</button>');

        adminArea.innerHTML = html;
    }

    function setAdminStatus(text, isError) {
        if (!adminStatus) return;
        adminStatus.textContent = text || '';
        adminStatus.classList.toggle('is-error', !!isError);
    }

    function enterAdmin() {
        if (!doc) { alert('数据还没加载好，请稍后再试。'); return; }
        adminOn = true;
        buildAdminForm();
        adminArea.hidden = false;
        adminBar.hidden = false;
        document.body.classList.add('admin-mode');
        setAdminStatus('', false);
        window.scrollTo(0, 0);
    }

    function exitAdmin() {
        adminOn = false;
        document.body.classList.remove('admin-mode');
        adminArea.hidden = true;
        adminArea.innerHTML = '';
        adminBar.hidden = true;
        setAdminStatus('', false);
        window.scrollTo(0, 0);
    }

    // 管理员操作：增删行、每天开关
    if (adminArea) {
        adminArea.addEventListener('click', function (e) {
            var del = e.target.closest('[data-del]');
            if (del) {
                var row = del.closest('[data-row]');
                if (row) row.remove();
                return;
            }
            var add = e.target.closest('[data-add]');
            if (!add) return;
            var type = add.getAttribute('data-add');
            var list = adminArea.querySelector('[data-list="' + type + '"]');
            if (!list) return;
            list.insertAdjacentHTML('beforeend', newRowHTML(type));
            var last = list.lastElementChild;
            if (last) {
                var firstInput = last.querySelector('input[type="text"], textarea');
                if (firstInput) firstInput.focus();
                last.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        });
        adminArea.addEventListener('change', function (e) {
            if (!e.target.matches || !e.target.matches('input[data-f="daily"]')) return;
            var row = e.target.closest('[data-row]');
            if (!row) return;
            var checked = e.target.checked;
            var dailyWrap = row.querySelector('[data-daily]');
            var fiveWrap = row.querySelector('.adays.is-five');
            row.querySelector('[data-daily]').hidden = !checked;
            row.querySelector('.adays.is-five').hidden = checked;
            var dailyInput = row.querySelector('[data-f="每天"]');
            var fiveInputs = Array.prototype.slice.call(row.querySelectorAll('.adays.is-five input'));
            if (checked) {
                if (!dailyInput.value.trim()) {
                    var first = fiveInputs.filter(function (i) { return i.value.trim(); })[0];
                    if (first) dailyInput.value = first.value;
                }
            } else if (fiveInputs.every(function (i) { return !i.value.trim(); })) {
                fiveInputs.forEach(function (i) { i.value = dailyInput.value; });
            }
        });
    }

    // 收集表单 → 校验 → 生成 data.txt 文本
    function collectAdmin() {
        var errors = [];
        var data = { info: {}, notice: [], schedule: [], members: [], rep: [], duty: [], students: [], contact: [] };

        adminArea.querySelectorAll('[data-info]').forEach(function (el) {
            data.info[el.getAttribute('data-info')] = aText(el);
        });
        if (!data.info['班名']) errors.push('基本信息：班名不能为空');
        if (!data.info['密码']) errors.push('基本信息：管理员密码不能为空');

        adminArea.querySelectorAll('[data-list="notice"] [data-row]').forEach(function (row, i) {
            var rec = { 日期: aField(row, '日期'), 类型: aField(row, '类型') || '其他', 标题: aField(row, '标题'), 内容: aField(row, '内容') };
            if (!rec.日期 && !rec.标题 && !rec.内容) return;
            if (!rec.日期) errors.push('班级公告第 ' + (i + 1) + ' 条缺少日期');
            if (!rec.标题) errors.push('班级公告第 ' + (i + 1) + ' 条缺少标题');
            data.notice.push(rec);
        });

        adminArea.querySelectorAll('[data-list="schedule"] [data-row]').forEach(function (row, i) {
            var title = aField(row, '节次');
            var time = aField(row, '时间');
            var daily = row.querySelector('[data-f="daily"]').checked;
            var dv = daily ? aField(row, '每天') : '';
            var days = daily ? [dv, dv, dv, dv, dv] : WEEKDAYS.map(function (d) { return aField(row, d); });
            if (!title && !time && !days.join('')) return;
            var label = title || ('第 ' + (i + 1) + ' 行');
            if (!title) errors.push('课程表第 ' + (i + 1) + ' 行缺少节次');
            if (!time) errors.push('课程表「' + label + '」缺少时间');
            if (daily && !dv) errors.push('课程表「' + label + '」勾选了每天但没填课程');
            data.schedule.push({ title: title, time: time, seg: aField(row, '时段') === 'pm' ? 'pm' : 'am', daily: daily, days: days });
        });

        function collectPairs(tag, name) {
            var list = [];
            adminArea.querySelectorAll('[data-list="' + tag + '"] [data-row]').forEach(function (row, i) {
                var k = aField(row, 'key');
                var v = aField(row, 'val');
                if (!k && !v) return;
                if (!k) errors.push(name + '第 ' + (i + 1) + ' 行缺少分类');
                else if (!v) errors.push(name + '「' + k + '」缺少人员');
                else list.push([k, v]);
            });
            return list;
        }
        data.members = collectPairs('members', '班委');
        data.rep = collectPairs('rep', '课代表');
        data.duty = collectPairs('duty', '值日班长');

        var seen = {};
        adminArea.querySelectorAll('[data-list="students"] [data-row]').forEach(function (row, i) {
            var name = aField(row, 'key');
            var st = aField(row, 'val');
            if (!name) { errors.push('花名册第 ' + (i + 1) + ' 行姓名为空'); return; }
            if (seen[name]) errors.push('花名册姓名重复：' + name);
            seen[name] = true;
            data.students.push([name, st]);
        });
        if (!data.students.length) errors.push('花名册不能为空');

        adminArea.querySelectorAll('[data-list="contact"] [data-row]').forEach(function (row, i) {
            var rec = {
                title: aField(row, 'title'), 图标: aField(row, '图标'), 副标题: aField(row, '副标题'),
                手机号: aField(row, '手机号'), 链接: aField(row, '链接'), 说明: aField(row, '说明')
            };
            if (!rec.title && !rec.副标题 && !rec.手机号 && !rec.链接 && !rec.说明) return;
            if (!rec.title) errors.push('联系方式第 ' + (i + 1) + ' 张卡缺少卡片标题');
            data.contact.push(rec);
        });

        return { errors: errors, data: data };
    }

    function serializeData(data) {
        var L = [];
        L.push('# ============================================================');
        L.push('# 2026届7班 · 数据文件（管理后台保存生成）');
        L.push('# ------------------------------------------------------------');
        L.push('# 可继续手动编辑：## 名称 (@标识) 开区块，### 标题 开记录，键: 值 写字段');
        L.push('# 花名册按顺序自动编座号；班委/课代表/值日写数字会当座号');
        L.push('# 课程表五天相同写「每天:」即可；下午时段请写 pm（冬令时会自动提前 20 分钟）');
        L.push('# ============================================================');
        L.push('');

        L.push('## 基本信息 (@info)');
        Object.keys(data.info).forEach(function (k) { L.push(k + ': ' + data.info[k]); });
        L.push('');
        L.push('');

        L.push('## 班级公告 (@notice)');
        data.notice.forEach(function (r) {
            L.push('### ' + r.日期 + ' ' + r.类型);
            L.push('标题: ' + r.标题);
            if (r.内容) L.push('内容: ' + r.内容);
            L.push('');
        });
        L.push('');

        L.push('## 课程表 (@schedule)');
        data.schedule.forEach(function (r) {
            L.push('### ' + r.title);
            L.push('时间: ' + r.time);
            if (r.daily) L.push('每天: ' + r.days[0]);
            else WEEKDAYS.forEach(function (d, i) { L.push(d + ': ' + r.days[i]); });
            L.push('时段: ' + r.seg);
            L.push('');
        });
        L.push('');

        L.push('## 班委 (@members)');
        data.members.forEach(function (p) { L.push(p[0] + ': ' + p[1]); });
        L.push('');
        L.push('');

        L.push('## 课代表 (@rep)');
        data.rep.forEach(function (p) { L.push(p[0] + ': ' + p[1]); });
        L.push('');
        L.push('');

        L.push('## 值日班长 (@duty)');
        data.duty.forEach(function (p) { L.push(p[0] + ': ' + p[1]); });
        L.push('');
        L.push('');

        L.push('## 花名册 (@students)');
        data.students.forEach(function (p) { L.push(p[0] + ': ' + p[1]); });
        L.push('');
        L.push('');

        L.push('## 联系方式 (@contact)');
        data.contact.forEach(function (r) {
            L.push('### ' + r.title);
            ['图标', '副标题', '手机号', '链接', '说明'].forEach(function (k) {
                if (r[k]) L.push(k + ': ' + r[k]);
            });
            L.push('');
        });

        return L.join('\n').replace(/\n+$/, '\n');
    }

    function saveAdmin() {
        if (!adminOn) return;
        var res = collectAdmin();
        if (res.errors.length) {
            setAdminStatus(res.errors[0] + (res.errors.length > 1 ? '（共 ' + res.errors.length + ' 处问题）' : ''), true);
            return;
        }
        var text = serializeData(res.data);
        setAdminStatus('正在保存…', false);
        var online = !/^(127\.0\.0\.1|localhost)$/.test(location.hostname);
        if (online) setAdminStatus('正在提交到 GitHub…', false);
        fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            cache: 'no-store',
            body: JSON.stringify({ content: text, password: adminPass })
        }).then(function (res2) {
            return res2.json().catch(function () {
                if (res2.status === 405) throw new Error('当前服务没有 /api/save 接口（纯静态托管不会执行 server.py）');
                throw new Error('服务返回异常 HTTP ' + res2.status);
            });
        }).then(function (json) {
            if (!json || !json.ok) throw new Error((json && json.error) || '保存失败');
            doc = prepareDoc(parseDoc(text));
            renderAll();
            if (res.data.info['密码']) adminPass = res.data.info['密码'];
            if (online) {
                setAdminStatus('已提交到 GitHub，约 1 分钟内自动上线（本页已更新）', false);
            } else {
                setAdminStatus('已保存（' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '）', false);
            }
        }).catch(function (err) {
            setAdminStatus('保存失败：' + err.message, true);
        });
    }

    // 登录弹窗
    function openLogin() {
        if (!adminModal) return;
        adminModal.hidden = false;
        if (adminError) adminError.hidden = true;
        if (adminPwd) adminPwd.value = '';
        setTimeout(function () { if (adminPwd) adminPwd.focus(); }, 30);
    }
    function closeLogin() {
        if (adminModal) adminModal.hidden = true;
    }
    if (adminEntry) adminEntry.addEventListener('click', openLogin);
    var adminCancel = document.getElementById('admin-cancel');
    if (adminCancel) adminCancel.addEventListener('click', closeLogin);
    var adminForm = document.getElementById('admin-login-form');
    if (adminForm) adminForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (adminPwd && adminPwd.value === currentAdminPassword()) {
            adminPass = adminPwd.value;
            closeLogin();
            enterAdmin();
        } else if (adminError) {
            adminError.textContent = '密码不正确，请重试';
            adminError.hidden = false;
            if (adminPwd) { adminPwd.focus(); adminPwd.select(); }
        }
    });
    if (adminModal) adminModal.addEventListener('click', function (e) {
        if (e.target === adminModal) closeLogin();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && adminModal && !adminModal.hidden) closeLogin();
    });

    // 底部管理栏
    var adminSave = document.getElementById('admin-save');
    if (adminSave) adminSave.addEventListener('click', saveAdmin);
    var adminExit = document.getElementById('admin-exit');
    if (adminExit) adminExit.addEventListener('click', exitAdmin);
})();
