# Caduceus Workbench

An interactive Billing & Webhooks API workbench powered by [AI Connect](https://github.com/tensorpass/aiconnect). Developers inspect realistic API endpoints, run guarded MCP tool calls on their own AI account (or TensorPass's free answers with a site key), and review HTTP traces and approval cards directly in the browser, with **no server-side model API key and no inference bill**.

## What it demonstrates

- **Zero-bill BYO-AI** via `@tensorpass/aiconnect` and `@tensorpass/aiconnect-react` (`AiConnectProvider`, `ConnectButton`, `AiChatPanel`, `AiSearch`)
- **Stateless Streamable HTTP MCP server** at `/api/mcp` with 6 typed tools (`get_invoice`, `list_webhook_deliveries`, `search_docs`, `replay_webhook`, `issue_refund`, `revoke_api_key`), per-IP rate limiting, 16 KB body cap, and `checkToolResult` guard checks
- **Real approval boundaries** (`lib/chatPolicy.ts`):
  - Read-only endpoints are annotated `readOnlyHint: true` and run directly
  - `replay_webhook` always pauses with a custom `approvalDetails` preview
  - `issue_refund` allows test refunds under `$50` and asks for approval at `$50+`
  - `revoke_api_key` hard-denies `sk_live_*` production keys and asks for confirmation on `sk_test_*` keys
- **Custom `renderToolResults` HTTP trace cards** with status pills, latency, collapsible JSON bodies, and copyable `curl` commands
- **Role-scoped MCP catalogs & conversation isolation**: switching between **Admin** (6 tools) and **Viewer** (3 read-only tools) updates the HttpOnly cookie, invokes `McpToolSource.authorizationChanged()`, and updates `visitor` so Admin transcripts never leak into Viewer mode
- **Serverless-friendly state**: sandbox mutations are stored as compact, zod-validated deltas inside an HttpOnly `SameSite=Lax` cookie (`caduceus_state`), so every visitor gets an isolated workspace with zero database

## Run locally

Requires Node.js 26+ (or compatible Node supporting native TS test stripping).

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

## Add your TensorPass site key

Create a free public site key so visitors without AI Wallet can try free answers right away:

```bash
npx @tensorpass/aiconnect site-key your-domain.example
```

Set `NEXT_PUBLIC_TENSORPASS_SITE_KEY=tpk_...` in `.env.local` (and in Vercel environment variables), and publish `tensorpass-key=tpk_...` in `public/.well-known/tensorpass-site.txt`.

## Verify

```bash
npm run typecheck
npm test
npm run build
```

## License

Apache-2.0
