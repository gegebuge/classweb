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
        }, { threshold: 0.08 });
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
        set('footer-text', d['页脚']);
        set('contact-hint', d['群提示']);

        var keys = ['班主任', '人数', '班长'];
        document.getElementById('overview').innerHTML = keys.map(function (k) {
            return '<div class="overview-item"><span class="k">' + esc(k) + '</span><span class="v">' + esc(d[k] || '—') + '</span></div>';
        }).join('') + '<div class="overview-item"><span class="k">本日</span><span class="v" id="today-text">' + DAY_NAMES[today] + '</span></div>';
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
        document.getElementById('schedule-body').innerHTML = doc.schedule.map(function (r) {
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
        grid.innerHTML = html || '<p class="staff-empty">未填写</p>';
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

    function renderRoster(list) {
        var walk = 0, board = 0;
        document.getElementById('roster-grid').innerHTML = list.map(function (s) {
            var status = s['状态'] || '';
            var cls = status === '走读' ? 'walk' : (status === '寄宿' ? 'board' : 'unknown');
            if (status === '走读') walk++;
            if (status === '寄宿') board++;
            return '<div class="student-item"><span class="student-no">' + esc(s['座号']) + '</span>' +
                '<span class="student-name">' + esc(s['姓名']) + '</span>' +
                (status ? '<span class="student-status ' + cls + '">' + esc(status) + '</span>' : '') + '</div>';
        }).join('');
        set('roster-note', list.length + '人 · 走读' + walk + ' / 寄宿' + board);
        // 立刻算一次，再等一帧校准（字体加载、滚动条出现都可能改变可用宽度）
        applyRosterFold();
        requestAnimationFrame(applyRosterFold);
    }

    function renderContact(list) {
        document.getElementById('contact-list').innerHTML = list.map(function (r) {
            var icon = '<span class="c-icon">' + esc(r['图标']) + '</span>';
            var phone = (r['手机号'] || '').trim();
            var note = (r['说明'] || '').trim();
            var extra = '';
            if (phone) extra += '<span class="c-copy">' + esc(phone) + '</span>';
            if (note) extra += '<span class="c-note">' + esc(note) + '</span>';
            var cls = 'contact-card' + (note ? ' wide' : '');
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

    /* ---------- 花名册超过 6 行自动折叠 ---------- */

    var ROSTER_ROWS = 6;
    var ROSTER_MAX_COLS = 6;
    var rosterExpanded = false;
    var rosterToggle = document.getElementById('roster-toggle');

    function applyRosterFold() {
        var grid = document.getElementById('roster-grid');
        if (!grid) return;
        var items = grid.querySelectorAll('.student-item');
        if (!items.length) return;
        // 先取容器自然列数，列数封顶 6
        grid.style.gridTemplateColumns = '';
        var natural = window.getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length || 1;
        var cols = Math.min(natural, ROSTER_MAX_COLS);
        grid.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
        // 行数封顶 6，超出的收起
        var limit = cols * ROSTER_ROWS;
        var canFold = items.length > limit;
        var collapsed = canFold && !rosterExpanded;
        Array.prototype.forEach.call(items, function (el, i) {
            el.classList.toggle('is-folded', collapsed && i >= limit);
        });
        if (rosterToggle) {
            rosterToggle.hidden = !canFold;
            rosterToggle.textContent = rosterExpanded ? '收起' : '展开全部';
        }
        return { cols: cols, limit: limit, total: items.length };
    }

    if (rosterToggle) {
        rosterToggle.addEventListener('click', function () {
            rosterExpanded = !rosterExpanded;
            applyRosterFold();
        });
    }

    // 拖动画布/侧栏不会触发 window.resize，直接盯容器宽度变化
    var foldWidth = -1;
    var foldQueued = false;
    function queueFold(width) {
        if (typeof width === 'number') {
            if (Math.abs(width - foldWidth) < 1) return;
            foldWidth = width;
        }
        if (foldQueued) return;
        foldQueued = true;
        requestAnimationFrame(function () {
            foldQueued = false;
            applyRosterFold();
        });
    }
    if ('ResizeObserver' in window) {
        var rosterGridEl = document.getElementById('roster-grid');
        if (rosterGridEl) {
            new ResizeObserver(function (entries) {
                queueFold(entries[0].contentRect.width);
            }).observe(rosterGridEl);
        }
    }
    window.addEventListener('resize', function () {
        foldWidth = -1;
        queueFold();
    });

    /* ---------- 整卡点击复制 + 气泡提示 ---------- */

    var toastTimer = null;
    document.addEventListener('click', function (e) {
        var el = e.target.closest('.copy-card');
        if (!el) return;
        var text = el.getAttribute('data-copy');
        if (!text) return;
        e.preventDefault();
        function done() {
            var toast = document.getElementById('copy-toast');
            if (toast) {
                toast.textContent = '已复制群主手机号';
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

    fetchText(DATA_FILE).then(function (text) {
        doc = parseDoc(text);

        // 花名册要先建好，班委和值日的座号引用要查它
        doc.roster = buildRoster(doc.students);

        // 课程：把「每天」或逐天字段拍成五天数组
        doc.schedule.forEach(function (r) {
            r['节次'] = r.title;
            r.days = WEEKDAYS.map(function (d) {
                return (r[d] || r['每天'] || '').trim();
            });
            r.same = r.days.every(function (c) { return c === r.days[0]; });
        });

        // 公告：标题行「日期 类型」拆开
        doc.notice.forEach(function (r) {
            var m = /^(\S+)\s*(.*)$/.exec(r.title || '');
            r['日期'] = m ? m[1] : '';
            r['类型'] = (m && m[2]) ? m[2] : '其他';
        });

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

        // 班级分工：班委 / 课代表 / 值日班长 共用一张卡
        var groups = groupPairs(doc.members, doc.roster, '班委');
        var reps = groupPairs(doc.rep, doc.roster, '课代表');
        var duty = doc.duty.map(function (pair) {
            return { day: pair[0], people: resolveNames(pair[1], doc.roster) };
        });
        duty.forEach(function (d) { checkAgainstRoster(d.people, '值日班长「' + d.day + '」', doc.roster); });

        var headcount = {};
        function countIn(list) {
            list.forEach(function (item) { item.people.forEach(function (n) { headcount[n] = true; }); });
        }
        countIn(groups); countIn(reps); countIn(duty);

        var ok = 0;
        if (groups.length) { renderRoleCards(groups, 'member-list', 'members-note', '个职务'); ok++; }
        else showError('member-list', DATA_FILE);
        // 课代表允许为空（还没填），只显示「未填写」，不算读取失败
        renderRoleCards(reps, 'rep-list', 'rep-note', '科');
        if (duty.length) { renderDuty(duty); ok++; }
        else showError('duty-grid', DATA_FILE);
        if (ok) set('staff-note', Object.keys(headcount).length + '人');

        if (doc.roster.length) renderRoster(doc.roster);
        else showError('roster-grid', DATA_FILE);

        if (doc.contact.length) renderContact(doc.contact);
        else showError('contact-list', DATA_FILE);

        highlightToday();
    }).catch(function (err) {
        console.warn('[班级网站] 读取 data.txt 失败', err);
        failAll();
    });
})();
