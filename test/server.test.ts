import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { makeServer, VERSION } from '../src/server.ts';
const token = randomBytes(32).toString('base64url');
const server = makeServer(token);
let url: string;
before(async () => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); url = 'http://127.0.0.1:' + (server.address() as any).port + '/mcp'; });
after(async () => { server.close(); await once(server, 'close'); });
const meta = (version = VERSION) => ({ 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientCapabilities': {} });
async function rpc(method: string, params: object = {}, overrides: Record<string,string> = {}, version = VERSION) {
  return fetch(url, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': version, 'mcp-method': method, ...overrides }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: { _meta: meta(version), ...params } }) });
}
test('discover modern version; no unimplemented events advertised', async () => { const r = await rpc('server/discover'); assert.equal(r.status, 200); const j = await r.json(); assert.deepEqual(j.result.supportedVersions, [VERSION]); assert.deepEqual(j.result.capabilities, { tools: {} }); });
test('list only read-only ping', async () => { const j = await (await rpc('tools/list')).json(); assert.equal(j.result.tools.length, 1); assert.equal(j.result.tools[0].name, 'ping'); assert.equal(j.result.tools[0].annotations.readOnlyHint, true); });
test('call synthetic ping', async () => { const r = await rpc('tools/call', { name: 'ping', arguments: {} }, { 'mcp-name': 'ping' }); assert.equal(r.status, 200); assert.equal((await r.json()).result.content[0].text, 'agentbridge-pong-v1'); });
test('reject missing or incorrect credentials', async () => { assert.equal((await rpc('tools/list', {}, { authorization: '' })).status, 401); assert.equal((await rpc('tools/list', {}, { authorization: 'Bearer wrong' })).status, 401); });
test('reject browser origin', async () => { assert.equal((await rpc('tools/list', {}, { origin: 'https://example.invalid' })).status, 403); });
test('reject mismatched method and tool header', async () => { assert.equal((await (await rpc('tools/list', {}, { 'mcp-method': 'ping' })).json()).error.code, -32020); assert.equal((await (await rpc('tools/call', { name: 'ping' }, { 'mcp-name': 'other' })).json()).error.code, -32020); });
test('reject unsupported version', async () => { const r = await rpc('server/discover', {}, {}, '2025-11-25'); assert.equal(r.status, 400); assert.equal((await r.json()).error.code, -32022); });
test('reject missing metadata, unknown method and extra arguments', async () => { assert.equal((await (await rpc('tools/list', { _meta: {} })).json()).error.code, -32602); assert.equal((await rpc('events/list')).status, 404); assert.equal((await rpc('tools/call', { name: 'ping', arguments: { extra: true } }, { 'mcp-name': 'ping' })).status, 400); });
test('reject unsupported GET and oversized body', async () => { assert.equal((await fetch(url)).status, 405); assert.equal((await rpc('tools/call', { name: 'ping', arguments: { extra: 'x'.repeat(17000) } }, { 'mcp-name': 'ping' })).status, 413); });
