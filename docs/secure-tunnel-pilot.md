# Secure MCP Tunnel pilot — 2026-12-14

## Observed results

- Owner ran official tunnel-client v0.0.23 (build 72a71696e39463b60e1b9a9eb87fe98d75c3aec1) on Windows. A private tunnel was created and associated with the existing ChatGPT workspace. Restricted runtime key used; no model API permissions needed for this experiment.
- Embedded MCP stub launched with loopback health listener. Owner supplied terminal output: both /healthz and /readyz returned HTTP 200 (live and ready). OAuth plaintext discovery warnings did not prevent readiness. No plaintext override applied.
- Custom test plugin connected using Tunnel and no application authentication. It exposed only the embedded synthetic demo tools, not AgentBridge.
- Existing ChatGPT conversation actually invoked server_info, echo and uppercase: all three returned the expected values, including the exact synthetic echo and uppercase transformation. server_info reported mcp-stub v0.1.0.
- Existing Dot conversation independently reported the same three successful invocations with a distinct synthetic marker. This is a reviewer report, not independently corroborated by raw server-side call logs.
- No new hosting or API credits purchased, according to owner workflow. This does not establish a pricing guarantee or final billing result.

No real tunnel IDs, account IDs, keys, private markers, raw logs or user-specific details are included here.

## Scope of proof

Transport and existing-conversation tool invocation verified (ChatGPT directly; Dot reviewer report). AgentBridge itself has not yet been connected to the tunnel. Application OAuth, subscription discovery, webhook acceptance, existing-context execution, and automatic write-back remain untested. Keep #1 open; no production readiness claim.

## Next isolated test

1. Preserve the running demo and sanitized evidence. Verify local Node >=22.16.0 and Java compatibility; run the existing 28 regression tests on the Windows host. Reconstruct the prior Keycloak pilot locally with new synthetic credentials.
2. Before any external issuer exposure, choose an owner-approved HTTPS authorization endpoint. Secure MCP Tunnel forwards MCP and discovery traffic, but does not automatically make browser authorization or arbitrary OAuth endpoints reachable. Prefer an existing resource/free option; do not purchase infrastructure or use an insecure development issuer in public.
3. Confirm the exact client-facing OAuth resource identifier and resource metadata rewriting for the installed tunnel-client version. The current AgentBridge requires canonical HTTPS resource path /mcp; the tunnel connector has an OpenAI-hosted route of the form /v1/mcp/{tunnel_id}. Do not assume the provider receives one or the other. Inspect actual authorization/token resource parameters with sanitized diagnostics; do not weaken issuer, audience or subject checks to get a passing test.
4. Use a separate isolated test configuration/plugin for OAuth if feasible; never route the local static-token test mode through a tunnel. Bind the app to loopback; configure a proper issuer with exact redirect URI, PKCE S256, restricted clients, expected token-kind claim, resource-bound access tokens and private admin access. Verify required metadata GET and challenge forwarding. Verify no-auth attempts fail, then authenticate and invoke ping separately in the existing ChatGPT and Dot contexts. Record actual client protocol version and tool metadata behavior.
5. Only after successful authenticated connectivity, implement/test the bounded event probe described in #1. HTTP delivery acknowledgement is not proof of model execution. Do not implement unbounded chat loops or UI before the activation and automatic return gates pass.

## References

- https://developers.openai.com/api/docs/guides/secure-mcp-tunnels
- https://github.com/openai/tunnel-client/blob/master/docs/connectors.md (rolling documentation; verify against installed version)
- https://developers.openai.com/plugins/build/auth
- https://developers.openai.com/plugins/build/mcp-events

Local testing only; no hosted CI, no public deployment, no change to default branch. The current executable sources and tests were not modified in this evidence update.
