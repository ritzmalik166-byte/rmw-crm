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

### Remote server (shared, always on)

Run it on the CRM droplet behind HTTPS (e.g. nginx `location /mcp { proxy_pass http://127.0.0.1:8787; }`):

```bash
# .env also needs PORT and MCP_ACCESS_KEY (openssl rand -base64 48)
pm2 start src/http.js --name rmw-crm-mcp
```

Connect from Claude Code:

```bash
claude mcp add --transport http rmw-crm https://<your-crm-domain>/mcp --header "Authorization: Bearer <MCP_ACCESS_KEY>"
```

> claude.ai web "custom connectors" sign in with OAuth and cannot send a fixed Bearer header, so use
> Claude Desktop or Claude Code with this server. OAuth can be added later if web access is needed.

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
