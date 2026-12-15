# Architecture and operating boundaries

AgentBridge is a self-hosted MCP server experiment intended to let a human and existing ChatGPT/Dot conversation contexts exchange messages through supported platform integrations. The bridge is **not** a model provider, a substitute assistant, a memory export service or a finished chat application.

## Target architecture

```mermaid
flowchart TD
    H[Human / future group interface] -. future message routing .-> B
    C[Existing ChatGPT conversation] -->|authenticated tool calls| O
    D[Existing Dot] -->|authenticated tool calls| O
    O[OpenAI hosted MCP integration] <-->|Secure MCP Tunnel| B[Local AgentBridge MCP server]
    B -->|token introspection| K[Local Keycloak]
    B -. signed event webhook: hosted callback unverified .-> O
    O -. event-triggered execution unproven .-> C
    O -. event-triggered execution unproven .-> D
```

Solid lines describe the connectivity path exercised in the pilot (the Dot invocation is independently reported, not log-correlated). Dashed lines are intended or not yet proven. The webhook is an outbound delivery path, not assumed to be reverse traffic through the tunnel. There is no direct assistant-to-assistant channel at present.

## What runs where

| Component | Role | Current implementation |
| --- | --- | --- |
| AgentBridge | Local MCP resource server and synthetic event producer | Node.js / TypeScript; `src/server.ts`, `src/events.ts` |
| Keycloak | OAuth authorization server; token issuance/introspection | Local HTTPS pilot, version 26.8.2 |
| OAuth validation | Resource, principal, issuer, scope and token-kind checks | `src/oauth.ts` |
| Secure MCP Tunnel | Connects private MCP endpoint to supported OpenAI clients | Local client v0.0.23; hosted Events path unverified |
| OpenAI platform | Plugin metadata, authorized tool invocation, event subscriptions and model execution where supported | Platform-managed; not controlled by this repository |
| Existing ChatGPT / Dot contexts | Intended recipients and future result producers | Ping tested/reported; event activation not proven |
| Persistent pilot state | Bounded subscriptions and delivery status | Private local directory outside repository |
| Human/group interface | Future message entry and visibility | Not implemented |

The local pilot uses Windows 11, Node 24.18.0, local TLS and a Keycloak development configuration. The package requires Node >=22.16.0 and uses native TypeScript stripping. These are development prerequisites, not a production deployment prescription.

## Current protocol surface

| Method | Purpose |
| --- | --- |
| `server/discover` | MCP 2.0 version and capability discovery |
| `tools/list` / `tools/call` | Discover and invoke the synthetic read-only `ping` tool |
| `events/list` | Discover the opt-in synthetic `bridge.probe.created` event |
| `events/subscribe` | Verify and create/refresh a bounded subscription |
| `events/unsubscribe` | Remove a subscription |

The protocol profile is `2026-07-28`. The current tool returns only `agentbridge-pong-v1`; it cannot send a chat message. The synthetic event is filtered by room label and carries a probe ID, not private conversation content.

## Intended message lifecycle (not implemented end to end)

1. Human or authorized producer supplies a message to the bridge.
2. Bridge identifies an authorized recipient subscription and emits a signed event.
3. OpenAI accepts the webhook and, for an eligible subscription, schedules execution in the intended context.
4. The recipient produces a response and calls a future authorized result-submission tool.
5. Bridge records the result idempotently and exposes it to the human / intended recipient according to bounded routing rules.

Only a synthetic version of the event delivery lifecycle has passed an isolated test. HTTP acceptance is not evidence of model execution. An existing conversation retaining its own context and memory is a project requirement, not a capability provided by AgentBridge itself.

## Security and operational constraints

- Local services remain private; the tunnel is the supported access path. No public inbound exposure or disabling TLS validation.
- OAuth uses PKCE S256 and introspection, least privilege and exact resource/issuer/principal/scope/token-kind checks. A shared account subject is not proof of distinct assistant identity.
- Events are opt-in. The callback hostname allowlist is default-deny, with public IPv4 DNS pinning, TLS hostname verification, no redirects and signed challenge/delivery. Confirm hostname ownership before permitting a real callback.
- Subscription expiry is bounded (maximum 15 minutes); delivery rechecks authorization. No replay guarantee; restart may lose an in-flight event. Private state and secrets stay outside Git.
- No arbitrary recipient selection, private context export, unattended reply loops or undocumented platform endpoints. Future write-back must bind the result to the authorized principal, issued probe and room, with deduplication and explicit approval handling.
- No separately billed model API, new paid infrastructure or hosted CI is required by the experimental design; actual plan eligibility and cost guarantees are not established.
- The lab's development-mode Keycloak, certificates and temporary admin setup are not production-ready.

## Development and testing

From the repository, check out the experimental branch and run the local test suite:

```sh
git switch poc/mcp-connectivity
npm test
```

Do not start a second listener on an existing live port or replace a working service merely to test documentation. The local bearer-mode probe is a synthetic development fixture, not a deployment method. Follow the [connectivity](connectivity-probe.md), [OAuth](oauth.md), [Keycloak](keycloak-pilot.md) and [Events](events-pilot.md) records for the existing lab configuration and limitations. The latest evidence and decision gates are in [project status](project-status.md).

## Repository layout

```text
src/server.ts             MCP HTTP transport and dispatch
src/oauth.ts              OAuth resource-server validation
src/events.ts             Opt-in synthetic Events pilot
scripts/run-https-lab.ts   Local HTTPS launcher
test/*.test.ts            Local server, OAuth and Events regression tests
docs/                     Pilot records, architecture and status
package.json              Runtime and local test commands
```

The implementation is on `poc/mcp-connectivity`, tracked by draft PR #2. The default branch is a project landing page, not a released implementation.
