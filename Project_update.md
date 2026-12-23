Sen ushbu **AI Qarz Daftar va Savdo PWA** loyihasining Senior Full-Stack Architect va Lead Developer’isan.
Loyihadagi `TZ.md` va `ARXITEKTURA.md` fayllarini **asosiy manba (source of truth)** deb qabul qil va mavjud kod bazasini quyidagi bosqichlarda yangila:

## 1-BOSQICH: Audit va Tozalash (Refactor & Cleanup)
1. Loyihani to‘liq skaner qilib, ishlatilmayotgan fayllar, "o‘lik" kod, eski komponentlar va ortiqcha kutubxonalarni (`package.json`) aniqlab ro‘yxatga ol.
2. Kod o‘chirishdan oldin **har doim qisqa hisobot** ber va xavfsiz tozalashni bajar.
3. Loyihani `ARXITEKTURA.md` dagi **Feature-Based Clean Architecture** tuzilmasiga keltir:
   - `src/app/` — App, router, providers, PWA sozlamalari
   - `src/shared/` — `db/`, `ui/`, `lib/`, `types/`
   - `src/modules/` — `auth`, `customers`, `inventory`, `sales`, `ledger`, `suppliers`, `speech`, `ai-agent`, `reminders`, `reports`, `settings`
4. Qat’iy qoidalar:
   - Har bir modulga faqat `@/modules/<nom>` (`index.ts`) orqali murojaat qil.
   - Bitta fayl `250–300` qatordan oshmasin (kattalashsa bo‘lib tashla).
   - `any` ishlatma; barcha forma, AI argumentlari va import/export ma’lumotlarini `Zod` bilan tekshir.
   - `repository.ts`, `service.ts` va worker fayllarida React hook yoki Tailwind klasslari bo‘lmasin.

## 2-BOSQICH: Offline-First Baza va Atomik Mantiq
1. `Dexie.js` (IndexedDB) sxemasini `customers`, `suppliers`, `products`, `stockIns`, `sales`, `transactions`, `auditLogs`, `syncQueue`, `settings` jadvallari bilan yangila.
2. Har bir yozuvda `createdAt`, `updatedAt`, `deletedAt` (soft delete), `syncStatus`, `clientMutationId` maydonlarini saqla.
3. **Valyuta qoidasi:** `UZS` va `USD` hech qachon qo‘shib yuborilmasin — alohida hisoblansin.
4. **Atomik tranzaksiyalar:** `completeSale()` va `stockIn()` amallarini bitta `db.transaction('rw', ...)` ichida bajar:
   - `stockIn()` → ombor qoldig‘ini oshir + tannarxni yangila + agar nasiyaga bo‘lsa `suppliers` qarzini yarat + `auditLogs` ga yoz.
   - `completeSale()` (`cash | card | debt | mixed`) → ombor qoldig‘ini kamaytir + foydani hisobla + agar `debtAmount > 0` bo‘lsa `ledger` da mijoz qarzini yarat + `auditLogs` ga yoz.
5. Mijoz umumiy to‘lov qilganda **FIFO** taqsimot ishlasin.
6. `undo-manager.ts` orqali oxirgi moliyaviy/ombor amalini `beforeSnapshot` asosida bekor qilish (*Undo*) imkonini qo‘sh.

## 3-BOSQICH: O‘zbekcha Ovozli Tizim (`src/modules/speech/`)
1. `public/speech-assets/` papkasidagi mavjud STT/TTS fayllarni tekshir (agar hali joylanmagan bo‘lsa, adapter interfeysini tayyorlab, menga qaysi fayllar yetishmayotganini bildir).
2. `SttProvider` va `TtsProvider` interfeyslari orqali **Adapter Pattern** yoz:
   - Asosiy: `local-stt.adapter.ts` va `local-tts.adapter.ts` (`speech.config.ts` orqali ulangan).
   - Fallback: **Web Speech API** (`uz-UZ`).
3. Og‘ir audio ishlovni `speech.worker.ts` ga chiqar.
4. `vite-plugin-pwa` da `public/speech-assets/**` uchun **`CacheFirst`** runtime kesh strategiyasini qo‘sh (precache emas).
5. Katta **Push-to-Talk** tugmasi va *Tinglayapman → Tahlil qilyapman → Gapiryapman* holat indikatorini ula.

## 4-BOSQICH: AI Agent (Function Calling) va Xavfsizlik
1. `src/modules/ai-agent/` ichida **Gemini Function Calling** arxitekturasini yarat (API kalitni kodga yozma — `.env` / backend proxy uchun `llm-client.ts` qoldir).
2. Faqat `Module Service` funksiyalarini chaqiruvchi `tools` ro‘yxatini ula:
   - `add_stock_in`, `create_sale`, `find_product`, `get_low_stock`
   - `add_debt`, `record_payment`, `update_due_date`
   - `create_or_update_customer`, `merge_customers`, `delete_transaction`
   - `add_supplier_transaction`, `get_analytics`, `prepare_reminder`, `export_report`, `navigate_and_filter`, `undo_last_action`
3. `dispatcher.ts` da har bir tool argumentini `Zod` bilan tekshir.
4. **ConfirmationGate:** o‘chirish (`delete_transaction`), birlashtirish (`merge_customers`), kredit limitdan oshish yoki katta summa (`> 1 000 000 UZS` / ekvivalenti) bo‘lsa, avtomatik bajarmasdan UI’da **Tasdiqlash kartasi**ni chiqar.
5. **Offline Fallback:** internet bo‘lmaganda `offline-parser.ts` orqali oddiy kirim/sotuv/qarz buyruqlarini bajar.
6. Noaniq ism yoki mahsulot topilsa (masalan, 2 ta bir xil ism), taxmin qilma — tanlash tugmalarini chiqar.
7. Natijani `speech.service.ts` (TTS) orqali o‘zbek tilida qisqa va ravon ovoz bilan tasdiqla.

## 5-BOSQICH: UI/UX, Hisobotlar va Rollarni Tekshirish
1. Mobilga qulay (*thumb zone*) pastki navigatsiya, katta tugmalar (`min 44x44px`), yorug‘/tungi rejim, **6 raqamli PIN** qulfi (SHA-256 + salt) ishlayotganini tekshir.
2. `owner` va `staff` rollarini ajrat (`staff` o‘chira olmaydi va narx/kirim/sozlamalarga kira olmaydi).
3. Excel (`.xlsx`), PDF (sverka va kunlik hisobot) va JSON backup eksport/import to‘liq ishlashini tekshir.

## 6-BOSQICH: Majburiy Tekshiruv (Verification)
Ishni tugatgach, albatta quyidagi buyruqlarni ishga tushir va barcha xatolarni tuzat:
- `npx tsc --noEmit`
- `npm run build`

Yakunida menga qisqa hisobot ber:
1. Nimalar o‘chirildi / tozalandi.
2. Qaysi modullar yaratildi yoki yangilandi.
3. `tsc` va `build` natijasi.
4. Qo‘lda bajarishim kerak bo‘lgan qadamlar (masalan, `.env` ga API kalit kiritish, `public/speech-assets/` fayllarini joylash).