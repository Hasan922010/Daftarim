import type { Currency, PaymentMethod } from '@/shared/types/common';

export type AiToolName =
  | 'add_stock_in'
  | 'create_sale'
  | 'refund_sale'
  | 'find_product'
  | 'get_low_stock'
  | 'create_or_update_product'
  | 'delete_product'
  | 'add_debt'
  | 'record_payment'
  | 'update_due_date'
  | 'edit_transaction'
  | 'delete_transaction'
  | 'create_or_update_customer'
  | 'get_customer_info'
  | 'delete_customer'
  | 'merge_customers'
  | 'create_or_update_supplier'
  | 'get_supplier_info'
  | 'add_supplier_transaction'
  | 'delete_supplier'
  | 'get_analytics'
  | 'get_history'
  | 'manage_settings'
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
  undoable?: boolean;
  confirmation?: PendingConfirmation;
  disambiguation?: {
    question: string;
    call: ToolCall;
    options: DisambiguationOption[];
  };
  actionLink?: { label: string; url: string };
  navigateTo?: string;
}

export interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  undoable?: boolean;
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
