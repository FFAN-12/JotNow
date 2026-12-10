/* 随时随记 · 演示 —— 零依赖原生 Web 应用 */
(function () {
  'use strict';

  /* ============================================================
   * 工具函数
   * ============================================================ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  function uid() {
    return (crypto && crypto.randomUUID) ? crypto.randomUUID() :
      'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function nowMs() { return Date.now(); }
  function toLocalInput(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fromLocalInput(s) {
    if (!s) return null;
    const t = new Date(s).getTime();
    return isNaN(t) ? null : t;
  }
  function fmtDT(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtDur(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
  }
  function relTime(ms) {
    if (!ms) return '';
    const diff = ms - nowMs();
    const abs = Math.abs(diff);
    const m = Math.round(abs / 60000), h = Math.round(abs / 3600000), d = Math.round(abs / 86400000);
    let s;
    if (m < 1) s = '刚刚';
    else if (h < 1) s = m + ' 分钟';
    else if (d < 1) s = h + ' 小时';
    else s = d + ' 天';
    return diff < 0 ? s + '前' : s + '后';
  }

  /* ============================================================
   * 数据模型 + 本地存储
   * ============================================================ */
  const LS_KEY = 'suishisuiji-demo-v1';
  const LIST_COLORS = ['#5b8def', '#8f6bff', '#34c759', '#ff9500', '#ff3b30', '#ff2d78', '#00b8d9'];

  function seed() {
    const now = Date.now();
    const H = 3600000, D = 86400000;
    const l1 = { id: 'l-default', name: '默认清单', color: '#5b8def', order: 0 };
    const l2 = { id: 'l-work', name: '工作', color: '#8f6bff', order: 1 };
    const l3 = { id: 'l-study', name: '学习', color: '#34c759', order: 2 };
    const l4 = { id: 'l-life', name: '生活', color: '#ff9500', order: 3 };

    function t(o) {
      return Object.assign({
        id: uid(), title: '', notes: '', listId: 'l-default', parentId: null,
        start: null, due: null, iconShape: 'circle', colorScheme: 'gyr',
        done: false, overdue: false, completedAt: null, pinned: false,
        order: 0, createdAt: now
      }, o);
    }

    const big = t({ id: 't-big', title: '毕业论文', listId: 'l-study', start: now - 2 * D, due: now + 5 * D, pinned: true, order: 1 });
    const sub1 = t({ title: '收集文献', listId: 'l-study', parentId: 't-big', due: now + 1 * D, order: 1 });
    const sub2 = t({ title: '完成开题报告', listId: 'l-study', parentId: 't-big', due: now + 3 * D, order: 2 });
    const sub3 = t({ title: '撰写初稿', listId: 'l-study', parentId: 't-big', due: now + 5 * D, order: 3 });

    const tasks = [
      big, sub1, sub2, sub3,
      t({ title: '提交季度报销单', listId: 'l-work', start: now - 3 * D, due: now - 5 * H, overdue: true, order: 2 }),
      t({ title: '周三例会准备 PPT', listId: 'l-work', start: now - 1 * D, due: now + 20 * H, order: 3 }),
      t({ title: '交水电费', listId: 'l-life', due: now + 6 * H, order: 4 }),
      t({ title: '买牛奶和鸡蛋', listId: 'l-life', due: now + 3 * D, done: true, completedAt: now, order: 5 }),
      t({ title: '复习高数第三章', listId: 'l-study', start: now, due: now + 8 * H, iconShape: 'star', order: 6 })
    ];

    return {
      lists: [l1, l2, l3, l4],
      tasks: tasks,
      focusRecords: [],
      focusSession: null,
      settings: {
        iconShape: 'circle',
        colorScheme: 'gyr',
        progressMode: 'bar',      // 'bar' | 'fill'
        fillDir: 'left',          // 'left' 已用从左到右 | 'right' 剩余从右到左
        sortBy: 'created',
        sortDir: 'desc',
        refreshSuppressUntil: null // 今日不再提醒的时间戳
      },
      ui: { view: 'home', activeListId: 'all' }
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.lists && s.tasks && s.settings) {
          s.ui = s.ui || { view: 'home', activeListId: 'all' };
          s.focusRecords = s.focusRecords || [];
          s.focusSession = s.focusSession || null;
          return s;
        }
      }
    } catch (e) { /* ignore */ }
    return seed();
  }

  let state = load();
  let editingTaskId = null;   // null | task id | '__new__'
  let focusTick = null;
  let progressTick = null;
  let dragSession = null;
  let suppressClickUntil = 0;

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }
  function toast(msg) {
    const root = $('#toast-root');
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    root.appendChild(div);
    setTimeout(function () { if (div.parentNode) div.parentNode.removeChild(div); }, 1600);
  }

  /* ============================================================
   * 派生计算
   * ============================================================ */
  function urgencyLevel(task) {
    if (task.done) return 0;
    if (!task.due) return 0;
    const remain = task.due - nowMs();
    if (remain < 0) return 2;                 // 超时 -> 红
    if (remain < 24 * 3600000) return 2;      // 24h 内 -> 红
    if (remain < 3 * 86400000) return 1;      // 3 天内 -> 黄
    return 0;                                  // 绿
  }
  function iconColor(task) {
    const lvl = urgencyLevel(task);
    const scheme = task.colorScheme || state.settings.colorScheme || 'gyr';
    if (scheme === 'gyr') return ['#34c759', '#ffb800', '#ff3b30'][lvl];
    if (scheme === 'bw') return ['#c7c7cc', '#8e8e93', '#1c1c1e'][lvl];
    return '#5b8def';
  }
  function progressOf(task) {
    if (!task.due) return null;
    const start = task.start || task.createdAt;
    const total = task.due - start;
    if (total <= 0) return null;
    const remain = task.due - nowMs();
    return Math.max(0, Math.min(1, remain / total));
  }
  function isOverdue(task) {
    return !task.done && task.due && task.due < nowMs();
  }
  function childrenOf(taskId) {
    return state.tasks.filter(function (t) { return t.parentId === taskId; })
      .sort(function (a, b) { return (a.order - b.order) || (a.createdAt - b.createdAt); });
  }
  function parentOf(task) {
    if (!task.parentId) return null;
    return state.tasks.find(function (t) { return t.id === task.parentId; }) || null;
  }
  function findList(id) {
    return state.lists.find(function (l) { return l.id === id; }) || null;
  }
  function findTask(id) {
    return state.tasks.find(function (t) { return t.id === id; }) || null;
  }
  function taskTitleLen(t) { return (t.title || '').length; }

  function sortedTasks(list) {
    // 置顶始终在最前；其余按手动顺序（order）排列，拖拽或刷新会更新 order
    return list.slice().sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.order !== b.order) return a.order - b.order;
      return a.createdAt - b.createdAt;
    });
  }

  /* ============================================================
   * 渲染入口
   * ============================================================ */
  function render() {
    renderTopbar();
    renderMain();
    renderNav();
    renderModal();
  }

  function renderTopbar() {
    const el = $('#topbar');
    const view = state.ui.view;
    let html = '';
    if (view === 'home') {
      html += '<div class="topbar-row">' +
        '<div class="topbar-title">随时随记</div>' +
        '<div class="topbar-spacer"></div>' +
        '<button class="icon-btn" data-action="refresh" title="按当前条件重新排序">⟳</button>' +
        '</div>';
      // 清单筛选 chips
      html += '<div class="chips">' +
        chipHtml('all', '全部', null) +
        state.lists.slice().sort((a, b) => a.order - b.order).map(function (l) {
          return chipHtml(l.id, l.name, l.color);
        }).join('') +
        '</div>';
    } else if (view === 'lists') {
      html += '<div class="topbar-row"><div class="topbar-title">清单</div>' +
        '<div class="topbar-spacer"></div>' +
        '<button class="icon-btn" data-action="new-list" title="新建清单">＋</button></div>';
    } else if (view === 'focus') {
      html += '<div class="topbar-row"><div class="topbar-title">专注计时</div></div>';
    } else {
      html += '<div class="topbar-row"><div class="topbar-title">设置</div></div>';
    }
    el.innerHTML = html;
  }

  function chipHtml(id, name, color) {
    const active = state.ui.activeListId === id;
    const dot = color ? '<span class="dot" style="background:' + color + '"></span>' : '';
    return '<button class="chip' + (active ? ' active' : '') + '" data-action="filter-list" data-id="' + esc(id) + '">' +
      dot + esc(name) + '</button>';
  }

  function renderNav() {
    const el = $('#bottomnav');
    const items = [
      { view: 'home', ico: '🏠', label: '首页' },
      { view: 'lists', ico: '📋', label: '清单' },
      { view: 'focus', ico: '⏱️', label: '专注' },
      { view: 'settings', ico: '⚙️', label: '设置' }
    ];
    el.innerHTML = '<div class="nav-inner">' + items.map(function (it) {
      return '<button class="nav-item' + (state.ui.view === it.view ? ' active' : '') +
        '" data-action="nav" data-view="' + it.view + '">' +
        '<span class="ico">' + it.ico + '</span>' + it.label + '</button>';
    }).join('') + '</div>';
  }

  function renderMain() {
    const el = $('#main');
    const view = state.ui.view;
    if (view === 'home') el.innerHTML = renderHome();
    else if (view === 'lists') el.innerHTML = renderLists();
    else if (view === 'focus') el.innerHTML = renderFocus();
    else el.innerHTML = renderSettings();
    // FAB 只在首页显示
    let fab = $('#fab');
    if (view === 'home') {
      if (!fab) {
        fab = document.createElement('button');
        fab.id = 'fab';
        fab.className = 'fab';
        fab.setAttribute('data-action', 'new-task');
        fab.textContent = '＋';
        document.body.appendChild(fab);
      }
    } else if (fab) {
      fab.remove();
    }
  }

  /* ============================================================
   * 首页
   * ============================================================ */
  function renderHome() {
    const active = state.ui.activeListId;
    let pool = state.tasks.slice();
    if (active !== 'all') pool = pool.filter(function (t) { return t.listId === active; });

    // 只展示「顶层」任务（无父任务），子任务嵌在父任务卡内
    const roots = sortedTasks(pool.filter(function (t) { return !t.parentId; }));

    if (roots.length === 0) {
      return '<div class="empty"><span class="big">📝</span>还没有任务<br>点右下角「＋」随手记一条</div>';
    }

    return roots.map(function (t) { return taskCardHtml(t); }).join('');
  }

  function priorityIconSvg(task) {
    const color = iconColor(task);
    const shape = task.iconShape || state.settings.iconShape || 'circle';
    if (shape === 'star') {
      return '<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 5.9 6.5.95-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.05 1.1-6.5-4.7-4.6 6.5-.95z" fill="' + color + '"/></svg>';
    }
    return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="' + color + '"/></svg>';
  }

  function taskCardHtml(t) {
    const overdue = isOverdue(t);
    const p = progressOf(t);
    const mode = state.settings.progressMode;
    const kids = childrenOf(t.id);
    const doneKids = kids.filter(function (k) { return k.done; }).length;
    const cls = ['task'];
    if (t.pinned) cls.push('pinned');
    if (t.done) cls.push('done');
    if (overdue || t.overdue) cls.push('overdue');
    if (mode === 'fill' && p != null) cls.push('fill-mode');

    let fillLayer = '';
    if (mode === 'fill' && p != null) {
      const dir = state.settings.fillDir;
      const used = 1 - p;
      const width = Math.round((dir === 'left' ? used : p) * 100);
      const side = dir === 'left' ? 'left:0' : 'right:0';
      fillLayer = '<div class="fill-layer" style="width:' + width + '%;' + side + '" data-fill="' + esc(t.id) + '"></div>';
    }

    let meta = '';
    const list = findList(t.listId);
    if (list) meta += '<span class="badge">' + esc(list.name) + '</span>';
    if (t.start && t.due) meta += '<span>⏰ ' + fmtDT(t.start) + ' → ' + fmtDT(t.due) + '</span>';
    else if (t.due) meta += '<span>截止 ' + fmtDT(t.due) + '（' + relTime(t.due) + '）</span>';
    if (overdue) meta += '<span class="badge red">已超时</span>';
    if (t.done) meta += '<span class="badge green">已完成</span>';

    let progressHtml = '';
    if (p != null && mode === 'bar' && !t.done) {
      const lvl = urgencyLevel(t);
      const fillCls = lvl >= 2 ? 'danger' : (lvl === 1 ? 'warn' : '');
      const width = Math.round(p * 100);
      progressHtml = '<div class="progress-wrap"><div class="progress-track">' +
        '<div class="progress-fill ' + fillCls + '" style="width:' + width + '%" data-progress="' + esc(t.id) + '"></div></div></div>';
    }

    // 子任务
    let subsHtml = '';
    if (kids.length > 0) {
      subsHtml = '<div class="subtasks">' + kids.map(function (k) {
        const ov = isOverdue(k);
        return '<div class="subtask' + (k.done ? ' done' : '') + '" data-action="open-task" data-id="' + esc(k.id) + '">' +
          '<span class="sm-check' + (k.done ? ' checked' : '') + '" data-action="toggle-done" data-id="' + esc(k.id) + '">' +
          (k.done ? '✓' : '') + '</span>' +
          '<span style="flex:1;min-width:0;word-break:break-word">' + esc(k.title) + (ov ? ' <span style="color:var(--red)">·超时</span>' : '') + '</span>' +
          '</div>';
      }).join('') + '</div>';
    }

    const summary = kids.length > 0 ? '<span class="badge">' + doneKids + '/' + kids.length + '</span>' : '';

    const draggable = t.pinned ? '' : ' data-draggable="1"';
    const handle = t.pinned
      ? '<div class="drag-handle locked" title="已置顶，始终在最前">📌</div>'
      : '<div class="drag-handle" data-action="drag" title="按住拖动排序">⠿</div>';

    return '<div class="' + cls.join(' ') + '"' + draggable + ' data-action="open-task" data-id="' + esc(t.id) + '">' +
      fillLayer +
      handle +
      '<div class="task-icon" data-action="open-task" data-id="' + esc(t.id) + '">' + priorityIconSvg(t) + '</div>' +
      '<div class="task-body">' +
        '<div class="task-title">' + esc(t.title || '（未命名）') + '</div>' +
        (meta || summary ? '<div class="task-meta">' + summary + meta + '</div>' : '') +
        progressHtml +
        subsHtml +
      '</div>' +
      '<div class="task-actions">' +
        '<span class="checkbox' + (t.done ? ' checked' : '') + (t.overdue ? ' overdue-mark' : '') + '" data-action="toggle-done" data-id="' + esc(t.id) + '">' +
          (t.done ? '✓' : (t.overdue ? '—' : '')) + '</span>' +
        '<button class="pin-btn' + (t.pinned ? ' on' : '') + '" data-action="toggle-pin" data-id="' + esc(t.id) + '">' +
          (t.pinned ? '📌' : '📍') + '</button>' +
      '</div>' +
    '</div>';
  }

  /* ============================================================
   * 清单管理
   * ============================================================ */
  function renderLists() {
    const lists = state.lists.slice().sort((a, b) => a.order - b.order);
    return lists.map(function (l) {
      const cnt = state.tasks.filter(function (t) { return t.listId === l.id; }).length;
      return '<div class="list-item">' +
        '<span class="dot" style="background:' + esc(l.color) + '"></span>' +
        '<div class="name">' + esc(l.name) + '</div>' +
        '<span class="count">' + cnt + ' 项</span>' +
        '<div class="color-row">' + LIST_COLORS.map(function (c) {
          return '<span class="color-swatch' + (c === l.color ? ' sel' : '') + '" data-action="set-list-color" data-id="' + esc(l.id) + '" data-color="' + esc(c) + '" style="background:' + c + '"></span>';
        }).join('') + '</div>' +
        '<button class="icon-btn" data-action="rename-list" data-id="' + esc(l.id) + '">✏️</button>' +
        '<button class="icon-btn" data-action="delete-list" data-id="' + esc(l.id) + '">🗑</button>' +
        '</div>';
    }).join('');
  }

  /* ============================================================
   * 专注计时
   * ============================================================ */
  function focusElapsed() {
    const s = state.focusSession;
    if (!s) return 0;
    return s.accumulatedMs + (s.running ? nowMs() - s.startedAt : 0);
  }

  function renderFocus() {
    const s = state.focusSession;
    const sel = s ? s.taskIds : [];

    let html = '<div class="timer-display">' +
      '<div class="time">' + fmtDur(focusElapsed()) + '</div>' +
      '<div class="hint">' + (s && s.running ? '专注中…' : (s ? '已暂停' : '选择任务后开始专注')) + '</div>' +
      '</div>';

    html += '<div class="focus-actions">';
    if (!s || !s.running) {
      html += '<button class="primary-btn" data-action="focus-start">' + (s ? '继续' : '开始') + '</button>';
    }
    if (s && s.running) {
      html += '<button class="ghost-btn" data-action="focus-pause">暂停</button>';
    }
    if (s) {
      html += '<button class="primary-btn danger" data-action="focus-end">结束</button>';
    }
    html += '</div>';

    html += '<div class="section-label" style="margin-top:20px">选择要专注的任务（可多选，共用计时器）</div>' +
      '<div class="pick-list">' +
      state.tasks.filter(function (t) { return !t.done; }).map(function (t) {
        const on = sel.indexOf(t.id) >= 0;
        return '<div class="pick-item' + (on ? ' sel' : '') + '" data-action="focus-toggle-task" data-id="' + esc(t.id) + '">' +
          '<span class="pick-check">' + (on ? '✓' : '') + '</span>' +
          '<span class="t">' + esc(t.title) + '</span>' +
          '</div>';
      }).join('') + '</div>';

    html += '<div class="section-label" style="margin-top:20px">专注记录</div>';
    if (state.focusRecords.length === 0) {
      html += '<div class="empty" style="padding:20px">暂无记录</div>';
    } else {
      html += state.focusRecords.slice().reverse().map(function (r) {
        const names = r.entries.map(function (e) {
          const t = findTask(e.taskId);
          return t ? esc(t.title) : '（已删除任务）';
        }).join('、');
        return '<div class="record-item">' +
          '<div class="r-top"><span>' + fmtDur(r.totalMs) + '</span><span>' + fmtDT(r.endedAt) + '</span></div>' +
          '<div>任务：' + names + '</div>' +
          '</div>';
      }).join('');
    }
    return html;
  }

  /* ============================================================
   * 设置
   * ============================================================ */
  function segBtn(label, value, current) {
    return '<button class="seg-btn' + (value === current ? ' sel' : '') + '" data-action="set-setting" data-key="' + label.key + '" data-value="' + esc(value) + '">' + label.text + '</button>';
  }

  function renderSettings() {
    const s = state.settings;
    let html = '';

    html += '<div class="setting-item"><div class="s-title">轻重缓急图标</div><div class="seg">' +
      segBtn({ key: 'iconShape', text: '● 圆形' }, 'circle', s.iconShape) +
      segBtn({ key: 'iconShape', text: '★ 星形' }, 'star', s.iconShape) +
      '</div><div class="s-desc">图标颜色随任务紧迫程度变化</div></div>';

    html += '<div class="setting-item"><div class="s-title">颜色方案</div><div class="seg">' +
      segBtn({ key: 'colorScheme', text: '不变' }, 'none', s.colorScheme) +
      segBtn({ key: 'colorScheme', text: '黑白变化' }, 'bw', s.colorScheme) +
      segBtn({ key: 'colorScheme', text: '绿黄红变化' }, 'gyr', s.colorScheme) +
      '</div></div>';

    html += '<div class="setting-item"><div class="s-title">时间进度显示</div><div class="seg">' +
      segBtn({ key: 'progressMode', text: '进度条' }, 'bar', s.progressMode) +
      segBtn({ key: 'progressMode', text: '背景填充' }, 'fill', s.progressMode) +
      '</div><div class="s-desc">进度条长度 = 剩余时间 / 总时间，超时后自动隐藏</div></div>';

    if (s.progressMode === 'fill') {
      html += '<div class="setting-item"><div class="s-title">背景填充方向</div><div class="seg">' +
        segBtn({ key: 'fillDir', text: '已用时间从左到右' }, 'left', s.fillDir) +
        segBtn({ key: 'fillDir', text: '剩余时间从右到左' }, 'right', s.fillDir) +
        '</div></div>';
    }

    html += '<div class="setting-item"><div class="s-title">排序方式</div><div class="seg">' +
      segBtn({ key: 'sortBy', text: '文本长短' }, 'textLen', s.sortBy) +
      segBtn({ key: 'sortBy', text: '开始时间' }, 'start', s.sortBy) +
      segBtn({ key: 'sortBy', text: '截止时间' }, 'due', s.sortBy) +
      segBtn({ key: 'sortBy', text: '创建时间' }, 'created', s.sortBy) +
      '</div><div class="seg" style="margin-top:8px">' +
      segBtn({ key: 'sortDir', text: '递增' }, 'asc', s.sortDir) +
      segBtn({ key: 'sortDir', text: '递减' }, 'desc', s.sortDir) +
      '</div><div class="s-desc">拖动「⠿」手柄可手动调整顺序；点击首页右上角「⟳」按此条件重新排列</div></div>';

    html += '<div class="setting-item"><div class="s-title">数据备份</div>' +
      '<button class="ghost-btn" data-action="export-data">导出备份（下载 JSON 文件）</button>' +
      '<button class="ghost-btn" data-action="import-data">导入备份（从文件恢复）</button>' +
      '</div>';

    html += '<div class="setting-item"><div class="s-title">演示数据</div>' +
      '<button class="ghost-btn" data-action="reset-demo">重置为示例数据</button>' +
      '<button class="ghost-btn" data-action="clear-all">清空全部数据</button>' +
      '</div>';

    html += '<div class="s-desc" style="text-align:center;margin-top:8px">随时随记 · 基础 MVP 演示 · 数据仅存于本机浏览器</div>';
    return html;
  }

  /* ============================================================
   * 编辑弹层（任务）
   * ============================================================ */
  function renderModal() {
    const root = $('#modal-root');
    if (!editingTaskId) { root.innerHTML = ''; return; }

    const isNew = editingTaskId === '__new__';
    const t = isNew ? {
      id: '__new__', title: '', notes: '', listId: state.ui.activeListId !== 'all' ? state.ui.activeListId : 'l-default',
      parentId: null, start: null, due: null, iconShape: state.settings.iconShape,
      colorScheme: state.settings.colorScheme, done: false, overdue: false, pinned: false, createdAt: Date.now()
    } : (findTask(editingTaskId) || null);
    if (!t && !isNew) { root.innerHTML = ''; editingTaskId = null; return; }

    // 可选的父任务：所有无父任务、且不是自己/自己子级的任务
    const parentOptions = state.tasks.filter(function (x) {
      if (x.id === t.id) return false;
      if (x.parentId) return false;
      // 避免把父任务挂到自己的子任务下
      return true;
    });

    root.innerHTML =
      '<div class="modal-overlay" id="editor-overlay">' +
        '<div class="sheet">' +
          '<div class="sheet-head"><span class="grab"></span>' +
            '<div class="sheet-title">' + (isNew ? '随手记一条' : '编辑任务') + '</div>' +
            '<button class="icon-btn" data-action="close-editor">✕</button>' +
          '</div>' +

          '<div class="form-field"><label>任务内容</label>' +
            '<input type="text" id="f-title" placeholder="比如：周三前交报告" value="' + esc(t.title) + '">' +
          '</div>' +

          '<div class="form-field"><label>备注</label>' +
            '<textarea id="f-notes" placeholder="可选">' + esc(t.notes) + '</textarea>' +
          '</div>' +

          '<div class="form-field"><label>所属清单</label>' +
            '<select id="f-list">' +
              state.lists.map(function (l) {
                return '<option value="' + esc(l.id) + '"' + (l.id === t.listId ? ' selected' : '') + '>' + esc(l.name) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +

          '<div class="form-field"><label>所属大任务（可选，留空为顶层）</label>' +
            '<select id="f-parent">' +
              '<option value="">（无 / 作为顶层任务）</option>' +
              parentOptions.map(function (p) {
                return '<option value="' + esc(p.id) + '"' + (p.id === t.parentId ? ' selected' : '') + '>' + esc(p.title) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +

          '<div class="form-field"><label>开始时间</label>' +
            '<input type="datetime-local" id="f-start" value="' + toLocalInput(t.start) + '">' +
          '</div>' +

          '<div class="form-field"><label>截止时间</label>' +
            '<input type="datetime-local" id="f-due" value="' + toLocalInput(t.due) + '">' +
          '</div>' +

          '<div class="form-field"><label>图标形状</label><div class="seg">' +
            '<button class="seg-btn' + (t.iconShape === 'circle' ? ' sel' : '') + '" data-action="f-shape" data-value="circle">● 圆形</button>' +
            '<button class="seg-btn' + (t.iconShape === 'star' ? ' sel' : '') + '" data-action="f-shape" data-value="star">★ 星形</button>' +
          '</div></div>' +

          '<button class="primary-btn" data-action="save-task">保存</button>' +
          (!isNew ? '<button class="primary-btn danger" data-action="delete-task">删除任务</button>' : '') +
        '</div>' +
      '</div>';

    const overlay = $('#editor-overlay');
    if (overlay) overlay.addEventListener('click', function (e) { if (e.target === overlay) closeEditor(); });
  }

  /* ============================================================
   * 事件处理
   * ============================================================ */
  function setView(v) {
    state.ui.view = v;
    if (v === 'focus') startFocusTick(); else stopFocusTick();
    if (v === 'home') startProgressTick(); else stopProgressTick();
    save(); render();
  }

  /* 进度条 / 背景填充 平滑实时刷新（每秒按剩余时间重算宽度，CSS 过渡平滑排水） */
  function startProgressTick() {
    stopProgressTick();
    tickProgress();
    progressTick = setInterval(tickProgress, 1000);
  }
  function stopProgressTick() {
    if (progressTick) { clearInterval(progressTick); progressTick = null; }
  }
  function tickProgress() {
    if (state.ui.view !== 'home') return;
    $all('[data-progress]').forEach(function (el) {
      const t = findTask(el.getAttribute('data-progress'));
      if (!t) return;
      const p = progressOf(t);
      if (p == null) return;
      el.style.width = Math.round(p * 100) + '%';
      const lvl = urgencyLevel(t);
      const mod = lvl >= 2 ? 'danger' : (lvl === 1 ? 'warn' : '');
      el.className = 'progress-fill' + (mod ? ' ' + mod : '');
    });
    $all('[data-fill]').forEach(function (el) {
      const t = findTask(el.getAttribute('data-fill'));
      if (!t) return;
      const p = progressOf(t);
      if (p == null) return;
      const dir = state.settings.fillDir;
      const used = 1 - p;
      el.style.width = Math.round((dir === 'left' ? used : p) * 100) + '%';
    });
  }

  function openEditor(id) {
    editingTaskId = id;
    render();
  }
  function closeEditor() {
    editingTaskId = null;
    render();
  }

  function saveTask() {
    const title = ($('#f-title') && $('#f-title').value || '').trim();
    const notes = ($('#f-notes') && $('#f-notes').value || '').trim();
    const listId = $('#f-list').value;
    const parentId = $('#f-parent').value || null;
    const start = fromLocalInput($('#f-start').value);
    const due = fromLocalInput($('#f-due').value);
    const shape = $('.seg-btn.sel[data-action="f-shape"]') ?
      ($('.seg-btn.sel[data-action="f-shape"]').getAttribute('data-value') || 'circle') : 'circle';

    if (!title) { toast('内容不能为空'); return; }

    const isNew = editingTaskId === '__new__';
    if (isNew) {
      const maxOrder = state.tasks.reduce(function (m, x) { return Math.max(m, x.order); }, 0);
      state.tasks.push({
        id: uid(), title: title, notes: notes, listId: listId, parentId: parentId,
        start: start, due: due, iconShape: shape, colorScheme: state.settings.colorScheme,
        done: false, overdue: false, completedAt: null, pinned: false,
        order: maxOrder + 1, createdAt: Date.now()
      });
      toast('已记录');
    } else {
      const t = findTask(editingTaskId);
      if (t) {
        t.title = title; t.notes = notes; t.listId = listId; t.parentId = parentId;
        t.start = start; t.due = due; t.iconShape = shape;
      }
      toast('已保存');
    }
    save();
    closeEditor();
  }

  function toggleDone(id) {
    const t = findTask(id);
    if (!t) return;
    t.done = !t.done;
    if (t.done) {
      t.completedAt = Date.now();
      // 是否曾超时
      if (t.due && t.due < Date.now()) t.overdue = true;
      // 若这是父任务被完成，询问是否同时完成子任务
      const kids = childrenOf(id);
      if (kids.length > 0 && kids.some(function (k) { return !k.done; })) {
        const ok = confirm('已完成「' + t.title + '」，是否同时完成其下 ' + kids.length + ' 个小任务？');
        if (ok) kids.forEach(function (k) { k.done = true; k.completedAt = Date.now(); });
      }
    } else {
      t.completedAt = null;
    }
    save(); render();
  }

  function togglePin(id) {
    const t = findTask(id);
    if (!t) return;
    t.pinned = !t.pinned;
    save(); render();
  }

  function deleteTask() {
    const t = findTask(editingTaskId);
    if (!t) { closeEditor(); return; }
    const kids = childrenOf(t.id);
    if (kids.length > 0 && !confirm('该任务包含 ' + kids.length + ' 个小任务，删除后一并删除，确定？')) return;
    state.tasks = state.tasks.filter(function (x) { return x.id !== t.id && x.parentId !== t.id; });
    save(); closeEditor();
    toast('已删除');
  }

  function refreshSort() {
    const s = state.settings;
    // 今日不再提醒
    const today = new Date().toDateString();
    const sup = s.refreshSuppressUntil;
    if (!sup || new Date(sup).toDateString() !== today) {
      if (!confirm('按当前排序条件重新排列？')) return;
      const noMore = confirm('今日不再提醒？');
      if (noMore) {
        const d = new Date(); d.setHours(23, 59, 59, 999);
        s.refreshSuppressUntil = d.getTime();
      }
    }
    applyAutoSort();
    save(); render();
    toast('已按「' + sortLabel() + '」重新排列');
  }
  function applyAutoSort() {
    const s = state.settings;
    const dir = s.sortDir === 'asc' ? 1 : -1;
    const roots = state.tasks.filter(function (t) { return !t.parentId; });
    roots.sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      let va, vb;
      switch (s.sortBy) {
        case 'textLen': va = taskTitleLen(a); vb = taskTitleLen(b); break;
        case 'start': va = a.start || Infinity; vb = b.start || Infinity; break;
        case 'due': va = a.due || Infinity; vb = b.due || Infinity; break;
        default: va = a.createdAt; vb = b.createdAt;
      }
      if (va === vb) return (a.createdAt - b.createdAt) * dir;
      return (va - vb) * dir;
    });
    roots.forEach(function (t, idx) { t.order = idx; });
  }
  function sortLabel() {
    const s = state.settings;
    const by = { textLen: '文本长短', start: '开始时间', due: '截止时间', created: '创建时间' }[s.sortBy];
    return by + (s.sortDir === 'asc' ? '递增' : '递减');
  }

  /* --- 清单 --- */
  function newList() {
    const name = prompt('清单名称', '新清单');
    if (!name || !name.trim()) return;
    const maxOrder = state.lists.reduce(function (m, x) { return Math.max(m, x.order); }, -1);
    state.lists.push({ id: uid(), name: name.trim(), color: LIST_COLORS[state.lists.length % LIST_COLORS.length], order: maxOrder + 1 });
    save(); render();
  }
  function renameList(id) {
    const l = findList(id);
    if (!l) return;
    const name = prompt('重命名清单', l.name);
    if (!name || !name.trim()) return;
    l.name = name.trim();
    save(); render();
  }
  function deleteList(id) {
    const l = findList(id);
    if (!l) return;
    const cnt = state.tasks.filter(function (t) { return t.listId === id; }).length;
    if (cnt > 0 && !confirm('该清单下还有 ' + cnt + ' 个任务，删除清单不会删除任务（任务将移到默认清单），确定删除？')) return;
    if (state.lists.length <= 1) { toast('至少保留一个清单'); return; }
    state.lists = state.lists.filter(function (x) { return x.id !== id; });
    // 把该清单任务移到第一个清单
    const fallback = state.lists[0];
    state.tasks.forEach(function (t) { if (t.listId === id) t.listId = fallback.id; });
    if (state.ui.activeListId === id) state.ui.activeListId = 'all';
    save(); render();
  }
  function setListColor(id, color) {
    const l = findList(id);
    if (!l) return;
    l.color = color;
    save(); render();
  }

  /* --- 专注 --- */
  function startFocusTick() {
    stopFocusTick();
    focusTick = setInterval(function () {
      if (state.ui.view === 'focus' && state.focusSession && state.focusSession.running) {
        // 仅刷新计时数字
        const t = $('.timer-display .time');
        if (t) t.textContent = fmtDur(focusElapsed());
      }
    }, 500);
  }
  function stopFocusTick() {
    if (focusTick) { clearInterval(focusTick); focusTick = null; }
  }
  function focusToggleTask(id) {
    if (!state.focusSession) state.focusSession = { running: false, startedAt: 0, sessionStart: Date.now(), accumulatedMs: 0, taskIds: [] };
    const i = state.focusSession.taskIds.indexOf(id);
    if (i >= 0) state.focusSession.taskIds.splice(i, 1);
    else state.focusSession.taskIds.push(id);
    save(); render();
  }
  function focusStart() {
    if (!state.focusSession) state.focusSession = { running: false, startedAt: 0, sessionStart: Date.now(), accumulatedMs: 0, taskIds: [] };
    if (state.focusSession.taskIds.length === 0) { toast('请先选择至少一个任务'); return; }
    state.focusSession.running = true;
    state.focusSession.startedAt = Date.now();
    save(); render();
  }
  function focusPause() {
    if (!state.focusSession || !state.focusSession.running) return;
    state.focusSession.accumulatedMs += Date.now() - state.focusSession.startedAt;
    state.focusSession.running = false;
    save(); render();
  }
  function focusEnd() {
    const s = state.focusSession;
    if (!s) return;
    const total = focusElapsed();
    if (total < 1000) { toast('专注时长太短，未记录'); state.focusSession = null; save(); render(); return; }
    state.focusRecords.push({
      id: uid(),
      startedAt: s.sessionStart || Date.now() - total,
      endedAt: Date.now(),
      totalMs: total,
      entries: s.taskIds.map(function (id) { return { taskId: id, ms: total }; })
    });
    state.focusSession = null;
    save(); render();
    toast('专注结束，共 ' + fmtDur(total));
  }

  /* --- 设置 / 数据 --- */
  function setSetting(key, value) {
    state.settings[key] = value;
    save(); render();
  }
  function resetDemo() {
    if (!confirm('将清空当前数据并恢复为示例数据，确定？')) return;
    localStorage.removeItem(LS_KEY);
    state = seed();
    editingTaskId = null;
    save(); render();
    toast('已重置为示例数据');
  }
  function clearAll() {
    if (!confirm('清空全部任务、清单与记录（保留设置），确定？')) return;
    state.tasks = [];
    state.focusRecords = [];
    state.focusSession = null;
    state.lists = [{ id: uid(), name: '默认清单', color: '#5b8def', order: 0 }];
    state.ui.activeListId = 'all';
    save(); render();
    toast('已清空');
  }

  /* --- 数据导出 / 导入 --- */
  function exportData() {
    const data = {
      app: 'suishisuiji-demo',
      version: 1,
      exportedAt: Date.now(),
      lists: state.lists,
      tasks: state.tasks,
      focusRecords: state.focusRecords,
      settings: state.settings
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const d = new Date();
    const stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
    a.href = url;
    a.download = '随时随记-备份-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('已导出备份文件');
  }

  function importData() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = function () {
      const file = input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try { applyImport(JSON.parse(reader.result)); }
        catch (e) { toast('导入失败：文件不是有效的 JSON'); }
      };
      reader.onerror = function () { toast('导入失败：无法读取文件'); };
      reader.readAsText(file);
    };
    input.click();
  }

  function normalizeTask(t) {
    const now = Date.now();
    return Object.assign({
      id: uid(), title: '', notes: '', listId: (state.lists[0] && state.lists[0].id) || null,
      parentId: null, start: null, due: null, iconShape: 'circle', colorScheme: 'gyr',
      done: false, overdue: false, completedAt: null, pinned: false, order: 0, createdAt: now
    }, t || {});
  }

  function applyImport(data) {
    if (!data || !Array.isArray(data.tasks) || !Array.isArray(data.lists) || data.lists.length === 0) {
      toast('导入失败：不是有效的备份文件');
      return;
    }
    if (!confirm('导入将覆盖当前全部数据，确定继续？')) return;
    state.lists = data.lists.map(function (l) {
      return Object.assign({ color: '#5b8def', order: 0 }, l || {});
    });
    state.tasks = data.tasks.map(normalizeTask);
    state.focusRecords = Array.isArray(data.focusRecords) ? data.focusRecords : [];
    state.focusSession = null;
    if (data.settings && typeof data.settings === 'object') Object.assign(state.settings, data.settings);
    state.ui.activeListId = 'all';
    editingTaskId = null;
    save(); render();
    toast('导入成功，共 ' + state.tasks.length + ' 个任务');
  }

  /* ============================================================
   * 全局事件委托
   * ============================================================ */
  document.addEventListener('click', function (e) {
    if (Date.now() < suppressClickUntil) return;
    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.getAttribute('data-action');
    const id = target.getAttribute('data-id');
    const view = target.getAttribute('data-view');
    const value = target.getAttribute('data-value');
    const color = target.getAttribute('data-color');

    // 弹层关闭
    if (action === 'close-editor') { closeEditor(); return; }

    switch (action) {
      case 'drag': break;   // 拖拽手柄点击不触发任何动作
      case 'nav': setView(view); break;
      case 'filter-list': state.ui.activeListId = id; save(); render(); break;
      case 'new-task': openEditor('__new__'); break;
      case 'open-task': openEditor(id); break;
      case 'toggle-done': toggleDone(id); break;
      case 'toggle-pin': togglePin(id); break;
      case 'refresh': refreshSort(); break;

      case 'save-task': saveTask(); break;
      case 'delete-task': deleteTask(); break;
      case 'f-shape': {
        $all('.seg-btn[data-action="f-shape"]').forEach(function (b) { b.classList.remove('sel'); });
        target.classList.add('sel');
        break;
      }

      case 'new-list': newList(); break;
      case 'rename-list': renameList(id); break;
      case 'delete-list': deleteList(id); break;
      case 'set-list-color': setListColor(id, color); break;

      case 'focus-toggle-task': focusToggleTask(id); break;
      case 'focus-start': focusStart(); break;
      case 'focus-pause': focusPause(); break;
      case 'focus-end': focusEnd(); break;

      case 'set-setting': setSetting(target.getAttribute('data-key'), value); break;
      case 'reset-demo': resetDemo(); break;
      case 'clear-all': clearAll(); break;
      case 'export-data': exportData(); break;
      case 'import-data': importData(); break;
    }
  });

  /* ============================================================
   * 拖拽排序（Pointer 事件，兼容鼠标与触屏）
   * ============================================================ */
  document.addEventListener('pointerdown', function (e) {
    const handle = e.target.closest('.drag-handle');
    if (!handle || handle.classList.contains('locked')) return;
    const card = handle.closest('.task');
    if (!card) return;
    dragSession = {
      card: card,
      id: card.getAttribute('data-id'),
      startY: e.clientY,
      active: false,
      lastTarget: null
    };
  });

  document.addEventListener('pointermove', function (e) {
    const ds = dragSession;
    if (!ds) return;
    if (!ds.active) {
      if (Math.abs(e.clientY - ds.startY) < 6) return;
      ds.active = true;
      ds.card.classList.add('drag-source');
    }
    e.preventDefault();
    reorderNear(ds, e.clientY);
  });

  function reorderNear(ds, y) {
    const main = $('#main');
    const cards = $all('#main .task').filter(function (c) {
      return c !== ds.card && !c.querySelector('.drag-handle.locked');
    });
    let insertBefore = null;
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (y < r.top + r.height / 2) { insertBefore = cards[i]; break; }
    }
    if (insertBefore) {
      if (insertBefore !== ds.lastTarget) {
        main.insertBefore(ds.card, insertBefore);
        ds.lastTarget = insertBefore;
      }
    } else if (ds.lastTarget !== null) {
      main.appendChild(ds.card);
      ds.lastTarget = null;
    }
  }

  function endDrag() {
    const ds = dragSession;
    if (!ds) return;
    dragSession = null;
    if (ds.active) {
      ds.card.classList.remove('drag-source');
      suppressClickUntil = Date.now() + 300;
      persistOrder();
    }
  }
  document.addEventListener('pointerup', endDrag);
  document.addEventListener('pointercancel', endDrag);

  function persistOrder() {
    const ids = $all('#main .task').map(function (c) { return c.getAttribute('data-id'); });
    ids.forEach(function (id, idx) {
      const t = findTask(id);
      if (t) t.order = idx;
    });
    save(); render();
    toast('顺序已更新');
  }

  /* ============================================================
   * 启动
   * ============================================================ */
  setView('home');
})();
