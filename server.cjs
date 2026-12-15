// 二維碼入口站 — qr.zzurvanaes.info
// 帳號密碼登入後顯示「全部網站專屬二維碼」頁面。Node 原生實作，無外部依賴。
// 憑證雜湊存 auth.json（scrypt），會話密鑰存 secret.txt；明文密碼不落盤。
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PORT = Number(process.env.QR_PORT || 8796);
const PUBLIC_ORIGIN = process.env.QR_PUBLIC_ORIGIN || 'https://qr.zzurvanaes.info';
// 頁面來源：優先直讀桌面原件（改動即時生效），桌面不可用時回退站內快照 page.html
const DESKTOP_SOURCE = process.env.QR_SOURCE || 'C:/Users/yeyhc/OneDrive/Desktop/全部网站专属二维码.html';
function loadPage() {
  try {
    const src = fs.readFileSync(DESKTOP_SOURCE, 'utf8');
    if (src.includes('</html>')) return src; // 跳過保存一半的文件，避免訪客看到殘頁
  } catch {}
  return fs.readFileSync(path.join(ROOT, 'page.html'), 'utf8');
}
const SESSION_DAYS = 7;
const MAX_FAILS = 8;          // 同一 IP 連續失敗上限
const LOCK_MS = 15 * 60e3;    // 超限鎖 15 分鐘

