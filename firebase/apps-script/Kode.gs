// Bot WhatsApp grup marketing untuk Simulasi CND x Capital (Google Apps Script).
// Dibuat otomatis oleh buat.js. Jangan diubah langsung.

/* ===== Pengaturan ===== */
// Token Fonnte dan kunci webhook disimpan di Setelan Project › Properti Skrip (FONNTE_TOKEN, WA_WEBHOOK_KEY), bukan di sini.
const PROYEK = 'simulasi-cnd';
const DOKUMEN = 'projects/' + PROYEK + '/databases/(default)/documents';
const API = 'https://firestore.googleapis.com/v1/' + DOKUMEN;
const HARI = 24 * 3600 * 1000;
const PROSES = ['Diproses', 'Siap', 'Cek']; // status TIF yang belum selesai
const properti = k => (PropertiesService.getScriptProperties().getProperty(k) || '').trim();

/* ===== Webhook ===== */
function doPost(e) {
  const kunci = properti('WA_WEBHOOK_KEY');
  if (!kunci || ((e && e.parameter) || {}).k !== kunci) { catatRiwayat('kunci webhook salah'); return jawab('ditolak'); }
  let kode;
  try { kode = prosesPesan(bacaBody(e)); } catch (x) { kode = 'galat'; console.error('Webhook gagal: ' + x.message); }
  if (kode !== 'chat-biasa' && kode !== 'bukan-grup') { console.log('Pesan #SIMULASI: ' + kode); catatRiwayat(kode); }
  return jawab('ok');
}
// 15 kejadian terakhir (tanpa data nasabah), ditampilkan oleh cekPemasangan. Log doPost tidak selalu muncul di halaman Eksekusi.
function catatRiwayat(s) {
  try {
    const L = JSON.parse(properti('RIWAYAT') || '[]'); L.push(Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM HH.mm.ss') + ' · ' + s);
    PropertiesService.getScriptProperties().setProperty('RIWAYAT', JSON.stringify(L.slice(-15)));
  } catch (x) { console.error('Riwayat tidak tersimpan.'); }
}
const jawab = s => HtmlService.createHtmlOutput(s); // ContentService membalas dengan pengalihan (302), yang bisa dianggap gagal oleh pengirim webhook
function bacaBody(e) {
  try { return JSON.parse(e.postData.contents) || {}; } catch (x) { return e.parameter || {}; } // JSON, atau form biasa
}

function prosesPesan(body) {
  const grup = String(body.sender || ''), sekarang = Date.now();
  if (String(body.isgroup) !== 'true' || !/^[\d-]+@g\.us$/.test(grup)) return 'bukan-grup';
  const teks = String(body.message || '');
  if (!adalahSimulasi(teks)) return 'chat-biasa';
  const pengirim = satuBaris(body.pushname || body.name, 60);

  const cfg = ambil(['config/wa'])[0].data || {};
  if (!(cfg.grup || []).some(g => g.id === grup)) {
    // Dicatat agar admin bisa mengizinkannya dari aplikasi tanpa menyalin id grup
    simpan([tulis('config/waBaru', { id: grup, oleh: pengirim, t: sekarang })]);
    return 'grup-belum-diizinkan';
  }
  if (cfg.aktif !== true) return 'bot-mati';

  const msgid = String(body.msgid || '').replace(/[^\w-]/g, '').slice(0, 100);
  if (!msgid) return 'tanpa-id';
  const catat = () => tulis('waPesan/' + msgid, { t: sekarang, hapus: new Date(sekarang + 30 * HARI) }, { exists: false });

  const hasil = bacaPesan(teks);
  let r;
  try {
    if (!hasil.ok) {
      if (ambil(['waPesan/' + msgid])[0].data) return 'sudah-diproses';
      simpan([catat()]);
      r = { kode: 'format-salah', teks: hasil.kosong ? balasan.kosong() : balasan.salah(hasil.salah) };
    } else r = denganKunci(() => simpanTif(hasil.data, nomorPengirim(body), { grup, msgid, pengirim, sekarang, catat }));
  } catch (x) {
    console.error('Gagal menyimpan pengajuan: ' + x.message);
    r = { kode: 'gagal-simpan', teks: balasan.gagal() };
  }
  if (r.teks) kirimFonnte(grup, r.teks);
  return r.kode;
}

// Satu pengajuan diproses pada satu waktu. Bila data berubah di tengah jalan (mis. diajukan juga dari aplikasi), dibaca ulang.
function denganKunci(f) {
  const kunci = LockService.getScriptLock(); kunci.waitLock(25000);
  try {
    for (let i = 0; ; i++) try { return f(); } catch (x) { if (!x.bentrok || i >= 2) throw x; }
  } finally { kunci.releaseLock(); }
}

function simpanTif(d, no, p) {
  const [pesan, status, idx] = ambil(['waPesan/' + p.msgid, 'config/tifStatus', 'tifNip/' + d.nip]);
  if (pesan.data) return { kode: 'sudah-diproses' };
  const st = status.data || {};
  if (st.mode === 'maintenance') { simpan([p.catat()]); return { kode: 'tif-tutup', teks: balasan.tutup({ pesan: satuBaris(st.pesan, 200), estimasi: satuBaris(st.estimasi, 60) }) }; }
  const lama = idx.data && idx.data.tifId ? ambil(['tif/' + idx.data.tifId])[0].data : null;
  if (lama && PROSES.includes(lama.status)) { simpan([p.catat()]); return { kode: 'masih-diproses', teks: balasan.ganda(d) }; }
  const cocok = no ? cariStaff(no) : [];
  const staff = cocok.length === 1 ? cocok[0] : null;
  const by = staff ? staff.uid : '', byNama = staff ? staff.nama : p.pengirim || 'WhatsApp', id = idBaru(), t = p.sekarang;
  simpan([
    p.catat(),
    tulis('tif/' + id, { t, by, byNama, nama: d.nama, nip: d.nip, nik: d.nik, status: 'Diproses', seen: false, catatan: '', files: {}, wa: { no, nama: p.pengirim, grup: p.grup, msgid: p.msgid } }, { exists: false }),
    tulis('tifNip/' + d.nip, { by, byNama, t, tifId: id }, idx.versi ? { updateTime: idx.versi } : { exists: false }),
    tulis('logs/' + idBaru(), { t, uid: 'bot-wa', who: 'Bot WhatsApp', kind: 'TIF', what: 'Pengajuan TIF lewat WhatsApp', detail: d.nama + ' · NIP ' + d.nip + ' · dari ' + byNama + (staff ? '' : ' (nomor belum terdaftar)') }, { exists: false }),
  ]);
  return { kode: 'diterima', teks: balasan.diterima(d) };
}

/* ===== Firestore (REST, memakai izin akun pemilik skrip) ===== */
const idBaru = () => Utilities.getUuid().replace(/-/g, '').slice(0, 20);
function panggil(aksi, isi) {
  const res = UrlFetchApp.fetch(API + aksi, { method: 'post', contentType: 'application/json', payload: JSON.stringify(isi), muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROYEK } });
  const http = res.getResponseCode();
  if (http === 200) return JSON.parse(res.getContentText());
  let g = {}; try { g = [].concat(JSON.parse(res.getContentText()))[0].error || {}; } catch (x) {}
  const x = new Error('Firestore ' + http + ' ' + (g.status || '')); x.rinci = g.message || '';
  x.bentrok = ['ABORTED', 'ALREADY_EXISTS', 'FAILED_PRECONDITION'].includes(g.status);
  throw x;
}
const keNilai = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) }
  : v instanceof Date ? { timestampValue: v.toISOString() } : { mapValue: { fields: keFields(v) } };
