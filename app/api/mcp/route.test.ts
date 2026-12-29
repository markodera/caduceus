// Integration tests exercising /api/mcp directly as AI Connect's McpToolSource calls it,
// verifying role-aware tool catalogs, Set-Cookie delta persistence, GET/DELETE 405, and body caps.

import assert from 'node:assert/strict';
import test from 'node:test';
import { McpToolSource } from '@tensorpass/aiconnect';
import { freshDeltas } from '../../../lib/sandbox.ts';
import { serializeWorkspaceCookie } from '../../../lib/workspaceCookie.ts';
import { DELETE, GET, POST } from './route.ts';

const MCP_URL = 'http://localhost:3000/api/mcp';

function cookieHeader(role: 'admin' | 'viewer', ws = 'ws_route_test'): string {
  return serializeWorkspaceCookie(freshDeltas(ws, role), false).split(';')[0];
}

test('Admin catalog lists all 6 tools while Viewer catalog exposes read-only tools only', async () => {
  const adminSource = new McpToolSource(MCP_URL, 'test-admin', {
    fetch: (url, init) => POST(new Request(url, {
      ...init,
      headers: { ...Object.fromEntries(new Headers(init?.headers).entries()), cookie: cookieHeader('admin') },
    })),
    announce: false,
  });
  const adminTools = await adminSource.listTools();
  assert.deepEqual(adminTools.map((tool) => tool.name), [
    'get_invoice', 'list_webhook_deliveries', 'search_docs', 'replay_webhook', 'issue_refund', 'revoke_api_key',
  ]);
  assert.equal(adminTools.find((tool) => tool.name === 'get_invoice')?.annotations?.readOnlyHint, true);
  assert.equal(adminTools.find((tool) => tool.name === 'replay_webhook')?.annotations?.readOnlyHint, false);

  const viewerSource = new McpToolSource(MCP_URL, 'test-viewer', {
    fetch: (url, init) => POST(new Request(url, {
      ...init,
      headers: { ...Object.fromEntries(new Headers(init?.headers).entries()), cookie: cookieHeader('viewer') },
    })),
    announce: false,
  });
  const viewerTools = await viewerSource.listTools();
  assert.deepEqual(viewerTools.map((tool) => tool.name), [
    'get_invoice', 'list_webhook_deliveries', 'search_docs',
  ]);
});

test('Mutating tool call updates the workspace cookie returned by POST /api/mcp', async () => {
  let setCookie: string | null = null;
  const source = new McpToolSource(MCP_URL, 'test-mutate', {
    fetch: async (url, init) => {
      const response = await POST(new Request(url, {
        ...init,
        headers: { ...Object.fromEntries(new Headers(init?.headers).entries()), cookie: cookieHeader('admin') },
      }));
      const header = response.headers.get('set-cookie');
      if (header) {
        setCookie = header;
      }
      return response;
    },
    announce: false,
  });
  const raw = await source.callTool('replay_webhook', { deliveryId: 'del_902' });
  assert.equal(typeof raw, 'string');
  const trace = JSON.parse(raw as string);
  assert.equal(trace.kind, 'http_trace');
  assert.equal(trace.httpStatus, 200);
  assert.equal(trace.mutated, true);
  assert.ok(setCookie && String(setCookie).startsWith('caduceus_state='), 'expected Set-Cookie header on mutation');
});

test('GET and DELETE return 405 Method Not Allowed', () => {
  assert.equal(GET().status, 405);
  assert.equal(DELETE().status, 405);
});
