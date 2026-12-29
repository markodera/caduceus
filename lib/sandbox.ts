// Deterministic API sandbox state and pure delta transitions for Caduceus.
// Storing only compact mutations in the visitor's HttpOnly cookie keeps every session isolated
// across Vercel serverless cold starts with zero database and zero cross-visitor leakage.

export type WorkspaceRole = 'admin' | 'viewer';

export interface InvoiceRecord {
  id: string;
  customerEmail: string;
  customerName: string;
  status: 'paid' | 'payment_failed' | 'partially_refunded' | 'refunded';
  amountCents: number;
  refundedCents: number;
  currency: 'USD';
  createdAt: string;
  failureCode?: string;
  failureMessage?: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  event: string;
  invoiceId: string;
  endpointUrl: string;
  status: 'delivered' | 'failed';
  httpStatus: number;
  latencyMs: number;
  attempts: number;
  lastError?: string;
  payloadSummary: string;
  replayed?: boolean;
}

export interface ApiKeyRecord {
  id: string;
  label: string;
  environment: 'test' | 'live';
  status: 'active' | 'revoked';
  lastUsedAt: string;
}

export interface TraceEntry {
  id: string;
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  httpStatus: number;
  latencyMs: number;
  timestamp: string;
  summary: string;
}

export interface WorkspaceDeltas {
  ws: string;
  role: WorkspaceRole;
  replayed: string[];
  refunds: Record<string, number>;
  revoked: string[];
  traces: TraceEntry[];
}

export interface WorkspaceSnapshot {
  ws: string;
  role: WorkspaceRole;
  invoices: InvoiceRecord[];
  deliveries: WebhookDeliveryRecord[];
  apiKeys: ApiKeyRecord[];
  traces: TraceEntry[];
}

export interface HttpTracePayload {
  kind: 'http_trace';
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  httpStatus: number;
  latencyMs: number;
  curl: string;
  body: unknown;
  summary: string;
  mutated?: boolean;
}

const API_BASE = 'https://api.acme-billing.example';
const MAX_STORED_TRACES = 6;

const SEED_INVOICES: readonly InvoiceRecord[] = [
  {
    id: 'inv_1042',
    customerEmail: 'billing@northwind.example',
    customerName: 'Northwind Logistics',
    status: 'payment_failed',
    amountCents: 14900,
    refundedCents: 0,
    currency: 'USD',
    createdAt: '2026-12-28T09:14:00Z',
    failureCode: 'card_declined',
    failureMessage: 'Issuer declined the charge due to insufficient funds.',
  },
  {
    id: 'inv_1041',
    customerEmail: 'finance@solstice.example',
    customerName: 'Solstice Health',
    status: 'paid',
    amountCents: 4900,
    refundedCents: 0,
    currency: 'USD',
    createdAt: '2026-12-27T16:40:00Z',
  },
  {
    id: 'inv_1040',
    customerEmail: 'ap@harborgrid.example',
    customerName: 'HarborGrid Energy',
    status: 'paid',
    amountCents: 24000,
    refundedCents: 0,
    currency: 'USD',
    createdAt: '2026-12-26T11:05:00Z',
  },
  {
    id: 'inv_1039',
    customerEmail: 'ops@kestrel.example',
    customerName: 'Kestrel Freight',
    status: 'payment_failed',
    amountCents: 8900,
    refundedCents: 0,
    currency: 'USD',
    createdAt: '2026-12-25T14:22:00Z',
    failureCode: 'expired_card',
    failureMessage: 'The card on file expired in 11/2026.',
  },
];

