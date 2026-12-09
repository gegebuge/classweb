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

    /* ---------- 数据读取 ---------- */

    var WEEKDAYS = ['周一', '周二', '周三', '周四', '周五'];
    var DAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    var today = new Date().getDay();
    var activeDay = (today >= 1 && today <= 5) ? today : 1;
    var term = 'summer';
    var scheduleData = null;
    var rosterData = null;

    function lines(text) {
        return text.split(/\r?\n/).map(function (s) { return s.trim(); })
            .filter(function (s) { return s && s.charAt(0) !== '#'; });
    }
    function rows(text) {
        return lines(text).map(function (s) {
            return s.split('|').map(function (v) { return v.trim(); });
        });
    }
    function pairs(text) {
        var out = {};
        lines(text).forEach(function (s) {
            var i = s.indexOf('=');
            if (i > 0) out[s.slice(0, i).trim()] = s.slice(i + 1).trim();
        });
        return out;
    }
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

    /* ---------- 渲染 ---------- */

    function renderInfo(d) {
        if (d['班名']) document.title = d['班名'] + ' · 班级网站';
        set('brand-name', d['班名']);
        set('notice-note', d['公告更新']);
        set('footer-text', d['页脚']);
        set('contact-hint', d['群提示']);

        var keys = ['班主任', '人数', '班长'];
        document.getElementById('overview').innerHTML = keys.map(function (k) {
            return '<div class="overview-item"><span class="k">' + esc(k) + '</span><span class="v">' + esc(d[k] || '—') + '</span></div>';
        }).join('') + '<div class="overview-item"><span class="k">本日</span><span class="v" id="today-text">' + DAY_NAMES[today] + '</span></div>';
    }

    function renderNotice(data) {
        document.getElementById('notice-list').innerHTML = data.map(function (r) {
            return '<li class="notice-item"><span class="tag' + (r[1] === '重要' ? ' important' : '') + '">' + esc(r[1]) + '</span>' +
                '<div class="notice-body"><strong>' + esc(r[2]) + '</strong><p>' + esc(r[3]) + '</p></div><time>' + esc(r[0]) + '</time></li>';
        }).join('');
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
    function applyTerm() {
        var cells = document.querySelectorAll('.schedule-table td.time, .day-row .d-time');
        Array.prototype.forEach.call(cells, function (c) {
            if (c.dataset.base === undefined) c.dataset.base = c.textContent.trim();
            c.textContent = (term === 'winter') ? shiftTime(c.dataset.base, -20) : c.dataset.base;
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
        if (!scheduleData) return;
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
        var col = activeDay + 1;
        list.innerHTML = scheduleData.map(function (r) {
            var text = r[col] || '';
            var m = /^(.+?)[(（](.+)[)）]$/.exec(text);
            var course = m
                ? '<strong>' + esc(m[1]) + '</strong> <small>' + esc(m[2]) + '</small>'
                : esc(text);
            var merged = r.slice(2, 7).every(function (c) { return c === r[2]; });
            return '<div class="day-row' + (merged ? ' is-merged' : '') + '">' +
                '<span class="d-no">' + esc(r[0]) + '</span>' +
                '<span class="d-time">' + esc(r[1]) + '</span>' +
                '<span class="d-course">' + course + '</span></div>';
        }).join('');
    }

    function renderSchedule() {
        if (!scheduleData) return;
        document.getElementById('schedule-head').innerHTML = '<tr><th>节次</th><th>时间</th>' + WEEKDAYS.map(function (d, i) {
            return '<th data-day="' + (i + 1) + '">' + d + '</th>';
        }).join('') + '</tr>';
        document.getElementById('schedule-body').innerHTML = scheduleData.map(function (r) {
            var time = r[1];
            var cells = r.slice(2, 7);
            var same = cells.every(function (c) { return c === cells[0]; });
            var body = same
                ? '<td colspan="5" class="merged">' + esc(cells[0]) + '</td>'
                : cells.map(function (c, i) { return courseCell(c, i + 1); }).join('');
            return '<tr><th>' + esc(r[0]) + '</th><td class="time">' + esc(time) + '</td>' + body + '</tr>';
        }).join('');
        highlightToday();
        renderScheduleDay();
        applyTerm();
    }

    function renderMembers(data) {
        document.getElementById('member-list').innerHTML = data.map(function (r) {
            return '<li class="member-item"><span class="avatar">' + esc(r[0]) + '</span><span class="m-name">' + esc(r[1]) + '</span><span class="m-role">' + esc(r[2]) + '</span></li>';
        }).join('');
        set('members-note', data.length + '人');
    }

    function renderRoster(data) {
        var walk = 0, board = 0;
        document.getElementById('roster-grid').innerHTML = data.map(function (r) {
            var status = r[2] || '';
            var cls = status === '走读' ? 'walk' : (status === '寄宿' ? 'board' : 'unknown');
            if (status === '走读') walk++;
            if (status === '寄宿') board++;
            return '<div class="student-item"><span class="student-no">' + esc(r[0]) + '</span>' +
                '<span class="student-name">' + esc(r[1]) + '</span>' +
                (status ? '<span class="student-status ' + cls + '">' + esc(status) + '</span>' : '') + '</div>';
        }).join('');
        set('roster-note', data.length + '人 · 走读' + walk + ' / 寄宿' + board);
    }

    function renderContact(data) {
        document.getElementById('contact-list').innerHTML = data.map(function (r) {
            var icon = '<span class="c-icon">' + esc(r[0]) + '</span>';
            var phone = r[4] || '';
            var note = r[5] || '';
            var extra = '';
            if (phone) {
                extra += '<span class="c-copy">' + esc(phone) + '</span>';
            }
            if (note) {
                extra += '<span class="c-note">' + esc(note) + '</span>';
            }
            var cls = 'contact-card' + (note ? ' wide' : '');
            var inner = icon + '<span class="c-text"><strong>' + esc(r[1]) + '</strong><small>' + esc(r[2]) + '</small>' + extra + '</span>';
            if (phone) {
                return '<button type="button" class="' + cls + ' copy-card" data-copy="' + esc(phone) + '">' + inner + '</button>';
            }
            var url = r[3] || '';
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

    /* ---------- 启动 ---------- */

    var files = {
        info: 'data/info.txt',
        notice: 'data/notice.txt',
        schedule: 'data/schedule.txt',
        members: 'data/members.txt',
        students: 'data/students.txt',
        contact: 'data/contact.txt'
    };

    function showError(id, path) {
        var el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = '<p class="data-error">读取 <code>' + esc(path) + '</code> 失败。请确认文件存在，并通过本地服务打开页面。</p>';
    }

    Promise.all(Object.keys(files).map(function (key) {
        return fetchText(files[key]).then(function (text) { return [key, text]; })
            .catch(function (err) { console.warn('[班级网站] 读取失败：' + files[key], err); return [key, null]; });
    })).then(function (loaded) {
        var data = {};
        loaded.forEach(function (item) { data[item[0]] = item[1]; });

        if (data.info) renderInfo(pairs(data.info));
        else { showError('overview', files.info); set('footer-text', '数据读取失败'); }

        if (data.notice) renderNotice(rows(data.notice));
        else showError('notice-list', files.notice);

        if (data.schedule) {
            scheduleData = rows(data.schedule);
            renderSchedule();
        } else {
            var tw = document.querySelector('.schedule-table-wrap');
            var sm = document.getElementById('schedule-mobile');
            if (tw) tw.style.display = 'none';
            if (sm) sm.style.display = 'none';
            showError('schedule-error', files.schedule);
        }

        if (data.members) renderMembers(rows(data.members));
        else showError('member-list', files.members);

        if (data.students) { rosterData = rows(data.students); renderRoster(rosterData); }
        else showError('roster-grid', files.students);

        if (data.contact) renderContact(rows(data.contact));
        else showError('contact-list', files.contact);

        highlightToday();
    });
})();
