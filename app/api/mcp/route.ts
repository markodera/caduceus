// Stateless Streamable HTTP MCP server for Caduceus at /api/mcp.
// Read-only tools are exposed in both Viewer and Admin roles and annotated readOnlyHint: true.
// Mutating tools are only listed in Admin mode and also enforce role and policy checks server-side.
// Uses enableJsonResponse so Set-Cookie is always attached after a mutation completes; every tool settles in < 5 ms.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { checkToolResult } from '@tensorpass/aiconnect/guards';
import { z } from 'zod';
import { searchDocs } from '../../../lib/apiDocs.ts';
import { CADUCEUS_GUARDS } from '../../../lib/chatPolicy.ts';
import { createRateLimit, tooManyRequests, visitorAddress } from '../../../lib/rateLimit.ts';
import {
  getInvoiceAction, issueRefundAction, listDeliveriesAction, replayWebhookAction, revokeApiKeyAction,
} from '../../../lib/sandbox.ts';
import type { ActionResult, WorkspaceDeltas } from '../../../lib/sandbox.ts';
import { isHttpsRequest, readWorkspaceDeltas, serializeWorkspaceCookie } from '../../../lib/workspaceCookie.ts';

const MAX_BODY_BYTES = 16_384;
const READ_ONLY = { readOnlyHint: true, openWorldHint: false };
const MUTATING = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const rateLimit = createRateLimit({ limit: 60, windowMs: 60_000 });

function checkedText(payload: unknown, isError = false) {
  const serialized = JSON.stringify(payload);
  if (!checkToolResult(serialized, CADUCEUS_GUARDS).ok) {
    return { content: [{ type: 'text' as const, text: JSON.stringify({ error: 'Result blocked by policy.' }) }], isError: true };
  }
  return { content: [{ type: 'text' as const, text: serialized }], isError };
}

function createCaduceusServer(initial: WorkspaceDeltas, onUpdate: (next: WorkspaceDeltas) => void): McpServer {
  let current = initial;
  const apply = (result: ActionResult) => {
    current = result.deltas;
    if (result.trace.mutated) {
      onUpdate(current);
    }
    return checkedText(result.trace, result.isError === true);
  };

  const server = new McpServer({ name: 'caduceus', version: '0.1.0' });

  server.registerTool('get_invoice', {
    title: 'Retrieve an invoice',
    description: 'Fetch status, amount, refunded total, customer info, and failure reason for one invoice ID '
      + '(such as inv_1042, inv_1041, inv_1040, or inv_1039).',
    inputSchema: {
      invoiceId: z.string().min(1).max(64).describe('Invoice identifier, for example inv_1042.'),
    },
    annotations: READ_ONLY,
  }, async ({ invoiceId }) => apply(getInvoiceAction(current, invoiceId)));

  server.registerTool('list_webhook_deliveries', {
    title: 'List webhook deliveries',
    description: 'List outbound webhook attempts with HTTP status codes, latencies, and target URLs. '
      + 'Optionally filter by invoiceId or status.',
    inputSchema: {
      invoiceId: z.string().min(1).max(64).optional().describe('Filter deliveries for a single invoice ID.'),
      status: z.enum(['delivered', 'failed']).optional().describe('Filter by delivery outcome.'),
    },
    annotations: READ_ONLY,
  }, async ({ invoiceId, status }) => apply(listDeliveriesAction(current, { invoiceId, status })));

  server.registerTool('search_docs', {
    title: 'Search API documentation',
    description: 'Search the Acme Billing API reference for endpoint paths, error codes, webhook retry rules, '
      + 'refund limits, and key revocation policies.',
    inputSchema: {
      query: z.string().min(1).max(160).describe('Keywords such as card_declined, 500, refund, or sk_live.'),
    },
    annotations: READ_ONLY,
  }, async ({ query }) => {
    const matches = searchDocs(query);
    return checkedText({
      kind: 'http_trace',
      method: 'GET',
      path: `/v1/docs/search?query=${encodeURIComponent(query)}`,
      httpStatus: 200,
      latencyMs: 18,
      curl: `curl "https://api.acme-billing.example/v1/docs/search?query=${encodeURIComponent(query)}"`,
      body: { count: matches.length, matches },
      summary: `Found ${matches.length} docs match${matches.length === 1 ? '' : 'es'}`,
    });
  });

  if (initial.role === 'admin') {
    server.registerTool('replay_webhook', {
      title: 'Replay a webhook delivery',
      description: 'Resend a webhook delivery to its configured HTTPS endpoint (for example del_902 or del_896).',
      inputSchema: {
        deliveryId: z.string().min(1).max(64).describe('Delivery identifier, for example del_902.'),
      },
      annotations: MUTATING,
    }, async ({ deliveryId }) => apply(replayWebhookAction(current, deliveryId)));

    server.registerTool('issue_refund', {
      title: 'Issue an invoice refund',
      description: 'Issue a partial or full refund in cents for an invoice. Amounts under 5000 cents run directly '
        + 'in Admin mode; 5000 cents or more require human approval.',
      inputSchema: {
        invoiceId: z.string().min(1).max(64).describe('Invoice identifier to refund, for example inv_1042.'),
        amountCents: z.number().int().positive().describe('Refund amount in cents (e.g. 1200 for $12.00).'),
        reason: z.string().max(160).optional().describe('Short audit reason for the refund.'),
      },
      annotations: MUTATING,
    }, async ({ invoiceId, amountCents, reason }) => apply(issueRefundAction(current, invoiceId, amountCents, reason)));

    server.registerTool('revoke_api_key', {
      title: 'Revoke an API key',
      description: 'Revoke a test API key (sk_test_*). Production keys (sk_live_*) are denied by policy.',
      inputSchema: {
        keyId: z.string().min(1).max(64).describe('API key identifier, for example sk_test_old or sk_live_prod_99a.'),
      },
      annotations: DESTRUCTIVE,
    }, async ({ keyId }) => apply(revokeApiKeyAction(current, keyId)));
  }

  return server;
}

export async function POST(request: Request): Promise<Response> {
  const decision = rateLimit(visitorAddress(request.headers));
  if (!decision.ok) {
    return tooManyRequests(decision.retryAfterSeconds);
  }
  const { deltas, isNew } = readWorkspaceDeltas(request);
  let latest = deltas;
  let mutated = false;

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_BODY_BYTES,
  });
  await createCaduceusServer(deltas, (next) => {
    latest = next;
    mutated = true;
  }).connect(transport);

  const response = await transport.handleRequest(request);
  if (!isNew && !mutated) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.append('set-cookie', serializeWorkspaceCookie(latest, isHttpsRequest(request)));
  return new Response(response.body, { status: response.status, headers });
}

function methodNotAllowed(): Response {
  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: 'POST' } });
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
