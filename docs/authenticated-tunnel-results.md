# Authenticated existing-conversation integration — 2026-12-14

## Evidence

- Windows 11 amd64, Node 24.18.0, npm 11.16.0, Java Temurin 25.0.4.1, Keycloak 26.8.2 (download SHA256 matched release digest), tunnel-client 0.0.23.
- Owner checked out 6c7aed7: clean branch, 28/28 regression tests, exit 0.
- Reconstructed local realm imported, with separate public authorization-code PKCE S256 client and confidential introspection resource client, exact audience and access-token-only claim. Synthetic passwords and generated secret remained on host.
- Local Keycloak and MCP HTTPS listeners use loopback and local TLS trust. Node discovery HTTP 200 without disabling certificate validation. Unauthenticated MCP POST returned 401 with protected resource metadata challenge.
- Owner ran local PKCE browser test: token exchange, server/discover, tools/list and tools/call all HTTP 200; ping returned agentbridge-pong-v1. Refresh, ID and invalid tokens all HTTP 401 when presented to MCP. This is not a full refresh-grant or negative-matrix test.
- Doctor verified HTTPS target and protected resource metadata. Initial ChatGPT discovery failed because old embedded stub process still owned health port. Owner stopped it and started the actual target: new process, OAuth startup probe 401 then metadata 200/200, discovery complete, Harpoon target_count 10, readiness HTTP 200 (initialization requires auth).
- ChatGPT advanced settings then auto-discovered local browser authorization URL, tunnel-forwarded token/registration endpoints and unchanged local resource URI. User-defined public OAuth client, exact callback, PKCE S256, bridge:read, no client secret and token auth method none. No anonymous DCR enabled. Keycloak remained local; no public ingress or firewall changes requested.
- Existing ChatGPT conversation actually invoked CraftIN-AgentBridge ping and received structured text agentbridge-pong-v1. Existing Dot independently reported actual ping with same marker and no additional OAuth prompt. Dot report not corroborated with raw server logs. Shared authorization is consistent with observation; distinct agent identity is NOT established. No new hosting or credits purchased per owner workflow; billing not independently verified.

## Status

Authenticated tool connectivity passes for this local experimental configuration (ChatGPT direct invocation, Dot reviewer report). Executable source unchanged. Gate A residuals: record actual authenticated client handshake/protocol at server, verify real refresh grant and final resource binding/negative tests. Temporary admin, local certificate, development-mode Keycloak/H2 and experimental resource indicators are lab-only. Not production-ready.

## Gate B direction

Implement one bounded synthetic event on same authenticated MCP endpoint, with explicit room filter, persistent subscription state, deterministic ID scoped to principal and callback, short expiry, challenge verification, signed webhooks and no replay. Never infer separate chat identity from OAuth subject: same user may authorize both chats. Callback identity distinguishes subscriptions, not a cryptographically verified persona. Do not send private context or use self-asserted persona as an access-control boundary.

Use official MCP Events integration; distinguish event discovery, subscription acceptance, callback challenge, HTTP receipt and visible model execution. Verify in each original conversation; Work control cannot substitute. No write-back or recursive event triggers until activation tested. No external hosting, hosted CI, or default-branch merge.

Reference: https://developers.openai.com/plugins/build/mcp-events

No actual account IDs, callback URLs, credentials, private markers or raw logs included.
