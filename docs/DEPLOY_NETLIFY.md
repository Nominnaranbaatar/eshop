# Netlify дээр байршуулах

Netlify нь Next.js-ийг (Cache Components-ийг оруулаад) өөрийн OpenNext adapter-аар автоматаар ажиллуулна. Тохиргоо нь [netlify.toml](../netlify.toml) файлд байна.

## 1. Сайт үүсгэх

1. https://app.netlify.com дээр GitHub акаунтаараа нэвтэрнэ.
2. **Add new project → Import an existing project → GitHub** гэж ороод `Nominnaranbaatar/eshop`-ийг сонгоно.
3. Branch-аар `main`-ийг сонгоно. Build-ийн тохиргоо `netlify.toml`-оос автоматаар уншигдана: `npm run build` ажиллаж, `.next` хавтсыг нийтэлнэ.
4. **Deploy** дарахаасаа өмнө доорх орчны хувьсагчуудыг оруулна.

## 2. Орчны хувьсагчид (Site configuration → Environment variables)

Утгуудыг өөрийн `.env.local`-аас хуулна. **Түлхүүрийг хэнд ч, чат руу ч илгээхгүй.** Scope-ыг **All scopes** болгоно, учир нь `NEXT_PUBLIC_*` хувьсагчид build хийх үед хэрэгтэй.

| Хувьсагч | Тайлбар |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Netlify-ийн өгсөн хаяг, жишээ нь `https://maison-mn.netlify.app` (https заавал). Домэйн холбосны дараа шинэ домэйнээр солино. |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Neon. Жинхэнэ худалдааны өмнө production-д зориулсан тусдаа Neon branch ашиглана. |
| `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` | Neon Auth |
| `CRON_SECRET` | 16+ тэмдэгттэй санамсаргүй мөр. 5 минут тутамд ажилладаг төлбөр шалгах функцид хэрэгтэй. |
| `VERIFY_MN_MODE` | Одоохондоо `mock`. Verify.MN-ийн live түлхүүр авсны дараа `live` болгоно. |
| `APP_ENV` | **Нээлтээс өмнө `preview`.** Ингэснээр туршилтын (mock) төлбөр ажиллаж, Google сайтыг индекслэхгүй. Жинхэнэ худалдаа эхлэхэд энэ хувьсагчийг устгана. |
| `NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY`, `FINGERPRINT_SECRET_API_KEY`, `NEXT_PUBLIC_FINGERPRINT_REGION` | Fingerprint (AI стилист) |
| `OPENAI_API_KEY` | AI стилист (заавал биш) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_ALERT_EMAIL` | Имэйл. Production дээр заавал хэрэгтэй. |
| `NEXT_PUBLIC_IMAGEKIT_*`, `IMAGEKIT_PRIVATE_KEY` | Админаас зураг байршуулахад |
| `EBARIMT_ENABLED` | Merchant зөвшөөрөл авахаас өмнө `false` |

> **Анхааруулга:** `APP_ENV=preview`-гүй, `VERIFY_MN_MODE=mock` байгаа үед production сайт **зориуд асахгүй**. Энэ нь жинхэнэ сайт дээр хуурамч төлбөрөөр бараа «худалдагдахаас» хамгаалдаг.

## 3. Бусад үйлчилгээн дээр хаягаа зөвшөөрөх

- **Neon Auth:** Neon console → Auth → зөвшөөрөгдсөн домэйнүүдэд Netlify-ийн хаягийг нэмнэ. Ингэхгүй бол нэвтрэх үйлдэл ажиллахгүй.
- **Fingerprint:** dashboard → Security → Allowed origins хэсэгт Netlify-ийн хаягийг нэмнэ.
- **Verify.MN (live горимд шилжихэд):** callback URL нь `https://<таны хаяг>/api/verify/qpay/callback`.

## 4. Функцийн бүс (хурданд нөлөөлнө)

Өгөгдлийн сан Сингапурт байрладаг. Netlify-ийн функцүүд АНУ-д ажиллавал хуудас бүр удаашрах тул **Site configuration → Build & deploy → Functions region** хэсгээс **Asia Pacific (Singapore) — ap-southeast-1**-ийг сонгоно. Энэ тохиргоо таны төлөвлөгөөнд байгаа эсэхийг тэндээс харна. Байхгүй бол сайт ажиллана, зөвхөн бага зэрэг удаан байна.

## 5. Төлбөр шалгах cron

[netlify/functions/reconcile.mts](../netlify/functions/reconcile.mts) нь 5 минут тутамд `/api/cron/reconcile`-ийг дуудаж дараах ажлуудыг хийнэ:
- төлөгдсөн мөртлөө баталгаажаагүй төлбөрийг шалгах;
- И-баримт гаргах;
- илгээгдээгүй имэйлийг дахин илгээх.

Netlify-ийн хуваарьт функц 30 секундийн хязгаартай тул 25 секундэд багтаан ажиллана. Үлдсэн ажлыг дараагийн удаа үргэлжлүүлнэ. Энэ функц зөвхөн production deploy дээр ажилладаг. Ажиллаж байгааг **Logs → Functions → reconcile** хэсгээс харна.

## 6. Branch ба PR

- `main`-д merge хийх бүрт production сайт автоматаар шинэчлэгдэнэ.
- PR бүрт Netlify тусдаа **Deploy Preview** холбоос үүсгэнэ. Тэнд mock төлбөр ажиллаж, Google индекслэхгүй.

## 7. Шалгах зүйлс

- Нүүр, бараа, сагс, checkout (mock QPay) зөв ажиллаж байгаа эсэх.
- `/robots.txt` нээхэд `Disallow: /` байх ёстой (`APP_ENV=preview` үед).
- Админ хэсэг: Netlify дээр нэвтэрсний дараа `npm run admin:grant -- <имэйл> --env-file=<production env>` командаар эрх олгоно.
