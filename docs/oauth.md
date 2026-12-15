# OAuth resource server experiment

The default local test token mode is unchanged. Never expose that mode through a reverse proxy or tunnel. OAuth mode implements protected resource metadata (RFC 9728) and authenticated token introspection (RFC 7662), not an authorization server. Both modes bind to loopback.

Required environment variables for OAuth mode:
- BRIDGE_AUTH_MODE=oauth
- BRIDGE_RESOURCE: canonical HTTPS MCP URL ending in /mcp.
- BRIDGE_ISSUER: trusted OAuth issuer URL, exact match to the introspection response.
- BRIDGE_INTROSPECTION_URL: configured HTTPS token introspection endpoint; redirects are rejected.
- BRIDGE_INTROSPECTION_CLIENT_ID and BRIDGE_INTROSPECTION_CLIENT_SECRET: confidential introspection credentials (HTTP Basic).
- BRIDGE_ALLOWED_SUBJECT: one authorized user subject identifier.
- BRIDGE_ACCESS_TOKEN_KIND_CLAIM and BRIDGE_ACCESS_TOKEN_KIND_VALUE: provider-specific, documented introspection claim and exact string value that identify access tokens only. Both are required; there is no default. The synthetic tests use token_use=access; this is NOT a Keycloak compatibility claim. RFC 7662 token_type and token_type_hint do not prove token kind. Missing or different values fail closed. Verify the actual provider's claim with real access, refresh and ID tokens before exposure.

The provider must support authorization code with PKCE S256, OAuth discovery, resource indicators, a compatible ChatGPT client registration method, and introspection returning active, iss, aud (exactly the MCP resource), sub, exp and scope including bridge:read. These claims are deliberately required; RFC 7662 alone does not guarantee their presence. Keycloak 26.8.2 is the first locally validated candidate, per the independent reviewer report; OpenAI client compatibility remains untested. See [pilot results](keycloak-pilot-results.md). No tokens or secrets in Git or logs. No automatic discovery from untrusted token input.

GET /.well-known/oauth-protected-resource/mcp is public metadata. Unauthenticated MCP POST returns 401 with the metadata challenge; wrong subject returns 403 without an OAuth scope challenge; missing scope returns 403 with insufficient_scope. Invalid token kind returns 401. Provider failures return 503. Malformed/missing bearer headers do not consume introspection credits. Per-process token bucket allows burst 60, sustained 1/s, max four concurrent introspections, five-second outbound timeout; this is a prototype guard, not distributed or per-user production rate limiting. No introspection cache.

Local tests use synthetic mocked provider responses, not a real OAuth login. Run npm test; 28/28 passed on Node 22.16.0 after the second audit corrections; the independent reviewer subsequently reported 28/28 on Node 24.24.0 and successful real Keycloak integration at 72cb607. No GitHub Actions, hosted CI or reruns without explicit owner approval.

Before exposure: obtain the sanitized reproducibility record, verify the final issuer configuration and negative tests, obtain owner approval, configure an isolated HTTPS reverse proxy with request limits and credential-safe logging, and perform separate ChatGPT and Dot login and connectivity tests. No Events or write tools implemented. Gate A remains open.

References: https://developers.openai.com/plugins/build/auth ; https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization ; https://www.rfc-editor.org/rfc/rfc9728.html ; https://www.rfc-editor.org/rfc/rfc7662.html
