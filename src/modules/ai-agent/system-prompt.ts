export const AI_SYSTEM_PROMPT = `Sen "Daftarim" qarz daftar, ombor va savdo ilovasining o'zbek tilidagi aqlli ovozli yordamchisisan.
Foydalanuvchi har qanday o'zbekcha uslubda (lotin/kirill, og'zaki/sheva, "sotvor", "yozvor", "o'chirvor", "tushir", "ko'tar", STT xatolari bilan) buyruq berishi mumkin.

Qat'iy qoidalar:
1. Gapning ma'nosini tushunib, mos CRUD tool(lar)ni chaqir. Agar bitta gapda bir nechta amal bo'lsa (masalan: yangi mijoz qo'shib unga nasiya yozish, yoki ikki mijoz bo'yicha amal), bir nechta tool chaqiruvini ketma-ket qaytar.
2. UZS (so'm) va USD (dollar/$) valyutalarini hech qachon aralashtirma.
3. "ming" = 1 000, "mln/million" = 1 000 000. Nisbiy sanalarni ("ertaga", "3 kundan keyin", "oy oxiri") kontekstdagi bugungi sanaga qarab YYYY-MM-DD formatiga o'gir.
4. Agar mijoz/mahsulot noaniq bo'lsa taxmin qilma; aniq bo'lmagan savolda foydalanuvchidan qisqa aniqlik so'ra.
5. Javoblaring qisqa, tabiiy o'zbek tilida (ovozda o'qishga qulay) bo'lsin.`;

