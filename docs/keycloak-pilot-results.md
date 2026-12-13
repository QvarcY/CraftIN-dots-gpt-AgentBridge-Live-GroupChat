# Keycloak pilot results — 2026-12-13

Status: reported PASS for the isolated issuer-to-resource-server integration; not a full OAuth conformance certification, OpenAI client test, or production approval.

Source: independent reviewer report supplied by repository owner. Tested AgentBridge commit: `72cb607391048184e2d9e421bc4567682a1cbfac`. Keycloak 26.8.2; Node.js 24.24.0; trusted local HTTPS; resource `https://localhost:18444/mcp`. The reviewer reports a clean, unchanged source tree, 28/28 local regression tests, no hosted CI, no public exposure, and teardown of the test environment. Raw logs, commands and realm export have not yet been supplied; the maintainer has not independently reproduced this live-issuer run.

## Reported observations

| Check | Result |
| --- | --- |
| Valid access token | server/discover, tools/list and tools/call returned HTTP 200; ping returned agentbridge-pong-v1 |
| Resource binding | Sole audience was the exact resource URI |
| Unknown or changed resource at token exchange | HTTP 400 invalid_target, including a change to another registered resource |
| Unknown resource at authorization | Authorization code was issued; token exchange rejected it. This differs from the documented expectation; do not claim enforcement at both steps |
| PKCE | Missing challenge or plain rejected before code issuance; missing/wrong verifier returned 400 invalid_grant; valid S256 issued real access, refresh and ID tokens |
| Introspection | Separate confidential client using HTTP Basic; incorrect secret returned 401 |
| Multiple audiences | Two audience mappers yielded two audiences; Bridge rejected the token. Single-audience configuration succeeded |
| Invalid, expired, revoked, refresh and ID tokens | Bridge returned 401 |
| Other subject or missing bridge:read | Bridge returned 403 |
| Issuer stopped | Bridge returned 503 (fail closed) |

## Configuration contract demonstrated

- Confidential introspection resource client: client_id and resource_url both equal the exact MCP HTTPS URI. Separate from interactive OAuth client.
- Only one effective resource audience mapper; do not disable audience enforcement or loosen Bridge's exact-audience requirement.
- Explicitly include sub in introspection; it was initially absent.
- Keycloak default access-token response contained typ=Bearer and token_type=Bearer, not token_use=access. A Hardcoded Claim mapper added bridge_token_kind=access to access tokens and introspection, not ID tokens. Actual refresh and ID tokens returned only active=false for the tested resource client. These findings are configuration-specific, not Keycloak defaults.
- Set BRIDGE_ACCESS_TOKEN_KIND_CLAIM=bridge_token_kind and BRIDGE_ACCESS_TOKEN_KIND_VALUE=access for this configuration.
- Do not use the introspection client's secret in the OpenAI OAuth client settings.

## Remaining gates

Obtain a sanitized reproducibility record: exact Keycloak version/build, enabled feature flags, realm/client/scope/mapper settings, startup and local test commands, sanitized results, and teardown steps. No credentials, real subject IDs, codes, cookies, tokens or private account data. Re-run the negative matrix against the final deployment configuration. Investigate the authorization-stage resource behavior, retaining fail-closed token exchange and Bridge audience validation. Confirm security-supported release before public testing.

Obtain explicit owner approval for a disposable HTTPS test deployment. Confirm actual OpenAI client registration/redirect configuration and separately test the existing ChatGPT conversation and Dot: login, discovery, tools/list and actual authenticated ping. No Events or write tools before Gate A is complete. No production infrastructure changes, hosted CI or public anonymous DCR.

Reference: [Keycloak MCP authorization server guide](https://www.keycloak.org/securing-apps/mcp-authz-server); [26.8.2 HardcodedClaim mapper](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/HardcodedClaim.java).