const keFields = o => Object.keys(o).reduce((h, k) => { h[k] = keNilai(o[k]); return h; }, {});
const dariNilai = v => 'mapValue' in v ? dariFields(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dariNilai)
  : 'integerValue' in v ? Number(v.integerValue) : 'nullValue' in v ? null : v[Object.keys(v)[0]];
const dariFields = f => Object.keys(f || {}).reduce((h, k) => { h[k] = dariNilai(f[k]); return h; }, {});
const tulis = (path, data, syarat) => Object.assign({ update: { name: DOKUMEN + '/' + path, fields: keFields(data) } }, syarat ? { currentDocument: syarat } : {});
const simpan = writes => panggil(':commit', { writes }); // semua tersimpan, atau tidak sama sekali
function ambil(paths) {
  const hasil = {};
  panggil(':batchGet', { documents: paths.map(p => DOKUMEN + '/' + p) }).forEach(r => { if (r.found) hasil[r.found.name] = { data: dariFields(r.found.fields), versi: r.found.updateTime }; });
  return paths.map(p => hasil[DOKUMEN + '/' + p] || { data: null, versi: null });
}
function cariStaff(no) {
  return panggil(':runQuery', { structuredQuery: { from: [{ collectionId: 'users' }], where: { fieldFilter: { field: { fieldPath: 'wa' }, op: 'EQUAL', value: { stringValue: no } } } } })
    .filter(r => r.document).map(r => Object.assign({ uid: r.document.name.split('/').pop() }, dariFields(r.document.fields)))
    .filter(u => u.aktif === true).map(u => ({ uid: u.uid, nama: u.nama || '' }));
}

