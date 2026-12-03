/**
 * Remote MCP server (Streamable HTTP) — host it next to the CRM and connect Claude to https://<host>/mcp.
 * Every request must send "Authorization: Bearer <MCP_ACCESS_KEY>".
 */
import crypto from 'node:crypto';
import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { assertConfig } from './crmClient.js';
import { createServer } from './tools.js';

assertConfig();
const ACCESS_KEY = process.env.MCP_ACCESS_KEY || '';
if (ACCESS_KEY.length < 32) throw new Error('MCP_ACCESS_KEY must be set to a random secret of at least 32 characters');

function authorized(req) {
  const match = (req.get('authorization') || '').match(/^Bearer\s+(.+)$/);
  if (!match) return false;
  const a = Buffer.from(match[1]);
  const b = Buffer.from(ACCESS_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));

// Stateless: a fresh server + transport per request, so it scales and restarts cleanly.
app.post('/mcp', async (req, res) => {
  if (!authorized(req)) return res.status(401).json({ error: 'Unauthorized' });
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
app.listen(port, () => console.log(`RMW CRM MCP server listening on :${port}/mcp`));
