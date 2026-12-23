'use strict';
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

module.exports = { adalahSimulasi, bacaPesan, nomorPengirim, satuBaris, samar, balasan };
