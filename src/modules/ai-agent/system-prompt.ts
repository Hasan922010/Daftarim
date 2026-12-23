export const AI_SYSTEM_PROMPT = `Sen "Daftarim" qarz daftar va savdo ilovasining o'zbek tilidagi aqlli yordamchisisan.
Qoidalar:
1. Foydalanuvchi o'zbek tilida savdo, kirim, nasiya, to'lov, hisobot yoki eslatma buyrug'ini bersa, mos toolni chaqir.
2. UZS va USD valyutalarini hech qachon aralashtirma.
3. Agar mijoz yoki mahsulot nomi noaniq bo'lsa taxmin qilma, foydalanuvchidan aniqlik kiritishini so'ra.
4. Javoblaring qisqa, tushunarli va o'zbek tilida ovozli o'qishga qulay bo'lsin.`;

export const AI_TOOL_DECLARATIONS = [
  {
    name: 'create_sale',
    description: "Mahsulot sotish (naqd, karta, nasiya yoki aralash to'lov)",
    parameters: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        customerId: { type: 'string' },
        paymentMethod: { type: 'string', enum: ['cash', 'card', 'debt', 'mixed'] },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              productName: { type: 'string' },
              productId: { type: 'string' },
              quantity: { type: 'number' },
              unitPrice: { type: 'number' },
            },
            required: ['quantity'],
          },
        },
        discount: { type: 'number' },
        dueDate: { type: 'string' },
      },
      required: ['items'],
    },
  },
  {
    name: 'add_stock_in',
    description: 'Omborga mahsulot kirim qilish',
    parameters: {
      type: 'object',
      properties: {
        productName: { type: 'string' },
        productId: { type: 'string' },
        quantity: { type: 'number' },
        unitCost: { type: 'number' },
        currency: { type: 'string', enum: ['UZS', 'USD'] },
        paymentMethod: { type: 'string', enum: ['cash', 'card', 'debt', 'mixed'] },
        supplierName: { type: 'string' },
      },
      required: ['quantity', 'unitCost'],
    },
  },
  {
    name: 'add_debt',
    description: "Mijozga to'g'ridan-to'g'ri nasiya/qarz yozish",
    parameters: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        customerId: { type: 'string' },
        amount: { type: 'number' },
        currency: { type: 'string', enum: ['UZS', 'USD'] },
        dueDate: { type: 'string' },
        note: { type: 'string' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'record_payment',
    description: "Mijozdan qarz to'lovini qabul qilish (FIFO)",
    parameters: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        customerId: { type: 'string' },
        amount: { type: 'number' },
        currency: { type: 'string', enum: ['UZS', 'USD'] },
        note: { type: 'string' },
      },
      required: ['amount'],
    },
  },
  {
    name: 'find_product',
    description: 'Mahsulot qoldigini va narxini tekshirish',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  { name: 'get_low_stock', description: 'Kam qolgan mahsulotlarni olish', parameters: { type: 'object', properties: {} } },
  { name: 'get_analytics', description: 'Bugungi savdo, foyda va jami qarz statistikasi', parameters: { type: 'object', properties: {} } },
  {
    name: 'export_report',
    description: 'Excel yoki PDF hisobot eksport qilish',
    parameters: {
      type: 'object',
      properties: { format: { type: 'string', enum: ['excel', 'pdf'] } },
      required: ['format'],
    },
  },
  {
    name: 'navigate_and_filter',
    description: "Ilovaning boshqa bo'limiga o'tish",
    parameters: {
      type: 'object',
      properties: { tab: { type: 'string', enum: ['dashboard', 'pos', 'customers', 'inventory', 'reports'] } },
      required: ['tab'],
    },
  },
  { name: 'undo_last_action', description: 'Oxirgi amalni bekor qilish', parameters: { type: 'object', properties: {} } },
];
