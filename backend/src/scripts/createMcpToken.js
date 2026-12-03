/**
 * Creates the Owner API token used by the Claude MCP connector.
 * Prints the token once (put it in the MCP server's CRM_API_TOKEN) and its SHA-256 hash
 * (put it in this backend's OWNER_API_TOKEN_SHA256). Only the hash is stored on the server.
 * Run again to rotate: the old token stops working as soon as the new hash is deployed.
 */
import crypto from 'node:crypto';

const token = crypto.randomBytes(48).toString('base64url');
const hash = crypto.createHash('sha256').update(token).digest('hex');

console.log('\nOwner API token for the MCP connector (shown once, keep it secret):\n');
console.log(`  CRM_API_TOKEN=${token}\n`);
console.log('Add this line to the CRM backend .env and restart the backend:\n');
console.log(`  OWNER_API_TOKEN_SHA256=${hash}\n`);
