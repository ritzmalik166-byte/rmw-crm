/** Lists the tools and, if the CRM is configured, calls crm_lookups to prove the token works. */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from './tools.js';

const [clientT, serverT] = InMemoryTransport.createLinkedPair();
await createServer().connect(serverT);
const client = new Client({ name: 'self-check', version: '1.0.0' });
await client.connect(clientT);

const { tools } = await client.listTools();
console.log(`${tools.length} tools registered`);
if (process.env.CRM_API_URL && process.env.CRM_API_TOKEN) {
  const result = await client.callTool({ name: 'crm_lookups', arguments: {} });
  console.log(result.isError ? `CRM call failed: ${result.content[0].text}` : 'CRM call OK: owner token accepted');
}
await client.close();
