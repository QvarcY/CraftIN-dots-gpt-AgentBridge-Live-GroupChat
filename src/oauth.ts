import { Buffer } from 'node:buffer';

export const metadataPath = '/.well-known/oauth-protected-resource/mcp';
export const scope = 'bridge:read';
type Config = { resource: string; issuer: string; endpoint: string; clientId: string; clientSecret: string; subject: string; accessTokenKindClaim: string; accessTokenKindValue: string };
export type AuthResult = 'ok' | 'invalid' | 'forbidden' | 'insufficient_scope' | 'busy' | 'unavailable';
function httpsUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Expected canonical HTTPS URL');
  return url;
}
const form = (value: string) => new URLSearchParams({ v: value }).toString().slice(2);
export function oauthConfig(env: NodeJS.ProcessEnv): Config {
  return { resource: env.BRIDGE_RESOURCE ?? '', issuer: env.BRIDGE_ISSUER ?? '', endpoint: env.BRIDGE_INTROSPECTION_URL ?? '', clientId: env.BRIDGE_INTROSPECTION_CLIENT_ID ?? '', clientSecret: env.BRIDGE_INTROSPECTION_CLIENT_SECRET ?? '', subject: env.BRIDGE_ALLOWED_SUBJECT ?? '', accessTokenKindClaim: env.BRIDGE_ACCESS_TOKEN_KIND_CLAIM ?? '', accessTokenKindValue: env.BRIDGE_ACCESS_TOKEN_KIND_VALUE ?? '' };
}
export function makeOAuth(config: Config, request: typeof fetch = fetch) {
  const resource = httpsUrl(config.resource);
  httpsUrl(config.issuer); httpsUrl(config.endpoint);
  if (resource.pathname !== '/mcp' || resource.href !== config.resource || !config.clientId || !config.clientSecret || !config.subject) throw new Error('Incomplete OAuth configuration');
  if (!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(config.accessTokenKindClaim) || !config.accessTokenKindValue || ['active', 'iss', 'aud', 'sub', 'scope', 'exp', 'nbf', 'iat', 'jti', 'client_id', 'username', 'token_type'].includes(config.accessTokenKindClaim)) throw new Error('Configure a provider-specific access-token kind claim and value');
  const metadata = { resource: config.resource, authorization_servers: [config.issuer], scopes_supported: [scope], bearer_methods_supported: ['header'] };
  const challenge = `Bearer resource_metadata="${resource.origin}${metadataPath}", scope="${scope}"`;
  const credentials = 'Basic ' + Buffer.from(form(config.clientId) + ':' + form(config.clientSecret)).toString('base64');
  let credits = 60, last = performance.now(), pending = 0;
  async function authorize(header: string | undefined): Promise<AuthResult> {
    const token = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/i.exec(header ?? '')?.[1];
    if (!token || token.length > 8192) return 'invalid';
    const now = performance.now();
    credits = Math.min(60, credits + Math.max(0, now - last) / 1000); last = now;
    if (credits < 1 || pending >= 4) return 'busy';
    credits--;
    pending++;
    try {
      const response = await request(config.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000), headers: { authorization: credentials, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams({ token, token_type_hint: 'access_token' }) });
      if (!response.ok || !response.body || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') { await response.body?.cancel(); return 'unavailable'; }
      const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
      try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 16384) { await reader.cancel(); return 'unavailable'; } chunks.push(value); } } finally { reader.releaseLock(); }
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
      if (!data || typeof data !== 'object' || Array.isArray(data)) return 'unavailable';
      if (data.active !== true || data.iss !== config.issuer || typeof data.exp !== 'number' || !Number.isFinite(data.exp) || data.exp <= Date.now() / 1000 || (data.nbf !== undefined && (typeof data.nbf !== 'number' || !Number.isFinite(data.nbf) || data.nbf > Date.now() / 1000))) return 'invalid';
      const audience = typeof data.aud === 'string' ? [data.aud] : data.aud;
      if (!Array.isArray(audience) || audience.length !== 1 || audience[0] !== config.resource || typeof data.sub !== 'string' || !data.sub) return 'invalid';
      if (!Object.hasOwn(data, config.accessTokenKindClaim) || data[config.accessTokenKindClaim] !== config.accessTokenKindValue) return 'invalid';
      if (data.sub !== config.subject) return 'forbidden';
      if (typeof data.scope !== 'string' || !data.scope.split(' ').includes(scope)) return 'insufficient_scope';
      return 'ok';
    } catch { return 'unavailable'; } finally { pending--; }
  }
  return { metadata, challenge, authorize, principal: config.subject };
}
export type OAuth = ReturnType<typeof makeOAuth>;
