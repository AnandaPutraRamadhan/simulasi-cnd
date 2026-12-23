'use strict';
// Menjalankan Kode.gs dengan layanan Apps Script tiruan dan Firestore Emulator (data rekaan):
// firebase --config ../firebase.json emulators:exec --only firestore --project simulasi-cnd "node --test"
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const HOST = process.env.FIRESTORE_EMULATOR_HOST, skip = !HOST && 'butuh Firestore Emulator';

const props = { FONNTE_TOKEN: 'tok', WA_WEBHOOK_KEY: 'k'.repeat(32) };
let fonnte = { status: true }, out = [], logs = [], sebelumCommit = null, rusak = false;
const http = (url, o) => {
  const s = execFileSync('curl', ['-s', '--noproxy', '*', '-w', '\n%{http_code}', '-X', 'POST', '-H', 'Authorization: Bearer owner', '-H', 'Content-Type: application/json', '--data-binary', '@-', url], { input: o.payload }).toString();
  const i = s.lastIndexOf('\n'); return { getResponseCode: () => +s.slice(i + 1), getContentText: () => s.slice(0, i) };
};
const g = vm.createContext({
  console: { log: s => logs.push(s), error: s => logs.push(s) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  HtmlService: { createHtmlOutput: s => s }, ScriptApp: { getOAuthToken: () => 'owner' }, Utilities: { getUuid: () => crypto.randomUUID(), formatDate: () => 'WAKTU', sleep: () => {} },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  UrlFetchApp: { fetch(url, o) {
    if (url === 'https://api.fonnte.com/send') { assert.equal(o.headers.Authorization, 'tok'); out.push(o.payload); return { getResponseCode: () => 200, getContentText: () => JSON.stringify(fonnte) }; }
    if (url === 'https://api.fonnte.com/fetch-group') return { getResponseCode: () => 200, getContentText: () => JSON.stringify(fonnte) };
    if (url === 'https://api.fonnte.com/get-whatsapp-group') return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ status: true, data: [{ id: G, name: 'Uji' }] }) };
    if (url === 'https://api.fonnte.com/device') return { getResponseCode: () => 200, getContentText: () => '{"status":true,"device_status":"connect","package":"Free","quota":"900"}' };
    assert.ok(url.startsWith('https://firestore.googleapis.com/v1/projects/simulasi-cnd/'));
    if (url.endsWith(':commit')) { if (rusak) return { getResponseCode: () => 503, getContentText: () => '{"error":{"status":"UNAVAILABLE"}}' }; const f = sebelumCommit; sebelumCommit = null; if (f) f(); }
    return http(url.replace('https://firestore.googleapis.com', 'http://' + HOST), o);
  } },
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../Kode.gs'), 'utf8') + '\nthis.X = { simpan, tulis, ambil, panggil, dariFields };', g);
const { X } = g, isiDok = (p, d) => X.simpan([X.tulis(p, d)]), dok = p => X.ambil([p])[0].data;
const semua = () => X.panggil(':runQuery', { structuredQuery: { from: [{ collectionId: 'tif' }] } }).filter(r => r.document).map(r => ({ id: r.document.name.split('/').pop(), ...X.dariFields(r.document.fields) }));
const G = '120363000000000001@g.us'; let n = 0;
const pesan = (message, x) => ({ isgroup: true, sender: G, member: '111122223333444@lid', memberlid: '6281200000001', pushname: 'Rudi', msgid: 'M' + ++n, message, ...x });
const isi = (nip, nik = '3271011205680001') => `#SIMULASI\nNama : Budi Santoso\nNIP : ${nip}\nNIK : ${nik}`;
const jalan = (b, k = props.WA_WEBHOOK_KEY) => { out = []; logs = []; g.doPost({ parameter: { k }, postData: { contents: JSON.stringify(b) } }); return (logs.find(s => s.startsWith('Pesan #SIMULASI: ')) || '').slice(17); };

