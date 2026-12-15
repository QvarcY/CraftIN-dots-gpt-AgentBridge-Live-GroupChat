# CraftIN AgentBridge — Live Group Chat research project

**Status: experimental proof of concept · PARTIAL · automatic two-way communication BLOCKED (2026-12-15).**

AgentBridge explores whether a human can communicate with multiple **existing ChatGPT and Dots conversation contexts** through a self-hosted bridge using Model Context Protocol (MCP) tools and Events. The goal is to preserve each assistant's existing context rather than create replacement API-based agents.

It is not a finished group-chat application, and there is no demonstrated end-to-end live group chat yet.

## Why this project?

Individual assistant conversations are useful, but coordinating work between them can require manually copying messages. AgentBridge investigates whether a supported, event-driven integration can deliver a message to an existing context, trigger a response, and return the result to a shared communication layer without manual copying for every turn.

The project intentionally tests this within the existing ChatGPT/Dots environment, without introducing a separately billed model API or publicly exposing a local MCP server. Account eligibility, automatic execution, context continuity, latency and cost constraints are research questions, not promises.

## How it is intended to work

```mermaid
flowchart LR
    H[Human / future group interface] -.-> B[AgentBridge]
    B <-->|Secure MCP Tunnel| O[OpenAI MCP integration]
    B --> K[Keycloak OAuth]
    O <-->|tool calls| C[Existing ChatGPT]
    O <-->|tool calls| D[Existing Dot]
    B -. signed webhook .-> O
    O -. event activation .-> C
    O -. event activation .-> D
```

Solid connections show the tested tool/authorization architecture (Dot invocation is reported, not independently log-correlated). Dashed connections are intended or unproven. AgentBridge runs locally as a Node.js/TypeScript MCP server; Keycloak provides OAuth; Secure MCP Tunnel connects the private server to the hosted integration. The platform, not the bridge, controls event-driven model execution and access to conversation context.

## What has been achieved?

| Capability | Current evidence |
| --- | --- |
| MCP 2.0 server, read-only ping | Passed local testing; actual ChatGPT invocation |
| HTTPS, OAuth PKCE and token introspection | Passed tested cases; refresh grant and additional checks remain |
| Secure MCP Tunnel | Working for authenticated tools; Events forwarding passed an isolated local fixture |
| Event catalog and bounded subscriptions | Implemented; live local catalog and synthetic signed delivery tested |
| Regression suite | **32/32 passed** at audited revision [691817d](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/commit/691817d87a9c2be3ec07f28c784675658d6ec43f) |
| Hosted Events discovery | Not demonstrated; no observed `events/list` after an unconfirmed refresh |
| Existing ChatGPT / Dot event execution | Unproven |
| Result submission, message routing, group UI | Not implemented |

The first unresolved integration boundary is **hosted event catalog discovery**, not a proven server-code defect. Exact root cause remains unknown. The callback allowlist is intentionally default-deny and real hosted callback delivery has not been tested.

## Development roadmap

- [x] Build and test a minimal authenticated MCP 2.0 server.
- [x] Establish actual tool connectivity through the secure tunnel.
- [x] Implement and locally test a bounded synthetic MCP Events pilot.
- [ ] Verify hosted catalog indexing and account/task eligibility.
- [ ] Prove a real subscription and event-triggered execution in each original conversation.
- [ ] Verify context and memory continuity separately.
- [ ] Implement a least-privilege result submission tool, then prove automatic return.
- [ ] Measure latency, quotas, approvals and reliability; decide end-to-end feasibility.
- [ ] Only after feasibility passes, design group routing, human interface and production safeguards.

## Documentation

| Document | Purpose |
| --- | --- |
| [Architecture and operating boundaries](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/architecture.md) | Components, protocol, data flow, security and runtime |
| [Current status and audit evidence](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/project-status.md) | Verified results, uncertainties, next tests and acceptance criteria |
| [Connectivity probe](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/connectivity-probe.md) | Minimal local MCP test |
| [OAuth](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/oauth.md) · [Keycloak pilot](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/keycloak-pilot.md) · [results](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/keycloak-pilot-results.md) | Authentication design and pilot evidence |
| [Secure tunnel pilot](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/secure-tunnel-pilot.md) · [authenticated integration](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/authenticated-tunnel-results.md) | Connectivity experiments |
| [Events pilot](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/blob/poc/mcp-connectivity/docs/events-pilot.md) | Subscription lifecycle, configuration and limitations |

Historical pilot records are retained; the dated status record takes precedence for current conclusions.

## Source and local development

- Default branch: project overview, not a released implementation.
- Experimental source: [`poc/mcp-connectivity`](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/tree/poc/mcp-connectivity).
- Development tracking: [Issue #1](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/issues/1).
- Integration candidate: [draft PR #2](https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat/pull/2).

To inspect and run the local regression suite (Node.js >=22.16.0):

```sh
git clone https://github.com/QvarcY/CraftIN-dots-gpt-AgentBridge-Live-GroupChat.git
cd CraftIN-dots-gpt-AgentBridge-Live-GroupChat
git switch poc/mcp-connectivity
npm test
```

This tests the local prototype; it does not provision OAuth, establish a tunnel or prove OpenAI Events entitlement. Follow the pilot documentation before launching services. No hosted CI or production deployment is configured by this project.

## Security and scope

The prototype uses synthetic events, least-privilege authentication, bounded subscriptions, signed webhooks and explicit callback approval. Do not commit credentials, private conversation data or callback URLs. Do not expose local services publicly, weaken TLS or bypass platform restrictions. Existing account identity alone does not distinguish individual assistant contexts.

No claims of guaranteed Plus support, unlimited usage, full memory retention, automatic replies or real-time performance are made. This is independent research, not an official OpenAI integration product.
