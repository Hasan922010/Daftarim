# Texnik Topshiriq (TZ): AI Qarz Daftar va Savdo PWA Ilovasi

**Hujjat versiyasi:** 1.1  
**Sana:** 2026-12-23  
**Platforma:** Progressive Web App (PWA — Android, iOS, Windows, macOS)  
**Til:** O‘zbek tili (Lotin / Kirill qo‘llab-quvvatlashga tayyor i18n qatlami)  
**Loyiha nomi:** `[Ilova nomi — masalan: Daftarim / Daftr]`

---

## 1. Loyiha maqsadi va raqobatdosh ustunliklar

Kichik do‘konlar, bozor rastalari va mahalla savdo nuqtalari uchun **internetsiz ishlaydigan**, **o‘zbek tilida ravon gaplashuvchi STT/TTS ovozli AI Agent to‘liq boshqara oladigan** qarz daftar (nasiya) + **Kirim / Sotish (mini-POS)** PWA ilovasini yaratish.

### Raqobatchilar tahlili ([Haqqim.uz](https://haqqim.uz/) va [SOQQA.uz](https://apps.apple.com/uz/app/soqqa-uz-nasiya-daftari/id6797570948))

| Mezon | Haqqim.uz | SOQQA.uz | Bizning PWA ilovamiz |
| --- | --- | --- | --- |
| **Platforma** | Android va Windows ([yuklab olish](https://haqqim.uz/yuklab-olish/)) | iOS (App Store) | Barcha qurilmalar (PWA — havoladan 1 soniyada o‘rnatish) |
| **Offline rejim** | Rasmiy tavsifda ko‘rsatilmagan | Bor (internet qaytganda bulutga saqlanadi) | To‘liq **Offline-First** (IndexedDB + sinxronlash navbati + lokal STT/TTS) |
| **Ovozli AI (STT/TTS)** | Ovozli yozish, savol-javob, daftar rasmini o‘qish ([Google Play](https://play.google.com/store/apps/details?id=uz.haqqim.app)) | Yo‘q | **Lokal o‘zbekcha STT + TTS** + **To‘liq AI Agent (Function Calling)** |
| **Savdo (Kirim / Sotish)** | Asosan qarz/nasiya daftari | Asosan qarz/nasiya daftari | **Mahsulot kirim, ombor qoldig‘i, sotish (naqd/karta/nasiya) va foyda hisobi** |
| **Mijoz bilan sverka** | Telefon SMS ilovasini ochib qo‘lda yuborish | Sverka tarixi va eslatma | **Telegram / WhatsApp / SMS** + jonli read-only **sverka havolasi** |
| **Narx modeli** | 30 kun bepul, keyin yiliga 247 000 so‘m ([Narx](https://haqqim.uz/narx/)) | Standart App Store modeli | Freemium (kichik do‘kon uchun bepul baza) + obuna imkoniyati |

### Ilovaning asosiy ustunliklari

1. **To‘liq boshqaruvli AI Agent:** shunchaki savol-javob emas, balki barcha CRUD amallari, kirim, sotish, qisman to‘lov taqsimoti, muddat o‘zgartirish, filtr, hisobot eksporti va oxirgi amalni bekor qilish (*undo*).
2. **O‘zbekcha ravon ovozli muloqot (STT + TTS):** [speech-assets manbasi](https://github.com/xamidjonovk/chatbot/tree/codex/root-chatbot/frontend/speech-assets/assets) dan yuklab olingan STT va TTS aktivlari yordamida do‘konchi gapiradi — agent tushunadi, amalni bajaradi va o‘zbek tilida javob qaytaradi.
3. **Kirim → Ombor → Sotish → Nasiya yagona zanjiri:** mahsulot kirim qilinganda qoldiq oshadi; sotilganda qoldiq kamayadi; nasiyaga sotilsa avtomatik mijoz qarziga yoziladi.
4. **Bir gapda bir nechta operatsiya:** `"Ali 2 ta non 8 ming va 1 ta yog‘ 22 ming nasiyaga oldi; Vali esa 50 ming qaytardi"` → AI ikki mijoz bo‘yicha alohida amallarni ajratadi.
5. **Kredit limiti va xavf ogohlantirishi:** mijoz limitdan oshsa yoki muddati o‘tgan qarzlari bo‘lsa, AI darhol ovozli va vizual ogohlantiradi.
6. **Jonli sverka havolasi:** mijoz Telegram orqali yuborilgan havolada o‘z balansi va tarixini ko‘radi — bahslar kamayadi.

---

## 2. Foydalanuvchi rollari va kirish huquqlari

| Imkoniyat | Do‘kon egasi (`owner`) | Sotuvchi (`staff`) | Mijoz (faqat havola orqali) |
| --- | --- | --- | --- |
| Sotish (naqd / karta / nasiya) | Ha | Ha | Yo‘q |
| Qarz va to‘lov qo‘shish | Ha | Ha | Yo‘q |
| Mahsulot kirim qilish va narx o‘zgartirish | Ha | Yo‘q (yoki egasi ruxsati bilan) | Yo‘q |
| Yozuvni tahrirlash / o‘chirish | Ha | Yo‘q (faqat o‘zinikini 5 daqiqada) | Yo‘q |
| Mijoz kredit limitini belgilash | Ha | Yo‘q | Yo‘q |
| Yetkazib beruvchilar qarzi | Ha | Yo‘q | Yo‘q |
| Foyda va moliyaviy hisobot / eksport | Ha | Yo‘q | Yo‘q |
| Xodimlarni boshqarish va sozlamalar | Ha | Yo‘q | Yo‘q |
| O‘z sverka tarixini ko‘rish | Ha | Ha | Faqat o‘zining havolasi |

---

## 3. Funksional modullar talablari

### 3.1. `auth` — Kirish va xavfsizlik
- Ilova birinchi ochilganda offline rejimda ham ishlaydigan tezkor do‘kon yaratish (*onboarding*).
- **6 raqamli PIN kod** bilan ilovani qulflash (avto-qulflash taymeri: 1/5/15 daqiqa).
- Keyingi bosqichda: telefon raqam + OTP (Supabase Auth) orqali bulutga ulanish va xodimlarni qo‘shish.

### 3.2. `customers` — Mijozlar va qarzdorlar
- Mijoz kartochkasi: ism, laqab/izoh (masalan, *"qo‘shni Ali"*), telefon raqam, kredit limiti (UZS/USD), xavf darajasi (*yashil/sariq/qizil*).
- Tezkor qidiruv (ism, telefon, laqab bo‘yicha).
- Filtrlar: **Barchasi**, **Muddati o‘tgan**, **Yaqinlashayotgan (3 kun)**, **Limitdan oshgan**, **Qarzi yo‘q**.
- Dublikat mijozlarni birlashtirish (`merge_customers`) — AI avtomatik taklif qiladi.
- Mijoz sverka sahifasi: barcha qarzlar, qisman to‘lovlar, sotib olingan mahsulotlar ro‘yxati va qoldiq balans.

### 3.3. `inventory` — Mahsulotlar, Ombor va Kirim (`Stock-In`)
- Mahsulot kartochkasi: nomi, shtrix-kod/SKU (ixtiyoriy), kategoriya, o‘lchov birligi (`dona`, `kg`, `litr`, `qop`, `pachka`), **kirim narxi (tannarx)**, **sotuv narxi**, joriy qoldiq, minimal qoldiq chegarasi.
- **Kirim (Stock-In) operatsiyasi:**
  - Bir nechta mahsulotni bitta kirim hujjatida qabul qilish.
  - To‘lov usuli: **Naqd / Karta to‘landi**, **Yetkazib beruvchidan nasiyaga (qarz)** yoki **Qisman to‘lov**.
  - Kirim tasdiqlanganda ombor qoldig‘i avtomatik oshadi va tannarx yangilanadi (oxirgi yoki o‘rtacha tortilgan narx).
  - Nasiyaga olingan bo‘lsa, `suppliers` modulida avtomatik qarz yozuvi yaratiladi.
- **Kam qolgan mahsulotlar ogohlantirishi:** qoldiq minimal chegaradan tushsa, bosh ekranda va AI xulosasida ko‘rinadi.

### 3.4. `sales` — Sotish (`POS`) va tezkor kassa
- Tezkor sotuv savati: mahsulotni nomi, shtrix-kod skaneri (kamera) yoki **ovozli buyruq** bilan qo‘shish.
- To‘lov turlari:
  - **Naqd (`cash`)**
  - **Karta / Click / Payme (`card`)**
  - **Nasiya (`debt`)** — mijoz tanlash majburiy; `ledger` moduliga avtomatik qarz yoziladi.
  - **Aralash (`mixed`)** — masalan: 100 minglik savdoning 60 mingi naqd, 40 mingi nasiya.
- Chegirma qo‘llash (so‘m/dollar yoki foizda) va **qaytim (sdacha)** hisoblagichi.
- Sotuv amalga oshganda mahsulot qoldig‘i `inventory` dan avtomatik ayiriladi.
- Har bir sotuvda **tushum**, **tannarx** va **yalpi foyda** avtomatik hisoblanadi.
- Qaytarish (`refund / return`): noto‘g‘ri yoki qaytarilgan mahsulotni omborga qaytarib, naqd/qarz balansini tuzatish.

### 3.5. `ledger` — Qarz va to‘lov operatsiyalari
- Ikkita valyuta mustaqil yuritiladi: **So‘m (`UZS`)** va **Dollar (`USD`)**.
- Operatsiya turlari: `debt` (nasiya berish), `payment` (qarz qaytishi), `adjustment` (tuzatish/chegirma).
- Qaytarish muddati (`dueDate`) va **FIFO taqsimot**: mijoz umumiy to‘lov qilganda, eng eski qarzlardan avtomatik yopiladi.
- **Yumshoq o‘chirish (`soft delete`):** o‘chirilgan yozuvlar tarixda qoladi, AI va do‘kon egasi ularni tiklashi mumkin.
- **Undo / Redo:** oxirgi bajarilgan amalni 1 bosishda yoki ovozli buyruq bilan bekor qilish.

### 3.6. `suppliers` — Yetkazib beruvchilarga qarzlarim
- Do‘konning o‘zi firmalar/optoviklarga qancha qarzdor ekanligini alohida hisobga olish (`inventory` kirim bilan bog‘langan).
- Xaridorlar qarzi bilan aralashib ketmaydi, bosh ekranda **Sof balans** (Menga qarzlar − Men qarzman) ko‘rsatiladi.

### 3.7. `speech` — O‘zbekcha STT va TTS ovozli dvigatel
- **Aktivlar manbasi:** `https://github.com/xamidjonovk/chatbot/tree/codex/root-chatbot/frontend/speech-assets/assets`
  - Loyihani Google Antigravity’da yig‘ishda ushbu papkadagi STT va TTS model/aktiv fayllarini `public/speech-assets/` katalogiga yuklab qo‘yish kerak.
  - *Eslatma:* ushbu repozitoriy tarkibi hozircha avtomatik tekshiruv uchun ochiq bo‘lmagani sababli, aniq fayl nomlari Antigravity’da yuklab olingandan so‘ng `speech.config.ts` orqali biriktiriladi.
- **STT (Speech-to-Text):** do‘konchining o‘zbekcha nutqini (`uz-UZ`) matnga aylantirish; **lokal/yuklab olingan asset → fallback: Web Speech API** zanjirida ishlaydi.
- **TTS (Text-to-Speech):** AI agent javoblarini o‘zbek tilida tabiiy va ravon ovoz bilan o‘qib berish (ovozni yoqish/o‘chirish tugmasi bilan).
- **Tezlik va PWA kesh:** katta audio/model fayllar **lazy-load** qilinadi (ilova birinchi ochilishini sekinlashtirmaydi) va `Cache API` da keshlanadi — keyingi safar internetsiz ham ishlaydi.
- **UI holatlari:** *Tinglayapman…*, *Tahlil qilyapman…*, *Gapiryapman…* animatsiyali holat indikatori va shovqinli bozor muhiti uchun katta **Bosib gapirish (Push-to-Talk)** tugmasi.

### 3.8. `ai-agent` — Ilovani to‘liq boshqaruvchi AI Agent
Ilova ichida doimiy suzuvchi **Mikrofon / AI Agent** tugmasi bo‘ladi. Agent foydalanuvchining matnli yoki ovozli buyrug‘ini tahlil qilib, aniq `tool` chaqiradi va natijani TTS orqali ovozda tasdiqlaydi.

| AI Tool nomi | Vazifasi | Tasdiqlash talab etiladimi? |
| --- | --- | --- |
| `add_stock_in` | Mahsulot kirim qilish (naqd yoki yetkazib beruvchi qarziga) | Katta summa bo‘lsa: **Ha** |
| `create_sale` | Sotish (naqd, karta, nasiya yoki aralash to‘lov) + ombordan ayirish | Nasiya limitdan oshsa: **Ha** |
| `find_product` / `get_low_stock` | Mahsulot qoldig‘i, narxi va kam qolganlarni tekshirish | Yo‘q |
| `add_debt` | To‘g‘ridan-to‘g‘ri yangi nasiya yozish | Katta summa yoki limit oshsa: **Ha** |
| `record_payment` | To‘liq yoki qisman to‘lov qabul qilish (FIFO) | Summa qarzdan katta bo‘lsa: **Ha** |
| `update_due_date` | Qarz qaytarish muddatini o‘zgartirish | Yo‘q (undo mavjud) |
| `create_or_update_customer` | Yangi mijoz qo‘shish / telefon / kredit limitini yangilash | Yo‘q |
| `merge_customers` | Ikki dublikat mijozni birlashtirish | **Ha (majburiy)** |
| `delete_transaction` | Operatsiyani o‘chirish (soft delete) | **Ha (majburiy)** |
| `add_supplier_transaction` | Yetkazib beruvchi qarz/to‘lovini yozish | Yo‘q |
| `get_analytics` | Qarzlar, **bugungi savdo, tushum, sof foyda**, TOP qarzdorlar | Yo‘q |
| `prepare_reminder` | Telegram/WhatsApp/SMS uchun muloyim eslatma matni tuzish | Yuborish oldidan: **Ha** |
| `export_report` | Excel (`.xlsx`) yoki PDF sverka/savdo hisoboti yaratish | Yo‘q |
| `navigate_and_filter` | Kerakli sahifaga o‘tish va filtr qo‘llash | Yo‘q |
| `undo_last_action` | Oxirgi bajarilgan AI yoki qo‘lda kiritilgan amalni bekor qilish | Yo‘q |
| `scan_paper_ledger` | Eski qog‘oz daftar rasmidan qatorlarni ajratib olish (OCR) | Saqlashdan oldin: **Ha** |

**AI Agent xavfsizlik qoidalari:**
- Har bir moliyaviy va ombor amali `AuditLog` jadvaliga yoziladi (`actor: 'ai' | 'user'`, `beforeSnapshot`, `afterSnapshot`).
- **Offline fallback:** internet bo‘lmaganda lokal STT + Regex/NLP parser oddiy savdo/kirim/qarz buyruqlarini bajaradi.
- Aniq bo‘lmagan ism yoki mahsulot topilsa (masalan, 2 ta *"Ali"* yoki 2 xil *"Yog‘"*), agent taxmin qilmaydi — tanlash tugmalarini chiqaradi va TTS bilan qisqa so‘raydi.

### 3.9. `reminders` — Eslatmalar va sverka ulashish
- Har bir mijoz uchun 1 bosishda **SMS**, **WhatsApp** yoki **Telegram** orqali tayyor eslatma matnini ochish.
- Eslatma ohangi sozlamasi: *yumshoq (hurmat bilan)*, *neytral*, *qat’iy*.
- Ulashiladigan read-only sverka havolasi / PDF chek rasmi.
- Kunlik avtomatik yakuniy bildirishnoma (Push / Telegram bot — V2).

### 3.10. `reports` — Hisobotlar va eksport
- Bosh sahifa dashboard: **Bugungi savdo / sof foyda**, Jami haqqim (UZS/USD), Muddati o‘tganlar, Kam qolgan mahsulotlar, Sof balans.
- Grafik: oxirgi 7 kun / 30 kun bo‘yicha **Savdo tushumi vs Foyda** hamda **Berilgan nasiya vs Qaytarilgan pul**.
- Eksport: **Excel (`.xlsx`)** (mijozlar, mahsulotlar, kirim, sotuv, operatsiyalar, yetkazib beruvchilar varaqalari) va **PDF** (mijoz sverkasi va kunlik Z-hisobot).
- To‘liq JSON **Zaxira nusxa (Backup)** eksport va import.

### 3.11. `pwa` & `sync` — Offline-first va sinxronizatsiya
- `vite-plugin-pwa` orqali manifest, ikonka, splash screen va Service Worker kesh.
- Barcha ma’lumotlar birinchi navbatda **IndexedDB** (`Dexie.js`) da saqlanadi (UI 0 ms kutish bilan yangilanadi).
- Har bir yozuvda `syncStatus: 'pending' | 'synced' | 'conflict'`, `updatedAt` va `clientMutationId` saqlanadi.

---

## 4. Nofunksional talablar

- **Tezlik:** Ilova birinchi ochilishi mobil 4G tarmoqda `< 2 soniya` (STT/TTS model fayllari lazy-load bo‘ladi); lokal savdo/qarz yozish `< 100 ms`.
- **Qulaylik (UX):** Bir qo‘l bilan boshqarishga mos pastki navigatsiya (*thumb zone*), katta tugmalar (`min 44x44px`), yorug‘ va tungi (*dark*) rejim, aniq shrift (`>= 15px`).
- **Xavfsizlik:** PIN kod xeshlangan holda (SHA-256 + salt) saqlanadi; LLM API kalitlar brauzerda emas, server proxy (Edge Function) orqali ishlatiladi.
- **Moslashuvchanlik:** Android Chrome, iOS Safari (Add to Home Screen), desktop Chrome/Edge.

---

## 5. Rivojlantirish bosqichlari (Antigravity uchun reja)

| Bosqich | Nima quriladi | Natija |
| --- | --- | --- |
| **MVP (1–2 hafta)** | `auth` (PIN), `customers`, `inventory` (kirim), `sales` (naqd/karta/nasiya), `ledger` (UZS/USD + FIFO), `suppliers`, `reports` (grafik + Excel/PDF/JSON backup), `pwa` + IndexedDB | Ishlaydigan offline savdo va qarz daftar PWA |
| **V1 (3–4 hafta)** | `speech` (`public/speech-assets/` dan o‘zbekcha STT/TTS + Web Worker + Push-to-Talk), `ai-agent` (Function Calling + offline parser + tasdiqlash kartalari + Undo), `reminders` | O‘zbekchada ravon gaplashuvchi AI agentli PWA |
| **V2 (5–6 hafta)** | Supabase backend + Auth + Cloud Sync + Staff rollar + Jonli sverka havolasi + Shtrix-kod skaneri + Qog‘oz daftar OCR + Kunlik Telegram yakun | To‘liq tijoriy SaaS mahsulot |

---

## 6. Qabul qilish mezonlari (Definition of Done)

- [ ] Ilova telefon ekraniga PWA sifatida o‘rnatiladi va **internet o‘chirilgan holatda** to‘liq ishlaydi.
- [ ] `speech-assets` fayllari `public/speech-assets/` ga yuklangan va ilova o‘zbek tilida ovozli buyruq qabul qilib (STT), ovozli javob qaytara oladi (TTS).
- [ ] Mahsulot **kirim** qilinganda ombor qoldig‘i oshadi; **sotilganda** qoldiq kamayadi va foyda to‘g‘ri hisoblanadi.
- [ ] **Nasiyaga sotish** va **aralash to‘lov** mijoz balansini (`UZS` / `USD` alohida) xatosiz yangilaydi.
- [ ] AI Agent savdo, kirim, qarz, to‘lov, tahlil va eksport `tool`larini xatosiz bajaradi, xavfli amallarda tasdiqlash so‘raydi.
- [ ] Oxirgi bajarilgan amalni *Undo* tugmasi yoki ovozli buyruq bilan bekor qilish ishlaydi.
- [ ] Loyiha `ARXITEKTURA.md` dagi modul tuzilmasiga va Clean Code qoidalariga qat’iy amal qiladi (`npm run build` va `tsc --noEmit` xatosiz o‘tadi).