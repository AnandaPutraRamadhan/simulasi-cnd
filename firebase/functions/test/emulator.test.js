'use strict';
// Alur webhook penuh terhadap Firestore Emulator: npm run test:emulator (data rekaan)
const test = require('node:test'), assert = require('node:assert/strict');
const skip = !process.env.FIRESTORE_EMULATOR_HOST && 'butuh Firestore Emulator';
const { initializeApp } = require('firebase-admin/app'), { getFirestore } = require('firebase-admin/firestore');
const { prosesPesan } = require('../lib/proses');

test('alur webhook', { skip }, async t => {
  const db = getFirestore(initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-cnd' }, 'uji'));
  const G = '120363000000000001@g.us', log = { error() {} };
  let out = [], n = 0;
  const pesan = (message, x) => ({ isgroup: true, sender: G, member: '111122223333444@lid', memberlid: '6281200000001', pushname: 'Rudi', msgid: 'M' + ++n, message, ...x });
  const isi = (nip, nik = '3271011205680001') => `#SIMULASI\nNama : Budi Santoso\nNIP : ${nip}\nNIK : ${nik}`;
  const jalan = b => { out = []; return prosesPesan({ db, body: b, kirim: async (g, s) => { out.push([g, s]); }, log }); };
  const jumlah = async () => (await db.collection('tif').get()).size;
  await db.doc('users/u1').set({ nama: 'Rudi Hartono', role: 'staff', aktif: true, wa: '6281200000001' });
  await db.doc('users/u0').set({ nama: 'Akun lama', role: 'staff', aktif: false, wa: '6281200000001' });

  await t.test('chat biasa dan pesan pribadi: diam', async () => {
    assert.equal(await jalan(pesan('selamat pagi')), 'chat-biasa');
    assert.equal(await jalan(pesan(isi('196805121995031002'), { isgroup: false, sender: '6281200000001' })), 'bukan-grup');
    assert.equal(out.length, 0);
  });
  await t.test('grup belum diizinkan: diam, tetapi dicatat untuk admin', async () => {
    assert.equal(await jalan(pesan(isi('196805121995031002'))), 'grup-belum-diizinkan');
    assert.equal(out.length, 0); assert.equal((await db.doc('config/waBaru').get()).data().id, G); assert.equal(await jumlah(), 0);
  });
  await t.test('bot dimatikan: diam', async () => {
    await db.doc('config/wa').set({ aktif: false, grup: [{ id: G, nama: 'Uji' }] });
    assert.equal(await jalan(pesan(isi('196805121995031002'))), 'bot-mati'); assert.equal(out.length, 0);
    await db.doc('config/wa').set({ aktif: true, grup: [{ id: G, nama: 'Uji' }] });
  });
  await t.test('data benar: masuk ke tif atas nama staff', async () => {
    const b = pesan(isi('196805121995031002'));
    assert.equal(await jalan(b), 'diterima'); assert.equal(out[0][0], G); assert.match(out[0][1], /Pengajuan diterima/);
    const d = (await db.collection('tif').get()).docs[0].data();
    assert.equal(d.by, 'u1'); assert.equal(d.byNama, 'Rudi Hartono'); assert.equal(d.status, 'Diproses'); assert.equal(d.nama, 'BUDI SANTOSO'); assert.equal(d.wa.no, '6281200000001');
    assert.equal((await db.doc('tifNip/196805121995031002').get()).data().by, 'u1');
    assert.equal(await jalan(b), 'sudah-diproses'); assert.equal(out.length, 0); assert.equal(await jumlah(), 1);
  });
  await t.test('NIP yang masih diproses tidak dobel, yang sudah selesai boleh diajukan lagi', async () => {
    assert.equal(await jalan(pesan(isi('196805121995031002'))), 'masih-diproses'); assert.equal(await jumlah(), 1);
    const r = (await db.collection('tif').get()).docs[0].ref; await r.update({ status: 'Selesai' });
    assert.equal(await jalan(pesan(isi('196805121995031002'))), 'diterima'); assert.equal(await jumlah(), 2);
  });
  await t.test('dua pesan bersamaan dengan NIP sama hanya masuk satu', async () => {
    const r = await Promise.all([jalan(pesan(isi('55555555555'))), jalan(pesan(isi('55555555555')))]);
    assert.deepEqual(r.sort(), ['diterima', 'masih-diproses']); assert.equal(await jumlah(), 3);
  });
  await t.test('nomor belum terdaftar: masuk tanpa staff', async () => {
    assert.equal(await jalan(pesan(isi('66666666666'), { memberlid: '6281299999999', pushname: 'Orang *Baru*' })), 'diterima');
    const d = (await db.collection('tif').where('nip', '==', '66666666666').get()).docs[0].data();
    assert.equal(d.by, ''); assert.equal(d.byNama, 'Orang Baru');
  });
  await t.test('format salah dan maintenance: dibalas, tidak disimpan', async () => {
    const awal = await jumlah();
    assert.equal(await jalan(pesan(isi('196805121995031002', '123'))), 'format-salah'); assert.match(out[0][1], /NIK harus 16 angka \(terbaca 3\)/);
    await db.doc('config/tifStatus').set({ mode: 'maintenance', pesan: 'Perbaikan', estimasi: '17.00 WIB' });
    assert.equal(await jalan(pesan(isi('77777777777'))), 'tif-tutup'); assert.match(out[0][1], /17\.00 WIB/);
    assert.equal(await jumlah(), awal);
  });
  await t.test('gagal menyimpan: marketing diberi tahu', async () => {
    const rusak = Object.create(db, { runTransaction: { value: async () => { throw Object.assign(new Error('x'), { code: 14 }); } } });
    rusak.doc = p => db.doc(p); rusak.collection = p => db.collection(p); out = [];
    assert.equal(await prosesPesan({ db: rusak, body: pesan(isi('88888888888')), kirim: async (g, s) => { out.push(s); }, log }), 'gagal-simpan');
    assert.match(out[0], /BELUM tersimpan/);
  });
});