const SEED_DELIVERIES: readonly WebhookDeliveryRecord[] = [
  {
    id: 'del_902',
    event: 'invoice.payment_failed',
    invoiceId: 'inv_1042',
    endpointUrl: 'https://hooks.northwind.example/acme',
    status: 'failed',
    httpStatus: 500,
    latencyMs: 1842,
    attempts: 3,
    lastError: 'Upstream returned 500 Internal Server Error: database pool exhausted.',
    payloadSummary: '{"type":"invoice.payment_failed","invoice":"inv_1042","amountCents":14900}',
  },
  {
    id: 'del_901',
    event: 'invoice.payment_attempt',
    invoiceId: 'inv_1042',
    endpointUrl: 'https://hooks.northwind.example/acme',
    status: 'delivered',
    httpStatus: 200,
    latencyMs: 148,
    attempts: 1,
    payloadSummary: '{"type":"invoice.payment_attempt","invoice":"inv_1042","attempt":2}',
  },
  {
    id: 'del_899',
    event: 'invoice.paid',
    invoiceId: 'inv_1041',
    endpointUrl: 'https://hooks.solstice.example/billing',
    status: 'delivered',
    httpStatus: 200,
    latencyMs: 112,
    attempts: 1,
    payloadSummary: '{"type":"invoice.paid","invoice":"inv_1041","amountCents":4900}',
  },
  {
    id: 'del_896',
    event: 'invoice.payment_failed',
    invoiceId: 'inv_1039',
    endpointUrl: 'https://hooks.kestrel.example/events',
    status: 'failed',
    httpStatus: 504,
    latencyMs: 5004,
    attempts: 3,
    lastError: 'Gateway timeout waiting for response after 5000ms.',
    payloadSummary: '{"type":"invoice.payment_failed","invoice":"inv_1039","amountCents":8900}',
  },
];

const SEED_KEYS: readonly ApiKeyRecord[] = [
  {
    id: 'sk_test_old',
    label: 'Legacy staging webhook worker',
    environment: 'test',
    status: 'active',
    lastUsedAt: '2026-12-19T08:02:00Z',
  },
  {
    id: 'sk_test_ci_42',
    label: 'GitHub Actions integration tests',
    environment: 'test',
    status: 'active',
    lastUsedAt: '2026-12-28T21:15:00Z',
  },
  {
    id: 'sk_live_prod_99a',
    label: 'Production billing backend',
    environment: 'live',
    status: 'active',
    lastUsedAt: '2026-12-29T09:50:00Z',
  },
];

export function freshDeltas(ws: string, role: WorkspaceRole = 'admin'): WorkspaceDeltas {
  return { ws, role, replayed: [], refunds: {}, revoked: [], traces: [] };
}

export function materializeWorkspace(deltas: WorkspaceDeltas): WorkspaceSnapshot {
  const replayedSet = new Set(deltas.replayed);
  const revokedSet = new Set(deltas.revoked);

  const invoices = SEED_INVOICES.map((invoice): InvoiceRecord => {
    const added = deltas.refunds[invoice.id] ?? 0;
    if (added <= 0) {
      return { ...invoice };
    }
    const refundedCents = Math.min(invoice.amountCents, invoice.refundedCents + added);
    const status = refundedCents >= invoice.amountCents ? 'refunded' : 'partially_refunded';
    return { ...invoice, refundedCents, status };
  });

  const deliveries = SEED_DELIVERIES.map((delivery): WebhookDeliveryRecord => {
    if (!replayedSet.has(delivery.id)) {
      return { ...delivery };
    }
    return {
      ...delivery,
      status: 'delivered',
      httpStatus: 200,
      latencyMs: 94,
      attempts: delivery.attempts + 1,
      lastError: undefined,
      replayed: true,
    };
  });

  const apiKeys = SEED_KEYS.map((key): ApiKeyRecord => (
    revokedSet.has(key.id) ? { ...key, status: 'revoked' } : { ...key }
  ));

  return { ws: deltas.ws, role: deltas.role, invoices, deliveries, apiKeys, traces: [...deltas.traces] };
}

