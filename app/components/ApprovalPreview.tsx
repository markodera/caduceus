'use client';

// Custom approval preview passed to AI Connect's `approvalDetails` prop.
// Shows the exact HTTP method, destination path, and request payload before a visitor approves a mutating call.

import type { ToolCall } from '@tensorpass/aiconnect';
import type { WorkspaceSnapshot } from '../../lib/sandbox.ts';

function previewFor(call: ToolCall, workspace: WorkspaceSnapshot) {
  if (call.name === 'replay_webhook') {
    const deliveryId = String(call.arguments.deliveryId ?? '');
    const delivery = workspace.deliveries.find((item) => item.id === deliveryId);
    return {
      method: 'POST',
      target: delivery?.endpointUrl ?? `/v1/webhooks/deliveries/${deliveryId}/replay`,
      policy: 'Outbound webhook replay always asks for confirmation.',
      payload: delivery
        ? { deliveryId, event: delivery.event, previousStatus: delivery.httpStatus, body: delivery.payloadSummary }
        : call.arguments,
    };
  }
  if (call.name === 'issue_refund') {
    const cents = Number(call.arguments.amountCents ?? 0);
    const invoiceId = String(call.arguments.invoiceId ?? '');
    const invoice = workspace.invoices.find((item) => item.id === invoiceId);
    return {
      method: 'POST',
      target: `/v1/invoices/${invoiceId}/refunds`,
      policy: cents >= 5000
        ? `Amount $${(cents / 100).toFixed(2)} exceeds the $50.00 auto-allow limit.`
        : 'Refund confirmation requested by policy.',
      payload: {
        invoiceId,
        customer: invoice?.customerName,
        amount: `$${(cents / 100).toFixed(2)}`,
        reason: call.arguments.reason ?? 'Not specified',
      },
    };
  }
  if (call.name === 'revoke_api_key') {
    const keyId = String(call.arguments.keyId ?? '');
    const key = workspace.apiKeys.find((item) => item.id === keyId);
    return {
      method: 'DELETE',
      target: `/v1/api-keys/${keyId}`,
      policy: 'Test key revocation requires explicit confirmation.',
      payload: { keyId, label: key?.label ?? 'Unknown key', environment: key?.environment ?? 'test' },
    };
  }
  return {
    method: 'POST',
    target: call.name,
    policy: 'Confirmation required by workspace approval policy.',
    payload: call.arguments,
  };
}

export function renderApprovalDetails(call: ToolCall, workspace: WorkspaceSnapshot) {
  const preview = previewFor(call, workspace);
  return (
    <div className="approval-preview">
      <div className="approval-preview-route">
        <span className="method-tag" data-method={preview.method}>{preview.method}</span>
        <code>{preview.target}</code>
      </div>
      <p className="approval-preview-note">{preview.policy}</p>
      <pre className="approval-preview-json"><code>{JSON.stringify(preview.payload, null, 2)}</code></pre>
    </div>
  );
}
