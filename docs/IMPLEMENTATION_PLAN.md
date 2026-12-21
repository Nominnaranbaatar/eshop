# Maison — Implementation Plan (Verify.MN хувилбар)

Батлагдсан: 2026-12-18. Эх сурвалж: "eshop — БҮРЭН PROMPT" + ярилцлагын 6 багц.

## Батлагдсан шийдвэрүүд (товч)

- UI зөвхөн монгол (`src/lib/i18n/mn.ts`), гарчгийн фонт **Literata**, body Geist / Geist Mono.
- Төлбөр: Verify.MN QPay, **1% төлөвлөгөө**, hold **30 минут**, хожуу төлбөр → атомаар дахин нөөц авах эсвэл `paid_needs_refund`.
- eBarimt v1-д (feature flag), `paid` болмогц мөрөөр олгоно, хүргэлт тусдаа мөр; иргэн / consumerNo / байгууллагын регистр.
- Үнэ НӨАТ багтсан. Хямдралын код v1-д үгүй.
- Хүргэлт: УБ стандарт 7,000₮, УБ шуурхай 15,000₮, орон нутаг 20,000₮; ≥300,000₮ стандарт үнэгүй.
- Буцаалт: зөвхөн админ, гар шилжүүлэг + бүртгэл, дансны дугаар DB-д хадгалахгүй, хэсэгчилсэн буцаалт бий, CSV export.
- Mock AI хэсгүүд репо шиг. `SHOW_SAMPLE_CONTENT` flag. Placeholder зураг.
- Vercel Pro (`sin1`), Neon `aws-ap-southeast-1`, cron 5 минут тутам, `*.vercel.app` domain.

## ASSUMPTIONS

| # | Таамаглал |
|---|---|
| A1 | Хуулийн этгээд ХХК |
| A2 | Verify.MN-д юу ч хийгдээгүй; IP allowlist асаахгүй |
| A3 | Орлого компанийн дансанд |
| A4 | 1% төлөвлөгөө |
| A5 | Үлдэгдлийг гараар цэнэглэнэ (≥10,000₮) |
| A6 | НӨАТ төлөгч |
| A7 | Vercel Pro |
| A8 | Domain байхгүй, `*.vercel.app` |
| A9 | Төсөв $40–70/сар, OpenAI $20 хатуу хязгаар |
| A10 | Deadline байхгүй |
| A11 | ≤1,000 зочин, ≤100 захиалга/өдөр |
| A12 | Цагийн бүс Asia/Ulaanbaatar |
| A13 | Утас +976, 8 орон |
| A14 | Админ = `neon_auth.user.role = 'admin'` |
| A15 | Legal хуудас account устгах товчтой нийцнэ |

## Бүх үед мөрдөх дүрэм

- Үе бүрийн өмнө холбогдох албан ёсны docs-ыг шалгана.
- Secret ашигладаг модуль бүр `server-only`. Нууц утгыг хэрэглэгч `.env.local`-д өөрөө оруулна.
- Мөнгө `integer` ₮, нийлбэр `bigint`.
- Server action / route handler бүр `requireUser()`/`requireAdmin()` + zod + эзэмшил шалгана.
- Тохиргоо `src/lib/config.ts`, бичвэр `src/lib/i18n/mn.ts`.

## Үе шатууд

| Үе | Агуулга | Шалгуур |
|---|---|---|
| 0 | Scaffold, shadcn, theme, env, Vitest/Playwright суурь | build, lint, tsc цэвэр |
| 1 | Schema, migration, seed (тогтмол PRNG) | seed 2 удаа → ижил checksum |
| 2 | Neon Auth, proxy.ts, requireUser/Admin, safeNext | эрхгүй хэрэглэгч admin, бусдын захиалга руу орж чадахгүй |
| 3 | Catalog ('use cache'), FTS simple + pg_trgm, бараа, нүүр | filter URL-ээр сэргэнэ |
| 4 | Сагс (cookie, нэгтгэх SQL), wishlist, compare | зочны сагс нэвтрэхэд нэгтгэгдэнэ |
| 5 | Checkout, Verify.MN client (+mock), pay хуудас, status, callback, markPaid, cron | 8 заавал тест ногоон |
| 6 | Admin, state machine, refund, eBarimt, CSV | буруу шилжилт татгалзагдана |
| 7 | Review, account | зөвхөн delivered-д review |
| 8 | Stylist, Fingerprint, ai_usage, mock AI дэлгэцүүд | 10 зэрэг хүсэлт → яг 3 амжилттай |
| 9 | Email, legal, SEO, loading/empty/404, mobile | утас, desktop дээр шалгасан |
| 10 | CI, 100₮ бодит туршилтын runbook, production checklist | бүгд |

### Үе 5 — гол логик

- `createOrder`: сагсыг DB-ээс дахин үнэлэх → `cartHash` → `pg_advisory_xact_lock(user)` → ижил hash-тай идэвхтэй pending байвал буцаах; бусад pending-ийг цуцалж нөөц сулах → `UPDATE … stock = stock - qty WHERE stock >= qty` → order, items, event, `payments(creating, 'order-<id>-1')`.
- Transaction-ий гадна `createInvoice` (≤3 оролдлого, ижил key + body). Бүтэлгүй → `create_failed`, нөөц сэргээх, `cancelled`.
- Callback: raw path+query → HMAC (timing-safe, 2 нууц, ±5 мин) → invoiceId тулгах → `getInvoice` → `markPaid` → 200; email/eBarimt `after()`-д.
- `markPaid`: order `FOR UPDATE`; дүн зөрвөл `amount_mismatch`; pending → paid; cancelled → дахин нөөц авах эсвэл `paid_needs_refund`; paid → no-op.
- Cron: open шалгах, hold дууссаныг цуцлах, expiresAt өнгөрсөнд эцсийн GET → expired, гацсан `creating`, email/eBarimt retry.

### Хэрэглэгчийн зэрэг хийх ажил

1. Verify.MN бүртгэл, брэнд баталгаажуулалт, QPay, данс, 1% төлөвлөгөө, үлдэгдэл.
2. eBarimt борлуулагч (einvoice.ebarimt.mn).
3. Нягтлан бодогчоор НӨАТ, баримтын шаардлага батлуулах.
