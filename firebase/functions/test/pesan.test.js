'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { adalahSimulasi, bacaPesan, nomorPengirim, balasan } = require('../lib/pesan');

test('hanya #SIMULASI yang dianggap pengajuan', () => {
  for (const t of ['#SIMULASI\nNama : A', ' #simulasi', '*#Simulasi*\nNama: B']) assert.ok(adalahSimulasi(t), t);
  for (const t of ['halo', 'tolong isi #SIMULASI ya', '#SIMULASIKAN', '#TIF', '']) assert.ok(!adalahSimulasi(t), t);
});
test('format lengkap terbaca', () => {
  const mau = { ok: true, data: { nama: 'BUDI SANTOSO', nip: '196805121995031002', nik: '3271011205680001' } };
  assert.deepEqual(bacaPesan('#SIMULASI\nNama : Budi Santoso\nNIP  : 196805121995031002\nNIK  : 3271011205680001'), mau);
  assert.deepEqual(bacaPesan('#simulasi\r\n*Nama*: Budi  Santoso\r\nNIP/Nopen = 19680512 199503 1 002\r\nnik:3271-0112-0568-0001'), mau);
});
test('nomor pensiun pendek dan label lain diterima', () => {
  for (const l of ['Nopen', 'NIP/Nopen', 'No Pensiun', 'No. Taspen', 'NIP / No. Taspen']) assert.equal(bacaPesan(`#SIMULASI\nNama: Siti\n${l}: 12345678901\nNIK: 3271011205680001`).data?.nip, '12345678901', l);
});
test('kesalahan disebut satu per satu', () => {
  assert.deepEqual(bacaPesan('#SIMULASI\nNama : Budi\nNIP : 1234567\nNIK : 327101120568000').salah, ['NIP/Nopen harus 8 sampai 20 angka (terbaca 7)', 'NIK harus 16 angka (terbaca 15)']);
  assert.deepEqual(bacaPesan('#SIMULASI\nNama : Budi\nNIP : 19680512199503100O\nNIK :').salah, ['NIP/Nopen hanya boleh berisi angka', 'NIK belum diisi']);
  assert.ok(bacaPesan('#SIMULASI\nNama: A B C\nNIP: 12345678\nNIK: 3271011205680001\nNama: D E F').salah.includes('Satu pesan hanya untuk satu nasabah'));
  assert.ok(bacaPesan('#SIMULASI\nNama :\nNIP :\nNIK :').kosong);
});
test('nomor pengirim diambil dari kolom yang berisi nomor 62', () => {
  assert.equal(nomorPengirim({ member: '111122223333444@lid', memberlid: '6281200000001' }), '6281200000001');
  assert.equal(nomorPengirim({ member: '6281200000001', memberlid: '111122223333444@lid' }), '6281200000001');
  assert.equal(nomorPengirim({ member: '6281200000001@lid', memberlid: '' }), '');
});
test('balasan tidak memuat NIP dan NIK lengkap', () => {
  const t = balasan.diterima({ nama: 'BUDI', nip: '196805121995031002', nik: '3271011205680001' });
  assert.ok(!t.includes('196805121995031002') && !t.includes('3271011205680001') && t.includes('1002') && t.includes('0001'));
});
