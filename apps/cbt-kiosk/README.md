# SIMAK CBT Kiosk (`apps/cbt-kiosk`)

Shell **Capacitor** yang membungkus portal peserta `/cbt` untuk Android & iOS
(smartphone & tablet). Web `/cbt` tetap didukung penuh; aplikasi ini adalah
peningkatan integritas untuk perangkat **BYOD**.

## Prinsip

1. **Server tetap sumber kebenaran** — `kioskMode`, `captureDetected`, dan versi
   aplikasi hanyalah sinyal pengawasan. Auto-lock, heartbeat, dan device binding
   tetap dijalankan backend.
2. **BYOD tidak bisa dikunci absolut** — Android memakai *screen pinning*
   (bukan device owner), iOS memakai AAC (butuh entitlement) atau Guided Access.
3. **Selalu ada fallback** — aplikasi tidak pernah menjadi syarat mengikuti ujian.

## Struktur

```
apps/cbt-kiosk/
├── capacitor.config.ts          # appId, server.url /cbt?kiosk=1
├── android/.../CbtKioskPlugin.kt # screen pinning, FLAG_SECURE, capture, inject
├── android/.../MainActivity.kt
├── ios/App/App/CbtKioskPlugin.swift # AAC/Guided Access, capture, inject
└── README.md
```

Sinyal ke web:

| Sinyal | Mekanisme |
| :--- | :--- |
| Identitas kiosk | `window.__CBT_KIOSK__ = { appVersion, kioskMode, kioskType, platform }` (di-inject plugin tiap 3 detik bila belum ada) |
| Tangkapan layar | `window.dispatchEvent(new CustomEvent('cbt:screen-capture'))` + listener Capacitor `capture` |

Web membaca sinyal ini di `apps/frontend/src/utils/cbt-kiosk.ts` dan mengirimnya
sebagai bagian `clientInfo` (`app`, `appVersion`, `kioskMode`, `kioskType`,
`captureDetected`). Backend memetakan ke `device_info.kiosk`.

## Setup

```bash
cd apps/cbt-kiosk
bun add @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
bunx cap add android
bunx cap add ios
bunx cap sync
```

> Dependensi Capacitor belum ditambahkan ke lockfile agar CI web tetap ringan.
> Tambahkan saat fase implementasi native dimulai, lalu commit `bun.lock`.

Konfigurasi server:

```bash
# default: https://simak.politekniksorowako.ac.id
CBT_KIOSK_SERVER_URL=https://staging.politekniksorowako.ac.id bunx cap sync
```

`appId`: `id.ac.politekniksorowako.cbtkiosk`

## Android

- `FLAG_SECURE` → screenshot & screen recording diblokir.
- `FLAG_KEEP_SCREEN_ON` → layar tidak mati saat ujian.
- `startLockTask()` tanpa device owner = **screen pinning**; peserta masih bisa
  keluar lewat gesture. Server mencatatnya sebagai pelanggaran.
- `ScreenCaptureCallback` (API 34+) sebagai cadangan bila `FLAG_SECURE` dilepas.
- Perangkat pinjaman kampus dapat memakai *device owner* + MDM untuk kiosk sejati.

## iOS

- **AAC** (`AEAssessmentSession`) dipakai bila entitlement
  `com.apple.developer.automatic-assessment-configuration` disetujui Apple.
- Tanpa entitlement: **Guided Access** manual (atau MDM single-app).
- Screenshot tidak bisa diblokir; plugin mengirim `SCREEN_CAPTURE` untuk review.
- `UIScreen.isCaptured` mendeteksi screen recording/mirroring.

## Distribusi

| Platform | BYOD | Perangkat pinjaman |
| :--- | :--- | :--- |
| Android | Play Store / APK | MDM + device owner |
| iOS | App Store unlisted / TestFlight | MDM (ABM) |

## Config server (`GET /cbt/portal/mobile-config`)

```json
{
  "kiosk": {
    "enabled": true,
    "minAppVersion": "0.0.0",
    "forceUpdate": false,
    "allowedTypes": ["aac", "guided_access", "screen_pinning", "device_owner", "browser"]
  },
  "webAccess": true,
  "serverTime": "2026-12-14T00:00:00.000Z"
}
```

Diatur admin lewat parameter global:

| Parameter | Default | Fungsi |
| :--- | :--- | :--- |
| `CBT_KIOSK_ENABLED` | `true` | Izinkan aplikasi kiosk mengikuti ujian |
| `CBT_KIOSK_MIN_APP_VERSION` | `0.0.0` | Versi minimum (semver) |
| `CBT_KIOSK_FORCE_UPDATE` | `false` | Blokir ujian sampai aplikasi diperbarui (kill switch) |

Jika `forceUpdate` diaktifkan lalu rollout bermasalah, cukup matikan parameter
tersebut — peserta kembali dapat memakai web tanpa rilis aplikasi baru.

## Checklist spike (Fase 0)

- [ ] Login cookie/SSO/2FA/PIN di WebView remote.
- [ ] Plugin `CbtKiosk` dapat dipanggil dari halaman remote.
- [ ] `getUserMedia` snapshot webcam di WKWebView (fallback tanpa webcam).
- [ ] Kamera native → `POST /cbt/upload`.
- [ ] Android: pinning, `FLAG_SECURE`, deteksi keluar.
- [ ] iOS: status Guided Access/AAC, deteksi capture.
- [ ] Keputusan final: remote URL vs bundled asset.

## Batasan yang Disepakati

- Screenshot iOS tidak dapat dicegah (hanya dideteksi).
- Keluar aplikasi pada BYOD tidak dapat dicegah sepenuhnya.
- `SCREEN_CAPTURE` dan `KIOSK_EXIT_ATTEMPT` **tidak** menambah hitungan lock;
  keduanya bahan review pengawas.
