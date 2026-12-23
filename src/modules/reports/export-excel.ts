import * as XLSX from 'xlsx';
import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService } from '@/modules/ledger';
import { salesService } from '@/modules/sales';
import { supplierService } from '@/modules/suppliers';
import { todayKey } from '@/shared/lib/format';
import { saveFile } from '@/shared/lib/save-file';

export async function exportToExcel(): Promise<string> {
  const [customers, products, stockIns, sales, transactions, suppliers] = await Promise.all([
    customerService.list(),
    inventoryService.listProducts(),
    inventoryService.listStockIns(500),
    salesService.listRecent(500),
    ledgerService.listAllActive(),
    supplierService.list(),
  ]);

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      customers.map((c) => ({
        Ism: c.name,
        Laqab: c.alias ?? '',
        Telefon: c.phone ?? '',
        Limit_UZS: c.creditLimitUZS ?? '',
        Limit_USD: c.creditLimitUSD ?? '',
      }))
    ),
    'Mijozlar'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      products.map((p) => ({
        Nomi: p.name,
        Birlik: p.unit,
        Tannarx: p.costPrice,
        Sotuv_narx: p.salePrice,
        Qoldiq: p.stockQty,
        Valyuta: p.currency,
      }))
    ),
    'Mahsulotlar'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      stockIns.map((s) => ({
        Sana: s.createdAt,
        Jami: s.totalAmount,
        Tolangan: s.paidAmount,
        Valyuta: s.currency,
        Usul: s.paymentMethod,
      }))
    ),
    'Kirimlar'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      sales.map((s) => ({
        Sana: s.createdAt,
        Jami: s.totalAmount,
        Foyda: s.grossProfit,
        Valyuta: s.currency,
        Usul: s.paymentMethod,
        Holat: s.status,
      }))
    ),
    'Sotuvlar'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      transactions.map((t) => ({
        Sana: t.createdAt,
        Subyekt: t.entityType,
        Turi: t.type,
        Summa: t.amount,
        Valyuta: t.currency,
        Muddat: t.dueDate ?? '',
        Izoh: t.note ?? '',
      }))
    ),
    'Operatsiyalar'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      suppliers.map((s) => ({
        Nomi: s.name,
        Telefon: s.phone ?? '',
        Izoh: s.note ?? '',
      }))
    ),
    'Yetkazib_beruvchilar'
  );

  const fileName = `daftarim-hisobot-${todayKey()}.xlsx`;
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  await saveFile(
    fileName,
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  return fileName;
}
