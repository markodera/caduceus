// Compact HttpOnly cookie storage for a visitor's Caduceus sandbox deltas.
// Every field is validated on read so a malformed cookie falls back to a fresh workspace.

import { z } from 'zod';
import { freshDeltas } from './sandbox.ts';
import type { WorkspaceDeltas } from './sandbox.ts';

export const WORKSPACE_COOKIE = 'caduceus_state';
const MAX_COOKIE_CHARS = 3500;

const TraceSchema = z.object({
  id: z.string().max(32),
  method: z.enum(['GET', 'POST', 'DELETE']),
  path: z.string().max(160),
  httpStatus: z.number().int().min(100).max(599),
  latencyMs: z.number().int().min(0).max(60_000),
  timestamp: z.string().max(40),
  summary: z.string().max(160),
});

const DeltasSchema = z.object({
  ws: z.string().min(4).max(32),
  role: z.enum(['admin', 'viewer']),
  replayed: z.array(z.string().max(40)).max(20),
  refunds: z.record(z.string().max(40), z.number().int().min(0).max(1_000_000)),
  revoked: z.array(z.string().max(40)).max(20),
  traces: z.array(TraceSchema).max(6),
});

function newWorkspaceId(): string {
  return `ws_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

function cookieValue(header: string | null, name: string): string | null {
  if (!header) {
    return null;
  }
  const prefix = `${name}=`;
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return trimmed.slice(prefix.length);
    }
  }
  return null;
}

function fromBase64Url(value: string): string {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

function toBase64Url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function readWorkspaceDeltas(request: Request): { deltas: WorkspaceDeltas; isNew: boolean } {
  const raw = cookieValue(request.headers.get('cookie'), WORKSPACE_COOKIE);
  if (!raw || raw.length > MAX_COOKIE_CHARS) {
    return { deltas: freshDeltas(newWorkspaceId()), isNew: true };
  }
  try {
    const parsed = DeltasSchema.safeParse(JSON.parse(fromBase64Url(raw)));
    if (parsed.success) {
      return { deltas: parsed.data, isNew: false };
    }
  } catch {
    // Fall through to a clean workspace on unreadable cookies.
  }
  return { deltas: freshDeltas(newWorkspaceId()), isNew: true };
}

export function serializeWorkspaceCookie(deltas: WorkspaceDeltas, secure: boolean): string {
  const encoded = toBase64Url(JSON.stringify(deltas));
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=604800'];
  if (secure) {
    flags.push('Secure');
  }
  return `${WORKSPACE_COOKIE}=${encoded}; ${flags.join('; ')}`;
}

export function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0].trim() === 'https';
  }
  return new URL(request.url).protocol === 'https:';
}
