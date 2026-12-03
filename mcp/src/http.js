/**
 * Remote MCP server (Streamable HTTP) for Claude.
 *
 * - claude.ai / Claude Desktop / mobile: add PUBLIC_URL + "/mcp" once as a custom connector; Claude signs in
 *   through the built-in OAuth login page (MCP_LOGIN_PASSWORD).
 * - Claude Code or scripts: may instead send "Authorization: Bearer <MCP_ACCESS_KEY>".
 */
import crypto from 'node:crypto';
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { assertConfig } from './crmClient.js';
import { createServer } from './tools.js';
import { createOAuthProvider, loginRouter } from './oauth.js';

assertConfig();
const PUBLIC_URL = String(process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const ACCESS_KEY = process.env.MCP_ACCESS_KEY || '';
const LOGIN_PASSWORD = process.env.MCP_LOGIN_PASSWORD || '';
if (!/^https:\/\//.test(PUBLIC_URL) && !/^http:\/\/localhost/.test(PUBLIC_URL)) throw new Error('PUBLIC_URL must be the https address of this server, e.g. https://mcp.ritzmediaworld.com');
if (LOGIN_PASSWORD.length < 12) throw new Error('MCP_LOGIN_PASSWORD must be at least 12 characters');

const mcpUrl = new URL('/mcp', PUBLIC_URL);
const provider = createOAuthProvider();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(mcpAuthRouter({ provider, issuerUrl: new URL(PUBLIC_URL), resourceServerUrl: mcpUrl, resourceName: 'RMW CRM' }));
app.use(loginRouter(LOGIN_PASSWORD));
app.get('/health', (_req, res) => res.json({ ok: true }));

const oauthOnly = requireBearerAuth({ verifier: provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl) });

/** Static access key (Claude Code / scripts) or an OAuth token (claude.ai connectors). */
function authenticate(req, res, next) {
  const match = (req.get('authorization') || '').match(/^Bearer\s+(.+)$/);
  if (match && ACCESS_KEY.length >= 32) {
    const a = Buffer.from(match[1]);
    const b = Buffer.from(ACCESS_KEY);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  }
  return oauthOnly(req, res, next);
}

// Stateless: a fresh server + transport per request, so it scales and restarts cleanly.
app.post('/mcp', authenticate, express.json({ limit: '1mb' }), async (req, res) => {
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error('MCP request failed:', error);
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
  }
});

app.all('/mcp', (_req, res) => res.status(405).set('Allow', 'POST').json({ error: 'Method not allowed' }));

const port = Number(process.env.PORT || 8787);
app.listen(port, () => console.log(`RMW CRM MCP server on :${port} — connector URL ${mcpUrl.href}`));
