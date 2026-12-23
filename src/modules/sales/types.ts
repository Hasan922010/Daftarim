import type { ActorType, Currency, PaymentMethod, SyncMeta } from '@/shared/types/common';

export interface SaleItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unitCost: number;
}

export interface SaleRecord extends SyncMeta {
  id: string;
  shopId: string;
  customerId?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  totalCost: number;
  grossProfit: number;
  paidCash: number;
  paidCard: number;
  debtAmount: number;
  currency: Currency;
  paymentMethod: PaymentMethod;
  status: 'completed' | 'refunded';
  createdBy: ActorType;
}
