'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 8000;
const APP_SECRET = process.env.APP_SECRET || 'taskflow-dev-secret';
const STORAGE_KEY = process.env.STORAGE_API_KEY || process.env.AGENT_API_KEY || '';
const DATA_FILE_ID = process.env.WPS_DATA_FILE_ID || 'j7PQ42g6qxMSFxB2CkCp1xFAytbf26zqJ';
const TASKS_SHEET = Number(process.env.WPS_TASKS_SHEET_ID || 2);
const USERS_SHEET = Number(process.env.WPS_USERS_SHEET_ID || 3);
const TEMPLATES_SHEET = Number(process.env.WPS_TEMPLATES_SHEET_ID || 4);
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || 'zd').trim().toLowerCase();
const PUBLIC_DIR = path.join(__dirname, 'public');
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');

const WPS_TOKEN_URL = 'https://account.wps.cn/api/authorization/agent/v1/token';
const WPS_API_BASE = 'https://openapi.wps.cn';
const SESSION_COOKIE = 'tf_session';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- WPS 客户端 ----------

const tokenCache = new Map();

function jwtExp(token) {
  try {
    const p = token.split('.')[1];
    const data = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    return Number(data.exp) || 0;
  } catch {
    return 0;
  }
}

async function wpsToken(apiKey, force) {
  const cacheKey = crypto.createHash('sha256').update(apiKey).digest('hex');
  const cached = tokenCache.get(cacheKey);
  const nowSec = Date.now() / 1000;
  if (!force && cached && nowSec < cached.exp - 120) return cached.token;

  const resp = await fetch(WPS_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grant_type: 'api_key', api_key: apiKey }),
  });
  const rj = await resp.json().catch(() => null);
  if (!rj || rj.result !== 'ok' || !rj.data || !rj.data.access_token) {
    const reason = (rj && (rj.msg || rj.result || rj.error)) || '凭证无效';
    throw new HttpError(400, 'WPS 凭证校验失败：' + reason);
  }
  const token = rj.data.access_token;
  const exp = jwtExp(token) || nowSec + 3600;
  tokenCache.set(cacheKey, { token, exp });
  return token;
}

async function wpsApi(apiKey, method, apiPath, { query, body } = {}) {
  let token = await wpsToken(apiKey, false);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const url = new URL(WPS_API_BASE + apiPath);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v === undefined || v === null) continue;
        if (Array.isArray(v)) v.forEach((item) => url.searchParams.append(k, String(item)));
        else url.searchParams.set(k, String(v));
      }
    }
    const resp = await fetch(url, {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (resp.status === 401 && attempt === 0) {
      token = await wpsToken(apiKey, true);
      continue;
    }
    const rj = await resp.json().catch(() => null);
    if (!resp.ok || !rj || (rj.code !== undefined && rj.code !== 0)) {
      const msg = (rj && (rj.msg || rj.message)) || 'HTTP ' + resp.status;
      const err = new HttpError(resp.status === 401 ? 401 : 502, 'WPS 接口错误：' + msg);
      err.wpsCode = rj && rj.code;
      throw err;
    }
    return rj;
  }
  throw new HttpError(502, 'WPS 接口调用失败');
}

async function verifyWpsKey(apiKey) {
  const r = await wpsApi(apiKey, 'GET', '/v7/users/current');
  const d = r.data || {};
  if (!d.id) throw new HttpError(400, '无法从 WPS 凭证获取用户身份');
  return {
    wpsUserId: String(d.id),
    wpsName: d.user_name || d.name || String(d.id),
    companyId: d.company_id || '',
  };
}

async function lookupWpsUsers(apiKey, { email, phone }) {
  let r;
  if (email) {
    r = await wpsApi(apiKey, 'POST', '/v7/users/by_emails', {
      body: { emails: [email], status: ['active'] },
    });
  } else {
    r = await wpsApi(apiKey, 'POST', '/v7/users/by_phones', {
      body: { phones: [phone], status: ['active'] },
    });
  }
  const items = (r.data && r.data.items) || [];
  return items.map((u) => ({
    wpsUserId: String(u.id),
    name: u.user_name || u.name || String(u.id),
    title: u.title || '',
  }));
}

// 按姓名搜索公司用户：/v7/users/search
// 服务端校验比 spec 严格，必须同时带 status/search_field/search_source 三个参数，缺一个报 400 ParamFormatError
async function searchWpsUsersByName(apiKey, keyword) {
  const r = await wpsApi(apiKey, 'GET', '/v7/users/search', {
    query: {
      keyword,
      page_size: 20,
      status: 'active',
      search_field: 'user_name',
      search_source: 'company_user',
    },
  });
  const items = (r.data && (r.data.items || r.data.users)) || [];
  return items.map((u) => ({
    wpsUserId: String(u.id),
    name: u.user_name || u.name || String(u.id),
    title: u.title || u.department_name || u.department || '',
  }));
}

async function sendWpsIm(apiKey, toUserId, text) {
  try {
    if (!apiKey) return { ok: false, error: '发送人未绑定 WPS 凭证' };
    const r = await wpsApi(apiKey, 'POST', '/v7/messages/create', {
      body: {
        type: 'text',
        receiver: { type: 'user', receiver_id: String(toUserId) },
        content: { text: { content: String(text).slice(0, 1000) } },
      },
    });
    const d = r.data || {};
    return { ok: true, messageId: d.message_id || '', chatId: d.chat_id || '' };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e).slice(0, 300) };
  }
}

