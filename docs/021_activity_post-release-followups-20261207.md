# Aktivitas — Tindak Lanjut Pasca-Rilis CBT (Catatan A & Next Move B)

Tanggal: 2026-12-07
Cakupan: label environment `version.json`, metrik `/health`, diagnostik anomali opsi CBT, kebersihan repo.

## Perubahan

1. **`version.json` environment produksi** (`apps/frontend/Dockerfile`, `docker-compose.yml`, `docker-compose.staging.yml`, `scripts/generate-version.js`)
   - Tambah build arg/ENV `VITE_APP_ENV` (prod default `production`, staging default `staging`).
   - `generate-version.js` kini memprioritaskan `VITE_APP_ENV`, lalu `NODE_ENV`, lalu `VITE_APP_MODE`.
   - Akar masalah: build frontend berjalan di builder Docker yang tidak mewarisi `export NODE_ENV=production` dari host `deploy.sh`.

2. **Metrik `/health`** (`apps/backend/src/utils/memory-health.ts`, `apps/backend/src/app.ts`)
   - `checks.memory` no longer memakai `heapUsed/heapTotal` (rasio yang rutin ~98% sesaat sebelum GC sehingga memicu warning palsu).
   - Kini memakai RSS terhadap limit cgroup (`memory.max` v2 / `memory.limit_in_bytes` v1); tanpa cgroup memakai ambang absolut 1.5 GB.
   - Respons `/health` menambah objek `memory: { usedMb, limitMb, percent }` untuk diagnosis.
   - Test baru: `apps/backend/src/__tests__/memory-health.test.ts`.

3. **Diagnostik anomali opsi `"ini"`** (`docs/diagnostics/cbt-option-anomaly.sql`)
   - Query read-only: deteksi teks mencurigakan, struktur opsi < 2, dampak ke paket/sesi/attempt, dan deteksi `"ini"` di snapshot attempt.
   - Template backup + koreksi + catatan re-grading. **Eksekusi data tetap manual oleh ops** (tidak ada perubahan DB otomatis).

4. **Kebersihan repo** (`.gitignore`)
   - Tambah `.agents/`, `__pycache__/`, `*.pyc`.

## Verifikasi

- `bunx biome ci .` — bersih.
- `tsc` backend & frontend — 0 error.
- Test scoped: `memory-health`, `cbt-portal`, `cbt-proctor-grading`, `drizzle-journal` (dijalankan sebelum merge).
- Staging: `/version.json` menampilkan `environment: "staging"`, `/api/health` `memory: "ok"`.
- Produksi (setelah promosi): `/version.json` menampilkan `environment: "production"`.

## Catatan

- `docs/diagnostics/cbt-option-anomaly.sql` bersifat diagnostik; koreksi data produksi wajib backup + re-grading lewat service.
- `VITE_APP_MODE` tetap `development` di staging agar gating UI dev tetap tampil; label environment memakai `VITE_APP_ENV` yang terpisah.
