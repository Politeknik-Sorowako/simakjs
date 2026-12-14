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

### Prasyarat (dipasang di user-space, tanpa sudo)

SDK Android **tidak** memerlukan root:

```bash
# cmdline-tools modern (jangan pakai /opt/android-sdk/tools milik paket android-sdk lama)
mkdir -p ~/android-sdk/cmdline-tools
# unduh "Command line tools only" -> unzip -> rename folder menjadi "latest"
# https://developer.android.com/studio#command-line-tools-only

# JDK 21 (AGP tidak mendukung Java 27)
# unduh Temurin 21 -> ekstrak ke ~/.local/java/jdk-21.0.13.1+2

# komponen SDK
export ANDROID_HOME=$HOME/android-sdk
export PATH=$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH
yes | sdkmanager --sdk_root=$ANDROID_HOME --licenses
sdkmanager --sdk_root=$ANDROID_HOME \
  "platform-tools" "platforms;android-37.0" "build-tools;37.0.0"
```

Di CachyOS/Arch, `lib.properties` cukup diisi manual (lihat bawah). Fish shell otomatis
memuat `~/.config/fish/conf.d/android-sdk.fish` (ANDROID_HOME, JAVA_HOME 21, PATH).

### Build Android

```bash
cd apps/cbt-kiosk
bun install                 # @capacitor/core, cli, android, typescript
bunx cap sync android
printf 'sdk.dir=%s\n' "$HOME/android-sdk" > android/local.properties
cd android
JAVA_HOME=$HOME/.local/java/jdk-21.0.13.1+2 ./gradlew assembleDebug
# hasil: android/app/build/outputs/apk/debug/app-debug.apk
```

Terakhir diverifikasi: **BUILD SUCCESSFUL**, APK ± 4,6 MB, `compileSdk 37`
(platform `android-37.0`), `minSdk 26`, `targetSdk 37`.

### Menjalankan di perangkat

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n id.ac.politekniksorowako.cbtkiosk/.MainActivity
```

Waydroid juga bisa dipakai (`waydroid session start`, lalu `adb connect`), tetapi
membutuhkan jaringan container yang aktif dan akses root untuk `waydroid shell`.

Untuk iOS: `bunx cap add ios` + build di macOS/Xcode (tidak dapat dibangun di Linux).
```bash
cd apps/cbt-kiosk
bun add @capacitor/ios
bunx cap add ios
bunx cap sync
```

> `android/local.properties`, `.gradle/`, dan `build/` sudah di-ignore oleh
> `android/.gitignore`. Jangan commit `local.properties`.

Konfigurasi server:

```bash
# default: https://simak.politekniksorowako.ac.id
CBT_KIOSK_SERVER_URL=https://staging-simak.politekniksorowako.ac.id bunx cap sync
```

`appId`: `id.ac.politekniksorowako.cbtkiosk`

## Android

- `FLAG_SECURE` → screenshot & screen recording diblokir.
- `FLAG_KEEP_SCREEN_ON` → layar tidak mati saat ujian.
- `android.permission.CAMERA` dideklarasikan agar WebView (`getUserMedia` + file chooser) dapat meminta izin kamera; `uses-feature` kamera dibuat `required="false"` supaya tablet tanpa kamera tetap bisa memasang app.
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
