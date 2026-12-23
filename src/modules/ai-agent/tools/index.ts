import type { AiToolName } from '../types';
import { getAnalyticsTool, getHistoryTool, navigateAndFilterTool, undoLastActionTool } from './analytics.tools';
import {
  createOrUpdateCustomerTool,
  createOrUpdateSupplierTool,
  deleteCustomerTool,
  deleteSupplierTool,
  getCustomerInfoTool,
  getSupplierInfoTool,
  mergeCustomersTool,
} from './customer.tools';
import {
  addDebtTool,
  addSupplierTransactionTool,
  deleteTransactionTool,
  editTransactionTool,
  recordPaymentTool,
  updateDueDateTool,
} from './debt.tools';
import {
  addStockInTool,
  createOrUpdateProductTool,
  deleteProductTool,
  findProductTool,
  getLowStockTool,
} from './inventory.tools';
import { exportReportTool, manageSettingsTool, prepareReminderTool } from './report.tools';
import { createSaleTool, refundSaleTool } from './sales.tools';
import type { ToolHandler } from './shared';

export { stripNulls, type ToolContext } from './shared';

export const READ_ONLY_TOOLS = new Set<AiToolName>([
  'find_product',
  'get_low_stock',
  'get_customer_info',
  'get_supplier_info',
  'get_analytics',
  'get_history',
]);

export const OWNER_ONLY_TOOLS = new Set<AiToolName>([
  'create_or_update_product',
  'delete_product',
  'add_stock_in',
  'refund_sale',
  'delete_transaction',
  'edit_transaction',
  'delete_customer',
  'merge_customers',
  'create_or_update_supplier',
  'add_supplier_transaction',
  'delete_supplier',
  'export_report',
  'get_analytics',
  'get_history',
  'manage_settings',
  'undo_last_action',
]);

export const TOOL_HANDLERS: Record<AiToolName, ToolHandler> = {
  add_stock_in: addStockInTool,
  create_sale: createSaleTool,
  refund_sale: refundSaleTool,
  find_product: findProductTool,
  get_low_stock: getLowStockTool,
  create_or_update_product: createOrUpdateProductTool,
  delete_product: deleteProductTool,
  add_debt: addDebtTool,
  record_payment: recordPaymentTool,
  update_due_date: updateDueDateTool,
  edit_transaction: editTransactionTool,
  delete_transaction: deleteTransactionTool,
  create_or_update_customer: createOrUpdateCustomerTool,
  get_customer_info: getCustomerInfoTool,
  delete_customer: deleteCustomerTool,
  merge_customers: mergeCustomersTool,
  create_or_update_supplier: createOrUpdateSupplierTool,
  get_supplier_info: getSupplierInfoTool,
  add_supplier_transaction: addSupplierTransactionTool,
  delete_supplier: deleteSupplierTool,
  get_analytics: getAnalyticsTool,
  get_history: getHistoryTool,
  manage_settings: manageSettingsTool,
  prepare_reminder: prepareReminderTool,
  export_report: exportReportTool,
  navigate_and_filter: navigateAndFilterTool,
  undo_last_action: undoLastActionTool,
};
