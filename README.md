# Simulasi CND — Aplikasi Android

Kalkulator kredit pensiun (Product 5 · Fronting) dengan rumus yang sama seperti calc.capbnk.net.
Data tersimpan di server Firebase dan tersinkron ke semua perangkat.

## Cara membuat APK

### Pilihan A — Android Studio (paling mudah)
1. Install Android Studio (versi terbaru).
2. File › Open › pilih folder `SimulasiCND`. Tunggu proses Gradle Sync selesai (butuh internet).
3. Menu **Build › Build App Bundle(s) / APK(s) › Build APK(s)**.
4. APK untuk mencoba ada di `app/build/outputs/apk/debug/app-debug.apk`. Kirim ke HP dan install
   (izinkan "Install dari sumber tidak dikenal").

### Pilihan B — GitHub (tanpa install apa pun)
1. Upload folder ini ke repository GitHub baru.
2. Buka tab **Actions** › workflow **Build APK** berjalan otomatis.
3. Setelah selesai, unduh artifact **SimulasiCND-apk**.

### Untuk rilis ke Play Store
Buat keystore sendiri (Build › Generate Signed Bundle / APK) lalu unggah file `.aab`.
Ikon Play Store 512×512: `playstore-icon-512.png`.

## Server (Firebase)
Data tersimpan di Firebase proyek `simulasi-cnd` (Firestore, lokasi Jakarta) dan tersinkron ke semua HP.

1. **Aturan keamanan wajib dipasang**: buka Firebase Console › Firestore Database › tab **Rules**,
   ganti seluruh isinya dengan isi file [`firebase/firestore.rules`](firebase/firestore.rules), lalu **Publish**.
2. Pertama kali aplikasi dibuka, layar login menampilkan **"Buat akun admin pertama"**.
   Akun itu menjadi admin utama; staff lain ditambahkan dari menu Admin › Kelola Pengguna.
3. Login memakai username; di Firebase Authentication akun tercatat sebagai
   `username@simulasi-cnd.firebaseapp.com`.
4. Menonaktifkan pengguna di menu Kelola Pengguna langsung memblokir aksesnya ke data.
   Untuk menghapus akun sepenuhnya atau reset password yang lupa, gunakan Firebase Console › Authentication.

Bot WhatsApp grup (opsional): versi gratis di [`firebase/apps-script`](firebase/apps-script/README.md), versi Blaze di [`firebase/functions`](firebase/functions/README.md).

Firebase SDK diunduh otomatis saat build di GitHub Actions. Build lewat Android Studio tetap jalan:
aplikasi akan mengambil SDK dari internet saat pertama dibuka.

## Catatan penting
- Staff hanya melihat simulasinya sendiri; admin melihat semua simulasi, pengguna, dan log.
- Simulasi yang dibuat saat sinyal hilang tersimpan sementara di HP dan terkirim otomatis saat online.
- Parameter produk (rate 10%, biaya 5/5/5/6% atau 5%, usia maks 65, lunas 75, plafon maks 600 jt,
  blokir 2 bln) bisa diubah admin di menu Parameter Produk.
- Kode aplikasi web ada di `app/src/main/assets/www/index.html`.
