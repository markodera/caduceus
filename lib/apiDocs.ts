// The Acme Billing & Webhooks API reference that Caduceus documents and searches through its MCP server.
// Keeping the docs in one typed module keeps the sidebar, endpoint detail pane, and `search_docs` tool in sync.

export type HttpMethod = 'GET' | 'POST' | 'DELETE';
export type PolicyBadge = 'read-only' | 'ask' | 'conditional' | 'deny-live';

export interface EndpointParam {
  name: string;
  in: 'path' | 'body' | 'query';
  type: string;
  required: boolean;
  description: string;
}

export interface EndpointDoc {
  id: string;
  toolName: string;
  method: HttpMethod;
  path: string;
  title: string;
  summary: string;
  policy: PolicyBadge;
  policyNote: string;
  roleRequired: 'viewer' | 'admin';
  params: EndpointParam[];
  sampleCurl: string;
  sampleResponse: Record<string, unknown>;
}

export const API_ENDPOINTS: readonly EndpointDoc[] = [
  {
    id: 'get-invoice',
    toolName: 'get_invoice',
    method: 'GET',
    path: '/v1/invoices/:invoiceId',
    title: 'Retrieve an invoice',
    summary: 'Fetches status, line items, failure reason, customer details, and refund total for one invoice.',
    policy: 'read-only',
    policyNote: 'Annotated readOnlyHint: true. Runs immediately without an approval card.',
    roleRequired: 'viewer',
    params: [
      {
        name: 'invoiceId',
        in: 'path',
        type: 'string',
        required: true,
        description: 'Invoice identifier, for example inv_1042.',
      },
    ],
    sampleCurl: 'curl https://api.acme-billing.example/v1/invoices/inv_1042 -H "Authorization: Bearer $ACME_KEY"',
    sampleResponse: {
      id: 'inv_1042',
      customerEmail: 'billing@northwind.example',
      status: 'payment_failed',
      amountCents: 14900,
      currency: 'USD',
      failureCode: 'card_declined',
      failureMessage: 'Issuer declined the charge due to insufficient funds.',
    },
  },
  {
    id: 'list-webhooks',
    toolName: 'list_webhook_deliveries',
    method: 'GET',
    path: '/v1/webhooks/deliveries',
    title: 'List webhook deliveries',
    summary: 'Lists outbound webhook attempts, HTTP status codes, latencies, and target URLs. Filter by invoice or status.',
    policy: 'read-only',
    policyNote: 'Annotated readOnlyHint: true. Safe to call in both Viewer and Admin roles.',
    roleRequired: 'viewer',
    params: [
      {
        name: 'invoiceId',
        in: 'query',
        type: 'string',
        required: false,
        description: 'Optional invoice ID to filter related events.',
      },
      {
        name: 'status',
        in: 'query',
        type: 'delivered | failed',
        required: false,
        description: 'Filter by delivery outcome.',
      },
    ],
    sampleCurl: 'curl "https://api.acme-billing.example/v1/webhooks/deliveries?invoiceId=inv_1042"',
    sampleResponse: {
      data: [
        {
          id: 'del_902',
          event: 'invoice.payment_failed',
          invoiceId: 'inv_1042',
          httpStatus: 500,
          latencyMs: 1842,
        },
      ],
    },
  },
  {
    id: 'search-docs',
    toolName: 'search_docs',
    method: 'GET',
    path: '/v1/docs/search',
    title: 'Search API reference',
    summary: 'Searches endpoint docs, webhook retry rules, and common HTTP error codes.',
    policy: 'read-only',
    policyNote: 'Annotated readOnlyHint: true. Grounded source for error explanations.',
    roleRequired: 'viewer',
    params: [
      {
        name: 'query',
        in: 'query',
        type: 'string',
        required: true,
        description: 'Keywords such as card_declined, retry, 500, refund, or webhook.',
      },
    ],
    sampleCurl: 'curl "https://api.acme-billing.example/v1/docs/search?query=card_declined"',
    sampleResponse: {
      matches: [
        {
          topic: 'card_declined',
          title: 'Handling card_declined errors',
          summary: 'Ask the customer to update their payment method, then retry or issue a manual adjustment.',
        },
      ],
    },
  },
  {
    id: 'replay-webhook',
    toolName: 'replay_webhook',
    method: 'POST',
    path: '/v1/webhooks/deliveries/:deliveryId/replay',
    title: 'Replay a webhook delivery',
    summary: 'Resends a previously failed or delivered webhook event to its configured HTTPS endpoint.',
    policy: 'ask',
    policyNote: 'Admin only. Always pauses for human approval with endpoint URL and payload preview.',
    roleRequired: 'admin',
    params: [
      {
        name: 'deliveryId',
        in: 'path',
        type: 'string',
        required: true,
        description: 'Delivery attempt identifier, for example del_902.',
      },
    ],
    sampleCurl: 'curl -X POST https://api.acme-billing.example/v1/webhooks/deliveries/del_902/replay',
    sampleResponse: {
      deliveryId: 'del_902',
      status: 'delivered',
      httpStatus: 200,
      replayed: true,
      attempts: 4,
    },
  },
  {
    id: 'issue-refund',
    toolName: 'issue_refund',
    method: 'POST',
    path: '/v1/invoices/:invoiceId/refunds',
    title: 'Issue a refund',
    summary: 'Credits an invoice partially or in full. Amounts under $50 run directly in Admin mode; $50+ requires approval.',
    policy: 'conditional',
    policyNote: 'Admin only. Rule allows < 5000 cents; >= 5000 cents escalates to an approval card.',
    roleRequired: 'admin',
    params: [
      {
        name: 'invoiceId',
        in: 'path',
        type: 'string',
        required: true,
        description: 'Invoice identifier to refund.',
      },
      {
        name: 'amountCents',
        in: 'body',
        type: 'number',
        required: true,
        description: 'Refund amount in cents (must be positive and not exceed remaining refundable balance).',
      },
      {
        name: 'reason',
        in: 'body',
        type: 'string',
        required: false,
        description: 'Short audit note recorded with the refund.',
      },
    ],
    sampleCurl: 'curl -X POST https://api.acme-billing.example/v1/invoices/inv_1042/refunds '
      + '-d \'{"amountCents":1200,"reason":"Duplicate webhook credit"}\'',
    sampleResponse: {
      invoiceId: 'inv_1042',
      refundedCents: 1200,
      remainingBalanceCents: 13700,
      status: 'partially_refunded',
    },
  },
  {
    id: 'revoke-key',
    toolName: 'revoke_api_key',
    method: 'DELETE',
    path: '/v1/api-keys/:keyId',
    title: 'Revoke an API key',
    summary: 'Revokes a sandbox test key after confirmation. Production keys (sk_live_*) are denied by policy.',
    policy: 'deny-live',
    policyNote: 'Admin only. Hard deny for sk_live_* keys; approval card required for sk_test_* keys.',
    roleRequired: 'admin',
    params: [
      {
        name: 'keyId',
        in: 'path',
        type: 'string',
        required: true,
        description: 'API key identifier, for example sk_test_old or sk_live_prod_99a.',
      },
    ],
    sampleCurl: 'curl -X DELETE https://api.acme-billing.example/v1/api-keys/sk_test_old',
    sampleResponse: {
      id: 'sk_test_old',
      environment: 'test',
      status: 'revoked',
    },
  },
];