function withTrace(deltas: WorkspaceDeltas, trace: Omit<TraceEntry, 'id' | 'timestamp'>): WorkspaceDeltas {
  const entry: TraceEntry = {
    ...trace,
    id: `tr_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
  };
  return { ...deltas, traces: [entry, ...deltas.traces].slice(0, MAX_STORED_TRACES) };
}

export interface ActionResult {
  deltas: WorkspaceDeltas;
  trace: HttpTracePayload;
  isError?: boolean;
}

export function getInvoiceAction(deltas: WorkspaceDeltas, invoiceId: string): ActionResult {
  const snapshot = materializeWorkspace(deltas);
  const invoice = snapshot.invoices.find((item) => item.id === invoiceId);
  const path = `/v1/invoices/${encodeURIComponent(invoiceId)}`;
  if (!invoice) {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'GET',
        path,
        httpStatus: 404,
        latencyMs: 28,
        curl: `curl ${API_BASE}${path} -H "Authorization: Bearer $ACME_KEY"`,
        body: { error: { code: 'invoice_not_found', message: `No invoice found with id ${invoiceId}.` } },
        summary: `Invoice ${invoiceId} not found`,
      },
    };
  }
  return {
    deltas,
    trace: {
      kind: 'http_trace',
      method: 'GET',
      path,
      httpStatus: 200,
      latencyMs: 41,
      curl: `curl ${API_BASE}${path} -H "Authorization: Bearer $ACME_KEY"`,
      body: invoice,
      summary: `Fetched ${invoice.id} (${invoice.status})`,
    },
  };
}

export function listDeliveriesAction(
  deltas: WorkspaceDeltas,
  filters: { invoiceId?: string; status?: 'delivered' | 'failed' },
): ActionResult {
  const snapshot = materializeWorkspace(deltas);
  const matches = snapshot.deliveries.filter((item) => (
    (!filters.invoiceId || item.invoiceId === filters.invoiceId)
    && (!filters.status || item.status === filters.status)
  ));
  const query = new URLSearchParams();
  if (filters.invoiceId) {
    query.set('invoiceId', filters.invoiceId);
  }
  if (filters.status) {
    query.set('status', filters.status);
  }
  const qs = query.toString();
  const path = qs ? `/v1/webhooks/deliveries?${qs}` : '/v1/webhooks/deliveries';
  return {
    deltas,
    trace: {
      kind: 'http_trace',
      method: 'GET',
      path,
      httpStatus: 200,
      latencyMs: 53,
      curl: `curl "${API_BASE}${path}" -H "Authorization: Bearer $ACME_KEY"`,
      body: { count: matches.length, data: matches },
      summary: `Listed ${matches.length} webhook deliver${matches.length === 1 ? 'y' : 'ies'}`,
    },
  };
}

export function replayWebhookAction(deltas: WorkspaceDeltas, deliveryId: string): ActionResult {
  const path = `/v1/webhooks/deliveries/${encodeURIComponent(deliveryId)}/replay`;
  const curl = `curl -X POST ${API_BASE}${path} -H "Authorization: Bearer $ACME_KEY"`;
  if (deltas.role !== 'admin') {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'POST',
        path,
        httpStatus: 403,
        latencyMs: 12,
        curl,
        body: { error: { code: 'forbidden', message: 'Admin role is required to replay webhooks.' } },
        summary: `Denied replay of ${deliveryId} (Viewer role)`,
      },
    };
  }
  const existing = materializeWorkspace(deltas).deliveries.find((item) => item.id === deliveryId);
  if (!existing) {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'POST',
        path,
        httpStatus: 404,
        latencyMs: 24,
        curl,
        body: { error: { code: 'delivery_not_found', message: `No delivery found with id ${deliveryId}.` } },
        summary: `Delivery ${deliveryId} not found`,
      },
    };
  }
  const replayed = deltas.replayed.includes(deliveryId) ? deltas.replayed : [...deltas.replayed, deliveryId];
  const next = withTrace(
    { ...deltas, replayed },
    { method: 'POST', path, httpStatus: 200, latencyMs: 94, summary: `Replayed ${deliveryId} (${existing.event})` },
  );
  const updated = materializeWorkspace(next).deliveries.find((item) => item.id === deliveryId)!;
  return {
    deltas: next,
    trace: {
      kind: 'http_trace',
      method: 'POST',
      path,
      httpStatus: 200,
      latencyMs: 94,
      curl,
      body: { ...updated, replayed: true },
      summary: `Replayed ${deliveryId} -> 200 OK`,
      mutated: true,
    },
  };
}

export function issueRefundAction(
  deltas: WorkspaceDeltas,
  invoiceId: string,
  amountCents: number,
  reason?: string,
): ActionResult {
  const path = `/v1/invoices/${encodeURIComponent(invoiceId)}/refunds`;
  const payload = JSON.stringify({ amountCents, ...(reason ? { reason } : {}) });
  const curl = `curl -X POST ${API_BASE}${path} -H "Authorization: Bearer $ACME_KEY" -d '${payload}'`;
  if (deltas.role !== 'admin') {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'POST',
        path,
        httpStatus: 403,
        latencyMs: 11,
        curl,
        body: { error: { code: 'forbidden', message: 'Admin role is required to issue refunds.' } },
        summary: `Denied refund on ${invoiceId} (Viewer role)`,
      },
    };
  }
  const invoice = materializeWorkspace(deltas).invoices.find((item) => item.id === invoiceId);
  if (!invoice) {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'POST',
        path,
        httpStatus: 404,
        latencyMs: 22,
        curl,
        body: { error: { code: 'invoice_not_found', message: `No invoice found with id ${invoiceId}.` } },
        summary: `Invoice ${invoiceId} not found`,
      },
    };
  }
  const remaining = invoice.amountCents - invoice.refundedCents;
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > remaining) {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'POST',
        path,
        httpStatus: 400,
        latencyMs: 19,
        curl,
        body: {
          error: {
            code: 'invalid_refund_amount',
            message: `Amount must be a positive integer up to ${remaining} cents remaining.`,
          },
        },
        summary: `Rejected refund of ${amountCents} cents on ${invoiceId}`,
      },
    };
  }
  const refunds = { ...deltas.refunds, [invoiceId]: (deltas.refunds[invoiceId] ?? 0) + amountCents };
  const next = withTrace(
    { ...deltas, refunds },
    {
      method: 'POST',
      path,
      httpStatus: 201,
      latencyMs: 76,
      summary: `Refunded $${(amountCents / 100).toFixed(2)} on ${invoiceId}`,
    },
  );
  const updated = materializeWorkspace(next).invoices.find((item) => item.id === invoiceId)!;
  return {
    deltas: next,
    trace: {
      kind: 'http_trace',
      method: 'POST',
      path,
      httpStatus: 201,
      latencyMs: 76,
      curl,
      body: {
        invoiceId,
        amountCents,
        reason: reason ?? 'Requested via Caduceus workbench',
        refundedCents: updated.refundedCents,
        remainingBalanceCents: updated.amountCents - updated.refundedCents,
        status: updated.status,
      },
      summary: `Refunded $${(amountCents / 100).toFixed(2)} on ${invoiceId}`,
      mutated: true,
    },
  };
}

export function revokeApiKeyAction(deltas: WorkspaceDeltas, keyId: string): ActionResult {
  const path = `/v1/api-keys/${encodeURIComponent(keyId)}`;
  const curl = `curl -X DELETE ${API_BASE}${path} -H "Authorization: Bearer $ACME_KEY"`;
  if (deltas.role !== 'admin') {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'DELETE',
        path,
        httpStatus: 403,
        latencyMs: 10,
        curl,
        body: { error: { code: 'forbidden', message: 'Admin role is required to revoke API keys.' } },
        summary: `Denied revocation of ${keyId} (Viewer role)`,
      },
    };
  }
  if (keyId.startsWith('sk_live_')) {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'DELETE',
        path,
        httpStatus: 403,
        latencyMs: 14,
        curl,
        body: {
          error: {
            code: 'live_key_protected',
            message: 'Production keys (sk_live_*) cannot be revoked from chat. Rotate them in the security dashboard.',
          },
        },
        summary: `Protected production key ${keyId}`,
      },
    };
  }
  const key = materializeWorkspace(deltas).apiKeys.find((item) => item.id === keyId);
  if (!key) {
    return {
      deltas,
      isError: true,
      trace: {
        kind: 'http_trace',
        method: 'DELETE',
        path,
        httpStatus: 404,
        latencyMs: 21,
        curl,
        body: { error: { code: 'key_not_found', message: `No API key found with id ${keyId}.` } },
        summary: `API key ${keyId} not found`,
      },
    };
  }
  const revoked = deltas.revoked.includes(keyId) ? deltas.revoked : [...deltas.revoked, keyId];
  const next = withTrace(
    { ...deltas, revoked },
    { method: 'DELETE', path, httpStatus: 200, latencyMs: 63, summary: `Revoked test key ${keyId}` },
  );
  return {
    deltas: next,
    trace: {
      kind: 'http_trace',
      method: 'DELETE',
      path,
      httpStatus: 200,
      latencyMs: 63,
      curl,
      body: { id: keyId, environment: key.environment, status: 'revoked' },
      summary: `Revoked ${keyId}`,
      mutated: true,
    },
  };
}
