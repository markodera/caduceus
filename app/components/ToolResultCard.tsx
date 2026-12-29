'use client';

// Custom HTTP trace cards rendered under each AI Connect turn via `renderToolResults`.
// Turns raw MCP JSON results into inspectable status pills, latencies, JSON bodies, and copyable curl commands.

import { useState } from 'react';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import type { HttpTracePayload } from '../../lib/sandbox.ts';

const TOOL_ERROR_PREFIX = 'Tool error: ';

function parseTrace(result: string | null): HttpTracePayload | null {
  if (!result) {
    return null;
  }
  const text = result.startsWith(TOOL_ERROR_PREFIX) ? result.slice(TOOL_ERROR_PREFIX.length) : result;
  try {
    const parsed = JSON.parse(text) as Partial<HttpTracePayload>;
    if (parsed.kind === 'http_trace' && typeof parsed.httpStatus === 'number' && typeof parsed.path === 'string') {
      return parsed as HttpTracePayload;
    }
  } catch {
    // Non-trace text falls through cleanly.
  }
  return null;
}

function statusTone(code: number): 'ok' | 'warn' | 'err' {
  if (code >= 200 && code < 300) {
    return 'ok';
  }
  if (code >= 400 && code < 500) {
    return 'warn';
  }
  return 'err';
}

function TraceCard({ trace }: { trace: HttpTracePayload }) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(trace.httpStatus >= 400 || Boolean(trace.mutated));

  const copyCurl = () => {
    void navigator.clipboard?.writeText(trace.curl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  return (
    <article className="trace-card" data-tone={statusTone(trace.httpStatus)}>
      <div className="trace-card-head">
        <span className="method-tag" data-method={trace.method}>{trace.method}</span>
        <code className="trace-path">{trace.path}</code>
        <span className="status-pill" data-tone={statusTone(trace.httpStatus)}>{trace.httpStatus}</span>
        <span className="trace-latency">{trace.latencyMs} ms</span>
      </div>
      <div className="trace-card-actions">
        <span className="trace-summary">{trace.summary}</span>
        <div className="trace-buttons">
          <button type="button" className="micro-btn" onClick={() => setExpanded((open) => !open)}>
            {expanded ? 'Hide body' : 'Show body'}
          </button>
          <button type="button" className="micro-btn" onClick={copyCurl}>
            {copied ? 'Copied curl' : 'Copy curl'}
          </button>
        </div>
      </div>
      {expanded ? (
        <pre className="trace-json"><code>{JSON.stringify(trace.body, null, 2)}</code></pre>
      ) : null}
    </article>
  );
}

export function renderCaduceusToolResults(turn: ChatTurn) {
  const traces = turn.tools
    .map((activity, index) => ({ trace: parseTrace(activity.result), key: `${activity.call.id}-${index}` }))
    .filter((entry): entry is { trace: HttpTracePayload; key: string } => entry.trace !== null);

  if (traces.length === 0) {
    return null;
  }

  return (
    <div className="trace-stack" aria-label="HTTP tool traces">
      {traces.map(({ trace, key }) => <TraceCard key={key} trace={trace} />)}
    </div>
  );
}