// ---------- 多维表存储 ----------

function storageKey() {
  if (!STORAGE_KEY) throw new HttpError(500, '服务端未配置 WPS 存储凭证');
  return STORAGE_KEY;
}

function dbsheetPath(sheetId, suffix) {
  return `/v7/coop/dbsheet/${DATA_FILE_ID}/sheets/${sheetId}/${suffix}`;
}

async function listSheet(sheetId) {
  const rows = [];
  for (let page = 1; page <= 50; page += 1) {
    const r = await wpsApi(storageKey(), 'POST', dbsheetPath(sheetId, 'records/list_by_page'), {
      body: { page_num: page, page_size: 200 },
    });
    const recs = (r.data && r.data.records) || [];
    for (const rec of recs) {
      let fields = rec.fields;
      if (typeof fields === 'string') {
        try {
          fields = JSON.parse(fields);
        } catch {
          fields = {};
        }
      }
      let data = null;
      const raw = fields && fields['数据'];
      if (typeof raw === 'string') {
        try {
          data = JSON.parse(raw);
        } catch {
          data = null;
        }
      } else if (raw && typeof raw === 'object') {
        data = raw;
      }
      rows.push({ rowId: rec.id, fields: fields || {}, data });
    }
    if (recs.length < 200) break;
  }
  return rows;
}

// 模板表已建「名称」+「数据」列，直接复用 listSheet（从「数据」列解析 JSON）

async function createRow(sheetId, fields) {
  const r = await wpsApi(storageKey(), 'POST', dbsheetPath(sheetId, 'records/create'), {
    body: { records: [{ fields_value: JSON.stringify(fields) }] },
  });
  const rec = r.data && r.data.records && r.data.records[0];
  if (!rec || !rec.id) throw new HttpError(502, 'WPS 多维表写入失败');
  return rec.id;
}

async function updateRow(sheetId, rowId, fields) {
  await wpsApi(storageKey(), 'POST', dbsheetPath(sheetId, 'records/update'), {
    body: { records: [{ id: rowId, fields_value: JSON.stringify(fields) }] },
  });
}

async function deleteRows(sheetId, rowIds) {
  await wpsApi(storageKey(), 'POST', dbsheetPath(sheetId, 'records/batch_delete'), {
    body: { records: rowIds },
  });
}

// ---------- 加密 / 会话 / 口令 ----------

const encKey = crypto.createHash('sha256').update('taskflow-key:' + APP_SECRET).digest();

function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString('base64');
}

