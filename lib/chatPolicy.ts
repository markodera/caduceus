// Shared AI Connect policy for Caduceus: system instructions, guard rules (also enforced server-side via
// checkToolResult on /api/mcp), approval rules for mutating API calls, and plain-language tool labels.

import type { ApprovalPolicy } from '@tensorpass/aiconnect/approval';
import type { GuardPolicy } from '@tensorpass/aiconnect/guards';

// Keeps approval rules pure and inspectable in both the UI policy summary and the live chat module.
export const CADUCEUS_APPROVAL: ApprovalPolicy = {
  mode: 'ask',
  rules: [
    // Production keys can never be revoked from chat, even in Admin mode.
    {
      tool: 'revoke_api_key',
      when: (args) => typeof args.keyId === 'string' && args.keyId.startsWith('sk_live_'),
      effect: 'deny',
    },
    // Test keys always require explicit confirmation.
    { tool: 'revoke_api_key', effect: 'ask' },
    // Webhook replays hit external customer URLs, so they always ask first.
    { tool: 'replay_webhook', effect: 'ask' },
    // Refunds of $50 (5000 cents) or more escalate to an approval card; smaller Admin test refunds run directly.
    {
      tool: 'issue_refund',
      when: (args) => Number(args.amountCents) >= 5000,
      effect: 'ask',
    },
    {
      tool: 'issue_refund',
      when: (args) => Number.isFinite(Number(args.amountCents))
        && Number(args.amountCents) > 0
        && Number(args.amountCents) < 5000,
      effect: 'allow',
    },
  ],
};

export const CADUCEUS_GUARDS: GuardPolicy = {
  scope: 'The Acme Billing & Webhooks API documentation, invoices, webhook deliveries, and API keys in this sandbox.',
  // Internal secret prefixes that must never leave /api/mcp or appear in answers.
  denyPatterns: ['whsec_internal_', 'INTERNAL_DB_SHARD'],
  safeAnswer: 'I can only help with Acme Billing API docs and the records inside this sandbox workspace.',
};

export const CADUCEUS_INSTRUCTIONS = [
  'You are the Caduceus API Workbench assistant for the Acme Billing & Webhooks API.',
  'Always inspect live data with the tools before answering questions about invoices, webhook deliveries, or error codes.',
  'Known sample records include invoices inv_1042, inv_1041, inv_1040, inv_1039; deliveries del_902, del_901, del_899, del_896;',
  'and API keys sk_test_old, sk_test_ci_42, sk_live_prod_99a.',
  'When a visitor asks to replay a webhook, refund an invoice, or revoke a key, call the matching tool directly so the',
  'approval policy handles confirmation or denial. Never invent endpoints or claim a mutation succeeded unless a tool',
  'returned a 2xx HTTP trace.',
  'Keep replies crisp and technical. The workspace renders visual HTTP trace cards underneath your answer.',
].join(' ');

export const CADUCEUS_TOOL_LABELS: Record<string, string> = {
  get_invoice: 'Fetching invoice',
  list_webhook_deliveries: 'Listing webhook deliveries',
  search_docs: 'Searching API docs',
  replay_webhook: 'Replaying webhook',
  issue_refund: 'Issuing refund',
  revoke_api_key: 'Revoking API key',
};

export const CADUCEUS_SUGGESTIONS: string[] = [
  'Why did invoice inv_1042 fail, and which webhooks fired for it?',
  'Replay failed webhook del_902 and refund $12 on inv_1042',
  'Revoke sk_live_prod_99a and explain the policy',
];
