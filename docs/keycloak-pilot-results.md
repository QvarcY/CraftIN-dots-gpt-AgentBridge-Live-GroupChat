# Keycloak pilot results — 2026-12-13

Status: reported PASS for the isolated issuer-to-resource-server integration; not a full OAuth conformance certification, OpenAI client test, or production approval.

Source: independent reviewer report supplied by repository owner. Tested AgentBridge commit: `72cb607391048184e2d9e421bc4567682a1cbfac`. Keycloak 26.8.2; Node.js 24.24.0; trusted local HTTPS; resource `https://localhost:18444/mcp`. The reviewer reports a clean, unchanged source tree, 28/28 local regression tests, no hosted CI, no public exposure, and teardown of the test environment. A reconstructed reproducibility kit and sanitized verification output were subsequently supplied by the owner; see the addendum below. The original instance export and raw logs are unavailable. The maintainer has not independently reproduced the live-issuer run.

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

Preserve the supplied reconstructed kit and its sanitized reproducibility record. No credentials, real subject IDs, codes, cookies, tokens or private account data. Re-run the negative matrix against the final deployment configuration. Investigate the authorization-stage resource behavior, retaining fail-closed token exchange and Bridge audience validation. Confirm security-supported release before public testing.

Obtain explicit owner approval for a disposable HTTPS test deployment. Confirm actual OpenAI client registration/redirect configuration and separately test the existing ChatGPT conversation and Dot: login, discovery, tools/list and actual authenticated ping. No Events or write tools before Gate A is complete. No production infrastructure changes, hosted CI or public anonymous DCR.

Reference: [Keycloak MCP authorization server guide](https://www.keycloak.org/securing-apps/mcp-authz-server); [26.8.2 HardcodedClaim mapper](https://github.com/keycloak/keycloak/blob/26.8.2/services/src/main/java/org/keycloak/protocol/oidc/mappers/HardcodedClaim.java).

## Reproducibility kit review

The owner supplied a six-file ZIP, SHA-256 `2f9bc94198edff315b28d4660c771bc0e0336e76c1e94e6c140ead3210d2b7dc`. It includes README.md, bridge-final-realm.json, .env.example, run-local.sh, verify.py and verification.txt. The ZIP is not committed here. It contains reconstructed synthetic fixtures, not the original realm export. Review verified archive CRCs, Bash syntax, Python compilation and JSON parsing. The pinned Keycloak distribution SHA-256 matches the published release asset digest. The maintainer's environment cannot resolve github.com for downloading the distribution, so the real-issuer test was not rerun here.

The kit reports a fresh 28/28 regression run and successful live OAuth/ping matrix on Node 24.24.0, Java 21.0.13.1 and Keycloak 26.8.2 with resource-indicators:v1. The script generates temporary credentials and local TLS material and uses loopback. The included realm has one public PKCE S256 client, one confidential introspection resource client, two synthetic users, a bridge:read optional scope and three explicit mappers (audience, subject, token kind). No actual credentials are included.

### Before external client testing

- The Python TLS proxy is a lab-only POST forwarder: it does not forward metadata GET or upstream WWW-Authenticate/Retry-After headers. Use a proper reverse proxy and verify the unauthenticated challenge and metadata discovery through it before testing OpenAI.
- Do not expose start-dev, the temporary H2 lab database, the lab callback URL or generated local CA. Use the actual registered client redirect URI and trusted TLS. Keep administrative interfaces and application ports private.
- Replace the 18-second laboratory access-token lifetime with a bounded interactive-test lifetime and verify refresh behavior. Retest the negative matrix.
- Extend the resource tests to omitted resource (both authorization and token exchange), a different registered resource and refresh resource binding; the supplied realm has only one registered resource. These are additional checks, not claimed PASS results. Record authorization-stage behavior separately.
- Test actual account/client entitlement, registration mode, advertised OIDC scopes and MCP handshake. Secure MCP Tunnel is an alternative to public MCP exposure if available on the target surface, but OAuth issuer reachability and compatibility must still be verified.
- Obtain owner approval before any deployment or infrastructure modification. No new application source changes, Events or hosted CI.
