import { create } from 'zustand';
import type { Product } from '@/modules/inventory';
import type { Currency } from '@/shared/types/common';

export interface CartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
}

interface CartState {
  items: CartItem[];
  discount: number;
  currency: Currency;
  addProduct: (product: Product) => void;
  setQty: (productId: string, qty: number) => void;
  setUnitPrice: (productId: string, price: number) => void;
  removeItem: (productId: string) => void;
  setDiscount: (discount: number) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  discount: 0,
  currency: 'UZS',
  addProduct: (product) => {
    const items = get().items;
    if (items.length > 0 && items[0].product.currency !== product.currency) {
      throw new Error(`Savatdagi valyuta (${items[0].product.currency}) bilan mos emas`);
    }
    const existing = items.find((i) => i.product.id === product.id);
    if (existing) {
      set({
        items: items.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        ),
      });
    } else {
      set({
        currency: product.currency,
        items: [...items, { product, quantity: 1, unitPrice: product.salePrice }],
      });
    }
  },
  setQty: (productId, qty) => {
    if (qty <= 0) {
      set({ items: get().items.filter((i) => i.product.id !== productId) });
      return;
    }
    set({
      items: get().items.map((i) => (i.product.id === productId ? { ...i, quantity: qty } : i)),
    });
  },
  setUnitPrice: (productId, price) => {
    set({
      items: get().items.map((i) =>
        i.product.id === productId ? { ...i, unitPrice: Math.max(0, price) } : i
      ),
    });
  },
  removeItem: (productId) => {
    set({ items: get().items.filter((i) => i.product.id !== productId) });
  },
  setDiscount: (discount) => set({ discount: Math.max(0, discount) }),
  clear: () => set({ items: [], discount: 0 }),
}));
