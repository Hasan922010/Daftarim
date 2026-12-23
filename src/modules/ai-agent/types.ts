import type { Currency, PaymentMethod } from '@/shared/types/common';

export type AiToolName =
  | 'add_stock_in'
  | 'create_sale'
  | 'find_product'
  | 'get_low_stock'
  | 'add_debt'
  | 'record_payment'
  | 'update_due_date'
  | 'create_or_update_customer'
  | 'merge_customers'
  | 'delete_transaction'
  | 'add_supplier_transaction'
  | 'get_analytics'
  | 'prepare_reminder'
  | 'export_report'
  | 'navigate_and_filter'
  | 'undo_last_action';

export interface ToolCall {
  name: AiToolName;
  args: Record<string, unknown>;
}

export interface DisambiguationOption {
  id: string;
  label: string;
  patchArgs: Record<string, unknown>;
}

export interface PendingConfirmation {
  title: string;
  message: string;
  tone: 'warning' | 'danger';
  call: ToolCall;
}

export interface AgentOutcome {
  status: 'done' | 'needs_confirmation' | 'needs_disambiguation' | 'error';
  reply: string;
  confirmation?: PendingConfirmation;
  disambiguation?: {
    question: string;
    call: ToolCall;
    options: DisambiguationOption[];
  };
  navigateTo?: string;
}

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
}

export interface ParsedSaleItem {
  productName: string;
  quantity: number;
  unitPrice?: number;
}

export interface ParsedAmount {
  amount: number;
  currency: Currency;
}

export type ParsedPaymentMethod = PaymentMethod;
