# Keycloak compatibility gate (local pilot reported PASS; not deployed)

Keycloak 26.8.2 passed the reported isolated pilot at 72cb607; see [pilot results and limitations](keycloak-pilot-results.md). It is not an accepted production dependency. Its RFC 8707 support is version-dependent and experimental in relevant versions; verify the exact supported, security-patched release and feature flag before installing. Do not substitute static audience mapping for proof that resource is validated. The earlier review proposed a resource client whose client ID and resource_url both equal the exact MCP HTTPS URL; verify this with the selected release and do not disable audience enforcement.

## Isolated local laboratory

Use a disposable host or local VM, loopback-only listeners, test realm, synthetic account and two distinct OAuth client registrations: a predefined authorization-code client with exact registered callback and enforced PKCE S256 (no wildcard, password grant, implicit or anonymous registration); a confidential resource client for HTTP Basic introspection (no interactive login). Use local trusted TLS, exact issuer and resource identifiers; no certificate-verification bypass. Do not copy real credentials or client data. No external CI. The development database is disposable only.

## Acceptance checks with the actual issuer

1. Read OAuth discovery and confirm S256 and token authentication method. Capture sanitized evidence that resource is enforced in authorization and token exchange; reject an unknown or mismatched resource and a wrong/missing verifier. No token or authorization code logging.
2. Confirm active access token has exact issuer, sole audience equal to resource URL, subject, exp, bridge:read scope and an issuer-documented access-token-only kind claim/value. Configure the two new Bridge kind variables only after verification. Do not infer token kind from token_type=Bearer or a decoded unverified JWT.
3. Exercise real access, ID and refresh tokens against introspection and Bridge. Require rejection of the latter two even with token_type_hint=access_token. Check wrong audience, expired and revoked token, wrong subject, missing scope and provider outage. Confirm discovery/tools/list/tools/call ping with a valid token.
4. Record version, pass/fail and sanitized claims, not secrets. Do not weaken validation if the provider fails. Consider Logto with verified JWKS validation only as a separate fallback, not another parallel transport.

## After local PASS, with owner approval only

One isolated HTTPS proxy, e.g. auth-test.example.invalid and bridge-test.example.invalid, application ports private, admin interface private, request/body/connection limits and logs without credentials or codes. Bridge only exposes /mcp and resource metadata. Register the actual redirect URI shown by the relevant OpenAI client; never guess it. No public anonymous DCR. Test ChatGPT and existing Dot separately. No Events or write tools before Gate A. No public deployment until real issuer checks pass.

References: https://www.keycloak.org/securing-apps/mcp-authz-server ; https://www.keycloak.org/securing-apps/oidc-layers ; https://developers.openai.com/plugins/build/auth ; https://www.rfc-editor.org/rfc/rfc8707.html ; https://www.rfc-editor.org/rfc/rfc7662.html ; https://www.rfc-editor.org/rfc/rfc7636.html