interface GuideEntry {
  id: string;
  topic: string;
  title: string;
  body: string;
  keywords: readonly string[];
}

const GUIDE_ENTRIES: readonly GuideEntry[] = [
  {
    id: 'guide-card-declined',
    topic: 'card_declined',
    title: 'Handling card_declined failures',
    body: 'When an invoice ends with failureCode card_declined, Acme emits invoice.payment_failed and retries '
      + 'automatic collection after 24 hours. Verify whether the webhook reached your billing endpoint before '
      + 'replaying or issuing a goodwill credit.',
    keywords: ['card', 'declined', 'invoice', 'payment', 'failed', '402', 'insufficient'],
  },
  {
    id: 'guide-webhook-retries',
    topic: 'webhook_retries',
    title: 'Webhook retry schedule and 500/504 errors',
    body: 'Deliveries expect HTTP 2xx within 5 seconds. Timeouts (504) and upstream 5xx responses retry with '
      + 'exponential backoff up to 3 attempts, then move to failed. Use POST /v1/webhooks/deliveries/:id/replay '
      + 'once your handler is healthy again.',
    keywords: ['webhook', 'retry', 'replay', '500', '504', 'timeout', 'failed', 'delivery'],
  },
  {
    id: 'guide-refund-policy',
    topic: 'refunds',
    title: 'Refund limits and approval rules',
    body: 'In the Caduceus Admin workspace, test refunds under $50 (5000 cents) execute automatically. '
      + 'Refunds of $50 or more pause for explicit human approval. Viewer role cannot issue refunds.',
    keywords: ['refund', 'cents', '50', 'approval', 'limit', 'admin', 'viewer', 'credit'],
  },
  {
    id: 'guide-api-keys',
    topic: 'api_keys',
    title: 'Revoking test vs. production API keys',
    body: 'Test keys (sk_test_*) can be revoked from chat after confirmation. Production keys (sk_live_*) '
      + 'are hard-denied by the approval policy and must be rotated in the security dashboard.',
    keywords: ['key', 'revoke', 'sk_live', 'sk_test', 'production', 'secret', 'deny', 'security'],
  },
  {
    id: 'guide-roles',
    topic: 'rbac',
    title: 'Viewer vs. Admin workspace roles',
    body: 'Viewer exposes read-only tools only (get_invoice, list_webhook_deliveries, search_docs). '
      + 'Switching to Admin refreshes the MCP catalog via authorizationChanged() and resets the chat so '
      + 'Viewer and Admin transcripts never mix.',
    keywords: ['role', 'viewer', 'admin', 'permission', 'authorization', 'catalog', 'mcp'],
  },
];

export interface DocSearchResult {
  kind: 'endpoint' | 'guide';
  id: string;
  title: string;
  summary: string;
  path?: string;
}

export function searchDocs(query: string): DocSearchResult[] {
  const terms = query.toLowerCase().split(/\s+/).filter((term) => term.length > 1);
  const endpoints = API_ENDPOINTS.map((endpoint) => ({
    item: {
      kind: 'endpoint' as const,
      id: endpoint.id,
      title: `${endpoint.method} ${endpoint.path} — ${endpoint.title}`,
      summary: `${endpoint.summary} ${endpoint.policyNote}`,
      path: endpoint.path,
    },
    haystack: `${endpoint.method} ${endpoint.path} ${endpoint.title} ${endpoint.summary} ${endpoint.policyNote}`
      .toLowerCase(),
  }));
  const guides = GUIDE_ENTRIES.map((guide) => ({
    item: {
      kind: 'guide' as const,
      id: guide.id,
      title: guide.title,
      summary: guide.body,
    },
    haystack: `${guide.topic} ${guide.title} ${guide.body} ${guide.keywords.join(' ')}`.toLowerCase(),
  }));
  const all = [...endpoints, ...guides];
  if (terms.length === 0) {
    return all.slice(0, 5).map(({ item }) => item);
  }
  return all
    .map(({ item, haystack }) => ({
      item,
      score: terms.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ item }) => item);
}
