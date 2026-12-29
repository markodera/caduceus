'use client';

// Client boundary for Caduceus: owns the single AiConnect client, the shared McpToolSource (so role
// switches refresh the tool catalog via authorizationChanged()), workspace cookie sync after mutations,
// and both AI Connect modules (AiSearch in the top bar and AiChatPanel beside the docs).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiConnect, McpToolSource } from '@tensorpass/aiconnect';
import type { ToolCall, ToolSource } from '@tensorpass/aiconnect';
import { AiChatPanel, AiConnectProvider } from '@tensorpass/aiconnect-react';
import type { AiModuleHandle, ChatTurn } from '@tensorpass/aiconnect-react';
import '@tensorpass/aiconnect-react/styles.css';
import {
  CADUCEUS_APPROVAL, CADUCEUS_GUARDS, CADUCEUS_INSTRUCTIONS, CADUCEUS_SUGGESTIONS, CADUCEUS_TOOL_LABELS,
} from '../../lib/chatPolicy.ts';
import type { WorkspaceRole, WorkspaceSnapshot } from '../../lib/sandbox.ts';
import { renderApprovalDetails } from './ApprovalPreview.tsx';
import { Sidebar } from './Sidebar.tsx';
import { renderCaduceusToolResults } from './ToolResultCard.tsx';
import { TopBar } from './TopBar.tsx';
import { WorkspaceView } from './WorkspaceView.tsx';

function createClient() {
  return new AiConnect({ siteKey: process.env.NEXT_PUBLIC_TENSORPASS_SITE_KEY });
}

interface CaduceusAppProps {
  initialWorkspace: WorkspaceSnapshot;
}

export function CaduceusApp({ initialWorkspace }: CaduceusAppProps) {
  const [client] = useState(createClient);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot>(initialWorkspace);
  const [selectedEndpointId, setSelectedEndpointId] = useState('get-invoice');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const panelRef = useRef<AiModuleHandle>(null);

  const refreshWorkspace = useCallback(async () => {
    const response = await fetch('/api/workspace', { cache: 'no-store' });
    if (response.ok) {
      setWorkspace(await response.json() as WorkspaceSnapshot);
    }
  }, []);

  // Ensure a brand-new visitor receives their workspace cookie on initial mount.
  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  const mcpSource = useMemo(() => new McpToolSource('/api/mcp', 'caduceus', { announce: true }), []);

  // Wraps McpToolSource so any mutating HTTP trace immediately refreshes the live workbench tables.
  const tools = useMemo<ToolSource>(() => ({
    listTools: (options) => mcpSource.listTools(options),
    callTool: async (name, args, options) => {
      const result = await mcpSource.callTool(name, args, options);
      if (typeof result === 'string' && result.includes('"mutated":true')) {
        void refreshWorkspace();
      }
      return result;
    },
    resume: (name, callId, options) => mcpSource.resume(name, callId, options),
  }), [mcpSource, refreshWorkspace]);

  const handleChangeRole = useCallback(async (role: WorkspaceRole) => {
    if (role === workspace.role) {
      return;
    }
    setSwitchingRole(true);
    try {
      const response = await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'setRole', role }),
      });
      if (response.ok) {
        setWorkspace(await response.json() as WorkspaceSnapshot);
        // Tell McpToolSource the authorization changed so the next question re-reads the role's catalog.
        mcpSource.authorizationChanged();
      }
    } finally {
      setSwitchingRole(false);
    }
  }, [workspace.role, mcpSource]);

  const handleResetWorkspace = useCallback(async () => {
    setSwitchingRole(true);
    try {
      const response = await fetch('/api/workspace', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'reset' }),
      });
      if (response.ok) {
        setWorkspace(await response.json() as WorkspaceSnapshot);
      }
    } finally {
      setSwitchingRole(false);
    }
  }, []);

  const handleAskAssistant = useCallback((prompt: string) => {
    setAssistantOpen(true);
    panelRef.current?.ask(prompt);
  }, []);

  const approvalDetails = useCallback((call: ToolCall) => renderApprovalDetails(call, workspace), [workspace]);
  const renderToolResults = useCallback((turn: ChatTurn) => renderCaduceusToolResults(turn), []);

  // Scoping `visitor` to workspace ID + role guarantees Admin transcripts never carry over into Viewer mode.
  const visitor = `${workspace.ws}:${workspace.role}`;

  return (
    <AiConnectProvider client={client} locale="en">
      <div className="app-shell">
        <TopBar
          tools={tools}
          system={CADUCEUS_INSTRUCTIONS}
          guards={CADUCEUS_GUARDS}
          approval={CADUCEUS_APPROVAL}
          visitor={visitor}
          toolLabels={CADUCEUS_TOOL_LABELS}
          renderToolResults={renderToolResults}
          approvalDetails={approvalDetails}
          assistantOpen={assistantOpen}
          onToggleAssistant={() => setAssistantOpen((open) => !open)}
        />
        <div className="app-body">
          <Sidebar
            selectedEndpointId={selectedEndpointId}
            role={workspace.role}
            switchingRole={switchingRole}
            onSelectEndpoint={setSelectedEndpointId}
            onChangeRole={handleChangeRole}
            onResetWorkspace={handleResetWorkspace}
          />
          <WorkspaceView
            workspace={workspace}
            selectedEndpointId={selectedEndpointId}
            onAskAssistant={handleAskAssistant}
          />
        </div>

        <AiChatPanel
          ref={panelRef}
          tools={tools}
          system={CADUCEUS_INSTRUCTIONS}
          guards={CADUCEUS_GUARDS}
          approval={CADUCEUS_APPROVAL}
          visitor={visitor}
          title="Caduceus assistant"
          intro="Investigate invoices, inspect webhook errors, or run guarded actions."
          placeholder="Ask to inspect inv_1042, replay del_902, or test a policy..."
          suggestions={CADUCEUS_SUGGESTIONS}
          toolLabels={CADUCEUS_TOOL_LABELS}
          approvalDetails={approvalDetails}
          renderToolResults={renderToolResults}
          open={assistantOpen}
          onOpenChange={(open) => setAssistantOpen(open)}
          hideLauncher
          credit
        />
      </div>
    </AiConnectProvider>
  );
}