function decryptSecret(b64) {
  try {
    const buf = Buffer.from(b64, 'base64');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ct = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}

function safeEqualHex(a, b) {
  const ba = Buffer.from(String(a), 'hex');
  const bb = Buffer.from(String(b), 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function signSession(username) {
  const payload = Buffer.from(JSON.stringify({ u: username, exp: Date.now() + SESSION_TTL_MS })).toString('base64url');
  const sig = crypto.createHmac('sha256', APP_SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
}

function verifySession(token) {
  if (!token || token.indexOf('.') === -1) return null;
  const [payload, sig] = token.split('.');
  const expect = crypto.createHmac('sha256', APP_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.u || !data.exp || Date.now() > data.exp) return null;
    return data.u;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || '';
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

function sessionCookie(req, token) {
  const secure = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || Boolean(req.socket.encrypted);
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure ? '; Secure' : ''}`;
}

function clearCookieHeader(req) {
  return sessionCookie(req, '').replace(/Max-Age=\d+/, 'Max-Age=0');
}

function isAdminAccount(account) {
  if (!account) return false;
  if (String(account.username || '').trim().toLowerCase() === ADMIN_USERNAME) return true;
  return Boolean(account.isAdmin);
}

function publicProfile(account, wpsKey) {
  return {
    username: account.username,
    wpsUserId: account.wpsUserId || '',
    wpsName: account.wpsName || '',
    companyId: account.companyId || '',
    hasWpsKey: Boolean(wpsKey),
    isAdmin: isAdminAccount(account),
    createdAt: account.createdAt || 0,
  };
}

// ---------- 领域逻辑 ----------

const STATUS_LABEL = { running: '进行中', completed: '已完成', rejected: '已驳回' };

function newId(prefix) {
  return prefix + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

function originOf(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host);
  return (isLocal ? 'http' : 'https') + '://' + host;
}

function taskRowFields(task) {
  const cur = task.nodes[task.currentIndex];
  return {
    '名称': task.title,
    '状态': STATUS_LABEL[task.status] || task.status,
    '当前负责人': task.status === 'running' && cur ? cur.assignee.name : '',
    '数据': JSON.stringify(task),
  };
}

function templateRowFields(tpl) {
  return {
    '名称': tpl.name,
    '数据': JSON.stringify(tpl),
  };
}

async function getAccountByUsername(username) {
  const rows = await listSheet(USERS_SHEET);
  const hit = rows.find((r) => r.data && r.data.username === username);
  return hit ? { rowId: hit.rowId, account: hit.data } : null;
}

async function requireUser(req) {
  const cookies = parseCookies(req);
  const username = verifySession(cookies[SESSION_COOKIE]);
  if (!username) throw new HttpError(401, '未登录或登录已过期');
  const hit = await getAccountByUsername(username);
  if (!hit) throw new HttpError(401, '账号不存在，请重新登录');
  const apiKey = hit.account.wpsKeyEnc ? decryptSecret(hit.account.wpsKeyEnc) : null;
  return { rowId: hit.rowId, account: hit.account, apiKey };
}

const taskLocks = new Map();
async function withTaskLock(taskId, fn) {
  const prev = taskLocks.get(taskId) || Promise.resolve();
  let release;
  const mine = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => mine);
  taskLocks.set(taskId, chained);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (taskLocks.get(taskId) === chained) taskLocks.delete(taskId);
  }
}

async function findTaskRow(taskId) {
  const rows = await listSheet(TASKS_SHEET);
  const hit = rows.find((r) => r.data && r.data.id === taskId);
  if (!hit) throw new HttpError(404, '任务不存在');
  return hit;
}

function buildNotifyText(task, event, nodeName, extra, origin) {
  const link = `${origin}/#/task/${task.id}`;
  const lines = [];
  if (event === 'assigned') {
    lines.push(`【任务流转】${task.creator.wpsName} 给你指派了任务：${task.title}`);
    lines.push(`当前节点：${nodeName}`);
  } else if (event === 'flow') {
    lines.push(`【任务流转】上一节点已通过，任务「${task.title}」流转到你了`);
    lines.push(`当前节点：${nodeName}`);
  } else if (event === 'return') {
    lines.push(`【任务流转】任务「${task.title}」被退回至节点：${nodeName}`);
    if (extra) lines.push(`退回意见：${extra}`);
  } else if (event === 'rejected') {
    lines.push(`【任务流转】你的任务「${task.title}」在节点「${nodeName}」被驳回`);
    if (extra) lines.push(`驳回意见：${extra}`);
  } else if (event === 'done') {
    lines.push(`【任务流转】任务「${task.title}」已全部完成`);
  } else if (event === 'transfer') {
    lines.push(`【任务流转】${extra || '节点负责人'} 把节点「${nodeName}」转交给你处理`);
    lines.push(`任务：${task.title}`);
    if (extra) lines.push(`转交说明：${extra}`);
  } else if (event === 'deadline_reminder') {
    lines.push(`【任务流转】提醒：任务「${task.title}」已超过截止日期`);
    if (task.deadline) lines.push(`原定截止：${fmtDeadline(task.deadline)}`);
    lines.push(`当前节点：${nodeName}`);
  } else if (event === 'pre_deadline') {
    lines.push(`【任务流转】即将到期：任务「${task.title}」即将到达截止时间`);
    if (task.deadline) lines.push(`截止时间：${fmtDeadline(task.deadline)}`);
    if (task.remindBefore) {
      const mins = Number(task.remindBefore) || 0;
      const txt = mins >= 1440 ? (mins / 1440) + ' 天前' : mins >= 60 ? (mins / 60) + ' 小时前' : mins + ' 分钟前';
      lines.push(`（本提醒按「${txt}」设置发送）`);
    }
    lines.push(`当前节点：${nodeName}`);
  } else if (event === 'remind') {
    lines.push(`【任务流转】任务发起人 ${extra || task.creator.wpsName} 提醒你：请尽快处理任务「${task.title}」`);
    lines.push(`当前节点：${nodeName}`);
    if (task.deadline) lines.push(`截止时间：${fmtDeadline(task.deadline)}`);
  }
  if (task.description && event === 'assigned') lines.push(`任务说明：${task.description.slice(0, 120)}`);
  lines.push(`点击链接查看任务详情：${link}`);
  return lines.join('\n');
}

function fmtDeadline(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function notifyNext(task, event, nodeName, toUser, senderKey, extra, origin) {
  const text = buildNotifyText(task, event, nodeName, extra, origin);
  const result = await sendWpsIm(senderKey, toUser.wpsUserId, text);
  const log = {
    id: newId('N'),
    at: Date.now(),
    event,
    nodeName,
    to: { wpsUserId: toUser.wpsUserId, name: toUser.wpsName || toUser.name || '' },
    text,
    status: result.ok ? 'sent' : 'failed',
    messageId: result.messageId || '',
    error: result.ok ? '' : result.error || '发送失败',
  };
  if (!Array.isArray(task.notifications)) task.notifications = [];
  task.notifications.push(log);
  return log;
}

// ---------- HTTP 基础设施 ----------

function sendJson(res, status, data, headers) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(headers || {}),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new HttpError(413, '请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(new HttpError(400, '请求格式错误'));
      }
    });
    req.on('error', (e) => reject(e));
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
};

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  try {
    rel = decodeURIComponent(rel);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!full.startsWith(PUBLIC_DIR + path.sep) && full !== PUBLIC_DIR) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(full, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
  });
}

// ---------- 路由处理 ----------

