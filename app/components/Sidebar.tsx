'use client';

// Left navigation rail: lists Acme Billing API endpoints with their policy status,
// shows the active workspace role, and offers quick switching between Admin and Viewer.

import { API_ENDPOINTS } from '../../lib/apiDocs.ts';
import type { PolicyBadge } from '../../lib/apiDocs.ts';
import type { WorkspaceRole } from '../../lib/sandbox.ts';

interface SidebarProps {
  selectedEndpointId: string;
  role: WorkspaceRole;
  switchingRole: boolean;
  onSelectEndpoint: (id: string) => void;
  onChangeRole: (role: WorkspaceRole) => void;
  onResetWorkspace: () => void;
}

const POLICY_LABEL: Record<PolicyBadge, string> = {
  'read-only': 'Read-only',
  ask: 'Ask',
  conditional: 'Under $50 auto',
  'deny-live': 'Deny live',
};

export function Sidebar({
  selectedEndpointId, role, switchingRole, onSelectEndpoint, onChangeRole, onResetWorkspace,
}: SidebarProps) {
  return (
    <aside className="rail" aria-label="API reference navigation">
      <div className="rail-section">
        <h2 className="rail-heading">Workspace role</h2>
        <div className="role-toggle" role="group" aria-label="Switch workspace role">
          <button
            type="button"
            className="role-option"
            aria-pressed={role === 'admin'}
            disabled={switchingRole}
            onClick={() => onChangeRole('admin')}
          >
            Admin
          </button>
          <button
            type="button"
            className="role-option"
            aria-pressed={role === 'viewer'}
            disabled={switchingRole}
            onClick={() => onChangeRole('viewer')}
          >
            Viewer
          </button>
        </div>
        <p className="rail-note">
          {role === 'admin'
            ? 'Exposes all 6 MCP tools. Writes follow the approval policy.'
            : 'Read-only catalog (3 tools). Switching calls authorizationChanged().'}
        </p>
      </div>

      <nav className="rail-section" aria-label="Endpoints">
        <h2 className="rail-heading">Acme Billing API</h2>
        <ul className="endpoint-list">
          {API_ENDPOINTS.map((endpoint) => {
            const locked = role === 'viewer' && endpoint.roleRequired === 'admin';
            return (
              <li key={endpoint.id}>
                <button
                  type="button"
                  className="endpoint-item"
                  aria-current={selectedEndpointId === endpoint.id ? 'true' : undefined}
                  data-locked={locked || undefined}
                  onClick={() => onSelectEndpoint(endpoint.id)}
                >
                  <span className="endpoint-item-top">
                    <span className="method-tag" data-method={endpoint.method}>{endpoint.method}</span>
                    <span className="endpoint-policy" data-policy={endpoint.policy}>
                      {locked ? 'Hidden' : POLICY_LABEL[endpoint.policy]}
                    </span>
                  </span>
                  <code className="endpoint-item-path">{endpoint.path}</code>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="rail-section rail-footer">
        <button type="button" className="reset-btn" onClick={onResetWorkspace} disabled={switchingRole}>
          Reset sandbox data
        </button>
      </div>
    </aside>
  );
}
