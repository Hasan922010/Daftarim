const str = { type: 'string' };
const num = { type: 'number' };
const bool = { type: 'boolean' };
const cur = { type: 'string', enum: ['UZS', 'USD'] };
const pay = { type: 'string', enum: ['cash', 'card', 'debt', 'mixed'] };

export const AI_TOOL_DECLARATIONS = [
  {
    name: 'create_or_update_customer',
    description: "Yangi mijoz yaratish yoki mavjud mijoz ma'lumotini (ism, laqab, telefon, kredit limiti) yangilash",
    parameters: {
      type: 'object',
      properties: { customerId: str, customerName: str, newName: str, alias: str, phone: str, creditLimitUZS: num, creditLimitUSD: num },
    },
  },
  {
    name: 'get_customer_info',
    description: "Mijoz qarzi, telefoni va limitini ko'rish; nom berilmasa barcha qarzdorlar ro'yxatini olish",
    parameters: { type: 'object', properties: { customerId: str, customerName: str } },
  },
  {
    name: 'delete_customer',
    description: "Mijozni o'chirish (yumshoq o'chirish)",
    parameters: { type: 'object', properties: { customerId: str, customerName: str } },
  },
  {
    name: 'merge_customers',
    description: 'Ikki dublikat mijozni bittaga birlashtirish',
    parameters: { type: 'object', properties: { sourceId: str, sourceName: str, targetId: str, targetName: str } },
  },
  {
    name: 'create_or_update_product',
    description: 'Yangi mahsulot yaratish yoki mavjud mahsulot narxi, tannarxi, qoldigini yangilash',
    parameters: {
      type: 'object',
      properties: {
        productId: str,
        productName: str,
        newName: str,
        unit: { type: 'string', enum: ['dona', 'kg', 'litr', 'qop', 'pachka', 'metr'] },
        costPrice: num,
        salePrice: num,
        stockQty: num,
        minStockQty: num,
        currency: cur,
        barcode: str,
        category: str,
      },
    },
  },
  {
    name: 'delete_product',
    description: "Mahsulotni ombordan o'chirish",
    parameters: { type: 'object', properties: { productId: str, productName: str } },
  },
  {
    name: 'find_product',
    description: 'Mahsulot qoldigini, tannarxini va sotuv narxini tekshirish',
    parameters: { type: 'object', properties: { query: str }, required: ['query'] },
  },
  { name: 'get_low_stock', description: 'Kam qolgan yoki tugayotgan mahsulotlarni olish', parameters: { type: 'object', properties: {} } },
  {
    name: 'add_stock_in',
    description: 'Omborga tovar kirim qilish (naqd, karta yoki yetkazib beruvchidan nasiyaga)',
    parameters: {
      type: 'object',
      properties: { productName: str, productId: str, quantity: num, unitCost: num, currency: cur, paymentMethod: pay, supplierName: str },
      required: ['quantity', 'unitCost'],
    },
  },
  {
    name: 'create_sale',
    description: "Mahsulot sotish (naqd, karta, nasiya yoki aralash to'lov) va ombordan ayirish",
    parameters: {
      type: 'object',
      properties: {
        customerName: str,
        customerId: str,
        paymentMethod: pay,
        paidCash: num,
        paidCard: num,
        debtAmount: num,
        items: {
          type: 'array',
          items: { type: 'object', properties: { productName: str, productId: str, quantity: num, unitPrice: num }, required: ['quantity'] },
        },
        discount: num,
        dueDate: str,
      },
      required: ['items'],
    },
  },
  {
    name: 'refund_sale',
    description: 'Sotuvni qaytarish (vozvrat) — ID boyicha yoki oxirgi sotuvni',
    parameters: { type: 'object', properties: { saleId: str, latest: bool } },
  },
  {
    name: 'add_debt',
    description: "Mijozga to'g'ridan-to'g'ri nasiya/qarz yozish",
    parameters: { type: 'object', properties: { customerName: str, customerId: str, amount: num, currency: cur, dueDate: str, note: str }, required: ['amount'] },
  },
  {
    name: 'record_payment',
    description: "Mijozdan qarz to'lovini qabul qilish (FIFO)",
    parameters: { type: 'object', properties: { customerName: str, customerId: str, amount: num, currency: cur, note: str }, required: ['amount'] },
  },
  {
    name: 'update_due_date',
    description: "Qarz qaytarish muddatini o'zgartirish (YYYY-MM-DD)",
    parameters: { type: 'object', properties: { transactionId: str, customerName: str, customerId: str, dueDate: str }, required: ['dueDate'] },
  },
  {
    name: 'edit_transaction',
    description: "Mavjud qarz/to'lov operatsiyasini ID bo'yicha tahrirlash (summa, valyuta, muddat, izoh)",
    parameters: {
      type: 'object',
      properties: { transactionId: str, amount: num, currency: cur, dueDate: str, note: str },
      required: ['transactionId'],
    },
  },
  {
    name: 'delete_transaction',
    description: "Qarz yoki to'lov operatsiyasini o'chirish",
    parameters: { type: 'object', properties: { transactionId: str, customerName: str, latest: bool } },
  },
  {
    name: 'create_or_update_supplier',
    description: 'Yangi yetkazib beruvchi (firma/optovik) yaratish yoki yangilash',
    parameters: { type: 'object', properties: { supplierId: str, supplierName: str, newName: str, phone: str, note: str } },
  },
  {
    name: 'get_supplier_info',
    description: "Yetkazib beruvchi (firma) qarz/avans balansi va tranzaksiya tarixini ko'rish; nom berilmasa barcha firmalar",
    parameters: { type: 'object', properties: { supplierId: str, supplierName: str } },
  },
  {
    name: 'add_supplier_transaction',
    description: "Yetkazib beruvchiga qarz yoki to'lov / avans yozish",
    parameters: {
      type: 'object',
      properties: { supplierId: str, supplierName: str, type: { type: 'string', enum: ['debt', 'payment'] }, amount: num, currency: cur, note: str },
      required: ['type', 'amount'],
    },
  },
  {
    name: 'delete_supplier',
    description: "Yetkazib beruvchini o'chirish",
    parameters: { type: 'object', properties: { supplierId: str, supplierName: str } },
  },
  {
    name: 'get_history',
    description: "Barcha operatsiyalar tarixi: tranzaksiyalar (mijoz/firma qarz va to'lovlar), sotuvlar, kirimlar yoki audit loglar (ID va sanalari bilan)",
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['transactions', 'sales', 'stock_ins', 'audit', 'all'] },
        entityName: str,
        dateFrom: str,
        dateTo: str,
        limit: num,
      },
    },
  },
  {
    name: 'manage_settings',
    description: "Ilova sozlamalarini ko'rish yoki o'zgartirish (mavzu, alifbo, dollar kursi, TTS, eslatma ohangi, avto-qulf, do'kon nomi)",
    parameters: {
      type: 'object',
      properties: {
        shopName: str,
        theme: { type: 'string', enum: ['light', 'dark'] },
        script: { type: 'string', enum: ['latn', 'cyrl'] },
        reminderTone: { type: 'string', enum: ['soft', 'neutral', 'strict'] },
        ttsEnabled: bool,
        usdRate: num,
        autoLockMinutes: num,
      },
    },
  },
  { name: 'prepare_reminder', description: 'Mijozga muloyim qarz eslatma matni tayyorlash', parameters: { type: 'object', properties: { customerId: str, customerName: str } } },
  {
    name: 'get_analytics',
    description: "Savdo, yalpi foyda, jami qarzlar va sof balans statistikasi (ixtiyoriy dateFrom/dateTo YYYY-MM-DD)",
    parameters: { type: 'object', properties: { dateFrom: str, dateTo: str } },
  },
  { name: 'export_report', description: 'Excel (.xlsx), PDF yoki JSON backup eksport qilish', parameters: { type: 'object', properties: { format: { type: 'string', enum: ['excel', 'pdf', 'json'] } }, required: ['format'] } },
  { name: 'navigate_and_filter', description: "Ilovaning kerakli bo'limiga o'tish", parameters: { type: 'object', properties: { tab: { type: 'string', enum: ['dashboard', 'pos', 'customers', 'inventory', 'reports', 'settings'] } }, required: ['tab'] } },
  { name: 'undo_last_action', description: 'Oxirgi bajarilgan amalni bekor qilish (Undo)', parameters: { type: 'object', properties: {} } },
];
