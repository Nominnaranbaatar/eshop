# Vercel дээр байршуулах

Төслийн Vercel-ийн тохиргоо [vercel.json](../vercel.json) файлд байна: функцүүд Сингапурт (`sin1`) ажиллана, мөн cron тохируулагдсан.

## 1. Төсөл үүсгэх

1. https://vercel.com руу GitHub акаунтаараа нэвтэрнэ.
2. **Add New → Project** дарж `Nominnaranbaatar/eshop`-ийг **Import** хийнэ.
3. Framework нь Next.js гэж автоматаар танигдана. Build-ийн тохиргоог өөрчлөх шаардлагагүй.
4. **Deploy** дарахаасаа өмнө **Environment Variables** хэсгийг доорх жагсаалтын дагуу бөглөнө.

## 2. Орчны хувьсагчид

Утгуудыг өөрийн `.env.local`-аас хуулна. Vercel нь `.env` файлыг шууд paste хийх боломжтой. **Түлхүүрийг хэнд ч, чат руу ч илгээхгүй.**

| Хувьсагч | Тайлбар |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Vercel-ийн өгсөн хаяг, жишээ нь `https://eshop-xxxx.vercel.app`. Эхний deploy-оос хойш хаяг тодорхой болохоор нь оруулаад **Redeploy** хийнэ. |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Neon. Жинхэнэ худалдааны өмнө production-д зориулсан тусдаа Neon branch ашиглана. |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | Neon Auth |
| `CRON_SECRET` | 16-аас дээш тэмдэгттэй санамсаргүй мөр. Vercel cron-ийг дуудахдаа үүнийг автоматаар илгээнэ. |
| `VERIFY_MN_MODE` | Одоохондоо `mock` |
| `APP_ENV` | **Нээлтээс өмнө `preview`.** Ингэснээр туршилтын (mock) төлбөр ажиллаж, Google сайтыг индекслэхгүй. Жинхэнэ худалдаа эхлэхэд устгана. |
| `NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY`, `FINGERPRINT_SECRET_API_KEY`, `NEXT_PUBLIC_FINGERPRINT_REGION` | Fingerprint |
| `OPENAI_API_KEY` | AI стилист (заавал биш) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_ALERT_EMAIL` | Имэйл. Production дээр заавал хэрэгтэй. |
| `NEXT_PUBLIC_IMAGEKIT_*`, `IMAGEKIT_PRIVATE_KEY` | Админаас зураг байршуулахад |
| `EBARIMT_ENABLED` | `false` |

> `APP_ENV=preview`-гүй, `VERIFY_MN_MODE=mock` байгаа үед production сайт **зориуд асахгүй**. Энэ нь жинхэнэ сайт дээр хуурамч төлбөрөөр бараа «худалдагдахаас» хамгаалдаг.

## 3. Бусад үйлчилгээн дээр хаягаа зөвшөөрөх

- **Neon Auth:** зөвшөөрөгдсөн домэйнүүдэд Vercel-ийн хаягийг нэмнэ. Ингэхгүй бол нэвтрэх үйлдэл ажиллахгүй.
- **Fingerprint:** Allowed origins жагсаалтад Vercel-ийн хаягийг нэмнэ.
- **Verify.MN** (live горимд шилжихэд): callback URL нь `https://<хаяг>/api/verify/qpay/callback`.

## 4. Hobby (үнэгүй) ба Pro багц

- **Hobby** нь зөвхөн хувийн, арилжааны бус төсөлд зориулагдсан. Мөн cron-ийг **өдөрт нэг удаа** л ажиллуулна. Тиймээс `vercel.json` cron-ийг Улаанбаатарын цагаар өдөр бүр 03:00-д ажиллахаар тохируулсан. Туршилт, үзүүлэнд энэ хангалттай: төлбөрийг QPay-ийн callback болон төлбөрийн хуудас өөрөө шалгадаг, cron нь зөвхөн нөөц хамгаалалт.
- **Pro** (сард ~$20): жинхэнэ худалдаа эхлүүлэхэд Pro руу шилжих шаардлагатай. Шилжсэний дараа `vercel.json`-д `"schedule": "*/5 * * * *"` болгож 5 минут тутамд ажиллуулна.

## 5. Branch ба PR

- `main`-д merge хийх бүрт production сайт шинэчлэгдэнэ.
- PR бүрт тусдаа **Preview** холбоос үүсгэнэ. Тэнд mock төлбөр ажиллаж, Google индекслэхгүй.

## 6. Админ эрх

Сайт дээр бүртгүүлсний дараа дараах командыг ажиллуулна. Энэ нь сайтын ашиглаж буй өгөгдлийн сан руу хандана.

```
npm run admin:grant -- <имэйл> --env-file=<тэр өгөгдлийн сангийн env файл>
```
