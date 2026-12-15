import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { makeOAuth, oauthConfig, metadataPath } from './oauth.ts';
import type { OAuth } from './oauth.ts';
import type { EventProbe } from './events.ts';

export const VERSION = '2026-07-28';
const PREFIX = 'io.modelcontextprotocol/';
const META = { [PREFIX + 'serverInfo']: { name: 'craftin-agentbridge', version: '0.1.0-alpha.1' } };
const TOOL = { name: 'ping', description: 'Return a fixed synthetic connectivity marker.', inputSchema: { type: 'object', additionalProperties: false }, annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } };
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const MAX_BYTES = 16384;
function accepts(header: string, mediaType: string): boolean {
  return header.split(',').some(entry => {
    const [type, ...parameters] = entry.split(';').map(x => x.trim().toLowerCase());
    if (type !== mediaType) return false;
    const weights = parameters.filter(x => /^q\s*=/.test(x));
    if (!weights.length) return true;
    if (weights.length !== 1) return false;
    const q = weights[0].split('=')[1].trim();
    return /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(q) && Number(q) > 0;
  });
}
function decodeName(header: string | undefined): string | undefined {
  if (!header || !/^[\x20-\x7e\t]+$/.test(header)) return undefined;
  if (!header.startsWith('=?base64?') || !header.endsWith('?=')) return header;
  const encoded = header.slice(9, -2);
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.toString('base64') !== encoded) return undefined;
  try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { return undefined; }
}
const diagnosticMethods = new Set(['initialize', 'server/discover', 'tools/list', 'tools/call', 'events/list', 'events/subscribe', 'events/unsubscribe']);
export function makeServer(token: string | OAuth, events?: EventProbe, audit?: (record: Record<string, unknown>) => void) {
  if (events && typeof token === 'string') throw new Error('Events require OAuth mode');
  const oauth = typeof token === 'string' ? undefined : token;
  if (typeof token === 'string' && !/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error('Set BRIDGE_TEST_TOKEN to a random base64url token (32–128 characters).');
  const expected = typeof token === 'string' ? Buffer.from('Bearer ' + token) : undefined;
  return createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    const candidate = req.headers['mcp-method'];
    let observedMethod = typeof candidate === 'string' && diagnosticMethods.has(candidate) ? candidate : 'unknown';
    const send = (status: number, body: unknown) => {
      if (audit && req.url === '/mcp') {
        const payload = object(body) ? body : {};
        const result = object(payload.result) ? payload.result : {};
        const error = object(payload.error) ? payload.error : {};
        const record: Record<string, unknown> = {
          time: new Date().toISOString(),
          method: observedMethod,
          http: status,
          ...(typeof error.code === 'number' ? { rpc_error: error.code } : {}),
          ...(observedMethod === 'server/discover' && object(result.capabilities) ? { events_capability: Object.hasOwn(result.capabilities, 'events') } : {}),
          ...(observedMethod === 'events/list' && Array.isArray(result.events) ? { event_count: result.events.length, probe_advertised: result.events.some((event: unknown) => object(event) && event.name === 'bridge.probe.created') } : {}),
          ...(result.resultType === 'complete' ? { complete: true } : {})
        };
        try { audit(record); } catch { /* diagnostics must not affect RPC behavior */ }
      }
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify(body));
    };
    const error = (status: number, id: unknown, code: number, message: string, data?: unknown) => send(status, { jsonrpc: '2.0', id, error: { code, message, ...(data === undefined ? {} : { data }) } });
    if (req.headers.origin !== undefined) return send(403, { error: 'Browser origins are not allowed in this local probe' });
    if (oauth && req.url === metadataPath && req.method === 'GET') return send(200, oauth.metadata);
    if (req.url !== '/mcp') return send(404, { error: 'Not found' });
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(405, { error: 'POST required' }); }
    if (oauth) {
      const auth = await oauth.authorize(req.headers.authorization);
      if (auth === 'busy' || auth === 'unavailable') { res.setHeader('Retry-After', '5'); return send(auth === 'busy' ? 429 : 503, { error: 'Authorization temporarily unavailable' }); }
      if (auth === 'forbidden') return send(403, { error: 'Access denied' });
      if (auth !== 'ok') { res.setHeader('WWW-Authenticate', oauth.challenge + (auth === 'insufficient_scope' ? ', error="insufficient_scope"' : req.headers.authorization ? ', error="invalid_token"' : '')); return send(auth === 'insufficient_scope' ? 403 : 401, { error: 'Access denied' }); }
    } else {
      const actual = Buffer.from(req.headers.authorization ?? '');
      if (!expected || actual.length !== expected.length || !timingSafeEqual(actual, expected)) { res.setHeader('WWW-Authenticate', 'Bearer'); return send(401, { error: 'Unauthorized' }); }
    }
    if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return send(415, { error: 'JSON required' });
    const accept = req.headers.accept ?? '';
    if (!accepts(accept, 'application/json') || !accepts(accept, 'text/event-stream')) return send(406, { error: 'Both MCP response media types required' });
    let input: unknown;
    try {
      const chunks: Buffer[] = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > MAX_BYTES) { res.setHeader('Connection', 'close'); return send(413, { error: 'Body too large' }); } chunks.push(chunk); }
      input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    } catch { return error(400, null, -32700, 'Parse error'); }
    if (!object(input) || input.jsonrpc !== '2.0' || typeof input.method !== 'string' || !(typeof input.id === 'string' || Number.isSafeInteger(input.id))) return error(400, null, -32600, 'Invalid request');
    const { id, method, params } = input;
    observedMethod = diagnosticMethods.has(method) ? method : 'unknown';
    if (method === 'initialize') return error(400, id, -32601, 'Legacy initialize is not supported; supported protocol: ' + VERSION, { supported: [VERSION] });
    if (!object(params) || !object(params._meta) || typeof params._meta[PREFIX + 'protocolVersion'] !== 'string' || !object(params._meta[PREFIX + 'clientCapabilities'])) return error(400, id, -32602, 'Required request metadata missing');
    const version = params._meta[PREFIX + 'protocolVersion'];
    if (req.headers['mcp-protocol-version'] !== version || req.headers['mcp-method'] !== method) return error(400, id, -32020, 'Header mismatch');
    if (version !== VERSION) return error(400, id, -32022, 'Unsupported protocol version', { supported: [VERSION], requested: version });
    const result = (value: object) => send(200, { jsonrpc: '2.0', id, result: { ...value, resultType: 'complete', _meta: META } });
    if (method === 'server/discover') return result({ resultType: 'complete', supportedVersions: [VERSION], capabilities: { tools: {}, ...(events ? { events: {} } : {}) } });
    if (events && oauth && ['events/list', 'events/subscribe', 'events/unsubscribe'].includes(method)) {
      try {
        return result(await events.handle(method, params, req.headers.authorization, oauth.principal));
      } catch (e) {
        const err = events.classify(e);
        return error(200, id, err.code, err.message, err.data);
      }
    }
    if (method === 'tools/list') return result({ resultType: 'complete', tools: [TOOL] });
    if (method === 'tools/call') {
      if (typeof params.name !== 'string' || (params.arguments !== undefined && !object(params.arguments))) return error(400, id, -32602, 'Invalid tool call parameters');
      if (decodeName(req.headers['mcp-name'] as string | undefined) !== params.name) return error(400, id, -32020, 'Tool name header mismatch');
      if (params.name !== 'ping') return error(400, id, -32602, 'Unknown tool');
      if (params.arguments !== undefined && Object.keys(params.arguments).length) return result({ resultType: 'complete', content: [{ type: 'text', text: 'ping takes no arguments' }], isError: true });
      return result({ resultType: 'complete', content: [{ type: 'text', text: 'agentbridge-pong-v1' }], isError: false });
    }
    return error(404, id, -32601, 'Method not found');
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const mode = process.env.BRIDGE_AUTH_MODE ?? 'local';
  if (mode !== 'local' && mode !== 'oauth') throw new Error('Invalid BRIDGE_AUTH_MODE');
  const auth = mode === 'oauth' ? makeOAuth(oauthConfig(process.env)) : process.env.BRIDGE_TEST_TOKEN ?? '';
  makeServer(auth).listen(port, '127.0.0.1', () => console.log('Local MCP probe listening on 127.0.0.1:' + port));
}