test('Kode.gs sesuai sumbernya', () => { execFileSync(process.execPath, [path.join(__dirname, '../buat.js'), '--cek']); });
test('alur webhook Apps Script', { skip }, async t => {
  isiDok('users/u1', { nama: 'Rudi Hartono', role: 'staff', aktif: true, wa: '6281200000001' });
  isiDok('users/u0', { nama: 'Akun lama', role: 'staff', aktif: false, wa: '6281200000001' });
  // Grup disimpan sebagai array oleh aplikasi
  const atur = aktif => { const w = X.tulis('config/wa', { aktif }); w.update.fields.grup = { arrayValue: { values: [{ mapValue: { fields: { id: { stringValue: G }, nama: { stringValue: 'Uji' } } } }] } }; X.simpan([w]); };
  await t.test('kunci salah, chat biasa, dan pesan pribadi: diam', () => {
    for (const [b, k] of [[pesan(isi('196805121995031002')), 'salah'], [pesan('selamat pagi')], [pesan(isi('196805121995031002'), { isgroup: false, sender: '6281200000001' })]]) { assert.equal(jalan(b, k), ''); assert.equal(out.length, 0); }
    assert.equal(dok('config/waBaru'), null);
  });
  await t.test('grup belum diizinkan dan bot mati: diam', () => {
    assert.equal(jalan(pesan(isi('196805121995031002'))), 'grup-belum-diizinkan'); assert.equal(dok('config/waBaru').id, G);
    atur(false); assert.equal(jalan(pesan(isi('196805121995031002'))), 'bot-mati'); assert.equal(out.length + semua().length, 0); atur(true);
  });
  await t.test('data benar masuk atas nama staff, pesan ulang tidak dobel', () => {
    const b = pesan(isi('196805121995031002')); assert.equal(jalan(b), 'diterima');
    assert.equal(out[0].target, G); assert.match(out[0].message, /Pengajuan diterima/);
    const { id, t: waktu, ...d } = semua()[0];
    assert.equal(typeof waktu, 'number');
    assert.deepEqual(JSON.parse(JSON.stringify(d)), { by: 'u1', byNama: 'Rudi Hartono', nama: 'BUDI SANTOSO', nip: '196805121995031002', nik: '3271011205680001', status: 'Diproses', seen: false, catatan: '', files: {}, wa: { no: '6281200000001', nama: 'Rudi', grup: G, msgid: b.msgid } });
    assert.equal(dok('tifNip/196805121995031002').tifId, id);
    assert.equal(jalan(b), 'sudah-diproses'); assert.equal(out.length, 0); assert.equal(semua().length, 1);
  });
  await t.test('masih diproses ditolak, sudah selesai boleh lagi', () => {
    assert.equal(jalan(pesan(isi('196805121995031002'))), 'masih-diproses'); assert.equal(semua().length, 1);
    isiDok('tif/' + dok('tifNip/196805121995031002').tifId, { status: 'Selesai', nip: 'x' });
    assert.equal(jalan(pesan(isi('196805121995031002'))), 'diterima'); assert.equal(semua().length, 2);
  });
  await t.test('NIP yang sama masuk dari aplikasi tepat sebelum disimpan: tidak dobel', () => {
    sebelumCommit = () => { isiDok('tif/app1', { status: 'Diproses', nip: '55555555555' }); isiDok('tifNip/55555555555', { tifId: 'app1' }); };
    assert.equal(jalan(pesan(isi('55555555555'))), 'masih-diproses'); assert.equal(semua().filter(x => x.nip === '55555555555').length, 1);
  });
  await t.test('nomor belum terdaftar masuk tanpa staff', () => {
    assert.equal(jalan(pesan(isi('66666666666'), { memberlid: '6281299999999', pushname: 'Orang *Baru*' })), 'diterima');
    const d = semua().find(x => x.nip === '66666666666'); assert.equal(d.by, ''); assert.equal(d.byNama, 'Orang Baru');
  });
  await t.test('format salah, maintenance, dan gangguan: dibalas, tidak disimpan', () => {
    const awal = semua().length, b = pesan(isi('196805121995031002', '123'));
    assert.equal(jalan(b), 'format-salah'); assert.match(out[0].message, /NIK harus 16 angka \(terbaca 3\)/); jalan(b); assert.equal(out.length, 0);
    rusak = true; assert.equal(jalan(pesan(isi('88888888888'))), 'gagal-simpan'); assert.match(out[0].message, /BELUM tersimpan/); assert.ok(!logs.join().includes('88888888888')); rusak = false;
    isiDok('config/tifStatus', { mode: 'maintenance', pesan: 'Perbaikan', estimasi: '17.00 WIB' });
    assert.equal(jalan(pesan(isi('77777777777'))), 'tif-tutup'); assert.match(out[0].message, /17\.00 WIB/); assert.equal(semua().length, awal);
  });
  await t.test('cekPemasangan', () => { logs = []; g.cekPemasangan(); assert.match(logs.join('\n'), /✓ Firestore.*[\s\S]*Bot menyala, grup diizinkan: 1[\s\S]*✓ Device Fonnte: connect/); });
  await t.test('riwayat mencatat hasil dan penolakan Fonnte tanpa data nasabah', () => {
    isiDok('config/tifStatus', { mode: 'aktif' }); fonnte = { status: false, reason: 'target invalid' };
    assert.equal(jalan(pesan(isi('99999999999'))), 'diterima'); fonnte = { status: true }; jalan(pesan('#SIMULASI'), 'salah');
    logs = []; g.cekPemasangan(); const s = logs.join('\n');
    assert.match(s, /balasan DITOLAK Fonnte: target invalid\nWAKTU · diterima\nWAKTU · kunci webhook salah/); assert.ok(!s.includes('99999999999') && !s.includes('BUDI'));
    assert.ok(JSON.parse(props.RIWAYAT).length <= 15);
    logs = []; g.perbaruiGrup(); assert.match(logs.join('\n'), /✓ Daftar grup Fonnte diperbarui\n✓ Dikenal Fonnte: Uji\nUji: diterima Fonnte/);
    fonnte = { status: false, reason: 'cannot fetch with disconnected device' }; logs = []; g.perbaruiGrup(); assert.match(logs.join(), /✗ .*disconnected device/); fonnte = { status: true };
    out = []; g.tesBalasan(); assert.equal(out.length, 1); assert.equal(out[0].target, G);
  });
});
