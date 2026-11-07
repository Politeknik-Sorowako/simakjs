# SIMAK Vokasi — AI Agent Coding Standards

All AI agents operating on this codebase MUST follow these guidelines. Violations will cause CI/CD failures, merge conflicts, or deployment breakage.

---

## 1. Project Overview & CI/CD

- **Stack**: Bun monorepo (`apps/backend`: Elysia + Drizzle ORM + Postgres, `apps/frontend`: SolidJS + Vite + Tailwind), Biome v2.5.2.
- **CI/CD & Deployment Workflow**: Primary deployment MUST go through GitHub Actions workflows. NEVER push directly to `development` (staging) or `main` (production) branches. **Staging-first rule**: ALL feature/hotfix changes MUST be submitted via a Pull Request (PR) targeting `development` first. Merging to `development` triggers the staging deploy (`deploy-staging.yml`). After staging is verified, promote to production ONLY via a separate PR `development -> main`; merging it triggers the production deploy (`deploy-production.yml`). Never open a feature/hotfix PR directly targeting `main` — `main` accepts only the `development -> main` promotion PR.
- **NEVER delete `development` or `main` branches**: NEVER merge PRs with `--delete-branch` when the head branch is `development` or `main` (e.g. deploy-style PRs `development -> main`). These branches are the permanent source of truth for staging/production and MUST always exist on the remote. Only delete short-lived feature/hotfix branches. To merge a PR whose head is a protected branch, use `gh pr merge <N> --merge` WITHOUT `--delete-branch`.
- **Pre-commit & Verification Checks**: Run linting and strict type checks before committing:
  ```bash
  # 1. Linting (seluruh monorepo)
  bun run lint

  # 2. Strict Type Check
  cd apps/backend && bunx tsc --noEmit -p tsconfig.ci.json
  cd apps/frontend && bunx tsc --noEmit
  ```
- **Testing Standards & Execution Optimization**:
  - **Verification Ladder (L1 → L2 → L3)**: Gunakan tangga verifikasi agar tidak boros waktu:
    - **L1 (setiap edit, < 5 dtk)**: `bunx biome check <file-yang-diubah>`.
    - **L2 (per milestone)**: test scoped modul yang diubah + `bunx tsc --noEmit` bila menyentuh tipe.
    - **L3 (hanya bila menyentuh kode bersama `grade-calc`/service/schema/middleware ATAU tepat sebelum merge PR)**: `cd apps/backend && bun run test` (full suite). Dilarang mengulang L3 berkali-kali "untuk memastikan".
    - `bunx vite build`/`tsc` hanya per milestone & sebelum push final; selebihnya andalkan CI (Lint/Type Check/Build ±1 menit).
  - **Dilarang Menjalankan Blanket `bun test` di Root**: `bun test` di root memicu 70+ file integration test yang membutuhkan PostgreSQL aktif; jika DB tidak terhubung, setiap test mengalami timeout koneksi ~4 detik (menghabiskan waktu 20+ menit).
  - **Targeted / Scoped Testing**: Hanya jalankan test untuk modul yang diubah, misalnya: `bun test apps/backend/src/tests/pelanggaran-delete.test.ts` atau `bun test -t "Pelanggaran"`.
  - **Backend Integration Test**: Untuk menguji seluruh skenario backend dengan DB lokal, pastikan PostgreSQL test container aktif (`localhost:5433`), lalu jalankan `cd apps/backend && bun run test` (otomatis menjalankan `pre-test.ts` & migrasi test schema).
  - **Perubahan Khusus Frontend**: Tidak perlu mengeksekusi backend integration test suite; cukup validasi via `bun run lint`, `tsc --noEmit` frontend, dan CI GitHub Actions.
  - **File Test Berat & Flaky**: Untuk file dengan seeding berat (mis. `bimbingan-pelanggaran`, `dosen-pengajar-scoping`) jalankan `bun test --timeout 15000 <file>`. Kegagalan `beforeEach hook timed out` atau duplikat `dosen_nip_unique` umumnya **environmental** (hook terinterupsi), bukan regresi kode.
  - **Runbook Reset DB Test Tercemar**: Jika data sisa menyebabkan duplikat/unique violation, truncate seluruh tabel test lalu jalankan pre-test:
    ```bash
    SQL=$(docker exec simak_db psql -U simak_user -d simak_vokasi_test -tAc "SELECT 'TRUNCATE TABLE ' || string_agg(quote_ident(tablename), ', ') || ' RESTART IDENTITY CASCADE;' FROM pg_tables WHERE schemaname='public';")
    docker exec simak_db psql -U simak_user -d simak_vokasi_test -c "$SQL"
    cd apps/backend && bun run src/scripts/pre-test.ts
    ```
