# Loyiha Arxitekturasi (`ARXITEKTURA.md`)

Ushbu hujjat **AI Qarz Daftar va Savdo PWA** ilovasini Google Antigravity IDE’da **modullarga bo‘lingan (Feature-Based Clean Architecture)** va toza kod (*Clean Code*) tamoyillari asosida qurish uchun texnik qo‘llanma hisoblanadi.

---

## 1. Texnologiyalar steki (Tech Stack)

| Qatlam | Tanlangan texnologiya | Sabab |
| --- | --- | --- |
| **Core / Build** | React 19 + TypeScript (strict) + Vite | Tezkor build, qat’iy tiplash |
| **PWA** | `vite-plugin-pwa` (Workbox) | Avtomatik Service Worker, offline kesh, o‘rnatish |
| **UI / Styling** | Tailwind CSS + Lucide React + Recharts | Mobilga mos, yengil, toza dizayn va grafiklar |
| **State Management** | Zustand | Sodda, tez, boilerplate kam |
| **Validatsiya** | Zod | Forma, AI tool argumentlari va import/export tekshiruvi |
| **Offline DB** | Dexie.js (IndexedDB) | Katta hajmdagi yozuvlar, indekslar va tezkor qidiruv |
| **Ovoz (STT / TTS)** | `public/speech-assets/` ([manba](https://github.com/xamidjonovk/chatbot/tree/codex/root-chatbot/frontend/speech-assets/assets)) + Web Worker + Web Speech API fallback | O‘zbek tilida ravon, offline-tayyor ovozli muloqot |
| **AI Agent** | Gemini API (Function Calling) + offline NLP parser | Aniq JSON tool chaqiruvlari |
| **Eksport** | `xlsx` (SheetJS) + `jspdf` / `jspdf-autotable` | Brauzer ichida offline Excel va PDF yaratish |
| **Backend (V2)** | Supabase (PostgreSQL + Auth + Edge Functions) | RLS xavfsizligi, tez sinxronizatsiya, AI API proxy |

---

## 2. Modullarga bo‘lingan papkalar tuzilmasi

Har bir modul o‘zining **modeli (types/schemas)**, **ma’lumotlar bazasi qatlami (repository)**, **biznes mantiqi (service)**, **hook** va **UI komponentlari**ga ega. Modullar bir-birining ichki fayllariga emas, faqat `index.ts` orqali eksport qilingan interfeysga murojaat qiladi.

```text
public/
└── speech-assets/                # https://github.com/xamidjonovk/chatbot/tree/codex/root-chatbot/frontend/speech-assets/assets
    └── [STT va TTS aktiv fayllari Antigravity'da yuklab joylashtiriladi]

src/
├── app/                          # Ilova kirish nuqtasi, router, PWA setup, providerlar
│   ├── App.tsx
│   ├── router.tsx
│   ├── providers.tsx
│   └── pwa.ts                    # speech-assets uchun Cache API strategiyasi bilan
│
├── shared/                       # Umumiy qayta ishlatiladigan qatlam (biznes mantiqsiz)
│   ├── db/
│   │   ├── database.ts           # Dexie.js sxemasi va versiyalash
│   │   └── sync-queue.ts         # Sinxronizatsiya navbati yordamchisi
│   ├── ui/                       # Button, Input, Modal, ConfirmCard, Toast, BottomNav
│   ├── lib/                      # formatCurrency, dateUtils, crypto (PIN hash), i18n
│   └── types/                    # Umumiy tiplar (Currency, SyncMeta, Result<T>)
│
├── modules/
│   ├── auth/                     # PIN kod, onboarding, foydalanuvchi rollari
│   │   ├── types.ts
│   │   ├── repository.ts
│   │   ├── service.ts
│   │   ├── store.ts
│   │   ├── components/
│   │   └── index.ts
│   │
│   ├── customers/                # Mijozlar CRUD, kredit limit, xavf skori, merge
│   │   ├── types.ts
│   │   ├── schemas.ts
│   │   ├── repository.ts
│   │   ├── service.ts
│   │   ├── hooks/
│   │   ├── components/
│   │   └── index.ts
│   │
│   ├── inventory/                # Mahsulotlar katalogi, ombor qoldig'i va Kirim (Stock-In)
│   │   ├── types.ts
│   │   ├── schemas.ts
│   │   ├── repository.ts
│   │   ├── service.ts            # stockIn(), adjustStock(), getLowStockProducts()
│   │   ├── hooks/
│   │   ├── components/
│   │   └── index.ts
│   │
│   ├── sales/                    # Sotish (POS), savat, naqd/karta/nasiya/aralash, qaytarish
│   │   ├── types.ts
│   │   ├── schemas.ts
│   │   ├── repository.ts
│   │   ├── service.ts            # completeSale(), refundSale(), calculateProfit()
│   │   ├── store.ts              # Faol savat (cart) holati
│   │   ├── hooks/
│   │   ├── components/
│   │   └── index.ts
│   │
│   ├── ledger/                   # Qarz, to'lov (FIFO), undo/redo, audit
│   │   ├── types.ts
│   │   ├── schemas.ts
│   │   ├── repository.ts
│   │   ├── service.ts            # Balans hisoblash, FIFO taqsimot, soft delete
│   │   ├── undo-manager.ts       # AuditLog asosida amallarni bekor qilish
│   │   ├── hooks/
│   │   ├── components/
│   │   └── index.ts
│   │
│   ├── suppliers/                # Yetkazib beruvchilarga qarzlarim
│   │   ├── types.ts
│   │   ├── repository.ts
│   │   ├── service.ts
│   │   ├── components/
│   │   └── index.ts
│   │
│   ├── speech/                   # O'zbekcha STT va TTS dvigatel (adapter pattern)
│   │   ├── types.ts              # SttProvider, TtsProvider interfeyslari
│   │   ├── speech.config.ts      # public/speech-assets/ yo'llari va parametrlar
│   │   ├── stt/
│   │   │   ├── local-stt.adapter.ts      # Yuklab olingan STT asset adapteri
│   │   │   └── webspeech-stt.fallback.ts # Fallback (uz-UZ)
│   │   ├── tts/
│   │   │   ├── local-tts.adapter.ts      # Yuklab olingan TTS asset adapteri
│   │   │   └── webspeech-tts.fallback.ts # Fallback
│   │   ├── speech.worker.ts      # Og'ir audio ishlovni asosiy UI thread'dan ajratish
│   │   ├── speech.service.ts     # Yagona kirish nuqtasi: listen(), speak(), stop()
│   │   ├── components/           # PushToTalkButton, WaveformIndicator
│   │   └── index.ts
│   │
│   ├── ai-agent/                 # To'liq ilovani boshqaruvchi AI Agent yadrosi
│   │   ├── types.ts
│   │   ├── system-prompt.ts      # O'zbekcha qat'iy ko'rsatmalar
│   │   ├── tools/
│   │   │   ├── inventory.tools.ts # add_stock_in, find_product, get_low_stock
│   │   │   ├── sales.tools.ts     # create_sale, refund_sale
│   │   │   ├── debt.tools.ts      # add_debt, record_payment, update_due_date
│   │   │   ├── customer.tools.ts
│   │   │   ├── analytics.tools.ts # savdo, foyda, qarz statistikasi
│   │   │   ├── report.tools.ts
│   │   │   └── index.ts
│   │   ├── offline-parser.ts     # Internetsiz Regex/NLP buyruq tahlilchisi
│   │   ├── dispatcher.ts         # Zod validatsiya + ConfirmationGate + AuditLog
│   │   ├── llm-client.ts         # Backend proxy / Gemini API mijozi
│   │   ├── components/           # Suzuvchi AI tugma, Chat/Voice panel, ConfirmCard
│   │   └── index.ts
│   │
│   ├── reminders/                # SMS, WhatsApp, Telegram matn & sverka havolasi
│   │   ├── service.ts
│   │   ├── templates.ts
│   │   └── index.ts
│   │
│   ├── reports/                  # Dashboard statistikasi, grafik, Excel/PDF/JSON backup
│   │   ├── analytics.service.ts
│   │   ├── export-excel.ts
│   │   ├── export-pdf.ts
│   │   ├── backup.service.ts
│   │   ├── components/
│   │   └── index.ts
│   │
│   └── settings/                 # Valyuta kursi, TTS ovoz sozlamasi, til, mavzu
│       ├── types.ts
│       ├── store.ts
│       ├── components/
│       └── index.ts
│
└── main.tsx
```

---

## 3. Asosiy Domain Modellar (TypeScript)

```typescript
// shared/types/common.ts
export type Currency = 'UZS' | 'USD';
export type UserRole = 'owner' | 'staff';
export type SyncStatus = 'pending' | 'synced' | 'conflict';
export type PaymentMethod = 'cash' | 'card' | 'debt' | 'mixed';

export interface SyncMeta {
  createdAt: string;      // ISO-8601
  updatedAt: string;      // ISO-8601
  deletedAt?: string;     // Soft delete uchun
  syncStatus: SyncStatus;
  clientMutationId: string;
}

// modules/inventory/types.ts
export type ProductUnit = 'dona' | 'kg' | 'litr' | 'qop' | 'pachka' | 'metr';

export interface Product extends SyncMeta {
  id: string;
  shopId: string;
  name: string;
  barcode?: string;
  category?: string;
  unit: ProductUnit;
  costPrice: number;      // Oxirgi / o'rtacha kirim narxi
  salePrice: number;      // Sotuv narxi
  stockQty: number;       // Ombordagi qoldiq
  minStockQty: number;    // Kam qolish ogohlantirish chegarasi
  currency: Currency;
}

export interface StockInRecord extends SyncMeta {
  id: string;
  shopId: string;
  supplierId?: string;
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitCost: number;
  }>;
  totalAmount: number;
  paidAmount: number;     // Qolgani suppliers qarziga yoziladi
  currency: Currency;
  paymentMethod: PaymentMethod;
  note?: string;
  createdBy: 'owner' | 'staff' | 'ai';
}

// modules/sales/types.ts
export interface SaleRecord extends SyncMeta {
  id: string;
  shopId: string;
  customerId?: string;    // Nasiya yoki aralash to'lovda majburiy
  items: Array<{
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;     // Sotish paytidagi tannarx (foyda hisobi uchun)
  }>;
  subtotal: number;
  discount: number;
  totalAmount: number;
  totalCost: number;
  grossProfit: number;    // totalAmount - totalCost
  paidCash: number;
  paidCard: number;
  debtAmount: number;     // Agar > 0 bo'lsa, ledger.addDebt chaqiriladi
  currency: Currency;
  paymentMethod: PaymentMethod;
  status: 'completed' | 'refunded';
  createdBy: 'owner' | 'staff' | 'ai';
}

// modules/customers/types.ts
export interface Customer extends SyncMeta {
  id: string;
  shopId: string;
  name: string;
  alias?: string;
  phone?: string;
  creditLimitUZS?: number;
  creditLimitUSD?: number;
  riskLevel: 'low' | 'medium' | 'high';
  shareToken?: string;
}

// modules/ledger/types.ts
export type TransactionType = 'debt' | 'payment' | 'adjustment';

export interface Transaction extends SyncMeta {
  id: string;
  shopId: string;
  entityType: 'customer' | 'supplier';
  entityId: string;
  type: TransactionType;
  amount: number;
  currency: Currency;
  sourceType?: 'manual' | 'sale' | 'stock_in' | 'ai';
  sourceId?: string;      // sale.id yoki stockIn.id ga bog'lash
  dueDate?: string;
  note?: string;
  createdBy: 'owner' | 'staff' | 'ai';
  remainingAmount?: number;
}
```

---

## 4. Offline-First Ma’lumotlar Bazasi (`Dexie.js`)

```typescript
// shared/db/database.ts
import Dexie, { type Table } from 'dexie';

export class QarzDaftarDB extends Dexie {
  customers!: Table<Customer, string>;
  suppliers!: Table<Supplier, string>;
  products!: Table<Product, string>;
  stockIns!: Table<StockInRecord, string>;
  sales!: Table<SaleRecord, string>;
  transactions!: Table<Transaction, string>;
  auditLogs!: Table<AuditLog, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  settings!: Table<ShopSetting, string>;

  constructor() {
    super('qarz_daftar_v2');
    this.version(1).stores({
      customers: 'id, shopId, name, phone, syncStatus, deletedAt',
      suppliers: 'id, shopId, name, phone, syncStatus, deletedAt',
      products: 'id, shopId, name, barcode, category, stockQty, syncStatus, deletedAt',
      stockIns: 'id, shopId, supplierId, createdAt, syncStatus, deletedAt',
      sales: 'id, shopId, customerId, paymentMethod, status, createdAt, syncStatus, deletedAt',
      transactions: 'id, shopId, entityType, entityId, type, currency, dueDate, createdAt, sourceId, syncStatus, deletedAt',
      auditLogs: 'id, shopId, entityId, reversible, createdAt',
      syncQueue: 'id, table, entityId, status, createdAt',
      settings: 'key',
    });
  }
}

export const db = new QarzDaftarDB();
```

**Atomik tranzaksiya qoidasi (Kirim va Sotish):**
`completeSale()` va `stockIn()` amallari `db.transaction('rw', [db.products, db.sales, db.transactions, db.auditLogs, db.syncQueue], async () => { ... })` ichida bajariladi. Shunda qoldiq kamayib, lekin qarz yozilmay qolish kabi xatolar mutlaqo yuz bermaydi.

---

## 5. `speech-assets` (STT & TTS) integratsiya tartibi

Antigravity’da loyihani yig‘ishda quyidagi qadamlar bajariladi:

1. Manbadan aktivlarni yuklab olish:
   `https://github.com/xamidjonovk/chatbot/tree/codex/root-chatbot/frontend/speech-assets/assets`
   (Fayllar `public/speech-assets/` papkasiga joylashtiriladi.)
2. `src/modules/speech/speech.config.ts` da yuklangan aniq fayl nomlarini ko‘rsatish (masalan, model, vocoder, tokenizer yoki WASM fayllari).
3. `SttProvider` va `TtsProvider` interfeyslari orqali lokal modelni ishga tushirish — agar fayl yuklanmagan yoki qurilma qo‘llamasa, avtomatik **Web Speech API** fallback ishlaydi.
4. `vite-plugin-pwa` sozlamasida `public/speech-assets/**` uchun **`CacheFirst`** strategiyasini yoqish (precache emas, birinchi ishlatilganda keshlanadi — shunda ilova tez yuklanadi).

---

## 6. AI Agent ishlash oqimi (Ovozli savdo va qarz boshqaruvi)

1. Do‘konchi **Bosib gapirish** tugmasini bosadi: *"Ali akaga 2 ta non va 1 ta yog‘ nasiyaga sot."*
2. `speech.service.ts` (`STT`) → ovozni o‘zbekcha matnga aylantiradi.
3. `ai-agent/dispatcher.ts`:
   - Internet bor → `llm-client.ts` (Gemini Function Calling + mahsulotlar/mijozlar qisqa konteksti).
   - Internet yo‘q → `offline-parser.ts`.
4. AI `create_sale` tool’ini chaqiradi (`paymentMethod: 'debt'`, `customer: 'Ali aka'`, `items: [...]`).
5. **Validatsiya + ConfirmationGate:** `Zod` tekshiradi; agar mijoz kredit limiti oshsa yoki omborda mahsulot yetmasa → ogohlantirish kartasi chiqadi.
6. **Atomik ijro:** `sales.service.completeSale()` → ombor qoldig‘i ayiriladi + `ledger.addDebt()` + `AuditLog` + `Undo`.
7. `speech.service.ts` (`TTS`) → o‘zbek tilida qisqa javob beradi: *"Ali akaga 30 ming so‘mlik nasiya sotuv yozildi, ombor qoldig‘i yangilandi."*

---

## 7. Clean Code va Antigravity IDE qoidalari

1. **Bitta fayl — bitta mas’uliyat:** Hech bir komponent yoki servis `250–300` qatordan oshmasin.
2. **Qat’iy TypeScript:** `any` taqiqlanadi; barcha tashqi ma’lumotlar (AI javobi, backup JSON, forma) `Zod` bilan tekshirilsin.
3. **Modul chegarasi:** Boshqa moduldan faqat `@/modules/<nom>` (`index.ts`) orqali import qilinsin.
4. **Atomik moliya va ombor:** `sales` + `inventory` + `ledger` bog‘liq o‘zgarishlari har doim bitta Dexie tranzaksiyasi ichida bajarilsin.
5. **Valyuta xatoligi yo‘q:** `UZS` va `USD` hech qachon qo‘shib yuborilmasin.
6. **UI/Logic ajratilishi:** `repository.ts`, `service.ts` va `speech.worker.ts` ichida React hooklari yoki Tailwind klasslari bo‘lmasin.
