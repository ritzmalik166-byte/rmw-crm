# RMW CRM — MCP server for Claude

Lets Claude manage the CRM with **Owner** access: leads, follow-ups, assignment, users and roles, teams,
websites, lead statuses, integrations, settings, sessions, the activity log and AI calls (64 tools).

Every tool calls the CRM's own REST API, so the CRM's permission checks, validation and **audit log**
still apply to everything Claude does. Destructive tools (delete, block, merge, settings, AI calls,
signing users out) are marked as such, so Claude asks before running them.

## How it signs in

The CRM allows one browser session per user, so the connector does **not** log in as the Owner (that
would sign the Owner out). Instead the backend accepts an **Owner API token**:

- The token is generated once; only its SHA-256 hash is stored on the server (`OWNER_API_TOKEN_SHA256`).
- A request with `Authorization: Bearer <token>` acts as the active Owner account, without creating a session.
- Rotate it any time with `npm run mcp:token` — the old token stops working when the new hash is deployed.
- Remove `OWNER_API_TOKEN_SHA256` from the backend `.env` to switch the connector off completely.

## 1. Enable the token on the CRM backend

```bash
cd backend
npm run mcp:token
```

Copy `OWNER_API_TOKEN_SHA256=…` into the backend `.env` and restart the backend.
Keep the printed `CRM_API_TOKEN=…` for step 2 (it is shown only once).

## 2. Configure the MCP server

```bash
cd mcp
npm install
cp .env.example .env   # fill in CRM_API_URL and CRM_API_TOKEN
npm run check          # "CRM call OK: owner token accepted"
```

## 3. Connect Claude

### Claude Desktop (local, simplest)

Settings → Developer → Edit config, add:

```json
{
  "mcpServers": {
    "rmw-crm": {
      "command": "node",
      "args": ["D:/Office_Work/RMW-CRM/mcp/src/stdio.js"],
      "env": {
        "CRM_API_URL": "https://<your-crm-domain>/api",
        "CRM_API_TOKEN": "<token from step 1>"
      }
    }
  }
}
```

Restart Claude Desktop. "rmw-crm" appears under the tools menu.

### Claude Code

```bash
claude mcp add rmw-crm --env CRM_API_URL=https://<your-crm-domain>/api --env CRM_API_TOKEN=<token> -- node D:/Office_Work/RMW-CRM/mcp/src/stdio.js
```

### Any Claude, anywhere — add once (recommended)

Host the server once (below). Then on **any** computer or phone, in Claude (claude.ai, Claude Desktop or the
mobile app): **Settings → Connectors → Add custom connector**

- Name: `RMW CRM`
- URL: `https://mcp.ritzmediaworld.com/mcp`

Click **Connect**, enter the connector password (`MCP_LOGIN_PASSWORD`) once, and it is available on every
device signed in to that Claude account. Nothing to install on the computer.

**Hosting (one time, on the CRM droplet):**

1. DNS: add an `A` record `mcp.ritzmediaworld.com` → the droplet's IP.
2. On the server:
   ```bash
   cd /var/www/rmw-crm && git pull --ff-only origin main
   cd mcp && npm ci --omit=dev
   cp .env.example .env && nano .env   # CRM_API_URL=http://127.0.0.1:4000/api, token, PUBLIC_URL, MCP_LOGIN_PASSWORD
   npm run check
   pm2 start src/http.js --name crm-mcp && pm2 save
   ```
3. nginx `/etc/nginx/sites-available/mcp.ritzmediaworld.com`:
   ```nginx
   server {
     server_name mcp.ritzmediaworld.com;
     location / {
       proxy_pass http://127.0.0.1:8787;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_buffering off;
       proxy_read_timeout 300s;
     }
   }
   ```
   ```bash
   sudo ln -s /etc/nginx/sites-available/mcp.ritzmediaworld.com /etc/nginx/sites-enabled/
   sudo certbot --nginx -d mcp.ritzmediaworld.com
   sudo nginx -t && sudo systemctl reload nginx
   ```
4. Check: `https://mcp.ritzmediaworld.com/health` shows `{"ok":true}`.

**Disconnect everyone:** change `MCP_LOGIN_PASSWORD`, delete `mcp/data/oauth.json`, `pm2 restart crm-mcp`.

Claude Code can also use the fixed key instead of the login:
`claude mcp add --transport http rmw-crm https://mcp.ritzmediaworld.com/mcp --header "Authorization: Bearer <MCP_ACCESS_KEY>"`

## Things to ask Claude

- "How many leads came in this week by website, and which are still unassigned?"
- "Assign all unassigned MPF leads from today to Priya and set a follow-up tomorrow 11am."
- "Show overdue follow-ups for the whole team."
- "Who is online right now?" / "Show the activity log for user 12 today."
- "Approve the pending sign-up from Rahul as Sales Executive with MPF access."
- "Disable Amit's account." (Claude confirms first)

## Security notes

- The token has full Owner power. Keep it only in the MCP `.env` / Claude config, never in git or chat.
- The remote server refuses any request without `MCP_ACCESS_KEY`; run it only behind HTTPS.
- Account endpoints (password, logout, profile) are deliberately not exposed as tools.