- **Merge & Review Efficiency**:
  - **Scoped Testing saat Review / CR**: Saat bertindak sebagai Senior Code Reviewer / QA Lead pada proses review PR:
    - **DILARANG menjalankan blanket `bun test` di root** yang memicu seluruh integration test suite.
    - Jalankan `bun test` **HANYA pada file/modul terkait yang direview** (misal: `bun test apps/backend/src/__tests__/<modul-terkait>.test.ts`).
    - Bila PR hanya berisi perubahan frontend atau modul tanpa integration test spesifik, cukup validasi via `bun run lint`, build frontend, dan andalkan CI GitHub Actions.
  - **Plan Kerja Tidak Di-commit**: Simpan rencana kerja di `.opencode/plans/<slug>.md` (tidak di-commit ke feature branch) agar tidak memicu konflik antar-PR (mis. dua PR yang sama-sama menulis `implementation_plan.md`).
  - **Auto-merge**: Setelah push & CI mulai, gunakan `gh pr merge <N> --auto --merge` alih-alih polling manual `mergeStateStatus`. Tetap target `development`; jangan hapus protected branch.
  - **Verifikasi Sasaran Review**: Sebelum menjalankan reviewer/agent, pastikan `gh pr view <N> --json number,title,headRefName,state` cocok dengan PR yang dimaksud dan cantumkan nomor + judul PR secara eksplisit di prompt.

---

## 2. TypeScript & Type System

- **Strict Mode**: Mandatory across both backend and frontend (`"strict": true`).
- **No `any` Type**: `noExplicitAny` is set to `"error"` in biome.json. NEVER use `any` type in new code. Use `unknown`, `SafeAny` (`Record<string, unknown>`), or proper type annotations instead.
- **Framework Type Exceptions**: The only allowed `any` usages are:
  - `Promise<any>` return types on Elysia controller methods (backend only)
  - `AuthContext<any>` generic parameters (backend only)
  - These must have `// biome-ignore lint/suspicious/noExplicitAny: Elysia framework requirement` comments
- **Type Reuse**: Import and reuse exported controller/service types for state signals and component props instead of redefining inline object types.
- **Error Handling**: Use explicit error typing: `catch (e: unknown)` with `e instanceof Error ? e.message : 'Unknown error'`. Never use `catch (e: any)`.

---

## 3. Backend Development

