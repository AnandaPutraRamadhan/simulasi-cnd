# Simulasi CND — Aplikasi Android

Kalkulator kredit pensiun (Product 5 · Fronting) dengan rumus yang sama seperti calc.capbnk.net.
Aplikasi berjalan offline; data tersimpan di perangkat.

## Cara membuat APK

### Pilihan A — Android Studio (paling mudah)
1. Install Android Studio (versi terbaru).
2. File › Open › pilih folder `SimulasiCND`. Tunggu proses Gradle Sync selesai (butuh internet).
3. Menu **Build › Build App Bundle(s) / APK(s) › Build APK(s)**.
4. APK ada di `app/build/outputs/apk/debug/app-debug.apk`. Kirim ke HP dan install
   (izinkan "Install dari sumber tidak dikenal").

### Pilihan B — GitHub (tanpa install apa pun)
1. Upload folder ini ke repository GitHub baru.
2. Buka tab **Actions** › workflow **Build APK** berjalan otomatis.
3. Setelah selesai, unduh artifact **SimulasiCND-debug-apk**.

### Untuk rilis ke Play Store
Buat keystore sendiri (Build › Generate Signed Bundle / APK) lalu unggah file `.aab`.
Ikon Play Store 512×512: `playstore-icon-512.png`.

## Akun awal
| Peran | Username | Password |
|---|---|---|
| Admin | `admin` | `admin123` |
| Staff Mitra | `ananda.p` | `cnd123` |

**Segera ganti password** lewat menu Profil setelah login pertama.

## Catatan penting
- Data (simulasi, pengguna, parameter, log) disimpan **di masing-masing HP** (localStorage),
  belum tersinkron antar perangkat. Untuk dipakai banyak staff dengan data bersama
  diperlukan server/API — login di versi ini hanya pengaman sederhana, bukan keamanan server.
- Parameter produk (rate 10%, biaya 5/5/5/6% atau 5%, usia maks 65, lunas 75, plafon maks 600 jt,
  blokir 2 bln) bisa diubah admin di menu Parameter Produk.
- Kode aplikasi web ada di `app/src/main/assets/www/index.html`.