async function handleApi(req, res, pathname) {
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, storage: Boolean(STORAGE_KEY), time: Date.now() });
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const wpsApiKey = String(body.wpsApiKey || '').trim();
    if (!/^[A-Za-z0-9_.-]{2,32}$/.test(username)) throw new HttpError(400, '用户名需为 2-32 位字母、数字、下划线或点');
    if (password.length < 6) throw new HttpError(400, '密码至少 6 位');
    if (!wpsApiKey) throw new HttpError(400, '请填写 WPS 个人AI助理密钥');
    const identity = await verifyWpsKey(wpsApiKey);
    const accounts = await listSheet(USERS_SHEET);
    if (accounts.some((r) => r.data && r.data.username === username)) throw new HttpError(409, '用户名已被占用');
    if (accounts.some((r) => r.data && r.data.wpsUserId === identity.wpsUserId)) {
      throw new HttpError(409, '该 WPS 账号已绑定其他用户名，请直接登录或更换用户名');
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const account = {
      username,
      salt,
      passwordHash: hashPassword(password, salt),
      wpsUserId: identity.wpsUserId,
      wpsName: identity.wpsName,
      companyId: identity.companyId,
      wpsKeyEnc: encryptSecret(wpsApiKey),
      createdAt: Date.now(),
    };
    await createRow(USERS_SHEET, { '用户名': username, 'WPS姓名': identity.wpsName, '数据': JSON.stringify(account) });
    return sendJson(res, 200, { profile: publicProfile(account, true) }, { 'Set-Cookie': sessionCookie(req, signSession(username)) });
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const hit = await getAccountByUsername(username);
    if (!hit) throw new HttpError(401, '用户名或密码错误');
    const expect = hashPassword(password, hit.account.salt || '');
    if (!safeEqualHex(expect, hit.account.passwordHash || '')) throw new HttpError(401, '用户名或密码错误');
    const apiKey = hit.account.wpsKeyEnc ? decryptSecret(hit.account.wpsKeyEnc) : null;
    return sendJson(res, 200, { profile: publicProfile(hit.account, Boolean(apiKey)) }, { 'Set-Cookie': sessionCookie(req, signSession(username)) });
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookieHeader(req) });
  }

  if (method === 'GET' && pathname === '/api/me') {
    const { account, apiKey } = await requireUser(req);
    return sendJson(res, 200, { profile: publicProfile(account, Boolean(apiKey)) });
  }

  if (method === 'POST' && pathname === '/api/me/wps-key') {
    const { rowId, account } = await requireUser(req);
    const body = await readJsonBody(req);
    const wpsApiKey = String(body.wpsApiKey || '').trim();
    if (!wpsApiKey) throw new HttpError(400, '请填写 WPS 个人AI助理密钥');
    const identity = await verifyWpsKey(wpsApiKey);
    const accounts = await listSheet(USERS_SHEET);
    if (accounts.some((r) => r.data && r.data.wpsUserId === identity.wpsUserId && r.data.username !== account.username)) {
      throw new HttpError(409, '该 WPS 账号已绑定其他用户名');
    }
    const updated = {
      ...account,
      wpsUserId: identity.wpsUserId,
      wpsName: identity.wpsName,
      companyId: identity.companyId,
      wpsKeyEnc: encryptSecret(wpsApiKey),
    };
    await updateRow(USERS_SHEET, rowId, { '用户名': updated.username, 'WPS姓名': identity.wpsName, '数据': JSON.stringify(updated) });
    return sendJson(res, 200, { profile: publicProfile(updated, true) });
  }

  if (method === 'GET' && pathname === '/api/wps/lookup') {
    const { apiKey } = await requireUser(req);
    if (!apiKey) throw new HttpError(400, '请先在设置中绑定 WPS 凭证');
    const url = new URL(req.url, 'http://localhost');
    const email = (url.searchParams.get('email') || '').trim();
    const phone = (url.searchParams.get('phone') || '').trim();
    const keyword = (url.searchParams.get('keyword') || '').trim();
    if (!email && !phone && !keyword) throw new HttpError(400, '请输入姓名、邮箱或手机号');
    let items;
    if (email) items = await lookupWpsUsers(apiKey, { email, phone: '' });
    else if (phone) items = await lookupWpsUsers(apiKey, { email: '', phone });
    else items = await searchWpsUsersByName(apiKey, keyword);
    return sendJson(res, 200, { items });
  }

  if (method === 'GET' && pathname === '/api/members') {
    const { account } = await requireUser(req);
    const accounts = await listSheet(USERS_SHEET);
    const items = accounts
      .filter((r) => r.data && r.data.wpsUserId)
      .map((r) => ({ wpsUserId: r.data.wpsUserId, name: r.data.wpsName || r.data.username }))
      .filter((m) => m.wpsUserId !== account.wpsUserId);
    return sendJson(res, 200, { items });
  }

  // ---------- 管理员：列出所有用户 ----------
  if (method === 'GET' && pathname === '/api/users') {
    const { account } = await requireUser(req);
    if (!isAdminAccount(account)) throw new HttpError(403, '仅管理员可查看用户列表');
    const accounts = await listSheet(USERS_SHEET);
    const items = accounts
      .filter((r) => r.data && r.data.username)
      .map((r) => ({
        username: r.data.username,
        wpsUserId: r.data.wpsUserId || '',
        wpsName: r.data.wpsName || '',
        isAdmin: isAdminAccount(r.data),
        createdAt: r.data.createdAt || 0,
      }))
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    return sendJson(res, 200, { items });
  }

  // ---------- 管理员：设置/取消某用户的管理员权限 ----------
  const adminMatch = pathname.match(/^\/api\/users\/([^/]+)\/admin$/);
  if (method === 'POST' && adminMatch) {
    const { account } = await requireUser(req);
    if (!isAdminAccount(account)) throw new HttpError(403, '仅管理员可分配管理员权限');
    const targetUsername = decodeURIComponent(adminMatch[1]);
    const body = await readJsonBody(req);
    const makeAdmin = Boolean(body.isAdmin);
    if (targetUsername === ADMIN_USERNAME) throw new HttpError(400, '初始超管不可被修改');
    const hit = await getAccountByUsername(targetUsername);
    if (!hit) throw new HttpError(404, '目标用户不存在');
    if (targetUsername === account.username && !makeAdmin) throw new HttpError(400, '不能取消自己的管理员权限');
    const updated = { ...hit.account, isAdmin: makeAdmin };
    await updateRow(USERS_SHEET, hit.rowId, { '用户名': updated.username, 'WPS姓名': updated.wpsName || '', '数据': JSON.stringify(updated) });
    return sendJson(res, 200, { ok: true, username: targetUsername, isAdmin: makeAdmin });
  }

  // ---------- 模板：列表（本人私有 + 所有全局） ----------
  if (method === 'GET' && pathname === '/api/templates') {
    const { account } = await requireUser(req);
    let rows = [];
    try {
      rows = await listSheet(TEMPLATES_SHEET);
    } catch (e) {
      if (e && e.status === 400) return sendJson(res, 200, { items: [], hint: '模板表（第4个工作表）尚未创建，请先在 WPS 多维表中新增一个工作表' });
      throw e;
    }
    const items = rows
      .map((r) => r.data)
      .filter((t) => t && t.id && Array.isArray(t.nodes))
      .filter((t) => t.scope === 'global' || (t.creator && t.creator.wpsUserId === account.wpsUserId))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return sendJson(res, 200, { items });
  }

  // ---------- 模板：新建 ----------
  if (method === 'POST' && pathname === '/api/templates') {
    const { account } = await requireUser(req);
    const body = await readJsonBody(req);
    const name = String(body.name || '').trim();
    const scope = body.scope === 'global' ? 'global' : 'private';
    const description = String(body.description || '').trim().slice(0, 500);
    const rawNodes = Array.isArray(body.nodes) ? body.nodes : [];
    if (!name || name.length > 50) throw new HttpError(400, '模板名称需为 1-50 字');
    if (scope === 'global' && !isAdminAccount(account)) throw new HttpError(403, '仅管理员可创建全局共享模板');
    if (!rawNodes.length || rawNodes.length > 10) throw new HttpError(400, '模板节点数量需为 1-10 个');
    const nodes = rawNodes.map((n, idx) => {
      const nname = String((n && n.name) || '').trim();
      const a = (n && n.assignee) || {};
      const wpsUserId = String(a.wpsUserId || '').trim();
      const assigneeName = String(a.name || '').trim();
      if (!nname || nname.length > 30) throw new HttpError(400, `模板第 ${idx + 1} 个节点名称需为 1-30 字`);
      if (!wpsUserId || !assigneeName) throw new HttpError(400, `模板第 ${idx + 1} 个节点还未指定负责人`);
      return { name: nname, assignee: { wpsUserId, name: assigneeName } };
    });
    const now = Date.now();
    const tpl = {
      id: newId('TPL'),
      name,
      scope,
      description,
      creator: { username: account.username, wpsUserId: account.wpsUserId, wpsName: account.wpsName },
      nodes,
      createdAt: now,
      updatedAt: now,
    };
    await createRow(TEMPLATES_SHEET, templateRowFields(tpl));
    return sendJson(res, 200, { template: tpl });
  }

  // ---------- 模板：编辑 / 删除 ----------
  const tplMatch = pathname.match(/^\/api\/templates\/([^/]+)$/);
  if ((method === 'PUT' || method === 'DELETE') && tplMatch) {
    const tplId = decodeURIComponent(tplMatch[1]);
    const { account } = await requireUser(req);
    const rows = await listSheet(TEMPLATES_SHEET);
    const hit = rows.find((r) => r.data && r.data.id === tplId);
    if (!hit) throw new HttpError(404, '模板不存在');
    const tpl = hit.data;
    const isCreator = tpl.creator && tpl.creator.wpsUserId === account.wpsUserId;
    if (!isCreator && !isAdminAccount(account)) throw new HttpError(403, '仅模板创建者或管理员可修改');
    if (method === 'DELETE') {
      await deleteRows(TEMPLATES_SHEET, [hit.rowId]);
      return sendJson(res, 200, { ok: true });
    }
    const body = await readJsonBody(req);
    const name = String(body.name || tpl.name || '').trim();
    const description = String(body.description !== undefined ? body.description : tpl.description || '').trim().slice(0, 500);
    let scope = tpl.scope;
    if (body.scope) {
      scope = body.scope === 'global' ? 'global' : 'private';
      if (scope === 'global' && !isAdminAccount(account)) throw new HttpError(403, '仅管理员可设为全局共享');
    }
    let nodes = tpl.nodes;
    if (Array.isArray(body.nodes) && body.nodes.length) {
      if (body.nodes.length > 10) throw new HttpError(400, '模板节点数量需为 1-10 个');
      nodes = body.nodes.map((n, idx) => {
        const nname = String((n && n.name) || '').trim();
        const a = (n && n.assignee) || {};
        const wpsUserId = String(a.wpsUserId || '').trim();
        const assigneeName = String(a.name || '').trim();
        if (!nname || !wpsUserId || !assigneeName) throw new HttpError(400, `模板第 ${idx + 1} 个节点不完整`);
        return { name: nname, assignee: { wpsUserId, name: assigneeName } };
      });
    }
    const updated = { ...tpl, name, description, scope, nodes, updatedAt: Date.now() };
    await updateRow(TEMPLATES_SHEET, hit.rowId, templateRowFields(updated));
    return sendJson(res, 200, { template: updated });
  }

  if (method === 'GET' && pathname === '/api/tasks') {
    await requireUser(req);
    const rows = await listSheet(TASKS_SHEET);
    const tasks = rows
      .map((r) => r.data)
      .filter((t) => t && t.id && Array.isArray(t.nodes))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return sendJson(res, 200, { tasks });
  }

  if (method === 'POST' && pathname === '/api/tasks') {
    const { account, apiKey } = await requireUser(req);
    const body = await readJsonBody(req);
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const rawNodes = Array.isArray(body.nodes) ? body.nodes : [];
    if (!title || title.length > 100) throw new HttpError(400, '任务标题需为 1-100 字');
    if (description.length > 2000) throw new HttpError(400, '任务说明过长');
    if (!rawNodes.length || rawNodes.length > 10) throw new HttpError(400, '流程节点数量需为 1-10 个');
    let deadline = 0;
    if (body.deadline) {
      const ts = Date.parse(body.deadline);
      if (Number.isNaN(ts)) throw new HttpError(400, '截止日期格式无效');
      if (ts <= Date.now()) throw new HttpError(400, '截止日期需晚于当前时间');
      deadline = ts;
    }
    // 提前提醒量（分钟），0/undefined 表示不提前提醒
    let remindBefore = 0;
    if (body.remindBefore) {
      const rb = Number(body.remindBefore);
      if (!Number.isNaN(rb) && rb > 0 && rb <= 60 * 24 * 30) remindBefore = rb; // 上限30天
    }
    const nodes = rawNodes.map((n, idx) => {
      const name = String((n && n.name) || '').trim();
      const a = (n && n.assignee) || {};
      const wpsUserId = String(a.wpsUserId || '').trim();
      const assigneeName = String(a.name || '').trim();
      if (!name || name.length > 30) throw new HttpError(400, `第 ${idx + 1} 个节点名称需为 1-30 字`);
      if (!wpsUserId || !assigneeName) throw new HttpError(400, `第 ${idx + 1} 个节点还未指定负责人`);
      return {
        id: newId('n'),
        name,
        assignee: { wpsUserId, name: assigneeName },
        status: idx === 0 ? 'active' : 'pending',
        comment: '',
        completedBy: '',
        completedAt: 0,
        returnReason: '',
      };
    });
    // 关注人（可选）：不参与节点，但能看到任务情况
    let watchers = [];
    if (Array.isArray(body.watchers)) {
      watchers = body.watchers
        .filter(function (w) { return w && w.wpsUserId && w.name; })
        .map(function (w) { return { wpsUserId: w.wpsUserId, name: w.name }; })
        .filter(function (w, i, arr) { return arr.findIndex(function (x) { return x.wpsUserId === w.wpsUserId; }) === i; });
      if (watchers.length > 20) watchers = watchers.slice(0, 20);
    }

    const now = Date.now();
    const task = {
      id: newId('T'),
      title,
      description,
      status: 'running',
      creator: { username: account.username, wpsUserId: account.wpsUserId, wpsName: account.wpsName },
      createdAt: now,
      updatedAt: now,
      currentIndex: 0,
      nodes,
      watchers,
      deadline,
      remindBefore,
      lastDeadlineReminderAt: 0,
      preDeadlineNotified: false,
      timeline: [{ at: now, type: 'create', actor: account.wpsName, nodeName: nodes[0].name, comment: description }],
      notifications: [],
    };
    const origin = originOf(req);
    const rowId = await createRow(TASKS_SHEET, taskRowFields(task));
    await notifyNext(task, 'assigned', nodes[0].name, nodes[0].assignee, apiKey, '', origin);
    await updateRow(TASKS_SHEET, rowId, taskRowFields(task));
    return sendJson(res, 200, { task });
  }

  const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (method === 'GET' && taskMatch) {
    await requireUser(req);
    const hit = await findTaskRow(decodeURIComponent(taskMatch[1]));
    return sendJson(res, 200, { task: hit.data });
  }

  const actionMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/action$/);
  if (method === 'POST' && actionMatch) {
    const taskId = decodeURIComponent(actionMatch[1]);
    const body = await readJsonBody(req);
    const action = String(body.action || '');
    const comment = String(body.comment || '').trim().slice(0, 500);
    if (action !== 'approve' && action !== 'reject') throw new HttpError(400, '未知操作');
    const { account, apiKey } = await requireUser(req);
    const origin = originOf(req);
    const result = await withTaskLock(taskId, async () => {
      const hit = await findTaskRow(taskId);
      const task = hit.data;
      if (task.status !== 'running') throw new HttpError(409, '任务已结束，无法继续操作');
      const idx = task.currentIndex;
      const cur = task.nodes[idx];
      if (!cur) throw new HttpError(500, '任务节点数据异常');
      if (String(cur.assignee.wpsUserId) !== String(account.wpsUserId)) {
        throw new HttpError(403, `只有当前节点负责人 ${cur.assignee.name} 可以处理`);
      }
      if (action === 'reject' && comment.length > 200) throw new HttpError(400, '驳回意见不能超过 200 字');
      const now = Date.now();
      if (action === 'approve') {
        cur.status = 'done';
        cur.comment = comment;
        cur.completedBy = account.wpsName;
        cur.completedAt = now;
        cur.returnReason = '';
        task.timeline.push({ at: now, type: 'approve', actor: account.wpsName, nodeName: cur.name, comment });
        if (idx + 1 < task.nodes.length) {
          task.currentIndex = idx + 1;
          task.nodes[task.currentIndex].status = 'active';
          await notifyNext(task, 'flow', task.nodes[task.currentIndex].name, task.nodes[task.currentIndex].assignee, apiKey, '', origin);
        } else {
          task.status = 'completed';
          if (String(task.creator.wpsUserId) !== String(account.wpsUserId)) {
            await notifyNext(task, 'done', cur.name, { wpsUserId: task.creator.wpsUserId, name: task.creator.wpsName }, apiKey, '', origin);
          }
        }
      } else if (idx === 0) {
        cur.status = 'rejected';
        cur.comment = comment;
        cur.completedBy = account.wpsName;
        cur.completedAt = now;
        task.status = 'rejected';
        task.timeline.push({ at: now, type: 'reject', actor: account.wpsName, nodeName: cur.name, comment });
        if (String(task.creator.wpsUserId) !== String(account.wpsUserId)) {
          await notifyNext(task, 'rejected', cur.name, { wpsUserId: task.creator.wpsUserId, name: task.creator.wpsName }, apiKey, comment, origin);
        }
      } else {
        cur.status = 'pending';
        cur.returnReason = comment;
        cur.returnedBy = account.wpsName;
        cur.returnedAt = now;
        const prev = task.nodes[idx - 1];
        prev.status = 'active';
        prev.comment = '';
        prev.completedBy = '';
        prev.completedAt = 0;
        task.currentIndex = idx - 1;
        task.timeline.push({ at: now, type: 'reject', actor: account.wpsName, nodeName: cur.name, targetNodeName: prev.name, comment });
        await notifyNext(task, 'return', prev.name, prev.assignee, apiKey, comment, origin);
      }
      task.updatedAt = now;
      await updateRow(TASKS_SHEET, hit.rowId, taskRowFields(task));
      return task;
    });
    return sendJson(res, 200, { task: result });
  }

  const resendMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/notifications\/([^/]+)\/resend$/);
  if (method === 'POST' && resendMatch) {
    const taskId = decodeURIComponent(resendMatch[1]);
    const notifId = decodeURIComponent(resendMatch[2]);
    const { account, apiKey } = await requireUser(req);
    const result = await withTaskLock(taskId, async () => {
      const hit = await findTaskRow(taskId);
      const task = hit.data;
      const log = (task.notifications || []).find((n) => n.id === notifId);
      if (!log) throw new HttpError(404, '通知记录不存在');
      const cur = task.nodes[task.currentIndex];
      const allowed =
        String(account.wpsUserId) === String(task.creator.wpsUserId) ||
        (task.status === 'running' && cur && String(account.wpsUserId) === String(cur.assignee.wpsUserId));
      if (!allowed) throw new HttpError(403, '只有任务发起人或当前节点负责人可以重发通知');
      const res = await sendWpsIm(apiKey, log.to.wpsUserId, log.text);
      log.status = res.ok ? 'sent' : 'failed';
      log.messageId = res.messageId || log.messageId || '';
      log.error = res.ok ? '' : res.error || '发送失败';
      log.at = Date.now();
      task.updatedAt = Date.now();
      await updateRow(TASKS_SHEET, hit.rowId, taskRowFields(task));
      return task;
    });
    return sendJson(res, 200, { task: result });
  }

  // ---------- 节点转交：当前负责人把节点转给另一人 ----------
  const transferMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/transfer$/);
  if (method === 'POST' && transferMatch) {
    const taskId = decodeURIComponent(transferMatch[1]);
    const body = await readJsonBody(req);
    const toWpsUserId = String(body.toWpsUserId || '').trim();
    const toName = String(body.toName || '').trim();
    const comment = String(body.comment || '').trim().slice(0, 500);
    if (!toWpsUserId || !toName) throw new HttpError(400, '请选择接收人');
    const { account, apiKey } = await requireUser(req);
    const origin = originOf(req);
    const result = await withTaskLock(taskId, async () => {
      const hit = await findTaskRow(taskId);
      const task = hit.data;
      if (task.status !== 'running') throw new HttpError(409, '任务已结束，无法转交');
      const idx = task.currentIndex;
      const cur = task.nodes[idx];
      if (!cur) throw new HttpError(500, '任务节点数据异常');
      if (String(cur.assignee.wpsUserId) !== String(account.wpsUserId)) {
        throw new HttpError(403, `只有当前节点负责人 ${cur.assignee.name} 可以转交`);
      }
      if (String(toWpsUserId) === String(account.wpsUserId)) throw new HttpError(400, '不能转交给自己');
      const now = Date.now();
      if (!Array.isArray(cur.transfers)) cur.transfers = [];
      cur.transfers.push({
        from: { wpsUserId: cur.assignee.wpsUserId, name: cur.assignee.name },
        to: { wpsUserId: toWpsUserId, name: toName },
        at: now,
        comment,
      });
      cur.assignee = { wpsUserId: toWpsUserId, name: toName };
      task.timeline.push({ at: now, type: 'transfer', actor: account.wpsName, nodeName: cur.name, comment });
      await notifyNext(task, 'transfer', cur.name, { wpsUserId: toWpsUserId, wpsName: toName }, apiKey, `${account.wpsName}${comment ? '：' + comment : ''}`, origin);
      task.updatedAt = now;
      await updateRow(TASKS_SHEET, hit.rowId, taskRowFields(task));
      return task;
    });
    return sendJson(res, 200, { task: result });
  }

  // 催办：发起人手动提醒当前节点处理人
  const remindMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/remind$/);
  if (method === 'POST' && remindMatch) {
    const taskId = decodeURIComponent(remindMatch[1]);
    const { account, apiKey } = await requireUser(req);
    const origin = originOf(req);
    const result = await withTaskLock(taskId, async () => {
      const hit = await findTaskRow(taskId);
      const task = hit.data;
      if (task.status !== 'running') throw new HttpError(409, '任务已结束，无需催办');
      if (String(task.creator.wpsUserId) !== String(account.wpsUserId)) throw new HttpError(403, '只有任务发起人可以催办');
      const cur = task.nodes[task.currentIndex];
      if (!cur || !cur.assignee) throw new HttpError(500, '节点数据异常');
      const now = Date.now();
      const to = { wpsUserId: cur.assignee.wpsUserId, wpsName: cur.assignee.name };
      const log = await notifyNext(task, 'remind', cur.name, to, apiKey, task.creator.wpsName, origin);
      task.updatedAt = now;
      await updateRow(TASKS_SHEET, hit.rowId, taskRowFields(task));
      return log;
    });
    return sendJson(res, 200, { ok: true, log: result });
  }

  throw new HttpError(404, '接口不存在');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;
  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, pathname);
    } else {
      sendJson(res, 405, { error: 'Method Not Allowed' });
    }
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status >= 500) console.error('[error]', req.method, pathname, e);
    if (!res.headersSent) {
      sendJson(res, status, { error: (e && e.message) || '服务器内部错误' });
    } else {
      res.end();
    }
  }
});

