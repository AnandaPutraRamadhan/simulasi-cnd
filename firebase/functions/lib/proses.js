'use strict';
const { adalahSimulasi, bacaPesan, nomorPengirim, satuBaris, balasan } = require('./pesan');

const HARI = 24 * 3600 * 1000;
const PROSES = ['Diproses', 'Siap', 'Cek']; // status TIF yang belum selesai

// Memproses satu pesan webhook. `kirim(grup, teks)` mengirim balasan. Mengembalikan kode hasil untuk log.
async function prosesPesan({ db, body, kirim, sekarang = Date.now(), log = console }) {
  const grup = String(body.sender || '');
  if (String(body.isgroup) !== 'true' || !/^[\d-]+@g\.us$/.test(grup)) return 'bukan-grup';
  const teks = String(body.message || '');
  if (!adalahSimulasi(teks)) return 'chat-biasa';
  const pengirim = satuBaris(body.pushname || body.name, 60);

  const cfg = (await db.doc('config/wa').get()).data() || {};
  if (!(cfg.grup || []).some(g => g.id === grup)) {
    // Dicatat agar admin bisa mengizinkannya dari aplikasi tanpa menyalin id grup
    await db.doc('config/waBaru').set({ id: grup, oleh: pengirim, t: sekarang });
    return 'grup-belum-diizinkan';
  }
  if (cfg.aktif !== true) return 'bot-mati';

  const msgid = String(body.msgid || '').replace(/[^\w-]/g, '').slice(0, 100);
  if (!msgid) return 'tanpa-id';
  const refPesan = db.doc('waPesan/' + msgid);
  const catat = { t: sekarang, hapus: new Date(sekarang + 30 * HARI) };

  const hasil = bacaPesan(teks);
  if (!hasil.ok) {
    const baru = await db.runTransaction(async tx => {
      if ((await tx.get(refPesan)).exists) return false;
      tx.set(refPesan, catat); return true;
    });
    if (!baru) return 'sudah-diproses';
    await kirim(grup, hasil.kosong ? balasan.kosong() : balasan.salah(hasil.salah));
    return 'format-salah';
  }

  const d = hasil.data, no = nomorPengirim(body);
  let r;
  try {
    let staff = null;
    if (no) {
      const cocok = (await db.collection('users').where('wa', '==', no).get()).docs.filter(x => x.data().aktif === true);
      if (cocok.length === 1) staff = { uid: cocok[0].id, nama: cocok[0].data().nama || '' };
    }
    const refTif = db.collection('tif').doc(), refNip = db.doc('tifNip/' + d.nip);
    r = await db.runTransaction(async tx => {
      const [pesan, status, idx] = await tx.getAll(refPesan, db.doc('config/tifStatus'), refNip);
      if (pesan.exists) return { kode: 'sudah-diproses' };
      const st = status.data() || {};
      const lama = idx.exists && idx.data().tifId ? await tx.get(db.doc('tif/' + idx.data().tifId)) : null;
      tx.set(refPesan, catat);
      if (st.mode === 'maintenance') return { kode: 'tif-tutup', teks: balasan.tutup({ pesan: satuBaris(st.pesan, 200), estimasi: satuBaris(st.estimasi, 60) }) };
      if (lama && lama.exists && PROSES.includes(lama.data().status)) return { kode: 'masih-diproses', teks: balasan.ganda(d) };
      const by = staff ? staff.uid : '', byNama = staff ? staff.nama : pengirim || 'WhatsApp';
      tx.set(refTif, { t: sekarang, by, byNama, nama: d.nama, nip: d.nip, nik: d.nik, status: 'Diproses', seen: false, catatan: '', files: {}, wa: { no, nama: pengirim, grup, msgid } });
      tx.set(refNip, { by, byNama, t: sekarang, tifId: refTif.id });
      tx.set(db.collection('logs').doc(), { t: sekarang, uid: 'bot-wa', who: 'Bot WhatsApp', kind: 'TIF', what: 'Pengajuan TIF lewat WhatsApp', detail: d.nama + ' · NIP ' + d.nip + ' · dari ' + byNama + (staff ? '' : ' (nomor belum terdaftar)') });
      return { kode: 'diterima', teks: balasan.diterima(d) };
    });
  } catch (e) {
    log.error('Gagal menyimpan pengajuan', e.code || e.name || 'galat'); // tanpa data nasabah
    await kirim(grup, balasan.gagal());
    return 'gagal-simpan';
  }
  if (r.teks) await kirim(grup, r.teks);
  return r.kode;
}

module.exports = { prosesPesan };
