Sen ushbu PWA do‘konni boshqarish loyihasining **Lead Audio & AI Architect**’isan.
Oldimizdagi vazifa — foydalanuvchi bilan **hech qanday kechikishsiz (sub-100ms latency), ikki tomonlama real vaqtda gaplashadigan **Real-Time Voice Agent** tizimini qurish.

Hozirgi holatdagi an’anaviy HTTP va matnli chat o‘rniga, tizimni quyidagi arxitekturaga o‘tkaz.

## 1. Ovoz olish va To‘lqin Vizualizatsiyasi
- **Web Audio API:** Brauzerning `navigator.mediaDevices.getUserMedia` API’si orqali mikrofon oqimini to‘g‘ridan-to‘g‘ri ushla.
- **Canvas Waveform:** Ovoz chastotalarini real vaqtda vizualizatsiya qilib, ekranda ovoz lentasini (waveform) ko‘rsat.

## 2. Real-Time Transport va Oqim (Streaming)
- **Ikkita yo‘nalishli oqim:** oddiy REST emas, **Gemini Multimodal Live API** (yoki WebSocket proxy) orqali audio qismlarini uzluksiz jo‘nat va qabul qil.
- **Audio Chunking:** Ovozni to‘liq yozib bo‘lishini kutma; uni kichik audio qismlarga (chunks) bo‘lib, oqim (stream) sifatida uzat.

## 3. AI Javobini Ovozli Qabul Qilish (TTS Chunking)
- **Web Audio API Processing:** AI yuborayotgan audio qismlarini (audio chunks) avtomatik qabul qil.
- **Nol kechikishli ijro:** Har bir kelgan qismni (`ArrayBuffer` / `AudioBuffer`) navbatma-navbat, pauzasiz kalonkaga uzat.

## 4. Biznes Mantiqiy Boshqaruvi (Function Calling)
- **AI Action Trigger:** Ovozli buyruqlar (`record_sale`, `add_debt`, `confirm_action`, hokazo) AIning `tools` funksiyalari bilan bog‘lansin.
- **Atomic Execution:** Bazadagi tranzaksiya atomik bajarilishi (ombor + moliya + log), aks holda ortga qaytarilishi (rollback) shart.
- **Confirmation Gate:** Katta summa (>1M UZS) yoki o‘chirish amallarida to‘g‘ridan-to‘g‘ri bazani o‘zgartirma — avval `confirm_action` orqali UI’da tasdiqlash cardini chiqar.

## 5. Offline Fallback va Xatoliklar
- **Offline Parser:** Internet yo‘q bo‘lsa ham, `offline-parser.ts` orqali asosiy buyruqlarni matn tahlili bilan bazaga yozsin.
- **Silent Recovery:** Tarmoq uzilganda yoki qayta ulanganda, UI foydalanuvchiga sezdirilmagan holda fon rejimida qayta sinxronlanishi shart.

## Majburiy Texnik Talablar:
1. **Zero Memory Leak:** Audio oqimlar to‘xtaganda barcha Buffer va Stream moslamalarini `destroy()` bilan tozalash shart.
2. **Dynamic Threshold:** Mikrofon sezgirligini muhit shovqiniga moslashtiruvchi avto-kalibrlash mexanizmi.
3. **Optimized TTS:** Audio javoblar iloji boricha tez (stream) shaklda kelib, inson qulog‘iga tabiiy eshitilishini ta’minla.

Buni bajarishda `speech.worker.ts` kabi alohida worker thread’lardan unumli foydalan. Natijada do‘konchi telefonga gapirgan zahoti tizim o‘ylamasdan, darhol bajarishni boshlashi shart."

---

### Bu prompt qanday ishlaydi:
* **Zero Latency yondashuvi:** AIning butun matnni yozib bo‘lishini kutmasdan, oqim (stream) sifatida audio qismlarini qabul qilib, deyarli bir vaqtning o‘zida kalonkaga uzatishni talab qiladi.
* **Audio to'qnashuvini oldini olish:** `speech.worker.ts` kabi yechimlar bilan interfeysni qotirib qo‘ymaslikni majburiy qilib qo‘yadi.

Buni to‘g‘ridan-to‘g‘ri AI ga tashlasangiz, u sizga aynan shunday zamonaviy arxitekturani kod shaklida yozib beradi.