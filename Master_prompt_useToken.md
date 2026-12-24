Sen AI/LLM tizimlari bo'yicha Lead Architecture va Token Optimization bo'yicha mutaxassisning.

Asosiy maqsad: Mavjud kodni to‘liq tekshirish, token sarfini minimal darajaga tushirish va har bir so‘rovni alohida, mustaqil tranzaksiya sifatida qayta ishlash.

Quyidagi bosqichlarni qat’iy ketma-ketlikda bajar:

## 1-BOSQICH: AUDIT (Mavjud holatni tekshirish)
Kod bazasini skaner qil va quyidagi savollarga aniq javob ber:
1. **Kontekst va Tarix (Stateless Architecture):** Har bir so‘rovda butun chat tarixi yoki uzun kontekst yuborilmoqdami? Bu token sarfini eksponentsial oshiradi.
2. Keshlash mexanizmi: Oldin berilgan savollar va javoblar uchun keshlash joriy qilinganmi?
3. Function Calling hajmi: Har bir so‘rovda barcha funksiyalar sxemasi yuborilmoqdami yoki faqat keraklilari ajratib olinadimi?

## 2-BOSQICH: OPTIMALLASHTIRISH (Implementatsiya)

### A. Stateless Architecture (Tarixni saqlamaslik)
- Chat tarixini umuman saqlama.
- Ai har bir so‘rovni xuddi birinchi marta ko‘rayotgandek qabul qilsin.
- Tizimli ko‘rsatmalarni (System Instruction) har bir xabarga qayta qo‘shma, uni faqat API chaqirig‘ining bazaviy konfiguratsiyasida qoldir.
- Zaruriy kontekst bo‘lsa, uni faqat o‘sha so‘rovning o‘zida aniq berib o‘t.

### B. Keshlash (Response Caching)
- AI’ga so‘rov yuborishdan oldin natijani tekshiradigan keshlash qatlamini yarat.
- Foydalanuvchi so‘rovini kalit sifatida ishlatib, oldin olingan javoblar bazasida izla.
- Agar topilsa, API’ga murojaat qilmasdan keshdan qaytar.
- Tovar, narx, qoldiq kabi statikroq bo‘lgan ma’lumotlar uchun TTL vaqtini belgilab ber.

### C. Promptlarni ixchamlashtirish (Prompt Compression)
- System promptni qayta ko‘rib chiq. Instruksiyalarni aniq, qisqa va tezkor formatga o‘tkaz.
- Keraksiz meta-ma’lumotlarni so‘rovdan olib tashla.

### D. Function Calling optimallashtirig‘i
- Har bir so‘rovda barcha mavjud funksiyalarni emas, balki kontekstdan kelib chiqib kerak bo‘lishi mumkin bo‘lgan funksiyalar to‘plamini dinamik tanlab yuborish funksiyasini qo‘sh.

## 3-BOSQICH: MONITORING VA TEKSHIRUV
Optimallashtirish tugagandan so‘ng quyidagilarni amalga oshir:
1. Token sarfini hisoblaydigan o‘rta qatlam (middleware) yarat.
2. Har bir so‘rov uchun: input tokens, output tokens va keshdan urilgan qiymatlarni logga chiqar.

Natijada kodni shunday qayta yozki, token sarfi minimal bo‘lishi va real-vaqt rejimidagi audio aloqa hech qanday kechikishsiz ishlashi shart."