// ---------- 定时扫描：每小时一次，处理「提前提醒」与「逾期提醒」 ----------
async function scanDeadlineReminders() {
  if (!STORAGE_KEY) return;
  let rows = [];
  try {
    rows = await listSheet(TASKS_SHEET);
  } catch (e) {
    console.error('[deadline-scan] list tasks failed', e && e.message);
    return;
  }
  const now = Date.now();
  const DAY_MS = 24 * 3600 * 1000;
  const origin = PUBLIC_URL || 'https://example.com';
  let changed = false;

  for (const row of rows) {
    const task = row.data;
    if (!task || task.status !== 'running' || !task.deadline) continue;
    const cur = task.nodes[task.currentIndex];
    if (!cur || !cur.assignee || !cur.assignee.wpsUserId) continue;
    const to = { wpsUserId: cur.assignee.wpsUserId, wpsName: cur.assignee.name };

    // ① 提前提醒：到了 deadline - remindBefore 时刻，发一次
    if (task.remindBefore && !task.preDeadlineNotified) {
      const triggerAt = task.deadline - task.remindBefore * 60 * 1000;
      if (triggerAt <= now) {
        try {
          await notifyNext(task, 'pre_deadline', cur.name, to, STORAGE_KEY, '', origin);
        } catch (e) {
          console.error('[deadline-scan] pre-notify failed', task.id, e && e.message);
        }
        task.preDeadlineNotified = true;
        task.updatedAt = now;
        changed = true;
      }
    }

    // ② 逾期提醒：已过截止日，每24小时一次
    if (task.deadline < now) {
      const last = Number(task.lastDeadlineReminderAt || 0);
      if (last && now - last < DAY_MS) continue;
      try {
        await notifyNext(task, 'deadline_reminder', cur.name, to, STORAGE_KEY, '', origin);
      } catch (e) {
        console.error('[deadline-scan] overdue-notify failed', task.id, e && e.message);
      }
      task.lastDeadlineReminderAt = now;
      task.updatedAt = now;
      changed = true;
    }

    if (changed) {
      try {
        await updateRow(TASKS_SHEET, row.rowId, taskRowFields(task));
      } catch (e) {
        console.error('[deadline-scan] update failed', task.id, e && e.message);
      }
      changed = false;
    }
  }
}

setInterval(scanDeadlineReminders, 3600 * 1000);
// 启动后 30 秒先跑一次，避免等满一小时
setTimeout(scanDeadlineReminders, 30 * 1000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`TaskFlow server listening on 0.0.0.0:${PORT}`);
});
