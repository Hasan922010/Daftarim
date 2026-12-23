export type { Product, ProductUnit, StockInItem, StockInRecord } from './types';
export {
  productInputSchema,
  stockInInputSchema,
  type ProductInput,
  type StockInInput,
} from './schemas';
export { inventoryService } from './service';
export { InventoryView } from './components/InventoryView';
