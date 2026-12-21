# Maison

Монгол хэлтэй онлайн дэлгүүр: Next.js 16 (App Router, Cache Components), Neon Postgres + Neon Auth, Verify.MN QPay ба И-баримт, Resend и-мэйл, OpenAI стилист (Fingerprint-ээр хамгаалсан), Vercel (`sin1`).

Төлөвлөгөө ба шийдвэрүүд: [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md).
Нээлт: [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md), [docs/RUNBOOK_100MNT.md](docs/RUNBOOK_100MNT.md).

## Эхлүүлэх

```bash
npm ci
cp .env.example .env.local      # утгуудыг өөрөө бөглөнө; репод commit хийхгүй
npm run db:migrate
npm run db:seed                 # хоосон dev DB-д жишээ каталог, захиалга
npm run dev                     # http://localhost:3000
```

Түлхүүргүй үед dev орчинд: Verify.MN `mock`, и-мэйл зөвхөн лог руу, стилист туршилтын горимоор ажиллана. Production эдгээрийг зөвшөөрдөггүй.

## Командууд

| Команд | Юу хийдэг |
|---|---|
| `npm run check` | lint + typecheck + unit тест |
| `npm run test:integration` | DB-тэй тест (төлбөр, буцаалт, и-мэйл, AI кредит). Production-д ажиллахаас татгалзана. |
| `npm run e2e` | Playwright (desktop + mobile). Эхлээд `npm run build`. |
| `npm run preflight` | Production бэлэн эсэхийг шалгана (env, компанийн мэдээлэл, DB). `--env-file=.env.production.local` |
| `npm run db:migrate` / `db:generate` | Migration ажиллуулах / үүсгэх |
| `npm run db:cleanup-test` | Тестийн өгөгдлийг цэвэрлэх |

## Бүтэц

- `src/app` — хуудас, route handler (`api/verify/qpay/callback`, `api/cron/reconcile`, `api/chat`)
- `src/server` — зөвхөн серверийн логик: `orders/payments.ts` (захиалга, нэхэмжлэх, markPaid, cron), `ebarimt.ts`, `email/`, `ai/`
- `src/lib` — цэвэр функц (тестлэгддэг): тохиргоо `config.ts`, текст `i18n/mn.ts`, хуулийн текст `legal/content.ts`
- `tests/integration`, `tests/e2e`, `scripts/`

## CI

`.github/workflows/ci.yml`: lint, typecheck, unit — үргэлж. Build, integration, e2e — `CI_DATABASE_URL`, `CI_DATABASE_URL_UNPOOLED`, `CI_NEON_AUTH_BASE_URL`, `CI_NEON_AUTH_COOKIE_SECRET` repository secret-үүд (тусдаа Neon CI branch) байвал.
