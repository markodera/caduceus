'use client';

// Top navigation bar housing the Caduceus mark, AI Connect's AiSearch docs bar,
// connection button, and the button that opens the slide-over AiChatPanel assistant.

import { AiSearch, ConnectButton } from '@tensorpass/aiconnect-react';
import type { ApprovalSetting, GuardPolicy, ToolSource } from '@tensorpass/aiconnect';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import type { ReactNode } from 'react';
import type { ToolCall } from '@tensorpass/aiconnect';

interface TopBarProps {
  tools: ToolSource;
  system: string;
  guards: GuardPolicy;
  approval: ApprovalSetting;
  visitor: string;
  toolLabels: Record<string, string>;
  renderToolResults: (turn: ChatTurn) => ReactNode;
  approvalDetails: (call: ToolCall) => ReactNode;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
}

export function TopBar({
  tools, system, guards, approval, visitor, toolLabels, renderToolResults, approvalDetails,
  assistantOpen, onToggleAssistant,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-glyph" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <path d="M12 3v18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            <path d="M7 7c2.5 0 3.5 1.5 5 3 1.5-1.5 2.5-3 5-3" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" />
            <path d="M8 13c1.5 0 2.5 1 4 2.5 1.5-1.5 2.5-2.5 4-2.5" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" />
            <circle cx="12" cy="4" r="1.5" fill="currentColor" />
          </svg>
        </span>
        <span className="brand-name">Caduceus Workbench</span>
      </div>

      <div className="topbar-search">
        <AiSearch
          tools={tools}
          system={system}
          guards={guards}
          approval={approval}
          visitor={visitor}
          placeholder="Ask about endpoints, inv_1042, or webhook 500s"
          toolLabels={toolLabels}
          renderToolResults={renderToolResults}
          approvalDetails={approvalDetails}
        />
      </div>

      <div className="topbar-actions">
        <ConnectButton className="caduceus-connect" />
        <button
          type="button"
          className="assistant-toggle"
          aria-expanded={assistantOpen}
          onClick={onToggleAssistant}
        >
          {assistantOpen ? 'Hide assistant' : 'Open assistant'}
        </button>
      </div>
    </header>
  );
}
