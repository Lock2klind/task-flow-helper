(function () {
  'use strict';

  var BRAND_LOGO = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M5 7h9M5 12h14M5 17h7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="18" cy="7" r="2.2" fill="#fff"/><circle cx="17" cy="17" r="2.2" fill="#fff"/></svg>';
  var ICON_GEAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>';
  var ICON_PLUS = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  var ICON_CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_BACK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
  var ICON_INBOX = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13l2.2-7.2A2 2 0 0 1 8.1 4.4h7.8a2 2 0 0 1 1.9 1.4L20 13"/><path d="M4 13h5l1.2 2.4h3.6L15 13h5v4.6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/></svg>';

  var STATUS_LABEL = { running: '进行中', completed: '已完成', rejected: '已驳回' };
  var NODE_TAG = { done: '已通过', active: '处理中', pending: '待处理', rejected: '已驳回' };
  var EVENT_LABEL = { assigned: '指派通知', flow: '流转通知', return: '退回通知', rejected: '驳回通知', done: '完成通知', transfer: '转交通知', deadline_reminder: '逾期提醒' };

  var state = {
    me: null,
    tasks: [],
    tasksJson: '',
    tasksLoaded: false,
    viewError: '',
    detail: null,
    detailId: null,
    detailJson: '',
    detailLoading: false,
    detailError: '',
    loginTab: 'login',
    authUsername: '',
    authPassword: '',
    authKey: '',
    authError: '',
    authBusy: false,
    modal: null,
    draft: null,
    members: [],
    settingsKey: '',
    settingsError: '',
    settingsBusy: false,
    actionComment: '',
    actionBusy: false,
    templates: [],
    templatesLoaded: false,
    tmplEditor: null,
    transferTarget: null,
    transferComment: '',
    transferBusy: false,
    adminUsers: [],
    adminBusy: false,
    filterSearch: '',
    filterStatus: 'all',
    filterScope: 'all',
    filterFrom: '',
    filterTo: '',
  };

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function fmtTime(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function fmtDateInput(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function deadlineHtml(task) {
    if (!task.deadline) return '';
    var over = task.status === 'running' && Date.now() > task.deadline;
    var days = over ? Math.floor((Date.now() - task.deadline) / (24 * 3600 * 1000)) : 0;
    if (over) {
      return '<span class="deadline over">已逾期 ' + days + ' 天（原定 ' + fmtTime(task.deadline) + '）</span>';
    }
    return '<span class="deadline">截止：' + fmtTime(task.deadline) + '</span>';
  }

  function route() {
    return location.hash.replace(/^#/, '') || '/tasks';
  }

  function toast(msg, type) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'toast ' + (type || '');
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3000);
  }

  async function api(path, opts) {
    var init = { method: (opts && opts.method) || 'GET', headers: {}, credentials: 'same-origin' };
    if (opts && opts.body) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(opts.body);
    }
    var resp;
    try {
      resp = await fetch(path, init);
    } catch (e) {
      var ne = new Error('网络异常，请稍后重试');
      ne.status = 0;
      throw ne;
    }
    var data = null;
    try { data = await resp.json(); } catch (e2) { data = null; }
    if (!resp.ok || (data && data.error)) {
      var err = new Error((data && data.error) || ('请求失败（' + resp.status + '）'));
      err.status = resp.status;
      if (resp.status === 401 && state.me) {
        state.me = null;
        state.detail = null;
        toast('登录已过期，请重新登录', 'err');
        location.hash = '#/login';
        render();
      }
      throw err;
    }
    return data || {};
  }

  // ---------- 渲染：公共 ----------

  function topbar() {
    var me = state.me;
    var initial = (me.wpsName || me.username || '?').slice(0, 1).toUpperCase();
    return (
      '<header class="topbar">' +
        '<div class="brand" data-act="go-tasks">' +
          '<div class="brand-logo">' + BRAND_LOGO + '</div>' +
          '<div><div class="brand-name">任务流转</div><div class="brand-sub">TaskFlow</div></div>' +
        '</div>' +
        '<div class="top-right">' +
          '<span class="user-chip"><span class="avatar">' + esc(initial) + '</span><span class="user-name">' + esc(me.wpsName || me.username) + '</span></span>' +
          (me.isAdmin ? '<button class="btn ghost sm" data-act="open-admin" title="用户与管理员管理">用户管理</button>' : '') +
          '<button class="icon-btn" data-act="open-settings" title="账号设置">' + ICON_GEAR + '</button>' +
          '<button class="btn ghost sm" data-act="logout">退出</button>' +
        '</div>' +
      '</header>'
    );
  }

  function statusBadge(status) {
    return '<span class="badge ' + esc(status) + '"><span class="dot"></span>' + esc(STATUS_LABEL[status] || status) + '</span>';
  }

  function miniStepper(task) {
    var html = '<div class="mini-steps">';
    task.nodes.forEach(function (n, i) {
      var cls = (n.status === 'done' || n.status === 'active' || n.status === 'rejected') ? n.status : '';
      html += '<span class="mini-step ' + cls + '" title="' + esc(n.name + ' · ' + n.assignee.name) + '"></span>';
      if (i < task.nodes.length - 1) {
        html += '<span class="mini-line ' + (n.status === 'done' ? 'on' : '') + '"></span>';
      }
    });
    html += '</div>';
    return html;
  }

  // ---------- 渲染：登录 / 注册 ----------

  function renderAuth() {
    var isLogin = state.loginTab === 'login';
    return (
      '<div class="auth-wrap">' +
        '<div class="auth-brand">' +
          '<div class="brand-logo">' + BRAND_LOGO + '</div>' +
          '<h1>任务流转</h1>' +
          '<p>多节点审批流转协同工具 · 指派 WPS 同事作为节点负责人，流转自动发送 WPS IM 通知</p>' +
        '</div>' +
        '<div class="auth-card">' +
          '<div class="auth-tabs">' +
            '<button class="auth-tab ' + (isLogin ? 'on' : '') + '" data-act="auth-tab" data-tab="login">登录</button>' +
            '<button class="auth-tab ' + (!isLogin ? 'on' : '') + '" data-act="auth-tab" data-tab="register">注册 / 绑定</button>' +
          '</div>' +
          '<form class="auth-form" id="auth-form" autocomplete="off">' +
            '<div class="field"><label>用户名</label>' +
              '<input class="input" id="auth-username" placeholder="' + (isLogin ? '请输入用户名' : '2-32 位字母、数字、下划线') + '" value="' + esc(state.authUsername) + '" oninput="TF.authField(\'username\', this.value)">' +
            '</div>' +
            '<div class="field"><label>密码</label>' +
              '<input class="input" id="auth-password" type="password" placeholder="' + (isLogin ? '请输入密码' : '至少 6 位') + '" value="' + esc(state.authPassword) + '" oninput="TF.authField(\'password\', this.value)">' +
            '</div>' +
            (isLogin ? '' :
              '<div class="field"><label>WPS 个人AI助理密钥</label>' +
                '<input class="input" id="auth-key" type="password" placeholder="apik:..." value="' + esc(state.authKey) + '" oninput="TF.authField(\'key\', this.value)">' +
                '<div class="auth-hint">用于验证你的 WPS 身份（自动绑定 WPS 账号）并发送 IM 通知，加密保存在服务端。在 WPS「个人AI助理」页面获取密钥。</div>' +
              '</div>') +
            (state.authError ? '<div class="auth-err">' + esc(state.authError) + '</div>' : '') +
            '<button class="btn primary block" type="submit"' + (state.authBusy ? ' disabled' : '') + '>' + (state.authBusy ? '请稍候…' : (isLogin ? '登 录' : '注册并绑定')) + '</button>' +
          '</form>' +
          '<div class="auth-foot">' + (isLogin ? '还没有账号？切换到「注册 / 绑定」用 WPS 凭证创建账号' : '注册即完成 WPS 身份绑定，后续使用用户名 + 密码登录') + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  // ---------- 渲染：任务列表 ----------

  function renderTasks() {
    // 默认时间区间：近半年（今天向前推6个月）
    var today = new Date();
    var halfYearAgo = new Date(today.getTime() - 183 * 24 * 3600 * 1000);
    var padD = function (n) { return String(n).padStart(2, '0'); };
    var fmtDate = function (d) { return d.getFullYear() + '-' + padD(d.getMonth() + 1) + '-' + padD(d.getDate()); };
    var displayFrom = state.filterFrom || fmtDate(halfYearAgo);
    var displayTo = state.filterTo || fmtDate(today);

    var tasks = state.tasks;
    var counts = { running: 0, completed: 0, rejected: 0 };
    tasks.forEach(function (t) { if (counts[t.status] !== undefined) counts[t.status] += 1; });

    // 筛选
    var kw = (state.filterSearch || '').trim().toLowerCase();
    var filtered = tasks.filter(function (t) {
      if (state.filterStatus !== 'all' && t.status !== state.filterStatus) return false;
      if (state.filterScope === 'mine' && state.me) {
        var involved = false;
        if (t.creator && t.creator.wpsUserId === state.me.wpsUserId) involved = true;
        (t.nodes || []).forEach(function (n) { if (n.assignee && n.assignee.wpsUserId === state.me.wpsUserId) involved = true; });
        if (!involved) return false;
      }
      if (kw) {
        var hay = (t.title + ' ' + (t.description || '') + ' ' + (t.nodes || []).map(function (n) { return n.name + ' ' + (n.assignee ? n.assignee.name : ''); }).join(' ')).toLowerCase();
        if (hay.indexOf(kw) === -1) return false;
      }
      if (displayFrom) {
        var fromTs = Date.parse(displayFrom + 'T00:00:00');
        if (!Number.isNaN(fromTs) && t.createdAt < fromTs) return false;
      }
      if (displayTo) {
        var toTs = Date.parse(displayTo + 'T23:59:59');
        if (!Number.isNaN(toTs) && t.createdAt > toTs) return false;
      }
      return true;
    });

    var cards = '';
    filtered.forEach(function (t) {
      var cur = t.nodes[t.currentIndex];
      var currentInfo = t.status === 'running' && cur
        ? '当前节点 <b>' + esc(cur.name) + '</b> · 负责人 ' + esc(cur.assignee.name)
        : (t.status === 'completed' ? '全部 ' + t.nodes.length + ' 个节点已通过' : '流程已驳回终止');
      cards +=
        '<a class="task-card" href="#/task/' + encodeURIComponent(t.id) + '">' +
          '<div class="tc-top"><h3>' + esc(t.title) + '</h3>' + statusBadge(t.status) + '</div>' +
          (t.description ? '<p class="tc-desc">' + esc(t.description) + '</p>' : '') +
          miniStepper(t) +
          '<div class="tc-meta"><span class="tc-current">' + currentInfo + '</span><span class="tc-time">' + fmtTime(t.updatedAt) + '</span></div>' +
        '</a>';
    });

    var tabs = [
      { key: 'all', label: '全部', count: tasks.length },
      { key: 'running', label: '进行中', count: counts.running },
      { key: 'completed', label: '已完成', count: counts.completed },
      { key: 'rejected', label: '已驳回', count: counts.rejected },
    ].map(function (tb) {
      return '<button class="tab' + (state.filterStatus === tb.key ? ' active' : '') + '" data-act="set-filter-status" data-val="' + tb.key + '">' + esc(tb.label) + ' (' + tb.count + ')</button>';
    }).join('');

    return (
      topbar() +
      '<main class="page">' +
        '<div class="page-head">' +
          '<div><h2>流程任务</h2><p>创建多节点任务并指派 WPS 负责人，节点通过后自动流转并发送 WPS IM 通知</p></div>' +
          '<div class="page-head-btns">' +
            '<button class="btn ghost" data-act="open-tpl-page">模板管理</button>' +
            '<button class="btn primary" data-act="open-create">' + ICON_PLUS + ' 新建任务</button>' +
          '</div>' +
        '</div>' +
        '<div class="filter-bar">' +
          '<input class="input search" placeholder="搜索标题 / 节点 / 负责人…" value="' + esc(state.filterSearch) + '" oninput="TF.setSearch(this.value)">' +
          '<select class="input scope-select" onchange="TF.setScope(this.value)">' +
            '<option value="all"' + (state.filterScope === 'all' ? ' selected' : '') + '>全部任务</option>' +
            '<option value="mine"' + (state.filterScope === 'mine' ? ' selected' : '') + '>我参与的</option>' +
          '</select>' +
          '<input class="input date-from" type="date" title="起始日期" value="' + esc(displayFrom) + '" onchange="TF.setFrom(this.value)">' +
          '<span class="date-sep">~</span>' +
          '<input class="input date-to" type="date" title="结束日期" value="' + esc(displayTo) + '" onchange="TF.setTo(this.value)">' +
          '<div class="tabs">' + tabs + '</div>' +
        '</div>' +
        '<div class="stats">' +
          '<div class="stat"><div class="stat-ico blue">' + ICON_INBOX + '</div><div><div class="stat-num">' + counts.running + '</div><div class="stat-label">进行中</div></div></div>' +
          '<div class="stat"><div class="stat-ico green">✓</div><div><div class="stat-num">' + counts.completed + '</div><div class="stat-label">已完成</div></div></div>' +
          '<div class="stat"><div class="stat-ico red">✕</div><div><div class="stat-num">' + counts.rejected + '</div><div><div class="stat-label">已驳回</div></div></div></div>' +
        '</div>' +
        (state.viewError ? '<div class="modal-err" style="margin-bottom:14px">' + esc(state.viewError) + '</div>' : '') +
        (!state.tasksLoaded
          ? '<div class="loading-block"><span class="spinner"></span>正在加载任务…</div>'
          : (filtered.length
            ? '<div class="task-grid">' + cards + '</div>'
            : '<div class="empty"><div class="empty-ico">' + ICON_INBOX + '</div><div><b>' + (tasks.length ? '没有匹配的任务' : '暂无流程任务') + '</b><br>' + (tasks.length ? '试试调整搜索关键词或筛选条件' : '点击右上角「新建任务」，配置节点与 WPS 负责人创建第一个流程') + '</div></div>')) +
      '</main>'
    );
  }

  // ---------- 渲染：模板管理独立页 ----------

  function loadTemplatesPage() {
    state.templatesLoaded = true;
    api('/api/templates').then(function (res) {
      state.templates = res.items || [];
      state.templatesHint = res.hint || '';
      if (route() === '/templates') render();
    }).catch(function (e) {
      state.templates = [];
      state.templatesHint = (e && e.message) || '模板加载失败';
      if (route() === '/templates') render();
    });
  }

  function renderTemplatesPage() {
    var me = state.me;
    var rows = state.templates.map(function (t) {
      var isMine = me && t.creator && t.creator.wpsUserId === me.wpsUserId;
      var canEdit = isMine || (me && me.isAdmin);
      var scopeBadge = t.scope === 'global'
        ? '<span class="tpl-scope g">全局共享</span>'
        : '<span class="tpl-scope p">私有</span>';
      return (
        '<div class="tpl-row">' +
          '<div class="tpl-info">' +
            '<b>' + esc(t.name) + '</b> ' + scopeBadge +
            (t.description ? '<div class="tpl-desc">' + esc(t.description) + '</div>' : '') +
            '<div class="tpl-nodes">' + t.nodes.map(function (n) { return esc(n.name) + ' → ' + esc(n.assignee.name); }).join(' · ') + '</div>' +
            '<div class="tpl-desc">创建人：' + esc(t.creator.wpsName || t.creator.username) + '</div>' +
          '</div>' +
          '<div class="tpl-ops">' +
            (canEdit ? '<button class="btn soft sm" data-act="edit-template" data-id="' + esc(t.id) + '">编辑</button>' : '') +
            (canEdit ? '<button class="btn soft sm danger" data-act="delete-template" data-id="' + esc(t.id) + '">删除</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      topbar() +
      '<main class="page">' +
        '<div class="page-head">' +
          '<div><h2>模板管理</h2><p>维护可复用的流程模板：全局共享模板仅管理员可建，私有模板仅自己可用</p></div>' +
          '<div class="page-head-btns">' +
            '<a class="btn ghost" href="#/tasks">' + ICON_BACK + ' 返回任务列表</a>' +
            '<button class="btn primary" data-act="new-template">' + ICON_PLUS + ' 新建模板</button>' +
          '</div>' +
        '</div>' +
        (state.templatesHint ? '<div class="hint" style="margin-bottom:14px">' + esc(state.templatesHint) + '</div>' : '') +
        '<div class="tpl-list">' +
          (rows || '<div class="empty"><div class="empty-ico">' + ICON_INBOX + '</div><div><b>暂无模板</b><br>点右上角「新建模板」创建一个可复用的流程模板</div></div>') +
        '</div>' +
      '</main>'
    );
  }

  // ---------- 渲染：任务详情 ----------

  function renderDetail(taskId) {
    var task = state.detail;
    if (!task) {
      if (state.detailError) {
        return topbar() +
          '<main class="page">' +
            '<a class="back-link" href="#/tasks">' + ICON_BACK + ' 返回任务列表</a>' +
            '<div class="empty"><div><b>无法加载任务</b><br>' + esc(state.detailError || '任务不存在') + '</div></div>' +
          '</main>';
      }
      return topbar() + '<main class="page"><div class="loading-block"><span class="spinner"></span>正在加载任务详情…</div></main>';
    }
    var me = state.me;
    var isCreator = String(task.creator.wpsUserId) === String(me.wpsUserId);
    var completedCount = task.nodes.filter(function (n) { return n.status === 'done'; }).length;

    var flowHtml = '';
    task.nodes.forEach(function (n, i) {
      var isLast = i === task.nodes.length - 1;
      var isCurrent = task.status === 'running' && i === task.currentIndex;
      var canAct = isCurrent && String(n.assignee.wpsUserId) === String(me.wpsUserId);
      var detailHtml = '';
      if (n.status === 'done') {
        detailHtml += '<div class="node-info">处理人：' + esc(n.completedBy || n.assignee.name) + ' · ' + fmtTime(n.completedAt) + '</div>';
        if (n.comment) detailHtml += '<div class="node-quote"><b>处理意见：</b>' + esc(n.comment) + '</div>';
      } else if (n.status === 'rejected') {
        detailHtml += '<div class="node-info">驳回人：' + esc(n.completedBy || n.assignee.name) + ' · ' + fmtTime(n.completedAt) + '</div>';
        detailHtml += '<div class="node-quote bad"><b>驳回意见：</b>' + esc(n.comment || '（未填写）') + '</div>';
      } else if (n.status === 'pending' && n.returnReason) {
        detailHtml += '<div class="node-quote warn"><b>退回意见（' + esc(n.returnedBy || '') + '）：</b>' + esc(n.returnReason) + '</div>';
      }
      if (canAct) {
        var nextNode = task.nodes[i + 1];
        var tip;
        if (i === 0) {
          tip = nextNode ? '通过后流转到「' + esc(nextNode.name) + '」；驳回将直接终止任务（首节点）。' : '通过后任务完成；驳回将直接终止任务。';
        } else {
          tip = (nextNode ? '通过后流转到「' + esc(nextNode.name) + '」' : '通过后任务完成') + '；驳回将退回上一节点「' + esc(task.nodes[i - 1].name) + '」。';
        }
        detailHtml +=
          '<div class="action-box">' +
            '<textarea class="input" id="action-comment" placeholder="填写处理意见（选填；驳回时建议说明原因）" oninput="TF.setActionComment(this.value)">' + esc(state.actionComment) + '</textarea>' +
            '<div class="action-row">' +
              '<div class="action-tip">' + tip + '</div>' +
              '<div class="action-btns">' +
                '<button class="btn ghost sm" data-act="open-transfer"' + (state.actionBusy ? ' disabled' : '') + '>转交</button>' +
                '<button class="btn danger sm" data-act="' + (i === 0 ? 'reject-final' : 'reject') + '"' + (state.actionBusy ? ' disabled' : '') + '>' + (i === 0 ? '驳回（终止）' : '驳回退回') + '</button>' +
                '<button class="btn primary sm" data-act="approve"' + (state.actionBusy ? ' disabled' : '') + '>' + (nextNode ? '通过并流转' : '通过并完成') + '</button>' +
              '</div>' +
            '</div>' +
          '</div>';
      } else if (isCurrent) {
        detailHtml += '<div class="wait-hint"><span class="spinner"></span>等待 ' + esc(n.assignee.name) + ' 处理中…</div>';
      }
      flowHtml +=
        '<div class="node-item">' +
          '<div class="node-rail">' +
            '<div class="node-dot ' + esc(n.status) + '">' + (n.status === 'done' ? '✓' : (n.status === 'rejected' ? '✕' : (i + 1))) + '</div>' +
            (isLast ? '' : '<div class="node-line ' + (n.status === 'done' ? 'on' : '') + '"></div>') +
          '</div>' +
          '<div class="node-body">' +
            '<div class="node-head">' +
              '<h4>' + esc(n.name) + '</h4>' +
              '<span class="node-state-tag ' + esc(n.status) + '">' + esc(NODE_TAG[n.status] || n.status) + '</span>' +
              '<span class="node-assignee"><span class="avatar sm">' + esc((n.assignee.name || '?').slice(0, 1)) + '</span>' + esc(n.assignee.name) + '</span>' +
            '</div>' +
            detailHtml +
          '</div>' +
        '</div>';
    });

    var notifHtml = '';
    var notifs = (task.notifications || []).slice().reverse();
    if (notifs.length) {
      notifHtml = '<div class="notif-list">' + notifs.map(function (n) {
        return (
          '<div class="notif">' +
            '<div class="notif-main">' +
              '<div class="notif-title">' +
                '<span>' + esc(EVENT_LABEL[n.event] || n.event) + ' → ' + esc(n.to.name) + '</span>' +
                '<span class="badge ' + esc(n.status) + '">' + (n.status === 'sent' ? '已发送' : '发送失败') + '</span>' +
              '</div>' +
              '<div class="notif-sub">' + fmtTime(n.at) + (n.messageId ? ' · 消息ID ' + esc(n.messageId) : '') + '</div>' +
              (n.error ? '<div class="notif-err">' + esc(n.error) + '</div>' : '') +
              '<div class="notif-text">' + esc(n.text) + '</div>' +
            '</div>' +
            (n.status !== 'sent' ? '<button class="btn soft sm" data-act="resend" data-nid="' + esc(n.id) + '">重发</button>' : '') +
          '</div>'
        );
      }).join('') + '</div>';
    } else {
      notifHtml = '<div class="hint">暂无通知记录</div>';
    }

    var tlHtml = (task.timeline || []).slice().reverse().map(function (t) {
      var text;
      if (t.type === 'create') text = '<b>' + esc(t.actor) + '</b> 创建了任务';
      else if (t.type === 'approve') text = '<b>' + esc(t.actor) + '</b> 通过了节点「' + esc(t.nodeName) + '」';
      else if (t.type === 'reject') text = '<b>' + esc(t.actor) + '</b> 驳回了节点「' + esc(t.nodeName) + '」' + (t.targetNodeName ? '，退回至「' + esc(t.targetNodeName) + '」' : '，任务终止');
      else text = esc(t.type);
      return (
        '<div class="tl-item">' +
          '<span class="tl-dot ' + esc(t.type) + '"></span>' +
          '<div><div>' + text + '</div>' + (t.comment && t.type !== 'create' ? '<div class="tl-comment">意见：' + esc(t.comment) + '</div>' : '') + '</div>' +
          '<span class="tl-time">' + fmtTime(t.at) + '</span>' +
        '</div>'
      );
    }).join('');

    var banner = '';
    if (task.status === 'completed') banner = '<div class="banner completed">✓ 任务已全部完成（' + completedCount + '/' + task.nodes.length + ' 个节点已通过）</div>';
    if (task.status === 'rejected') banner = '<div class="banner rejected">✕ 任务已在首节点「' + esc(task.nodes[0].name) + '」被驳回终止</div>';

    return (
      topbar() +
      '<main class="page">' +
        '<a class="back-link" href="#/tasks">' + ICON_BACK + ' 返回任务列表</a>' +
        '<div class="detail-head"><h2>' + esc(task.title) + '</h2>' + statusBadge(task.status) + '</div>' +
        '<div class="detail-meta">' +
          '<span>任务编号：' + esc(task.id) + '</span>' +
          '<span>发起人：' + esc(task.creator.wpsName) + (isCreator ? '（我）' : '') + '</span>' +
          '<span>创建时间：' + fmtTime(task.createdAt) + '</span>' +
          '<span>当前节点：' + (task.status === 'running' ? esc(task.nodes[task.currentIndex].name) : '—') + '</span>' +
          deadlineHtml(task) +
        '</div>' +
        (task.description ? '<div class="detail-desc">' + esc(task.description) + '</div>' : '') +
        banner +
        '<section class="panel"><div class="panel-title">流程进度 <small>共 ' + task.nodes.length + ' 个节点</small></div><div class="flow">' + flowHtml + '</div></section>' +
        '<section class="panel"><div class="panel-title">WPS 通知记录 <small>共 ' + notifs.length + ' 条</small></div>' + notifHtml + '</section>' +
        '<section class="panel"><div class="panel-title">流转记录</div><div class="tl-list">' + tlHtml + '</div></section>' +
      '</main>'
    );
  }

  // ---------- 渲染：弹窗 ----------

  function renderCreateModal() {
    var d = state.draft;
    if (!d) return '';
    var me = state.me;
    var nodesHtml = '';
    d.nodes.forEach(function (n, i) {
      var assigneeHtml;
      if (n.assignee) {
        assigneeHtml =
          '<div class="assignee-chip">' +
            '<span class="avatar sm">' + esc((n.assignee.name || '?').slice(0, 1)) + '</span>' +
            '<span><b>' + esc(n.assignee.name) + '</b>' + (n.assignee.title ? '<em>' + esc(n.assignee.title) + '</em>' : '') + '</span>' +
            '<button class="link-btn" data-act="clear-assignee" data-i="' + i + '">更换</button>' +
          '</div>';
      } else {
        var quick = '<span class="pick-label">快速指派</span>' +
          '<button class="member-chip" data-act="assign-self" data-i="' + i + '">我（' + esc(me.wpsName || me.username) + '）</button>';
        state.members.forEach(function (m) {
          quick += '<button class="member-chip" data-act="assign-member" data-i="' + i + '" data-uid="' + esc(m.wpsUserId) + '" data-name="' + esc(m.name) + '">' + esc(m.name) + '</button>';
        });
        var resultsHtml = '';
        if (n.loading) resultsHtml = '<div class="hint">正在查找同事…</div>';
        else if (n.lookupError) resultsHtml = '<div class="hint err">' + esc(n.lookupError) + '</div>';
        else if (Array.isArray(n.results)) {
          if (!n.results.length) resultsHtml = '<div class="hint">未找到匹配的同事，请核对邮箱 / 手机号是否正确</div>';
          else {
            resultsHtml = '<div class="lookup-results">' + n.results.map(function (u) {
              return '<button class="member-chip" data-act="pick-result" data-i="' + i + '" data-uid="' + esc(u.wpsUserId) + '" data-name="' + esc(u.name) + '" data-title="' + esc(u.title || '') + '"><b>' + esc(u.name) + '</b>' + (u.title ? '<em>' + esc(u.title) + '</em>' : '') + '</button>';
            }).join('') + '</div>';
          }
        }
        assigneeHtml =
          '<div class="pick-quick">' + quick + '</div>' +
          '<div class="lookup-row">' +
            '<input class="input" id="lookup-' + i + '" placeholder="或输入同事的 WPS 邮箱 / 手机号" value="' + esc(n.query || '') + '" oninput="TF.draftQuery(' + i + ', this.value)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();TF.lookup(' + i + ');}">' +
            '<button class="btn soft sm" type="button" data-act="lookup" data-i="' + i + '">查找</button>' +
          '</div>' +
          resultsHtml;
      }
      nodesHtml +=
        '<div class="node-edit">' +
          '<div class="ne-head">' +
            '<span class="ne-idx">' + (i + 1) + '</span>' +
            '<input class="input" placeholder="节点名称，如：需求审核 / 主管审批" value="' + esc(n.name) + '" oninput="TF.draftNodeName(' + i + ', this.value)">' +
            (d.nodes.length > 1 ? '<button class="icon-btn danger" type="button" title="删除节点" data-act="remove-node" data-i="' + i + '">' + ICON_CLOSE + '</button>' : '') +
          '</div>' +
          '<div class="ne-assignee">' + assigneeHtml + '</div>' +
        '</div>';
    });
    return (
      '<div class="modal-mask" data-act="mask-close">' +
        '<div class="modal">' +
          '<div class="modal-head"><h3>' + (state.tmplEditor ? (state.tmplEditor.mode === 'edit' ? '编辑模板' : '新建模板') : '新建流程任务') + '</h3><button class="icon-btn" type="button" data-act="close-modal" title="关闭">' + ICON_CLOSE + '</button></div>' +
          '<div class="modal-body">' +
            (state.tmplEditor ? '' :
            '<div class="field"><label>从模板套用（选填）</label>' +
              '<div class="tpl-picker-row">' +
                '<select class="input" id="tpl-select" onchange="TF.pickTemplate(this.value)">' +
                  '<option value="">— 不使用模板 / 自定义新建 —</option>' +
                  state.templates.map(function (t) {
                    return '<option value="' + esc(t.id) + '">' + esc(t.name) + (t.scope === 'global' ? '（全局）' : '（我的）') + '</option>';
                  }).join('') +
                '</select>' +
                '<button class="btn soft sm" type="button" data-act="open-tpl-page">模板管理</button>' +
              '</div>' +
              (state.templatesHint ? '<div class="hint">' + esc(state.templatesHint) + '</div>' : '') +
            '</div>') +
            '<div class="field"><label>' + (state.tmplEditor ? '模板名称' : '任务标题') + '</label><input class="input" id="draft-title" placeholder="' + (state.tmplEditor ? '例如：常规采购审批流程' : '例如：XX 项目方案评审') + '" value="' + esc(d.title) + '" oninput="TF.draftTitle(this.value)"></div>' +
            '<div class="field"><label>' + (state.tmplEditor ? '模板说明（选填）' : '任务说明（选填）') + '</label><textarea class="input" id="draft-desc" placeholder="' + (state.tmplEditor ? '模板的适用场景说明' : '补充任务背景、需要处理的事项等') + '" oninput="TF.draftDesc(this.value)">' + esc(d.description) + '</textarea></div>' +
            (state.tmplEditor ?
            '<div class="field"><label>模板可见范围</label>' +
              '<div class="scope-radio">' +
                '<label class="scope-opt"><input type="radio" name="tpl-scope" value="private"' + ((state.tmplEditor.scope || 'private') === 'private' ? ' checked' : '') + ' onchange="TF.setTplScope(\'private\')"> <span><b>私有模板</b><i>仅自己可用</i></span></label>' +
                (state.me && state.me.isAdmin
                  ? '<label class="scope-opt"><input type="radio" name="tpl-scope" value="global"' + (state.tmplEditor.scope === 'global' ? ' checked' : '') + ' onchange="TF.setTplScope(\'global\')"> <span><b>全局共享</b><i>所有用户都可套用</i></span></label>'
                  : '') +
              '</div>' +
            '</div>' :
            '<div class="field"><label>截止日期（选填）</label>' +
              '<div class="deadline-row">' +
                '<input class="input" type="datetime-local" id="draft-deadline" value="' + esc(d.deadline || '') + '" oninput="TF.draftDeadline(this.value)">' +
                '<select class="input" id="draft-remind" title="提前多久提醒当前处理人" onchange="TF.draftRemind(this.value)">' +
                  '<option value="0"' + (String(d.remindBefore || '0') === '0' ? ' selected' : '') + '>不提前提醒</option>' +
                  '<option value="60"' + (String(d.remindBefore || '') === '60' ? ' selected' : '') + '>提前 1 小时</option>' +
                  '<option value="180"' + (String(d.remindBefore || '') === '180' ? ' selected' : '') + '>提前 3 小时</option>' +
                  '<option value="360"' + (String(d.remindBefore || '') === '360' ? ' selected' : '') + '>提前 6 小时</option>' +
                  '<option value="720"' + (String(d.remindBefore || '') === '720' ? ' selected' : '') + '>提前 12 小时</option>' +
                  '<option value="1440"' + (String(d.remindBefore || '') === '1440' ? ' selected' : '') + '>提前 1 天</option>' +
                  '<option value="4320"' + (String(d.remindBefore || '') === '4320' ? ' selected' : '') + '>提前 3 天</option>' +
                '</select>' +
              '</div>' +
              '<div class="hint">截止前 N 分钟给当前节点处理人发一次提醒；逾期后每天再提醒一次</div>' +
            '</div>') +
            '<div class="field"><label>流程节点（按顺序流转，每个节点指派一名 WPS 负责人）</label>' +
              '<div class="nodes-editor">' + nodesHtml + '</div>' +
              '<button class="add-node-btn" type="button" data-act="add-node">＋ 添加节点</button>' +
            '</div>' +
            (d.error ? '<div class="modal-err">' + esc(d.error) + '</div>' : '') +
          '</div>' +
          '<div class="modal-foot">' +
            '<button class="btn ghost" type="button" data-act="close-modal">取消</button>' +
            (state.tmplEditor
              ? '<button class="btn primary" type="button" data-act="save-as-template"' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? '保存中…' : '保存模板') + '</button>'
              : '<button class="btn soft" type="button" data-act="save-as-template"' + (d.busy ? ' disabled' : '') + '>存为模板</button>' +
                '<button class="btn primary" type="button" data-act="create-submit"' + (d.busy ? ' disabled' : '') + '>' + (d.busy ? '创建中…' : '创建任务并通知负责人') + '</button>') +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderSettingsModal() {
    var me = state.me;
    return (
      '<div class="modal-mask" data-act="mask-close">' +
        '<div class="modal narrow">' +
          '<div class="modal-head"><h3>账号设置</h3><button class="icon-btn" type="button" data-act="close-modal" title="关闭">' + ICON_CLOSE + '</button></div>' +
          '<div class="modal-body">' +
            '<div class="settings-info">' +
              '<div class="settings-row"><span>用户名</span><span>' + esc(me.username) + '</span></div>' +
              '<div class="settings-row"><span>绑定的 WPS 姓名</span><span>' + esc(me.wpsName || '未绑定') + '</span></div>' +
              '<div class="settings-row"><span>WPS User ID</span><span>' + esc(me.wpsUserId || '—') + '</span></div>' +
              '<div class="settings-row"><span>WPS 凭证状态</span><span>' + (me.hasWpsKey ? '已绑定' : '未绑定') + '</span></div>' +
            '</div>' +
            '<div class="field"><label>重新绑定 WPS 个人AI助理密钥</label>' +
              '<input class="input" type="password" id="settings-key" placeholder="apik:...（留空则不修改）" value="' + esc(state.settingsKey) + '" oninput="TF.settingsKey(this.value)">' +
              '<div class="hint">用于身份验证、人员查询和发送 WPS IM 通知；凭证加密存储，仅服务端使用。</div>' +
            '</div>' +
            (state.settingsError ? '<div class="modal-err">' + esc(state.settingsError) + '</div>' : '') +
          '</div>' +
          '<div class="modal-foot">' +
            '<button class="btn ghost" type="button" data-act="close-modal">关闭</button>' +
            '<button class="btn primary" type="button" data-act="save-key"' + (state.settingsBusy ? ' disabled' : '') + '>' + (state.settingsBusy ? '校验中…' : '更新绑定') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderTplManagerModal() {
    var rows = state.templates.map(function (t) {
      var isMine = state.me && t.creator && t.creator.wpsUserId === state.me.wpsUserId;
      var canEdit = isMine || (state.me && state.me.isAdmin);
      return (
        '<div class="tpl-row">' +
          '<div class="tpl-info">' +
            '<b>' + esc(t.name) + '</b>' +
            '<span class="tpl-scope ' + (t.scope === 'global' ? 'g' : 'p') + '">' + (t.scope === 'global' ? '全局共享' : '私有') + '</span>' +
            (t.description ? '<div class="tpl-desc">' + esc(t.description) + '</div>' : '') +
            '<div class="tpl-nodes">' + t.nodes.map(function (n) { return esc(n.name) + ' → ' + esc(n.assignee.name); }).join(' · ') + '</div>' +
          '</div>' +
          '<div class="tpl-ops">' +
            (canEdit ? '<button class="btn soft sm" data-act="edit-template" data-id="' + esc(t.id) + '">编辑</button>' : '') +
            (canEdit ? '<button class="btn soft sm danger" data-act="delete-template" data-id="' + esc(t.id) + '">删除</button>' : '') +
          '</div>' +
        '</div>'
      );
    }).join('');
    return (
      '<div class="modal-mask" data-act="mask-close">' +
        '<div class="modal">' +
          '<div class="modal-head"><h3>模板管理</h3><button class="icon-btn" type="button" data-act="close-modal" title="关闭">' + ICON_CLOSE + '</button></div>' +
          '<div class="modal-body">' +
            (state.templatesHint ? '<div class="hint">' + esc(state.templatesHint) + '</div>' : '') +
            (rows ? rows : '<div class="empty"><b>暂无模板</b><br>在「新建任务」里配好节点后点「存为模板」即可</div>') +
          '</div>' +
          '<div class="modal-foot">' +
            '<button class="btn ghost" type="button" data-act="close-modal">关闭</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderTransferModal() {
    var d = state.detail;
    if (!d) return '';
    var me = state.me;
    var cur = d.nodes[d.currentIndex];
    var pickHtml = '';
    if (state.transferTarget) {
      pickHtml =
        '<div class="assignee-chip">' +
          '<span class="avatar sm">' + esc((state.transferTarget.name || '?').slice(0, 1)) + '</span>' +
          '<span><b>' + esc(state.transferTarget.name) + '</b></span>' +
          '<button class="link-btn" data-act="clear-transfer">更换</button>' +
        '</div>';
    } else {
      var quick = '<span class="pick-label">快速选择</span>';
      state.members.forEach(function (m) {
        if (String(m.wpsUserId) === String(me.wpsUserId)) return;
        quick += '<button class="member-chip" data-act="pick-transfer" data-uid="' + esc(m.wpsUserId) + '" data-name="' + esc(m.name) + '">' + esc(m.name) + '</button>';
      });
      pickHtml = '<div class="pick-quick">' + quick + '</div>';
    }
    return (
      '<div class="modal-mask" data-act="mask-close">' +
        '<div class="modal narrow">' +
          '<div class="modal-head"><h3>转交节点「' + esc(cur.name) + '」</h3><button class="icon-btn" type="button" data-act="close-modal" title="关闭">' + ICON_CLOSE + '</button></div>' +
          '<div class="modal-body">' +
            '<div class="hint">当前负责人：' + esc(cur.assignee.name) + '。转交后由接收人接替处理该节点，流程不前进不后退。</div>' +
            '<div class="field"><label>接收人</label>' + pickHtml + '</div>' +
            '<div class="field"><label>转交说明（选填）</label><textarea class="input" id="transfer-comment" placeholder="例如：我外出，交由 XXX 代为处理" oninput="TF.transferComment(this.value)">' + esc(state.transferComment) + '</textarea></div>' +
            (state.transferError ? '<div class="modal-err">' + esc(state.transferError) + '</div>' : '') +
          '</div>' +
          '<div class="modal-foot">' +
            '<button class="btn ghost" type="button" data-act="close-modal">取消</button>' +
            '<button class="btn primary" type="button" data-act="transfer-submit"' + (state.transferBusy ? ' disabled' : '') + '>' + (state.transferBusy ? '转交中…' : '确认转交并通知接收人') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderAdminModal() {
    var rows = state.adminUsers.map(function (u) {
      var canToggle = !(u.isAdmin && String(u.username).toLowerCase() === 'zd');
      return (
        '<div class="tpl-row">' +
          '<div class="tpl-info">' +
            '<b>' + esc(u.wpsName || u.username) + '</b>' +
            ' <span class="tpl-scope ' + (u.isAdmin ? 'g' : 'p') + '">' + (u.isAdmin ? '管理员' : '普通') + '</span>' +
            '<div class="tpl-desc">用户名：' + esc(u.username) + (u.wpsUserId ? ' · WPS ' + esc(u.wpsUserId) : '') + '</div>' +
          '</div>' +
          '<div class="tpl-ops">' +
            (canToggle
              ? '<button class="btn soft sm" data-act="toggle-admin" data-username="' + esc(u.username) + '" data-val="' + (u.isAdmin ? '0' : '1') + '">' + (u.isAdmin ? '取消管理员' : '设为管理员') + '</button>'
              : '<span class="hint">初始超管</span>') +
          '</div>' +
        '</div>'
      );
    }).join('');
    return (
      '<div class="modal-mask" data-act="mask-close">' +
        '<div class="modal">' +
          '<div class="modal-head"><h3>用户与管理员</h3><button class="icon-btn" type="button" data-act="close-modal" title="关闭">' + ICON_CLOSE + '</button></div>' +
          '<div class="modal-body">' +
            (state.adminBusy ? '<div class="hint">加载中…</div>' : (rows || '<div class="hint">暂无用户</div>')) +
          '</div>' +
          '<div class="modal-foot">' +
            '<button class="btn ghost" type="button" data-act="close-modal">关闭</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderModal() {
    var root = document.getElementById('modal-root');
    if (!root) return;
    if (state.modal === 'create') root.innerHTML = renderCreateModal();
    else if (state.modal === 'settings') root.innerHTML = renderSettingsModal();
    else if (state.modal === 'tpl-manager') root.innerHTML = renderTplManagerModal();
    else if (state.modal === 'transfer') root.innerHTML = renderTransferModal();
    else if (state.modal === 'admin') root.innerHTML = renderAdminModal();
    else root.innerHTML = '';
  }

  function render() {
    var app = document.getElementById('app');
    if (!app) return;
    var r = route();
    if (!state.me) {
      if (r !== '/login') history.replaceState(null, '', '#/login');
      app.innerHTML = renderAuth();
      document.title = '登录 · 任务流转';
    } else {
      if (r === '/login' || r === '/' || r === '') {
        location.hash = '#/tasks';
        return;
      }
      var m = r.match(/^\/task\/(.+)$/);
      if (m) {
        var detailRouteId = decodeURIComponent(m[1]);
        if (state.detailId !== detailRouteId && !state.detailLoading) loadDetail(detailRouteId);
        app.innerHTML = renderDetail(detailRouteId);
        document.title = (state.detail ? state.detail.title + ' · ' : '') + '任务流转';
      } else if (r === '/templates') {
        if (!state.templatesLoaded) loadTemplatesPage();
        app.innerHTML = renderTemplatesPage();
        document.title = '模板管理 · 任务流转';
      } else {
        app.innerHTML = renderTasks();
        document.title = '流程任务 · 任务流转';
      }
    }
    renderModal();
  }

  // ---------- 数据加载 ----------

  async function loadTasks() {
    try {
      var res = await api('/api/tasks');
      var s = JSON.stringify(res.tasks || []);
      state.tasksLoaded = true;
      state.viewError = '';
      if (s !== state.tasksJson) {
        state.tasksJson = s;
        state.tasks = res.tasks || [];
        if (state.me && route() === '/tasks') render();
      } else if (route() === '/tasks') {
        render();
      }
    } catch (e) {
      if (e.status !== 401) {
        state.tasksLoaded = true;
        state.viewError = e.message || '任务加载失败';
        render();
      }
    }
  }

  async function loadDetail(id) {
    state.detailId = id;
    state.detail = null;
    state.detailJson = '';
    state.detailError = '';
    state.detailLoading = true;
    state.actionComment = '';
    render();
    await refreshDetail(id);
  }

  async function refreshDetail(id) {
    try {
      var res = await api('/api/tasks/' + encodeURIComponent(id));
      if (state.detailId !== id) return;
      var s = JSON.stringify(res.task);
      var changed = s !== state.detailJson;
      state.detailJson = s;
      state.detail = res.task;
      state.detailLoading = false;
      state.detailError = '';
      if (changed && state.me && route() === '/task/' + encodeURIComponent(id)) render();
    } catch (e) {
      if (e.status === 401) return;
      if (state.detailId !== id) return;
      state.detailLoading = false;
      state.detailError = e.message || '加载失败';
      render();
    }
  }

  // ---------- 动作处理 ----------

  async function doAuthSubmit(e) {
    e.preventDefault();
    if (state.authBusy) return;
    var username = (state.authUsername || '').trim();
    var password = state.authPassword || '';
    var key = (state.authKey || '').trim();
    if (!username) { state.authError = '请输入用户名'; render(); return; }
    if (!password) { state.authError = '请输入密码'; render(); return; }
    if (state.loginTab === 'register' && !key) { state.authError = '请填写 WPS 个人AI助理密钥'; render(); return; }
    state.authBusy = true;
    state.authError = '';
    render();
    try {
      var path = state.loginTab === 'register' ? '/api/auth/register' : '/api/auth/login';
      var body = state.loginTab === 'register' ? { username: username, password: password, wpsApiKey: key } : { username: username, password: password };
      var res = await api(path, { method: 'POST', body: body });
      state.me = res.profile;
      state.authBusy = false;
      state.authPassword = '';
      state.authKey = '';
      state.authError = '';
      state.tasks = [];
      state.tasksJson = '';
      state.tasksLoaded = false;
      toast((state.loginTab === 'register' ? '注册成功，已绑定 WPS 身份：' : '欢迎回来，') + (res.profile.wpsName || res.profile.username), 'ok');
      if (location.hash === '#/tasks') { render(); loadTasks(); }
      else { location.hash = '#/tasks'; }
    } catch (err) {
      state.authBusy = false;
      state.authError = err.message || '操作失败';
      render();
    }
  }

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
    state.me = null;
    state.detail = null;
    state.tasks = [];
    state.tasksJson = '';
    state.tasksLoaded = false;
    state.modal = null;
    state.draft = null;
    location.hash = '#/login';
    render();
  }

  function openCreate() {
    state.draft = {
      title: '',
      description: '',
      deadline: '',
      remindBefore: '0',
      error: '',
      busy: false,
      nodes: [{ name: '', assignee: null, query: '', results: null, lookupError: '', loading: false }],
    };
    state.tmplEditor = null;
    state.modal = 'create';
    renderModal();
    api('/api/members').then(function (res) {
      state.members = res.items || [];
      if (state.modal === 'create') renderModal();
    }).catch(function () { /* ignore */ });
    loadTemplates();
  }

  function loadTemplates() {
    api('/api/templates').then(function (res) {
      state.templates = res.items || [];
      state.templatesHint = res.hint || '';
      if (state.modal === 'create' || state.modal === 'tpl-manager') renderModal();
    }).catch(function (e) {
      state.templates = [];
      state.templatesHint = (e && e.message) || '模板加载失败';
      if (state.modal === 'create' || state.modal === 'tpl-manager') renderModal();
    });
  }

  function applyTemplate(tplId) {
    var tpl = state.templates.filter(function (t) { return t.id === tplId; })[0];
    if (!tpl) return;
    var d = state.draft;
    if (!d) return;
    d.title = tpl.name;
    d.description = tpl.description || '';
    d.nodes = (tpl.nodes || []).map(function (n) {
      return { name: n.name, assignee: { wpsUserId: n.assignee.wpsUserId, name: n.assignee.name, title: '' }, query: '', results: null, lookupError: '', loading: false };
    });
    d.error = '';
    renderModal();
  }

  async function lookupNode(i) {
    var d = state.draft;
    if (!d || !d.nodes[i]) return;
    var n = d.nodes[i];
    var q = (n.query || '').trim();
    if (!q) { n.lookupError = '请输入同事的 WPS 邮箱或手机号'; n.results = null; renderModal(); return; }
    n.loading = true;
    n.lookupError = '';
    n.results = null;
    renderModal();
    try {
      var isEmail = q.indexOf('@') > -1;
      var params = isEmail ? ('email=' + encodeURIComponent(q)) : ('phone=' + encodeURIComponent(q.replace(/[\s-]/g, '')));
      var res = await api('/api/wps/lookup?' + params);
      n.results = res.items || [];
    } catch (e) {
      n.lookupError = e.message || '查找失败';
      n.results = null;
    }
    n.loading = false;
    if (state.modal === 'create') renderModal();
  }

  async function submitCreate() {
    var d = state.draft;
    if (!d || d.busy) return;
    var title = (d.title || '').trim();
    if (!title) { d.error = '请填写任务标题'; renderModal(); return; }
    var nodes = [];
    for (var i = 0; i < d.nodes.length; i += 1) {
      var n = d.nodes[i];
      if (!(n.name || '').trim()) { d.error = '请填写第 ' + (i + 1) + ' 个节点的名称'; renderModal(); return; }
      if (!n.assignee || !n.assignee.wpsUserId) { d.error = '请为第 ' + (i + 1) + ' 个节点指定负责人'; renderModal(); return; }
      nodes.push({ name: n.name.trim(), assignee: { wpsUserId: n.assignee.wpsUserId, name: n.assignee.name } });
    }
    d.busy = true;
    d.error = '';
    renderModal();
    try {
      var body = { title: title, description: d.description || '', nodes: nodes };
      if (d.deadline) body.deadline = d.deadline;
      if (d.remindBefore && String(d.remindBefore) !== '0') body.remindBefore = Number(d.remindBefore);
      var res = await api('/api/tasks', { method: 'POST', body: body });
      var task = res.task;
      state.modal = null;
      state.draft = null;
      var firstNotif = (task.notifications || [])[0];
      if (firstNotif && firstNotif.status === 'sent') toast('任务已创建，已通过 WPS IM 通知首节点负责人', 'ok');
      else if (firstNotif) toast('任务已创建，但首条 IM 通知发送失败：' + firstNotif.error, 'err');
      else toast('任务已创建', 'ok');
      state.tasksLoaded = false;
      location.hash = '#/task/' + encodeURIComponent(task.id);
      await loadTasks();
      render();
    } catch (e) {
      d.busy = false;
      d.error = e.message || '创建失败';
      renderModal();
    }
  }

  async function submitTransfer() {
    var task = state.detail;
    if (!task || state.transferBusy) return;
    if (!state.transferTarget) { state.transferError = '请选择接收人'; renderModal(); return; }
    state.transferBusy = true;
    state.transferError = '';
    renderModal();
    try {
      var res = await api('/api/tasks/' + encodeURIComponent(task.id) + '/transfer', {
        method: 'POST',
        body: { toWpsUserId: state.transferTarget.wpsUserId, toName: state.transferTarget.name, comment: state.transferComment || '' },
      });
      var t = res.task;
      state.transferBusy = false;
      state.modal = null;
      state.detailJson = JSON.stringify(t);
      state.detail = t;
      toast('已转交，并通知接收人', 'ok');
      render();
      loadTasks();
    } catch (e) {
      state.transferBusy = false;
      state.transferError = e.message || '转交失败';
      renderModal();
    }
  }

  function loadAdminUsers() {
    api('/api/users').then(function (res) {
      state.adminUsers = res.items || [];
      state.adminBusy = false;
      if (state.modal === 'admin') renderModal();
    }).catch(function () {
      state.adminBusy = false;
      if (state.modal === 'admin') renderModal();
    });
  }

  async function doAction(action) {
    var task = state.detail;
    if (!task || state.actionBusy) return;
    var commentEl = document.getElementById('action-comment');
    var comment = commentEl ? commentEl.value.trim() : (state.actionComment || '').trim();
    if (action === 'reject') {
      var ok = window.confirm(task.currentIndex === 0 ? '确认驳回？首节点驳回将终止整个任务。' : '确认驳回？任务将退回上一节点重新处理。');
      if (!ok) return;
    }
    state.actionBusy = true;
    render();
    try {
      var res = await api('/api/tasks/' + encodeURIComponent(task.id) + '/action', { method: 'POST', body: { action: action, comment: comment } });
      var t = res.task;
      state.actionBusy = false;
      state.actionComment = '';
      state.detailJson = JSON.stringify(t);
      state.detail = t;
      if (t.status === 'completed') toast('已通过，任务全部完成', 'ok');
      else if (action === 'reject' && t.status === 'rejected') toast('已驳回，任务终止', 'ok');
      else if (action === 'reject') toast('已退回上一节点，并已通知负责人', 'ok');
      else {
        var last = (t.notifications || []).slice(-1)[0];
        if (last && last.event === 'flow' && last.status !== 'sent') toast('已流转，但 IM 通知发送失败：' + last.error, 'err');
        else toast('已通过，任务已流转并通知下一节点负责人', 'ok');
      }
      render();
      loadTasks();
    } catch (e) {
      state.actionBusy = false;
      toast(e.message || '操作失败', 'err');
      render();
    }
  }

  async function resendNotice(nid) {
    var task = state.detail;
    if (!task) return;
    try {
      var res = await api('/api/tasks/' + encodeURIComponent(task.id) + '/notifications/' + encodeURIComponent(nid) + '/resend', { method: 'POST', body: {} });
      var t = res.task;
      var log = (t.notifications || []).filter(function (n) { return n.id === nid; })[0];
      state.detail = t;
      state.detailJson = JSON.stringify(t);
      if (log && log.status === 'sent') toast('通知已重新发送成功', 'ok');
      else toast('重发失败：' + ((log && log.error) || '未知错误'), 'err');
      render();
    } catch (e) {
      toast(e.message || '重发失败', 'err');
    }
  }

  async function saveWpsKey() {
    if (state.settingsBusy) return;
    var key = (state.settingsKey || '').trim();
    if (!key) { state.settingsError = '请输入新的 WPS 个人AI助理密钥'; renderModal(); return; }
    state.settingsBusy = true;
    state.settingsError = '';
    renderModal();
    try {
      var res = await api('/api/me/wps-key', { method: 'POST', body: { wpsApiKey: key } });
      state.me = res.profile;
      state.settingsBusy = false;
      state.settingsKey = '';
      state.modal = null;
      toast('WPS 凭证已更新，绑定身份：' + res.profile.wpsName, 'ok');
      render();
    } catch (e) {
      state.settingsBusy = false;
      state.settingsError = e.message || '更新失败';
      renderModal();
    }
  }

  // ---------- 事件绑定 ----------

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var act = el.getAttribute('data-act');
    var i;
    if (act === 'mask-close') {
      if (e.target === el) { state.modal = null; renderModal(); }
      return;
    }
    switch (act) {
      case 'go-tasks':
        if (state.me) location.hash = '#/tasks';
        break;
      case 'auth-tab':
        state.loginTab = el.getAttribute('data-tab') || 'login';
        state.authError = '';
        render();
        break;
      case 'logout':
        logout();
        break;
      case 'open-settings':
        state.settingsKey = '';
        state.settingsError = '';
        state.modal = 'settings';
        renderModal();
        break;
      case 'open-create':
        openCreate();
        break;
      case 'close-modal':
        state.modal = null;
        renderModal();
        break;
      case 'add-node':
        state.draft.nodes.push({ name: '', assignee: null, query: '', results: null, lookupError: '', loading: false });
        renderModal();
        break;
      case 'remove-node':
        i = Number(el.getAttribute('data-i'));
        if (state.draft.nodes.length > 1) state.draft.nodes.splice(i, 1);
        renderModal();
        break;
      case 'assign-self':
        i = Number(el.getAttribute('data-i'));
        state.draft.nodes[i].assignee = { wpsUserId: state.me.wpsUserId, name: state.me.wpsName || state.me.username, title: '' };
        state.draft.nodes[i].results = null;
        state.draft.nodes[i].lookupError = '';
        renderModal();
        break;
      case 'assign-member':
        i = Number(el.getAttribute('data-i'));
        state.draft.nodes[i].assignee = { wpsUserId: el.getAttribute('data-uid'), name: el.getAttribute('data-name'), title: '' };
        state.draft.nodes[i].results = null;
        state.draft.nodes[i].lookupError = '';
        renderModal();
        break;
      case 'pick-result':
        i = Number(el.getAttribute('data-i'));
        state.draft.nodes[i].assignee = { wpsUserId: el.getAttribute('data-uid'), name: el.getAttribute('data-name'), title: el.getAttribute('data-title') || '' };
        state.draft.nodes[i].results = null;
        state.draft.nodes[i].query = '';
        state.draft.nodes[i].lookupError = '';
        renderModal();
        break;
      case 'clear-assignee':
        i = Number(el.getAttribute('data-i'));
        state.draft.nodes[i].assignee = null;
        renderModal();
        break;
      case 'lookup':
        i = Number(el.getAttribute('data-i'));
        lookupNode(i);
        break;
      case 'create-submit':
        submitCreate();
        break;
      case 'approve':
        doAction('approve');
        break;
      case 'reject':
      case 'reject-final':
        doAction('reject');
        break;
      case 'resend':
        resendNotice(el.getAttribute('data-nid'));
        break;
      case 'save-key':
        saveWpsKey();
        break;
      case 'open-tpl-manager':
      case 'open-tpl-page':
        location.hash = '#/templates';
        break;
      case 'new-template':
        state.draft = {
          title: '',
          description: '',
          deadline: '',
          error: '',
          busy: false,
          nodes: [{ name: '', assignee: null, query: '', results: null, lookupError: '', loading: false }],
        };
        state.tmplEditor = { mode: 'create', scope: 'private' };
        state.modal = 'create';
        if (!state.members.length) {
          api('/api/members').then(function (res) { state.members = res.items || []; if (state.modal === 'create') renderModal(); }).catch(function () {});
        }
        renderModal();
        break;
      case 'edit-template':
        (function () {
          var tid = el.getAttribute('data-id');
          var tpl = state.templates.filter(function (t) { return t.id === tid; })[0];
          if (!tpl) return;
          state.draft = {
            title: tpl.name,
            description: tpl.description || '',
            deadline: '',
            error: '',
            busy: false,
            nodes: tpl.nodes.map(function (n) {
              return { name: n.name, assignee: { wpsUserId: n.assignee.wpsUserId, name: n.assignee.name, title: '' }, query: '', results: null, lookupError: '', loading: false };
            }),
          };
          state.tmplEditor = { mode: 'edit', id: tid, scope: tpl.scope };
          state.modal = 'create';
          if (!state.members.length) {
            api('/api/members').then(function (res) { state.members = res.items || []; if (state.modal === 'create') renderModal(); }).catch(function () {});
          }
          renderModal();
        })();
        break;
      case 'delete-template':
        (function () {
          var tid = el.getAttribute('data-id');
          if (!window.confirm('确认删除该模板？')) return;
          api('/api/templates/' + encodeURIComponent(tid), { method: 'DELETE' }).then(function () {
            toast('模板已删除', 'ok');
            state.templatesLoaded = false;
            loadTemplatesPage();
          }).catch(function (e) { toast(e.message || '删除失败', 'err'); });
        })();
        break;
      case 'save-as-template':
        (function () {
          var d = state.draft;
          if (!d) return;
          var name = (d.title || '').trim();
          if (!name) { toast('请先填写模板名称', 'err'); return; }
          var nodes = [];
          for (var k = 0; k < d.nodes.length; k += 1) {
            var nn = d.nodes[k];
            if (!nn.name || !nn.assignee) { toast('每个节点都要有名称和负责人才能存为模板', 'err'); return; }
            nodes.push({ name: nn.name.trim(), assignee: { wpsUserId: nn.assignee.wpsUserId, name: nn.assignee.name } });
          }
          // 从单选字段读取 scope（非管理员只能 private）
          var scope = (state.tmplEditor && state.tmplEditor.scope) || 'private';
          if (!state.me || !state.me.isAdmin) scope = 'private';
          var body = { name: name, description: d.description || '', scope: scope, nodes: nodes };
          var isEdit = state.tmplEditor && state.tmplEditor.mode === 'edit';
          var req = isEdit
            ? api('/api/templates/' + encodeURIComponent(state.tmplEditor.id), { method: 'PUT', body: body })
            : api('/api/templates', { method: 'POST', body: body });
          req.then(function () {
            toast(isEdit ? '模板已更新' : '已存为' + (scope === 'global' ? '全局' : '私有') + '模板', 'ok');
            state.modal = null;
            state.tmplEditor = null;
            state.templatesLoaded = false;
            loadTemplatesPage();
            renderModal();
          }).catch(function (e) { toast(e.message || '保存失败', 'err'); });
        })();
        break;
      case 'set-filter-status':
        state.filterStatus = el.getAttribute('data-val') || 'all';
        render();
        break;
      case 'open-transfer':
        state.transferTarget = null;
        state.transferComment = '';
        state.transferError = '';
        state.modal = 'transfer';
        if (!state.members.length) {
          api('/api/members').then(function (res) { state.members = res.items || []; renderModal(); }).catch(function () { renderModal(); });
        } else {
          renderModal();
        }
        break;
      case 'pick-transfer':
        state.transferTarget = { wpsUserId: el.getAttribute('data-uid'), name: el.getAttribute('data-name') };
        state.transferError = '';
        renderModal();
        break;
      case 'clear-transfer':
        state.transferTarget = null;
        renderModal();
        break;
      case 'transfer-submit':
        submitTransfer();
        break;
      case 'open-admin':
        state.modal = 'admin';
        state.adminBusy = true;
        state.adminUsers = [];
        renderModal();
        api('/api/users').then(function (res) {
          state.adminUsers = res.items || [];
          state.adminBusy = false;
          renderModal();
        }).catch(function (e) {
          state.adminBusy = false;
          state.adminUsers = [];
          toast(e.message || '用户列表加载失败', 'err');
          renderModal();
        });
        break;
      case 'toggle-admin':
        (function () {
          var uname = el.getAttribute('data-username');
          var val = el.getAttribute('data-val') === '1';
          api('/api/users/' + encodeURIComponent(uname) + '/admin', { method: 'POST', body: { isAdmin: val } })
            .then(function () { toast(val ? '已设为管理员' : '已取消管理员', 'ok'); state.adminBusy = true; renderModal(); loadAdminUsers(); })
            .catch(function (e) { toast(e.message || '操作失败', 'err'); });
        })();
        break;
      default:
        break;
    }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'auth-form') doAuthSubmit(e);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.modal) { state.modal = null; renderModal(); }
  });

  // ---------- 暴露给模板内联事件 ----------

  window.TF = {
    authField: function (k, v) {
      if (k === 'username') state.authUsername = v;
      else if (k === 'password') state.authPassword = v;
      else if (k === 'key') state.authKey = v;
    },
    draftTitle: function (v) { if (state.draft) state.draft.title = v; },
    draftDesc: function (v) { if (state.draft) state.draft.description = v; },
    draftDeadline: function (v) { if (state.draft) state.draft.deadline = v; },
    draftRemind: function (v) { if (state.draft) state.draft.remindBefore = v; },
    draftNodeName: function (i, v) { if (state.draft && state.draft.nodes[i]) state.draft.nodes[i].name = v; },
    draftQuery: function (i, v) { if (state.draft && state.draft.nodes[i]) state.draft.nodes[i].query = v; },
    pickTemplate: function (id) { if (id) applyTemplate(id); },
    transferComment: function (v) { state.transferComment = v; },
    setTplScope: function (v) { if (state.tmplEditor) state.tmplEditor.scope = v; renderModal(); },
    setSearch: function (v) { state.filterSearch = v; render(); },
    setScope: function (v) { state.filterScope = v; render(); },
    setFrom: function (v) { state.filterFrom = v; render(); },
    setTo: function (v) { state.filterTo = v; render(); },
    lookup: lookupNode,
    setActionComment: function (v) { state.actionComment = v; },
    settingsKey: function (v) { state.settingsKey = v; },
  };

  // ---------- 启动 ----------

  window.addEventListener('hashchange', function () {
    if (!state.me) { render(); return; }
    var r = route();
    if (r.indexOf('/task/') === 0) loadDetail(decodeURIComponent(r.slice(6)));
    else if (r === '/tasks') { render(); loadTasks(); }
    else if (r === '/login' || r === '/' || r === '') location.hash = '#/tasks';
    else render();
  });

  setInterval(function () {
    if (!state.me || state.modal) return;
    var ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
    var r = route();
    if (r === '/tasks') loadTasks();
    else if (r.indexOf('/task/') === 0) {
      var id = decodeURIComponent(r.slice(6));
      if (state.detailId === id && state.detail) refreshDetail(id);
    }
  }, 10000);

  (async function boot() {
    try {
      var res = await api('/api/me');
      state.me = res.profile;
    } catch (e) {
      state.me = null;
    }
    if (state.me) {
      if (route() === '/login') history.replaceState(null, '', '#/tasks');
      render();
      if (route().indexOf('/task/') === 0) loadDetail(decodeURIComponent(route().slice(6)));
      else loadTasks();
    } else {
      render();
    }
  })();
})();
