# Production checklist

Нээлтийн өмнө дээрээс доош нь шалгана. ✱ тэмдэгтэйг `npm run preflight` автоматаар шалгадаг.
Нууц утгыг чатад, кодод, тасалбарт бичихгүй — зөвхөн Vercel / Neon / үйлчилгээний самбарт.

## 1. Бизнес ба хууль

- [ ] ✱ `src/lib/config.ts` → `COMPANY`: хуулийн этгээдийн нэр (одоо «Бату Майнд ХХК» — таамаглал), регистр, хаяг, имэйл, утас.
- [ ] Буцаалтын нөхцөл батлагдсан: 14 хоног, хүргэлтийн зардал, 3 ажлын өдөрт шилжүүлэх (одоо таамаглал) → `RETURN_WINDOW_DAYS`, `src/lib/legal/content.ts`.
- [ ] Үйлчилгээний нөхцөл, Нууцлалын бодлого, Буцаалт хуулийн мэргэжилтнээр хянагдсан; `LEGAL_UPDATED_AT` шинэчилсэн.
- [ ] НӨАТ, И-баримтын шаардлагыг нягтлан бодогч баталсан (A6).
- [ ] Хүргэлтийн үнэ, хугацаа (`SHIPPING`, 300,000₮ босго) эцсийнх.

## 2. Verify.MN (QPay, И-баримт)

- [ ] Брэнд баталгаажсан, QPay идэвхтэй, 1% төлөвлөгөө (A4).
- [ ] Үлдэгдэл ≥ 10,000₮, цэнэглэх хариуцагч томилсон (A5).
- [ ] ✱ `VERIFY_MN_MODE=live`, `VERIFY_MN_API_KEY`, `VERIFY_MN_CALLBACK_SECRET` (Production орчинд л).
- [ ] `QPAY_PAYEE_DISPLAY_NAME` банкны апп-д харагдах нэртэй таарна.
- [ ] И-баримтын борлуулагчийн эрх батлагдсан бол `EBARIMT_ENABLED=true` (үгүй бол дараа асаана).

## 3. Neon (өгөгдлийн сан)

- [ ] Production branch `aws-ap-southeast-1`, Neon Auth идэвхтэй.
- [ ] ✱ Migration бүгд орсон (`npm run db:migrate` — unpooled URL-ээр).
- [ ] ✱ **Seed өгөгдөл байхгүй.** Production-д seed ажиллуулахгүй: `--allow-production` захиалга оруулахгүй ч жишээ бараа, placeholder зураг, жишээ сэтгэгдэл оруулдаг. Бараагаа `/admin/products`-аар оруулна.
- [ ] ✱ Админ хэрэглэгч: `neon_auth.user.role = 'admin'` (A14).
- [ ] Point-in-time restore (backup) хугацаа тохирсон.
- [ ] Preview/dev, CI-д тусдаа branch — production URL зөвхөн Vercel Production орчинд.

## 4. Vercel

- [ ] Pro төлөвлөгөө (A7), регион `sin1` (`vercel.json`).
- [ ] ✱ Production env бүгд бөглөгдсөн (`.env.example`-ийн жагсаалт). `NEXT_PUBLIC_APP_URL=https://<домэйн>`.
- [ ] ✱ `CRON_SECRET` ≥ 16 тэмдэгт; Vercel Pro руу шилжиж `vercel.json` cron-ийг `*/5 * * * *` болгосон (Hobby дээр өдөрт 1 удаа, docs/DEPLOY_VERCEL.md).
- [ ] ✱ `SHOW_SAMPLE_CONTENT` тохируулаагүй эсвэл `false`.
- [ ] Preview орчинд `VERIFY_MN_MODE=mock` (бодит мөнгө орохгүй).
- [ ] Deployment Protection: Preview нууц, Production нээлттэй.

## 5. И-мэйл (Resend)

- [ ] Илгээх домэйн баталгаажсан (SPF, DKIM); ✱ `EMAIL_FROM` нь тэр домэйнтой.
- [ ] ✱ `RESEND_API_KEY` (зөвхөн илгээх эрхтэй), ✱ `ADMIN_ALERT_EMAIL` хүн уншдаг хайрцаг.
- [ ] Туршилтын захиалгаар баталгаажуулах мэйл ирсэн (runbook алхам 3).

## 6. AI стилист

- [ ] ✱ `OPENAI_API_KEY`; OpenAI самбарт **сарын хатуу хязгаар $20** (A9).
- [ ] ✱ Fingerprint түлхүүрүүд, region; Allowed origins-д production домэйн.
- [ ] Production дээр «Туршилтын горим» гэсэн шошго **гарахгүй** байна.

## 7. Агуулга

- [ ] ✱ Placeholder зурагтай бараа үлдээгүй — ImageKit-ээр бодит зураг.
- [ ] ✱ Жишээ сэтгэгдэл production DB-д байхгүй.
- [ ] Барааны нэр, тайлбар, үнэ, үлдэгдэл шалгагдсан.

## 8. Аюулгүй байдал

- [ ] Бүх нууц зөвхөн Vercel/Neon-д; репод `.env*` commit хийгдээгүй (`git ls-files | grep .env` → зөвхөн `.env.example`).
- [ ] Туршилтын хэрэглэгчид (`@example.com`) production-д байхгүй.
- [ ] Админ бүртгэлүүд хүчтэй нууц үгтэй, шаардлагагүй админ эрх хасагдсан.
- [ ] HTTP header-үүд (nosniff, frame DENY, HSTS, referrer) — `next.config.ts`. **Дараагийн алхам:** nonce-д суурилсан CSP (Fingerprint CDN, QPay зураг).
- [ ] GitHub: `main` хамгаалалттай, CI ногоон байхыг шаардана; CI secrets нь тусдаа Neon branch.

## 9. Хяналт

- [ ] Vercel Logs-д `[alert]`, `[payments]`, `[ebarimt]`, `[email]` гэсэн мөрийг хайж сурсан.
- [ ] Админ самбарын «Анхаарах» хэсгийг өдөр бүр шалгах хүн томилсон.
- [ ] Verify.MN үлдэгдэл бага болох үед мэдэгдэл авах арга (Verify.MN самбар).

## 10. Нээлтийн өдөр

1. [ ] `npm run preflight -- --env-file=.env.production.local` → ✗ байхгүй.
2. [ ] Production deploy, нүүр, бараа, сагс, checkout нээгдэнэ (утас, desktop).
3. [ ] `docs/RUNBOOK_100MNT.md` бүрэн давсан, үр дүн бүртгэгдсэн.
4. [ ] `robots.txt` production дээр `Allow: /` ба `Sitemap:` мөртэй; Google Search Console-д sitemap илгээсэн.
5. [ ] Эхний 24 цаг: Logs, анхааруулга, Verify.MN үлдэгдлийг ойр ойрхон шалгана.
