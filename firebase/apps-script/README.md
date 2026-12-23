# Bot WhatsApp versi Google Apps Script (Firebase paket gratis)

Kerjanya sama dengan `firebase/functions`, tetapi berjalan di Google Apps Script sehingga tidak perlu paket Blaze.
Pakai salah satu saja: Fonnte hanya mengirim ke satu alamat webhook.

Skrip menulis ke Firestore dengan izin akun Google pembuatnya dan tidak melewati Rules.
**Jangan bagikan project skrip ini ke siapa pun.** Buat dari akun pemilik Firebase `simulasi-cnd`.

## Memasang
Sebelumnya, aplikasi v1.4.9 sudah terpasang di HP admin dan `firebase/firestore.rules` sudah di-Publish.

1. Buka https://script.google.com, buat project baru, beri nama `Bot WA CND`.
2. Hapus isi `Code.gs`, lalu tempel seluruh isi `Kode.gs`.
3. Setelan Project: centang **Tampilkan file manifes "appsscript.json"**. Ganti isi `appsscript.json` di editor dengan file di folder ini.
4. Setelan Project › Properti Skrip: tambahkan `FONNTE_TOKEN` berisi token device dari Fonnte.
5. Di editor, jalankan `buatKunci`. Google akan meminta izin; setujui dengan akun pemilik.
6. Jalankan `cekPemasangan`. Semua baris harus bertanda ✓.
7. Deploy › Deployment baru › Aplikasi web. Jalankan sebagai **Saya**, akses **Siapa saja**. Salin alamat yang berakhiran `/exec`.
8. Di Fonnte › Device › Edit, isi webhook: `<alamat /exec>?k=<isi WA_WEBHOOK_KEY>`. Nyalakan autoread.
9. Kirim `#SIMULASI` di grup uji (bot masih diam). Di aplikasi, Admin › Bot WhatsApp: izinkan grupnya, lalu nyalakan bot.
10. Di editor, jalankan `perbaruiGrup` **sekali**. Fungsi ini sekaligus mengirim pesan tes yang harus muncul di grup. Kalau pesan tesnya ditolak, tunggu satu menit lalu jalankan `tesBalasan` saja. Ulangi `perbaruiGrup` hanya saat bot masuk ke grup baru.
11. Isi nomor WhatsApp staff di Admin › Kelola Pengguna.

Token dan alamat webhook lengkap jangan dikirim lewat chat atau disimpan di repo.

Bila `cekPemasangan` menampilkan galat 403 tentang API yang belum aktif di project lain: Setelan Project › Project Google Cloud ›
Ubah project, isi nomor project Firebase `simulasi-cnd`. Layar izin OAuth-nya harus berstatus *In production*,
karena izin pada status *Testing* berakhir setelah 7 hari.

## Bot tidak membalas
1. Jalankan `cekPemasangan`. Bagian *Kejadian terakhir* menunjukkan apakah pesan sampai dan apakah Fonnte menerima balasannya.
2. Jalankan `tesBalasan` untuk mengirim satu pesan tes ke grup yang diizinkan.
3. Alasan *invalid group id* berarti Fonnte belum mengenal grupnya: jalankan `perbaruiGrup` sekali. Jangan berulang-ulang, karena bisa membuat nomor diblokir.

## Memperbarui
Tempel `Kode.gs` yang baru, lalu Deploy › Kelola deployment › Edit › Versi baru, supaya alamatnya tetap sama.

## Mengubah kode
Ubah `sumber.gs` atau `../functions/lib/pesan.js`, lalu jalankan `node buat.js`. `Kode.gs` jangan diubah langsung.
