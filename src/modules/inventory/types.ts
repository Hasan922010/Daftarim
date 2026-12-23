import type { ActorType, Currency, PaymentMethod, SyncMeta } from '@/shared/types/common';

export type ProductUnit = 'dona' | 'kg' | 'litr' | 'qop' | 'pachka' | 'metr';

export interface Product extends SyncMeta {
  id: string;
  shopId: string;
  name: string;
  barcode?: string;
  category?: string;
  unit: ProductUnit;
  costPrice: number;
  salePrice: number;
  stockQty: number;
  minStockQty: number;
  currency: Currency;
}

export interface StockInItem {
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
}

export interface StockInRecord extends SyncMeta {
  id: string;
  shopId: string;
  supplierId?: string;
  items: StockInItem[];
  totalAmount: number;
  paidAmount: number;
  currency: Currency;
  paymentMethod: PaymentMethod;
  note?: string;
  createdBy: ActorType;
}
