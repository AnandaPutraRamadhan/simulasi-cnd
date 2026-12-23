# Bot WhatsApp: #SIMULASI menjadi Pengajuan TIF

Fonnte meneruskan pesan grup ke Cloud Function `waWebhook`. Bot hanya memproses pesan `#SIMULASI`
dari grup yang diizinkan admin, lalu menyimpannya ke koleksi `tif` dan membalas di grup.
Pesan lain dan pesan pribadi diabaikan. Kredensial Capital tidak pernah ada di sini.

## Memasang (sekali)
Perlu Node.js 22 dan paket **Blaze** di proyek Firebase `simulasi-cnd`. Pasang juga peringatan anggaran.

```
npm install -g firebase-tools
firebase login
cd firebase
npm install --prefix functions
firebase functions:secrets:set FONNTE_TOKEN --project simulasi-cnd
firebase functions:secrets:set WA_WEBHOOK_KEY --project simulasi-cnd
firebase deploy --only functions --project simulasi-cnd
```

- `FONNTE_TOKEN`: token device di Fonnte.
- `WA_WEBHOOK_KEY`: teks acak minimal 32 huruf/angka buatan sendiri, tanpa spasi atau simbol.
- Jangan menyimpan keduanya di repo atau mengirimnya lewat chat.

Lalu:
1. Publish `firebase/firestore.rules` di Firebase Console.
2. Di Fonnte › Device › Edit, isi webhook dengan alamat `waWebhook` dari hasil deploy, ditambah `?k=` dan isi `WA_WEBHOOK_KEY`. Nyalakan autoread.
3. Kirim `#SIMULASI` di grup. Bot masih diam.
4. Di aplikasi (v1.4.9 ke atas), Admin › Bot WhatsApp: izinkan grupnya, lalu nyalakan bot.
5. Isi nomor WhatsApp staff di Admin › Kelola Pengguna.

Mematikan bot: Admin › Bot WhatsApp. Pengajuan lewat aplikasi tetap berjalan.

Koleksi `waPesan` hanya mencegah pesan diproses dua kali. Agar terhapus otomatis setelah 30 hari,
buat kebijakan TTL Firestore untuk koleksi `waPesan`, kolom `hapus`.

## Tes
`npm test` untuk pembacaan pesan, `npm run test:emulator` untuk alur penuh (perlu Java dan firebase-tools).
