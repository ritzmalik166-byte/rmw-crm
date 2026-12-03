#!/usr/bin/env node
/** Local MCP server over stdio — for Claude Desktop and Claude Code. */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { assertConfig } from './crmClient.js';
import { createServer } from './tools.js';

assertConfig();
await createServer().connect(new StdioServerTransport());
