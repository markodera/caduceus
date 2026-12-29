'use client';

// Main workbench pane: selected endpoint documentation, live sandbox tables (invoices, webhooks, keys),
// policy matrix summary, and recent HTTP trace log. Clicking any row hands a ready prompt to the assistant.

import { useState } from 'react';
import { API_ENDPOINTS } from '../../lib/apiDocs.ts';
import type { WorkspaceSnapshot } from '../../lib/sandbox.ts';

interface WorkspaceViewProps {
  workspace: WorkspaceSnapshot;
  selectedEndpointId: string;
  onAskAssistant: (prompt: string) => void;
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function invoiceTone(status: string): 'ok' | 'warn' | 'err' {
  if (status === 'paid') {
    return 'ok';
  }
  if (status === 'payment_failed') {
    return 'err';
  }
  return 'warn';
}

export function WorkspaceView({ workspace, selectedEndpointId, onAskAssistant }: WorkspaceViewProps) {
  const endpoint = API_ENDPOINTS.find((item) => item.id === selectedEndpointId) ?? API_ENDPOINTS[0];
  const [copiedCurl, setCopiedCurl] = useState(false);

  const copyCurl = () => {
    void navigator.clipboard?.writeText(endpoint.sampleCurl).then(() => {
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 1600);
    });
  };

  return (
    <main className="workbench">
      <section className="intro-strip">
        <div>
          <h1 className="page-title">Acme Billing and Webhooks workbench</h1>
          <p className="page-lead">
            Explore live sandbox records and run guarded MCP tool calls on your own AI account through AI Connect.
            No model API key lives on this server.
          </p>
        </div>
        <div className="quick-prompts">
          <button
            type="button"
            className="prompt-chip"
            onClick={() => onAskAssistant('Why did invoice inv_1042 fail, and which webhooks fired for it?')}
          >
            Inspect inv_1042
          </button>
          <button
            type="button"
            className="prompt-chip"
            onClick={() => onAskAssistant('Replay failed webhook del_902 and explain what changed.')}
          >
            Replay del_902
          </button>
          <button
            type="button"
            className="prompt-chip"
            onClick={() => onAskAssistant('Revoke sk_live_prod_99a and explain why the policy responds that way.')}
          >
            Test live-key deny
          </button>
        </div>
      </section>

      <section className="sheet" aria-labelledby="endpoint-heading">
        <div className="sheet-header">
          <div className="endpoint-title-row">
            <span className="method-tag" data-method={endpoint.method}>{endpoint.method}</span>
            <code className="endpoint-hero-path">{endpoint.path}</code>
          </div>
          <span className="policy-pill" data-policy={endpoint.policy}>
            {endpoint.roleRequired === 'admin' && workspace.role === 'viewer'
              ? 'Hidden in Viewer role'
              : endpoint.policyNote}
          </span>
        </div>
        <h2 id="endpoint-heading" className="sheet-heading">{endpoint.title}</h2>
        <p className="sheet-copy">{endpoint.summary}</p>

        <div className="doc-grid">
          <div>
            <h3 className="subhead">Parameters</h3>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>In</th>
                  <th>Type</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {endpoint.params.map((param) => (
                  <tr key={param.name}>
                    <td><code>{param.name}</code>{param.required ? <span className="req"> required</span> : null}</td>
                    <td>{param.in}</td>
                    <td><code>{param.type}</code></td>
                    <td>{param.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sample-col">
            <div className="sample-head">
              <h3 className="subhead">Example request</h3>
              <button type="button" className="micro-btn" onClick={copyCurl}>
                {copiedCurl ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="code-block"><code>{endpoint.sampleCurl}</code></pre>
            <h3 className="subhead">Example response</h3>
            <pre className="code-block"><code>{JSON.stringify(endpoint.sampleResponse, null, 2)}</code></pre>
          </div>
        </div>
      </section>

      <section className="sheet" aria-labelledby="invoices-heading">
        <div className="sheet-header">
          <h2 id="invoices-heading" className="sheet-heading">Live sandbox invoices</h2>
          <span className="sheet-meta">Isolated per browser cookie ({workspace.ws})</span>
        </div>
        <div className="table-scroll">
          <table className="data-table interactive-rows">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Customer</th>
                <th>Amount</th>
                <th>Refunded</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {workspace.invoices.map((invoice) => (
                <tr key={invoice.id}>
                  <td><code>{invoice.id}</code></td>
                  <td>{invoice.customerName}</td>
                  <td className="num">{money(invoice.amountCents)}</td>
                  <td className="num">{money(invoice.refundedCents)}</td>
                  <td>
                    <span className="status-pill" data-tone={invoiceTone(invoice.status)}>
                      {invoice.status.replaceAll('_', ' ')}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="micro-btn"
                      onClick={() => onAskAssistant(`Get invoice ${invoice.id} and summarize its current status.`)}
                    >
                      Ask AI
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="two-col-sheets">
        <div className="sheet" aria-labelledby="webhooks-heading">
          <h2 id="webhooks-heading" className="sheet-heading">Webhook deliveries</h2>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Event</th>
                  <th>HTTP</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {workspace.deliveries.map((delivery) => (
                  <tr key={delivery.id}>
                    <td><code>{delivery.id}</code></td>
                    <td><code>{delivery.event}</code></td>
                    <td>
                      <span className="status-pill" data-tone={delivery.status === 'delivered' ? 'ok' : 'err'}>
                        {delivery.httpStatus}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="micro-btn"
                        onClick={() => onAskAssistant(
                          delivery.status === 'failed'
                            ? `Replay failed webhook ${delivery.id} and summarize the response.`
                            : `List webhook deliveries for invoice ${delivery.invoiceId}.`,
                        )}
                      >
                        {delivery.status === 'failed' ? 'Replay' : 'Inspect'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sheet" aria-labelledby="keys-heading">
          <h2 id="keys-heading" className="sheet-heading">API keys and policy</h2>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Key</th>
                  <th>Env</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {workspace.apiKeys.map((key) => (
                  <tr key={key.id}>
                    <td><code>{key.id}</code></td>
                    <td>{key.environment}</td>
                    <td>
                      <span className="status-pill" data-tone={key.status === 'active' ? 'ok' : 'err'}>
                        {key.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="micro-btn"
                        disabled={key.status === 'revoked'}
                        onClick={() => onAskAssistant(`Revoke API key ${key.id}.`)}
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="sheet" aria-labelledby="traces-heading">
        <div className="sheet-header">
          <h2 id="traces-heading" className="sheet-heading">Recent mutations</h2>
          <span className="sheet-meta">
            {workspace.traces.length === 0 ? 'No mutations yet' : `${workspace.traces.length} recorded`}
          </span>
        </div>
        {workspace.traces.length === 0 ? (
          <p className="empty-note">
            Approve a webhook replay, issue a refund, or revoke a test key in the assistant to watch the trace appear here.
          </p>
        ) : (
          <ul className="mutation-log">
            {workspace.traces.map((trace) => (
              <li key={trace.id} className="mutation-row">
                <span className="method-tag" data-method={trace.method}>{trace.method}</span>
                <code>{trace.path}</code>
                <span className="status-pill" data-tone={trace.httpStatus < 300 ? 'ok' : 'err'}>
                  {trace.httpStatus}
                </span>
                <span className="mutation-summary">{trace.summary}</span>
                <span className="trace-latency">{trace.latencyMs} ms</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
