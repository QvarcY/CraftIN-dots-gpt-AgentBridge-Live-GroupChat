# Gate A: local connectivity probe

This is a deliberately small, modern-only MCP 2.0 HTTP experiment targeting protocol 2026-07-28. It implements server/discover, tools/list and tools/call. The removed legacy protocol RPC ping is not supported. The only model-callable tool is read-only ping, returning agentbridge-pong-v1. No events capability is advertised yet.

## Run locally

Requires Node.js 22.16 or later. No npm dependencies, model API key or database.

```sh
npm test
export BRIDGE_TEST_TOKEN="$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("base64url"))')"
npm start
```

Server binds to 127.0.0.1:8787. Optional PORT changes the port.

```sh
curl -sS http://127.0.0.1:8787/mcp \
  -H "Authorization: Bearer $BRIDGE_TEST_TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H 'MCP-Protocol-Version: 2026-07-28' \
  -H 'Mcp-Method: tools/call' \
  -H 'Mcp-Name: ping' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ping","arguments":{},"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientCapabilities":{}}}}'
```

Expected content text: agentbridge-pong-v1.

## Testing policy

Run tests locally with `npm test`. Do not add, enable, trigger or rerun GitHub Actions or other hosted CI without explicit repository-owner permission. The reviewed local probe passes 17 tests on Node.js 22.16.0; Node 24 was independently tested on the earlier nine-test revision only.

## Boundaries

- Static random bearer credential is for local testing only, not OAuth. Do not expose this version through a public reverse proxy or tunnel.
- No HTTPS termination, OAuth authorization server, real ChatGPT client test, event catalog or subscriptions yet.
- Only a deliberately limited subset of the modern protocol is implemented; no conformance certification, SDK compatibility guarantee or legacy lifecycle.
- No private data or actual assistant identities. Do not commit credentials.
- Next: independent review, supported OAuth resource-server integration and HTTPS, then real client connectivity tests. Gate A is not complete until tested against the intended clients.

References: [MCP HTTP transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http), [Discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover), [OpenAI MCP Events](https://developers.openai.com/plugins/build/mcp-events), [Authentication](https://developers.openai.com/plugins/build/auth).
