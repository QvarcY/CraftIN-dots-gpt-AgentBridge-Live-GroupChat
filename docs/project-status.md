# Project status and verification record

**Snapshot:** 2026-12-15. **Overall: PARTIAL. Original-context automatic two-way communication: BLOCKED.**

This record summarizes the independent local integration audit of source revision [`691817d`](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/commit/691817d87a9c2be3ec07f28c784675658d6ec43f) (full SHA: `691817d87a9c2be3ec07f28c784675658d6ec43f`). It is a sanitized account of reported observations, not a fresh rerun of the Windows tests. Documentation commits after that revision do not imply additional testing. Earlier pilot records remain historical evidence.

## Evidence matrix

| Stage | Status | Evidence / limitation |
| --- | --- | --- |
| Local MCP 2.0 server | PASS | Node 24.18.0; `npm test`: 32/32 passed, no skips. |
| Local HTTPS and OAuth | PASS for tested cases | TLS validation enabled; metadata, PKCE S256 exchange and authenticated discovery/list HTTP 200; unauthenticated requests 401. Earlier pilot rejected refresh, ID and invalid tokens as bearer credentials. Real refresh grant and full resource-binding checks remain open. |
| Existing ChatGPT tool invocation | PASS | Real authenticated `ping` returned `agentbridge-pong-v1`; audit session also invoked it. |
| Existing Dot tool invocation | REPORTED PASS | Dot reported the same result; not independently correlated with raw server logs. |
| Installed tunnel client | PASS, isolated scope | v0.0.23+72a71696e39463b60e1b9a9eb87fe98d75c3aec1; local fixture forwarded discovery, list, subscribe and unsubscribe. Hosted transport of Events is unverified. |
| Local event catalog | PASS | Live authenticated `server/discover` and `events/list` returned HTTP 200 and expected envelopes. |
| Local subscription and signed delivery | PASS, synthetic scope | Isolated fixture used synthetic authorization/receiver; one signed challenge and matching event; zero events for another room or after unsubscribe. |
| Hosted plugin event indexing | BLOCKED | No observed `events/list` during one unconfirmed refresh attempt; event absent from visible catalog. |
| Real platform subscription / callback | NOT TESTED | Zero active subscriptions in both test rooms. Callback allowlist intentionally empty. |
| Existing conversation execution | UNPROVEN | Neither original conversation has shown a real event-triggered probe ID. |
| Automatic result write-back | NOT IMPLEMENTED | Only the read-only ping tool exists. |
| Live group chat / UI | NOT IMPLEMENTED | No message routing, human-facing group interface or measured real-time behavior. |

## Audit observations

Live direct HTTPS: MCP protocol `2026-07-28`; JSON-RPC response IDs preserved; success envelopes included `resultType: complete`, server information, and for discovery, capabilities `{"tools": {}, "events": {}}`. Event catalog: `bridge.probe.created`, webhook delivery, required `room_id` filter (`chatgpt-probe` or `dot-probe`), payload with `room_id` and `probe_id`. These room labels do not establish distinct authenticated agent identities.

Tunnel health and readiness returned HTTP 200. Cumulative tunnel method counters before and after the single refresh attempt:

| Method | Before | After |
| --- | --- | --- |
| server/discover | 1 × 200; 2 × 503 | unchanged |
| tools/list | 1 × 200 | unchanged |
| tools/call | 5 × 200; 4 × 503 | unchanged |
| events/*, initialize | no series | no series |

The refresh UI did not confirm successful completion. The time and cause of historical 503 responses are unknown. Absence of counters does not establish that the platform deliberately blocked a request or that the refresh began.

Audit commands (sanitized): `git rev-parse --show-toplevel HEAD`, `git status --short --branch`, `node --version`, `npm test`, `tunnel-client --version`, local health/readiness/metrics HTTP requests, and two independent audit scripts (wire audit and isolated tunnel fixture). The latter scripts were outside the repository; their source and raw logs are not published here. Consequently these reported audit results are not fully reproducible from this repository alone.

## Ranked hypotheses, not established root causes

1. Existing plugin metadata was not successfully refreshed (or was indexed before Events were enabled).
2. Hosted platform indexing, account entitlement or conversation/task eligibility differs from the intended configuration.
3. A local protocol/forwarding incompatibility remains possible but is less supported by the successful direct and isolated tests.

An empty callback hostname allowlist is not a catalog blocker. It intentionally rejects unapproved subscription callbacks with the implemented `-32015` / `callback_host_not_allowed` path. No real subscription has reached that path. Do not loosen the policy merely to diagnose indexing.

The audit found no catalog-envelope defect explaining the observation. It noted a difference between the OpenAI guide's verification error code and the MCP Events extension draft; this affects subscription, not discovery. The local tunnel implementation's forwarding path did not show an Events method exclusion. Neither finding proves compatibility with the hosted platform.

## Next experiments (in order)

1. Confirm a completed catalog refresh while observing sanitized tunnel method counters; inspect whether the event appears. If needed, use one separately registered test connection to the same server as an isolated diagnostic control, without removing the working connection. A new connection is not a replacement for the existing contexts.
2. If a confirmed refresh/control still produces no event catalog request, escalate to OpenAI with revision, client version, sanitized discovery/list responses and before/after counters. Ask about Events entitlement, cloud task eligibility and tunnel-connected plugin indexing. No local rewrite without evidence.
3. Once the event is exposed, request one bounded subscription per original context. Confirm any actual callback hostname through an authoritative source before operator approval. Preserve exact allowlist, TLS checks and authorization.
4. Trigger one synthetic event per original context. Observe subscription, challenge, HTTP receipt and visible unique probe ID separately. Stop monitoring after the test. Verify pre-existing conversation context and memory separately with benign synthetic markers; a new Work chat is a control only.
5. Only after original-context execution passes, implement a least-privilege result submission tool bound to the issued probe, room and principal. Verify server receipt, confirmation requirements, idempotency, expiry, revocation and no feedback loops.
6. Measure actual end-to-end delay, delivery reliability and practical quotas. Decide feasibility before group-message routing, UI or production deployment.

**Acceptance:** both original contexts can be activated and return a result without per-message manual intervention. If either is unsupported, record a failed or partial requirement rather than substituting another agent or claiming equivalent behavior.

## Open platform questions

- Does the tested account/connection support catalog discovery for Events through Secure MCP Tunnel?
- Which existing conversations can create an eligible event-driven cloud task? Can both original contexts be retained?
- Does the actual callback destination satisfy the existing security policy?
- Does automatic execution preserve the intended conversation context and separately the intended memory?
- Can the assistant submit a result without a confirmation click for each message? What latency, rate, lifetime and approval constraints apply?

## References and history

- [Connectivity probe](connectivity-probe.md)
- [OAuth](oauth.md), [Keycloak pilot](keycloak-pilot.md), [Keycloak results](keycloak-pilot-results.md)
- [Secure tunnel pilot](secure-tunnel-pilot.md), [Authenticated integration](authenticated-tunnel-results.md)
- [Events pilot](events-pilot.md)
- [Architecture](architecture.md)
- [Tracking issue #1](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/issues/1) and [draft PR #2](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/pull/2)
- [OpenAI MCP Events](https://developers.openai.com/plugins/build/mcp-events), [connect and test](https://developers.openai.com/plugins/deploy/connect-chatgpt), [custom MCP availability](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)

The platform documentation references are those used by the audit; account-specific access is still unverified. No credentials, account identifiers, raw logs, callback URLs or private conversation content are included.
