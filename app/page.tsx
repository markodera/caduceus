// Server component entry page for Caduceus. Passes a deterministic seed snapshot for fast SSR,
// then CaduceusApp hydrates and syncs the visitor's own HttpOnly sandbox cookie.

import { freshDeltas, materializeWorkspace } from '../lib/sandbox.ts';
import { CaduceusApp } from './components/CaduceusApp.tsx';

export default function HomePage() {
  const initialWorkspace = materializeWorkspace(freshDeltas('ws_initial', 'admin'));
  return <CaduceusApp initialWorkspace={initialWorkspace} />;
}
