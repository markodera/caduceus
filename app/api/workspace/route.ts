// Workspace snapshot and control endpoint for Caduceus: lets the UI read the live sandbox state,
// switch between Admin and Viewer roles, or reset all sandbox mutations back to the seed state.

import { z } from 'zod';
import { freshDeltas, materializeWorkspace } from '../../../lib/sandbox.ts';
import { isHttpsRequest, readWorkspaceDeltas, serializeWorkspaceCookie } from '../../../lib/workspaceCookie.ts';

const UpdateSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('setRole'), role: z.enum(['admin', 'viewer']) }),
  z.object({ action: z.literal('reset') }),
]);

export function GET(request: Request): Response {
  const { deltas, isNew } = readWorkspaceDeltas(request);
  const headers = new Headers();
  if (isNew) {
    headers.append('set-cookie', serializeWorkspaceCookie(deltas, isHttpsRequest(request)));
  }
  return Response.json(materializeWorkspace(deltas), { headers });
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Body must be valid JSON.' }, { status: 400 });
  }
  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Invalid workspace action.' }, { status: 400 });
  }
  const { deltas } = readWorkspaceDeltas(request);
  const next = parsed.data.action === 'reset'
    ? freshDeltas(deltas.ws, deltas.role)
    : { ...deltas, role: parsed.data.role };
  const headers = new Headers();
  headers.append('set-cookie', serializeWorkspaceCookie(next, isHttpsRequest(request)));
  return Response.json(materializeWorkspace(next), { headers });
}