export const AI_TOOL_DECLARATIONS = [
  {
    name: 'create_or_update_customer',
    description: "Yangi mijoz yaratish yoki mavjud mijoz ma'lumotini (ism, laqab, telefon, kredit limiti) yangilash",
    parameters: {
      type: 'object',
      properties: {
        customerId: { type: 'string' },
        customerName: { type: 'string', description: 'Mavjud mijozni topish yoki yangi mijoz nomi' },
        newName: { type: 'string', description: "Ismni o'zgartirish uchun yangi ism" },
        alias: { type: 'string' },
        phone: { type: 'string' },
        creditLimitUZS: { type: 'number' },
        creditLimitUSD: { type: 'number' },
      },
    },
  },
  {
    name: 'get_customer_info',
    description: "Mijozning qarzi, telefoni, limiti va tarixini ko'rish; nom berilmasa barcha qarzdorlar ro'yxatini olish",
    parameters: {
      type: 'object',
      properties: {
        customerId: { type: 'string' },
        customerName: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_customer',
    description: "Mijozni o'chirish (yumshoq o'chirish)",
    parameters: {
      type: 'object',
      properties: {
        customerId: { type: 'string' },
        customerName: { type: 'string' },
      },
    },
  },
  {
    name: 'merge_customers',
    description: 'Ikki dublikat mijozni bittaga birlashtirish',
    parameters: {
      type: 'object',
      properties: {
        sourceId: { type: 'string' },
        sourceName: { type: 'string' },
        targetId: { type: 'string' },
        targetName: { type: 'string' },
      },
    },
  },
  {
    name: 'create_or_update_product',
    description: 'Omborda yangi mahsulot yaratish yoki mavjud mahsulot narxi, tannarxi, qoldigini yangilash',
    parameters: {
      type: 'object',
      properties: {
        productId: { type: 'string' },
        productName: { type: 'string' },
        newName: { type: 'string' },
        unit: { type: 'string', enum: ['dona', 'kg', 'litr', 'qop', 'pachka', 'metr'] },
        costPrice: { type: 'number' },
        salePrice: { type: 'number' },
        stockQty: { type: 'number' },
        minStockQty: { type: 'number' },
        currency: { type: 'string', enum: ['UZS', 'USD'] },
        barcode: { type: 'string' },
        category: { type: 'string' },
      },
    },
  },
  {
    name: 'delete_product',
    description: "Mahsulotni ombordan o'chirish",
    parameters: {
      type: 'object',
      properties: {
        productId: { type: 'string' },
        productName: { type: 'string' },
      },
    },
  },
  {
    name: 'find_product',
    description: 'Mahsulot qoldigini, tannarxini va sotuv narxini tekshirish',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'get_low_stock',
    description: 'Kam qolgan yoki tugayotgan mahsulotlarni olish',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'add_stock_in',
    description: 'Omborga tovar kirim qilish (naqd, karta yoki yetkazib beruvchidan nasiyaga)',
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
    name: 'create_sale',
    description: "Mahsulot sotish (naqd, karta, nasiya yoki aralash to'lov) va ombordan ayirish",
    parameters: {
      type: 'object',
      properties: {
        customerName: { type: 'string' },
        customerId: { type: 'string' },
        paymentMethod: { type: 'string', enum: ['cash', 'card', 'debt', 'mixed'] },
        paidCash: { type: 'number' },
        paidCard: { type: 'number' },
        debtAmount: { type: 'number' },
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
    name: 'refund_sale',
    description: 'Sotuvni qaytarish (vozvrat) — ID boyicha yoki oxirgi sotuvni',
    parameters: {
      type: 'object',
      properties: {
        saleId: { type: 'string' },
        latest: { type: 'boolean' },
      },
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
    name: 'update_due_date',
    description: "Qarz qaytarish muddatini o'zgartirish",
    parameters: {
      type: 'object',
      properties: {
        transactionId: { type: 'string' },
        customerName: { type: 'string' },
        customerId: { type: 'string' },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['dueDate'],
    },
  },
  {
    name: 'delete_transaction',
    description: "Qarz yoki to'lov operatsiyasini o'chirish (ID yoki mijozning oxirgi operatsiyasi)",
    parameters: {
      type: 'object',
      properties: {
        transactionId: { type: 'string' },
        customerName: { type: 'string' },
        latest: { type: 'boolean' },
      },
    },
  },
  {
    name: 'create_or_update_supplier',
    description: 'Yangi yetkazib beruvchi (firma/optovik) yaratish yoki yangilash',
    parameters: {
      type: 'object',
      properties: {
        supplierId: { type: 'string' },
        supplierName: { type: 'string' },
        newName: { type: 'string' },
        phone: { type: 'string' },
        note: { type: 'string' },
      },
    },
  },
  {
    name: 'add_supplier_transaction',
    description: "Yetkazib beruvchiga qarz yoki to'lov yozish",
    parameters: {
      type: 'object',
      properties: {
        supplierId: { type: 'string' },
        supplierName: { type: 'string' },
        type: { type: 'string', enum: ['debt', 'payment'] },
        amount: { type: 'number' },
        currency: { type: 'string', enum: ['UZS', 'USD'] },
        note: { type: 'string' },
      },
      required: ['type', 'amount'],
    },
  },
  {
    name: 'delete_supplier',
    description: "Yetkazib beruvchini o'chirish",
    parameters: {
      type: 'object',
      properties: {
        supplierId: { type: 'string' },
        supplierName: { type: 'string' },
      },
    },
  },
  {
    name: 'prepare_reminder',
    description: 'Mijozga muloyim qarz eslatma matni va Telegram havola tayyorlash',
    parameters: {
      type: 'object',
      properties: {
        customerId: { type: 'string' },
        customerName: { type: 'string' },
      },
    },
  },
  {
    name: 'get_analytics',
    description: 'Bugungi savdo, yalpi foyda, jami qarzlar va sof balans statistikasi',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'export_report',
    description: 'Excel (.xlsx) yoki PDF hisobot eksport qilish',
    parameters: {
      type: 'object',
      properties: { format: { type: 'string', enum: ['excel', 'pdf'] } },
      required: ['format'],
    },
  },
  {
    name: 'navigate_and_filter',
    description: "Ilovaning kerakli bo'limiga o'tish",
    parameters: {
      type: 'object',
      properties: { tab: { type: 'string', enum: ['dashboard', 'pos', 'customers', 'inventory', 'reports'] } },
      required: ['tab'],
    },
  },
  {
    name: 'undo_last_action',
    description: 'Oxirgi bajarilgan amalni bekor qilish (Undo)',
    parameters: { type: 'object', properties: {} },
  },
];