/* ===== Fonnte ===== */
function panggilFonnte(aksi, isi) {
  const res = UrlFetchApp.fetch('https://api.fonnte.com/' + aksi, { method: 'post', headers: { Authorization: properti('FONNTE_TOKEN') }, payload: isi, muteHttpExceptions: true });
  let j = {}; try { j = JSON.parse(res.getContentText()); } catch (x) {}
  return Object.assign({ http: res.getResponseCode() }, j);
}
function kirimFonnte(target, message) {
  let hasil;
  try { const j = panggilFonnte('send', { target, message }); hasil = j.status === true ? 'diterima Fonnte' : 'DITOLAK Fonnte: ' + (j.reason || 'HTTP ' + j.http); } catch (x) { hasil = 'GAGAL, Fonnte tidak bisa dihubungi'; }
  if (hasil !== 'diterima Fonnte') console.error('Balasan WhatsApp ' + hasil);
  catatRiwayat('balasan ' + hasil);
  return hasil;
}

/* ===== Jalankan sekali dari editor untuk memberi izin dan memeriksa pemasangan. Tidak mengubah data nasabah. ===== */
function cekPemasangan() {
  console.log(properti('FONNTE_TOKEN') ? '✓ FONNTE_TOKEN terisi' : '✗ FONNTE_TOKEN belum diisi di Properti Skrip');
  console.log(/^[A-Za-z0-9]{32,}$/.test(properti('WA_WEBHOOK_KEY')) ? '✓ WA_WEBHOOK_KEY terisi' : '✗ WA_WEBHOOK_KEY harus minimal 32 huruf/angka tanpa spasi. Jalankan buatKunci untuk mengisinya.');
  try {
    const cfg = ambil(['config/wa'])[0].data;
    console.log('✓ Firestore ' + PROYEK + ' bisa dibaca');
    console.log(cfg ? 'Bot ' + (cfg.aktif ? 'menyala' : 'mati') + ', grup diizinkan: ' + (cfg.grup || []).length : 'Bot belum diatur di aplikasi (Admin › Bot WhatsApp)');
  } catch (x) { console.log('✗ ' + x.message + '\n' + (x.rinci || '')); }
  try {
    const j = panggilFonnte('device', {});
    console.log(j.status !== true ? '✗ Token ditolak Fonnte: ' + (j.reason || 'HTTP ' + j.http) : (j.device_status === 'connect' ? '✓' : '✗') + ' Device Fonnte: ' + j.device_status + ', paket ' + j.package + ', sisa kuota ' + j.quota);
  } catch (x) { console.log('✗ Fonnte tidak bisa dihubungi'); }
  const L = JSON.parse(properti('RIWAYAT') || '[]');
  console.log(L.length ? 'Kejadian terakhir:\n' + L.join('\n') : 'Belum ada pesan #SIMULASI yang tercatat.');
}
// Jalankan SEKALI setiap nomor bot masuk ke grup baru; sekaligus mengirim pesan tes. Tanpa ini Fonnte menolak balasan dengan alasan "invalid group id".
// Jangan dijalankan berulang-ulang: menurut Fonnte, pemakaian berlebihan bisa membuat nomor diblokir WhatsApp.
function perbaruiGrup() {
  const j = panggilFonnte('fetch-group', {});
  if (j.status !== true) return console.log('✗ Daftar grup gagal diperbarui: ' + (j.reason || j.detail || 'HTTP ' + j.http));
  console.log('✓ Daftar grup Fonnte diperbarui');
  const dikenal = JSON.stringify(panggilFonnte('get-whatsapp-group', {}));
  ((ambil(['config/wa'])[0].data || {}).grup || []).forEach(g => console.log((dikenal.includes(g.id) ? '✓ Dikenal Fonnte: ' : '✗ Belum dikenal Fonnte: ') + g.nama));
  Utilities.sleep(5000);
  tesBalasan(); // kalau masih ditolak, tunggu sebentar lalu jalankan tesBalasan saja
}
// Mengirim satu pesan tes ke setiap grup yang diizinkan, untuk memastikan bot bisa membalas.
function tesBalasan() {
  const grup = (ambil(['config/wa'])[0].data || {}).grup || [];
  if (!grup.length) return console.log('Belum ada grup yang diizinkan di aplikasi.');
  grup.forEach(g => console.log(g.nama + ': ' + kirimFonnte(g.id, 'Tes balasan bot Simulasi CND. Abaikan pesan ini.')));
}
// Mengisi WA_WEBHOOK_KEY dengan kunci acak bila belum ada. Lihat isinya di Properti Skrip.
function buatKunci() {
  if (properti('WA_WEBHOOK_KEY')) return console.log('WA_WEBHOOK_KEY sudah ada, tidak diubah.');
  PropertiesService.getScriptProperties().setProperty('WA_WEBHOOK_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  console.log('✓ WA_WEBHOOK_KEY dibuat. Lihat di Setelan Project › Properti Skrip.');
}

/* ===== Pembacaan pesan dan teks balasan ===== */
// Membaca pesan #SIMULASI dan menyusun teks balasan. Tanpa akses jaringan atau database.

const FORMAT = '#SIMULASI\nNama : \nNIP/Nopen : \nNIK : ';
const LABEL = [
  ['nik', /^n\.?i\.?k\.?$/i],
  ['nip', /^(n\.?i\.?p\.?|nopen|no\.? ?pen(siun)?|no\.? ?taspen|nip ?\/ ?(nopen|no\.? ?pen(siun)?|no\.? ?taspen))$/i],
  ['nama', /^nama( nasabah| lengkap)?$/i],
];

// Buang karakter tak terlihat dan tanda tebal/miring WhatsApp
const bersih = s => String(s == null ? '' : s).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/[*_~`]/g, '');
const satuBaris = (s, n) => bersih(s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

const adalahSimulasi = teks => /^\s*#simulasi(?![\p{L}\p{N}_])/iu.test(bersih(teks));

function bacaPesan(teks) {
  const isi = bersih(teks).replace(/^\s*#simulasi/i, '');
  const nilai = {}, ganda = new Set();
  for (const baris of isi.split(/\r?\n/)) {
    const m = baris.match(/^\s*([^:=]{2,30}?)\s*[:=]\s*(.*?)\s*$/);
    const label = m && LABEL.find(([, re]) => re.test(m[1]));
    if (!label) continue;
    if (label[0] in nilai) ganda.add(label[0]);
    nilai[label[0]] = m[2];
  }
  const nama = satuBaris(nilai.nama, 80).toUpperCase();
  const angka = v => String(v || '').replace(/[\s.\-]/g, '');
  const nip = angka(nilai.nip), nik = angka(nilai.nik);
  if (!nama && !nip && !nik) return { ok: false, kosong: true, salah: [] };

  const salah = [];
  const cek = (nama_, v, re, aturan) => {
    if (!v) salah.push(`${nama_} belum diisi`);
    else if (/\D/.test(v)) salah.push(`${nama_} hanya boleh berisi angka`);
    else if (!re.test(v)) salah.push(`${nama_} harus ${aturan} (terbaca ${v.length})`);
  };
  if (ganda.size) salah.push('Satu pesan hanya untuk satu nasabah');
  if (!nama) salah.push('Nama belum diisi');
  else if (nama.length < 3) salah.push('Nama terlalu pendek');
  cek('NIP/Nopen', nip, /^\d{8,20}$/, '8 sampai 20 angka');
  cek('NIK', nik, /^\d{16}$/, '16 angka');
  if (nip && nip === nik) salah.push('NIP/Nopen dan NIK tidak boleh sama');
  return salah.length ? { ok: false, salah } : { ok: true, data: { nama, nip, nik } };
}

// Fonnte: "member" bisa berisi kode @lid dan nomor aslinya justru di "memberlid" (atau sebaliknya).
function nomorPengirim(body) {
  for (const v of [body.member, body.memberlid]) {
    const m = String(v == null ? '' : v).match(/^(62\d{8,12})(@(s\.whatsapp\.net|c\.us))?$/);
    if (m) return m[1];
  }
  return '';
}

const samar = s => '•'.repeat(Math.max(0, s.length - 4)) + s.slice(-4);
const balasan = {
  diterima: d => `Pengajuan diterima ya Kak 🙏\n\nNama : ${d.nama}\nNIP/Nopen : ${samar(d.nip)}\nNIK : ${samar(d.nik)}\nStatus : Masuk antrean cek TIF\n\nMohon ditunggu, hasilnya akan dikabari admin.`,
  salah: L => `Mohon maaf Kak, data belum bisa diproses 🙏\n${L.map(x => '• ' + x).join('\n')}\n\nSilakan kirim ulang dengan format ini ya:\n\n${FORMAT}`,
  kosong: () => `Silakan isi data nasabah dengan format ini ya Kak 🙏\n\n${FORMAT}`,
  ganda: d => `Pengajuan a.n. ${d.nama} belum dimasukkan lagi ya Kak 🙏\nNIP/Nopen ${samar(d.nip)} masih dalam proses cek TIF.`,
  tutup: s => `Mohon maaf Kak, Pengajuan TIF sedang ditutup sementara 🙏\n${s.pesan ? s.pesan + '\n' : ''}Estimasi selesai: ${s.estimasi || 'akan diumumkan'}\n\nData tadi belum tersimpan. Silakan kirim ulang setelah layanan dibuka.`,
  gagal: () => 'Mohon maaf Kak, pengajuan BELUM tersimpan karena gangguan sistem 🙏\nSilakan kirim ulang beberapa saat lagi, atau ajukan lewat aplikasi.',
};

