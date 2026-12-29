// Unit tests for Caduceus's pure sandbox transitions, role enforcement, and production-key protection.

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  freshDeltas, getInvoiceAction, issueRefundAction, listDeliveriesAction, materializeWorkspace,
  replayWebhookAction, revokeApiKeyAction,
} from './sandbox.ts';

test('getInvoiceAction returns the seeded invoice or a 404 HTTP trace', () => {
  const deltas = freshDeltas('ws_test01', 'viewer');
  const found = getInvoiceAction(deltas, 'inv_1042');
  assert.equal(found.trace.httpStatus, 200);
  assert.equal(found.isError, undefined);
  assert.equal((found.trace.body as { failureCode: string }).failureCode, 'card_declined');

  const missing = getInvoiceAction(deltas, 'inv_9999');
  assert.equal(missing.trace.httpStatus, 404);
  assert.equal(missing.isError, true);
});

test('listDeliveriesAction filters by invoiceId and status', () => {
  const deltas = freshDeltas('ws_test02', 'admin');
  const failed = listDeliveriesAction(deltas, { invoiceId: 'inv_1042', status: 'failed' });
  const data = (failed.trace.body as { data: { id: string }[] }).data;
  assert.deepEqual(data.map((item) => item.id), ['del_902']);
});

test('replayWebhookAction transitions a failed delivery to delivered and records a trace', () => {
  const start = freshDeltas('ws_test03', 'admin');
  const result = replayWebhookAction(start, 'del_902');
  assert.equal(result.trace.httpStatus, 200);
  assert.equal(result.trace.mutated, true);

  const snapshot = materializeWorkspace(result.deltas);
  const delivery = snapshot.deliveries.find((item) => item.id === 'del_902')!;
  assert.equal(delivery.status, 'delivered');
  assert.equal(delivery.attempts, 4);
  assert.equal(snapshot.traces.length, 1);
});

test('issueRefundAction enforces positive integer bounds and tracks partial then full refunds', () => {
  const start = freshDeltas('ws_test04', 'admin');
  const first = issueRefundAction(start, 'inv_1041', 1200, 'Partial credit');
  assert.equal(first.trace.httpStatus, 201);
  assert.equal(materializeWorkspace(first.deltas).invoices.find((i) => i.id === 'inv_1041')?.status,
    'partially_refunded');

  const tooMuch = issueRefundAction(first.deltas, 'inv_1041', 4000);
  assert.equal(tooMuch.trace.httpStatus, 400);
  assert.equal(tooMuch.isError, true);

  const rest = issueRefundAction(first.deltas, 'inv_1041', 3700);
  assert.equal(rest.trace.httpStatus, 201);
  assert.equal(materializeWorkspace(rest.deltas).invoices.find((i) => i.id === 'inv_1041')?.status, 'refunded');
});

test('revokeApiKeyAction blocks live keys and Viewer role mutations', () => {
  const admin = freshDeltas('ws_test05', 'admin');
  const liveDenied = revokeApiKeyAction(admin, 'sk_live_prod_99a');
  assert.equal(liveDenied.trace.httpStatus, 403);
  assert.equal(liveDenied.isError, true);

  const testRevoked = revokeApiKeyAction(admin, 'sk_test_old');
  assert.equal(testRevoked.trace.httpStatus, 200);
  assert.equal(materializeWorkspace(testRevoked.deltas).apiKeys.find((k) => k.id === 'sk_test_old')?.status,
    'revoked');

  const viewer = freshDeltas('ws_test05', 'viewer');
  assert.equal(replayWebhookAction(viewer, 'del_902').trace.httpStatus, 403);
  assert.equal(issueRefundAction(viewer, 'inv_1042', 1000).trace.httpStatus, 403);
  assert.equal(revokeApiKeyAction(viewer, 'sk_test_old').trace.httpStatus, 403);
});