const auth = JSON.parse(fs.readFileSync(path.join(ROOT, 'auth.json'), 'utf8'));
const secretPath = path.join(ROOT, 'secret.txt');
if (!fs.existsSync(secretPath)) fs.writeFileSync(secretPath, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
const SECRET = Buffer.from(fs.readFileSync(secretPath, 'utf8').trim(), 'hex');

// 免登入二維碼金鑰：/auto?k=<token> 驗證通過即發會話。重生成 auto-token.txt 可作廢舊碼。
const autoPath = path.join(ROOT, 'auto-token.txt');
if (!fs.existsSync(autoPath)) fs.writeFileSync(autoPath, crypto.randomBytes(24).toString('base64url'), { mode: 0o600 });
const AUTO_TOKEN = fs.readFileSync(autoPath, 'utf8').trim();

const fails = new Map(); // ip -> {n, until}
function locked(ip) {
  const f = fails.get(ip);
  if (!f) return 0;
  if (f.until && Date.now() < f.until) return Math.ceil((f.until - Date.now()) / 60e3);
  if (f.until && Date.now() >= f.until) fails.delete(ip);
  return 0;
}
function noteFail(ip) {
  const f = fails.get(ip) || { n: 0, until: 0 };
  f.n += 1;
  if (f.n >= MAX_FAILS) { f.until = Date.now() + LOCK_MS; f.n = 0; }
  fails.set(ip, f);
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}
function verify(token) {
  if (typeof token !== 'string') return null;
  const i = token.lastIndexOf('.');
  if (i < 1) return null;
  const body = token.slice(0, i), sig = token.slice(i + 1);
  const want = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (p.u !== auth.username || !p.exp || Date.now() > p.exp) return null;
    return p;
  } catch { return null; }
}
function cookieOf(req) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === 'qr_session') return v.join('=');
  }
  return null;
}
function isHttps(req) { return (req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'; }

function loginPage(err) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>登入 · 全部網站專屬二維碼</title>
<style>body{font:16px system-ui;background:#f5f7fa;color:#182b39;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
form{background:#fff;border:1px solid #dce3ea;border-radius:14px;padding:34px 30px;width:320px;box-shadow:0 6px 24px rgba(24,43,57,.06)}
h1{font-size:19px;margin:0 0 6px}p{color:#526777;font-size:13px;margin:0 0 20px;line-height:1.6}
label{display:block;font-size:13px;color:#526777;margin:14px 0 5px}
input{width:100%;box-sizing:border-box;font:15px system-ui;padding:9px 12px;border:1px solid #c4d2dd;border-radius:8px}
input:focus{outline:2px solid #9cc3dc;border-color:#125d82}
button{width:100%;margin-top:22px;font:15px system-ui;padding:10px;border:0;border-radius:8px;background:#125d82;color:#fff;cursor:pointer}
button:hover{background:#0e4a68}.err{margin-top:14px;font-size:13px;color:#a03a2a;background:#fbe9e7;border-radius:8px;padding:8px 12px}</style>
<form method="post" action="/login"><h1>全部網站專屬二維碼</h1><p>此站受帳號密碼保護，請登入後查看。</p>
<label for="u">帳號</label><input id="u" name="username" autocomplete="username" required autofocus>
<label for="p">密碼</label><input id="p" name="password" type="password" autocomplete="current-password" required>
<button type="submit">登入</button>${err ? `<div class="err">${err}</div>` : ''}</form></html>`;
}

function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  }, headers || {}));
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = (req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '?').split(',')[0].trim();

  // 公網 http → 強制 HTTPS（與其他站一致）；本機直查不帶此頭，不受影響
  const proto = (req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (proto === 'http') {
    res.writeHead(308, { Location: PUBLIC_ORIGIN + url.pathname + url.search, 'Cache-Control': 'no-store' });
    return res.end();
  }
  const hsts = isHttps(req) ? { 'Strict-Transport-Security': 'max-age=31536000' } : {};

  if (url.pathname === '/api/health') return send(res, 200, JSON.stringify({ ok: true, service: 'qr-portal' }), Object.assign({ 'Content-Type': 'application/json' }, hsts));
  if (url.pathname === '/favicon.ico') { res.writeHead(204, hsts); return res.end(); }

  if (url.pathname === '/login' && req.method === 'POST') {
    const wait = locked(ip);
    if (wait) return send(res, 429, loginPage(`嘗試次數過多，請 ${wait} 分鐘後再試。`), hsts);
    let body = '';
    req.on('data', c => { body += c; if (body.length > 10240) req.destroy(); });
    req.on('end', () => {
      const form = new URLSearchParams(body);
      const u = form.get('username') || '', p = form.get('password') || '';
      const hash = crypto.scryptSync(p, auth.salt, 64, { N: auth.N, r: auth.r, p: auth.p });
      const want = Buffer.from(auth.hash, 'hex');
      const ok = u === auth.username && hash.length === want.length && crypto.timingSafeEqual(hash, want);
      if (!ok) {
        noteFail(ip);
        return setTimeout(() => send(res, 401, loginPage('帳號或密碼錯誤。'), hsts), 400);
      }
      fails.delete(ip);
      const token = sign({ u: auth.username, exp: Date.now() + SESSION_DAYS * 864e5 });
      const secure = isHttps(req) ? '; Secure' : '';
      res.writeHead(303, Object.assign({
        Location: '/',
        'Set-Cookie': `qr_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`,
        'Cache-Control': 'no-store'
      }, hsts));
      res.end();
    });
    return;
  }

  if (url.pathname === '/logout' && req.method === 'POST') {
    res.writeHead(303, Object.assign({ Location: '/', 'Set-Cookie': 'qr_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0', 'Cache-Control': 'no-store' }, hsts));
    return res.end();
  }

  if (url.pathname === '/auto' && req.method === 'GET') {
    const wait = locked(ip);
    if (wait) return send(res, 429, loginPage(`嘗試次數過多，請 ${wait} 分鐘後再試。`), hsts);
    const k = url.searchParams.get('k') || '';
    const a = Buffer.from(k), b = Buffer.from(AUTO_TOKEN);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      noteFail(ip);
      return send(res, 401, loginPage('無效的自動登入連結。'), hsts);
    }
    fails.delete(ip);
    const token = sign({ u: auth.username, exp: Date.now() + SESSION_DAYS * 864e5 });
    const secure = isHttps(req) ? '; Secure' : '';
    res.writeHead(303, Object.assign({
      Location: '/',
      'Set-Cookie': `qr_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure}`,
      'Cache-Control': 'no-store'
    }, hsts));
    return res.end();
  }

  if (url.pathname === '/' && req.method === 'GET') {
    if (!verify(cookieOf(req))) return send(res, 200, loginPage(''), hsts);
    const page = loadPage();
    // 注入登出按鈕（僅登入後可見）
    const withLogout = page.replace('</main>', '<form method="post" action="/logout" style="margin-top:26px;text-align:right"><button style="font:14px system-ui;padding:7px 18px;border-radius:8px;border:1px solid #c4d2dd;background:#f2f7fb;color:#125d82;cursor:pointer">登出</button></form></main>');
    return send(res, 200, withLogout, hsts);
  }

  send(res, 404, '<!doctype html><meta charset="utf-8"><p>404 · 找不到頁面。<a href="/">回首頁</a></p>', hsts);
});

server.listen(PORT, '127.0.0.1', () => console.log(`qr-portal listening on 127.0.0.1:${PORT} → ${PUBLIC_ORIGIN}`));