- **Controllers**: Always use static methods destructuring `AuthContext`, check `getCurrentUser()` for auth/roles first, and wrap logic in try/catch returning `{ error }` with appropriate status code.
- **Services & DB (Drizzle ORM First)**: Drizzle ORM (`db` dari `apps/backend/src/utils/db.ts`) WAJIB menjadi **jalur utama untuk seluruh transaksi data** (query, insert, update, delete, relasi, dan transaksi atomik `db.transaction`). Dilarang keras menggunakan raw query/driver SQL langsung kecuali untuk operasi DB khusus yang tidak didukung Drizzle (harus dengan mitigasi SQL injection eksplisit via `sql` tagged template). Selalu gunakan static methods pada Service, gunakan klausul `where` eksplisit (dilarang fetch tabel tanpa batas/unbounded), serta lempar standard `Error` instances untuk kegagalan business logic.
- **Data & File Operations**: Process bulk imports/CSV row-by-row with individual error handling (do not wrap entire imports in a single DB transaction). Use character-by-character CSV parsing to respect quoted newlines. Use native Node APIs (`node:fs/promises`) instead of shell commands.
- **Massive Batching & Timeout Mitigation (504 Fix)**: Chunk large-scale bulk imports (e.g. legacy grade import, mass student updates) into small batches (e.g., chunks of 50 students per request) with frontend progress bar feedback to prevent HTTP 504 Gateway Timeouts from reverse proxies (Nginx).
- **Academic & Disciplinary Standards (BPA 2025)**: Perhitungan Nilai Sikap KHS wajib berpedoman pada Buku Pedoman Akademik (BPA) 2025 Pasal 20 (ter-filter per semester/periode via `periode_id`), dan alur persetujuan tindak lanjut kedisiplinan/SP wajib berpedoman pada BPA 2025 Pasal 32 (berjenjang hingga Wadir 3/Direktur dengan TTE).
- **Native Bun & Elysia First**: Prefer `Bun.password` for password hashing over external libraries (e.g. `bcrypt`). Use Elysia `t.*` schema validators for all input validation instead of external validators (e.g. zod, joi). Minimize external npm dependencies when Bun/Elysia provide built-in equivalents.
- **Email Sending (Google Workspace API & Resend Fallback)**: NEVER hardcode the sender `from` or invoke email providers directly in controllers/services. Always send transactional emails via `MailService.send()` (`apps/backend/src/services/mail.service.ts`), which prioritizes Google Workspace Gmail API v1 (Service Account DWD JWT RS256 via `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, and `GOOGLE_WORKSPACE_SENDER` default `simak@politekniksorowako.ac.id`) and falls back to Resend (`getEmailFrom()` from `apps/backend/src/utils/email.ts`, default `SIMAK <postman@politekniksorowako.ac.id>`) only when Google Workspace credentials are not configured.
- **Document Signing / TTE (QR Signed-Hash)**: Seluruh logika tanda tangan & verifikasi dokumen terpusat di `apps/backend/src/services/document-signature.service.ts` + `apps/backend/src/utils/document-signing.ts`. JANGAN hardcode secret HMAC atau domain verifikasi — selalu via env `SIGN_HMAC_KEYS` (JSON per-`kid`), `SIGN_ACTIVE_KID`, dan `VERIFY_BASE_URL` (set eksplisit di staging/prod). Endpoint verifikasi publik `GET /document-signatures/verify/:uuid` WAJIB tetap tanpa-auth dan terdaftar di `PUBLIC_NO_SESSION_PATHS` di `app.ts`. Field volatil (mis. `requestedByUserId`) TIDAK boleh masuk payload yang di-hash agar QR tercetak stabil; penandatanganan bersifat idempoten per `(tenant, docType, refId)`. Migrasi signature harus idempotent seperti migrasi lainnya.

---

## 4. Frontend Development (SolidJS)

- **UI & Design System Reference (`DESIGN.md`)**: ALWAYS refer to `@DESIGN.md` as the design system authority before writing or styling any UI component. Adhere strictly to Apple-inspired aesthetics: SF Pro / Inter typography ladder (17px body text, negative letter-spacing on display headlines, weight 300/400/600/700 without 500), Action Blue (`#0066cc`) primary interactive color with `#0071e3` focus and `#2997ff` on dark, ink neutrals (`#1d1d1f`), parchment canvas (`#f5f5f7`), pearl surfaces (`#fafafc`), signature pill/capsule buttons (`rounded-full` / `rounded.pill`), frosted-glass headers/sub-navs (`backdrop-blur`), soft hairline dividers (`#e0e0e0`), and scale micro-interactions (`active:scale-95`).
- **Component Structure**: Export standard function declarations as `default` wrapped inside `<MainLayout>`.
- **Reactivity & State**: Use SolidJS primitives (`createSignal`, `createResource`) instead of React hooks.
- **List Rendering & Types**: When using `<For>` components over dynamic API data, use named interfaces or `SafeAny` to prevent strict flow component type errors.
- **Props Reactivity Integrity**: NEVER destructure props in SolidJS components. Always receive `props` as a single parameter and access values via `props.name`. Destructuring breaks the signal-tracking chain and causes reactivity to silently fail. Use `props.name` or `const { name } = props` only inside the component body when destructuring is necessary (destructured values are snapshot, not reactive).
- **Eden Date Handling**:
  - **`date()` columns** (calendar-date only, e.g. `tanggal`, `tanggalLahir`, `tanggalBimbingan`): MUST use Drizzle `date('col', { mode: 'string' })` and Eden schema `t.String()` (or `t.Union([t.String(), t.Null()])`). Values are plain `'YYYY-MM-DD'` strings on the wire — no timezone conversion. Display them directly or format client-side; never round-trip through `new Date(...).toISOString()` (causes off-by-one day bugs in non-UTC timezones).
  - **`timestamp()` columns** (createdAt/updatedAt/...): MUST use `t.Date()`, not `t.String()` — otherwise Elysia rejects valid `Date` values at runtime (422). Eden/TS infers these as `Date`, but the JSON wire format is still an ISO string; sanitize on the frontend when needed.
  - **Never use** `new Date(x).toISOString().split('T')[0]` to produce a calendar date. Use local-timezone-safe formatting (`getFullYear()/getMonth()/getDate()`) for "today", or pass the date string through unchanged.

---

## 5. Database, Git & Security

- **Database**: Never alter existing migration files or execute `drizzle-kit push` in production. Generate and apply migrations via `bun run db:generate` and `bun run db:safe-migrate`. All migration SQL files MUST be idempotent to prevent deployment crashes (always use `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, and safe constraint checks). All migrations must be registered in `drizzle/meta/_journal.json` (tracked up to `0104_backfill_empty_bap_presensi` in production). **ALWAYS perform a full database backup (`pg_dump` / automated snapshot) before deploying to staging or production environments.**
- **Git & Deployment Operations**: Follow conventional commits (`type(scope): description`). ALWAYS create a Pull Request (PR) towards `development` (staging) FIRST for features/hotfixes; promote to `main` (production) ONLY via a follow-up PR `development -> main` after staging is verified. Direct pushes to `development` or `main` are strictly prohibited. Always clear sandbox tokens using `env -u GITHUB_TOKEN git ...` before any remote git operation.
- **Security**: Never commit `.env` or secrets. Enforce password hashing (bcrypt, cost 12), and use explicit CORS origin lists instead of wildcards.

---

## 6. AI Agent Communication & Inspection

1. Provide direct answers focused on the core issue without pleasantries.
2. Show patched diff code snippets instead of reprinting whole files. Keep explanations to 2–3 sentences.
3. Target file inspection tools specifically to required paths.
4. ALWAYS create a new Pull Request (PR) towards `development` (staging) when implementing features or hotfixes. After staging verification, promote to `main` (production) ONLY via a `development -> main` promotion PR. Never push directly to target deployment branches.
5. Ensure `bun run lint` and `bunx biome ci .` pass before committing, pushing, or opening a PR.

# Agent Roles & Workflow Policy

## Planner & Orchestrator (Antigravity Agent)

- Membaca konteks proyek dari `@CODEBASE_CONTEXT.md`.
- Membagi fitur menjadi subunit tugas kecil yang terisolasi.
- Mengeksekusi pengujian (testing, linting, build check) di lingkungan sandbox.
- Hanya mengirim log error ke OpenCode jika pengujian gagal (max 3x retry loop).

## Executor Engine (OpenCode CLI)

- Memproses kode berdasarkan tugas spesifik dari Antigravity.
- Menggunakan model `DeepSeek V4 Flash` untuk implementasi dasar.
- Hanya merujuk file yang relevan untuk menghemat context window.

## Senior Code Reviewer & QA Lead

- Menginspeksi file yang diubah pada PR untuk mendeteksi potensi bug, regresi logic, atau celah keamanan.
- **Uji Otomatis Scoped**: Menjalankan `bun test` HANYA pada modul terkait yang direview (misal `bun test apps/backend/src/__tests__/<modul-terkait>.test.ts`). Dilarang keras menjalankan blanket `bun test` di root.
- Memvalidasi kepatuhan linting (`bun run lint`) dan build.
- Jika ada kegagalan, merumuskan list perbaikan kritis dan mendelegasikan perbaikan ke executor/opencode.
