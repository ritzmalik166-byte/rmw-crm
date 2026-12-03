/**
 * Minimal OAuth 2.1 authorization server for the claude.ai "custom connector" flow:
 * dynamic client registration + PKCE + a one-field login page (MCP_LOGIN_PASSWORD).
 * Tokens are stored only as SHA-256 hashes in data/oauth.json, so they survive restarts.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { InvalidGrantError, InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';

const DATA_FILE = fileURLToPath(new URL('../data/oauth.json', import.meta.url));
const ACCESS_TTL_S = 60 * 60; // 1 hour
const REFRESH_TTL_S = 60 * 60 * 24 * 90; // 90 days: stays connected while in use
const CODE_TTL_MS = 5 * 60_000;
const PENDING_TTL_MS = 10 * 60_000;

const hash = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const random = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);

function load() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return { clients: {}, access: {}, refresh: {} };
  }
}

let db = load();
function save() {
  // Drop expired tokens, then write atomically.
  const t = now();
  for (const store of [db.access, db.refresh]) {
    for (const [k, v] of Object.entries(store)) if (v.expiresAt < t) delete store[k];
  }
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(tmp, DATA_FILE);
}

const pending = new Map(); // login-page ticket -> { clientId, params, expires }
const codes = new Map(); // auth code -> { clientId, challenge, redirectUri, resource, expires }

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function loginPage(ticket, error = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connect Claude to RMW CRM</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#0f1412;color:#f4f1ea}
  form{width:min(380px,calc(100% - 32px));padding:32px;border:1px solid #2a332f;border-radius:16px;background:#151c19}
  h1{margin:0 0 6px;font-size:20px} p{margin:0 0 22px;color:#a9b2ad;font-size:14px;line-height:1.5}
  label{display:block;margin-bottom:6px;font-size:13px;font-weight:600}
  input{box-sizing:border-box;width:100%;padding:12px 14px;border:1px solid #33403a;border-radius:10px;background:#0f1412;color:#fff;font-size:15px}
  button{width:100%;margin-top:16px;padding:12px;border:0;border-radius:10px;background:#d4a85c;color:#1d1406;font-weight:700;font-size:15px;cursor:pointer}
  .err{margin:0 0 14px;color:#ff8a80;font-size:13px}
</style></head><body>
<form method="post" action="/oauth/login" autocomplete="off">
  <h1>Connect Claude to RMW CRM</h1>
  <p>Claude will get <strong>Owner access</strong> to the CRM. Enter the connector password to continue.</p>
  ${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
  <input type="hidden" name="ticket" value="${escapeHtml(ticket)}">
  <label for="pw">Connector password</label>
  <input id="pw" name="password" type="password" required autofocus>
  <button type="submit">Allow access</button>
</form></body></html>`;
}

function issueTokens(clientId, resource) {
  const access = random();
  const refresh = random(48);
  db.access[hash(access)] = { clientId, resource, expiresAt: now() + ACCESS_TTL_S };
  db.refresh[hash(refresh)] = { clientId, resource, expiresAt: now() + REFRESH_TTL_S };
  save();
  return { access_token: access, token_type: 'bearer', expires_in: ACCESS_TTL_S, refresh_token: refresh };
}

export function createOAuthProvider() {
  const clientsStore = {
    getClient: (id) => db.clients[id],
    registerClient: (client) => {
      const full = { ...client, client_id: random(16), client_id_issued_at: now() };
      db.clients[full.client_id] = full;
      save();
      return full;
    },
  };

  return {
    clientsStore,

    async authorize(client, params, res) {
      const ticket = random();
      pending.set(ticket, { clientId: client.client_id, params, expires: Date.now() + PENDING_TTL_MS });
      res.status(200).type('html').set('Cache-Control', 'no-store').send(loginPage(ticket));
    },

    async challengeForAuthorizationCode(_client, code) {
      const entry = codes.get(code);
      if (!entry) throw new InvalidGrantError('Invalid authorization code');
      return entry.challenge;
    },

    async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
      const entry = codes.get(code);
      codes.delete(code);
      if (!entry || entry.expires < Date.now() || entry.clientId !== client.client_id) throw new InvalidGrantError('Invalid authorization code');
      if (redirectUri && redirectUri !== entry.redirectUri) throw new InvalidGrantError('redirect_uri mismatch');
      return issueTokens(client.client_id, entry.resource);
    },

    async exchangeRefreshToken(client, refreshToken) {
      const key = hash(refreshToken);
      const entry = db.refresh[key];
      if (!entry || entry.expiresAt < now() || entry.clientId !== client.client_id) throw new InvalidGrantError('Invalid refresh token');
      delete db.refresh[key]; // rotate
      return issueTokens(client.client_id, entry.resource);
    },

    async verifyAccessToken(token) {
      const entry = db.access[hash(token)];
      if (!entry || entry.expiresAt < now()) throw new InvalidTokenError('Invalid or expired token');
      return { token, clientId: entry.clientId, scopes: [], expiresAt: entry.expiresAt };
    },

    async revokeToken(_client, { token }) {
      const key = hash(token);
      delete db.access[key];
      delete db.refresh[key];
      save();
    },
  };
}

/** POST /oauth/login: checks the password, then redirects back to Claude with an auth code. */
export function loginRouter(password) {
  const router = express.Router();
  const failures = new Map(); // ip -> { count, until }

  router.post('/oauth/login', express.urlencoded({ extended: false, limit: '10kb' }), (req, res) => {
    const ip = req.ip;
    const f = failures.get(ip);
    if (f && f.until > Date.now()) return res.status(429).type('text').send('Too many attempts. Try again in 15 minutes.');

    const ticket = String(req.body.ticket || '');
    const item = pending.get(ticket);
    if (!item || item.expires < Date.now()) {
      pending.delete(ticket);
      return res.status(400).type('text').send('This sign-in link expired. Start the connection again from Claude.');
    }

    if (!safeEqual(req.body.password || '', password)) {
      const count = (f?.count || 0) + 1;
      failures.set(ip, { count, until: count >= 5 ? Date.now() + 15 * 60_000 : 0 });
      return res.status(401).type('html').send(loginPage(ticket, 'Wrong password.'));
    }

    failures.delete(ip);
    pending.delete(ticket);
    const code = random();
    const { params, clientId } = item;
    codes.set(code, {
      clientId,
      challenge: params.codeChallenge,
      redirectUri: params.redirectUri,
      resource: params.resource?.href,
      expires: Date.now() + CODE_TTL_MS,
    });

    const target = new URL(params.redirectUri);
    target.searchParams.set('code', code);
    if (params.state) target.searchParams.set('state', params.state);
    return res.redirect(302, target.href);
  });

  return router;
}
