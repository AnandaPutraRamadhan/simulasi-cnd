'use strict';
// Menggabungkan sumber.gs dan ../functions/lib/pesan.js menjadi Kode.gs yang ditempel ke Apps Script: node buat.js
const fs = require('node:fs'), path = require('node:path');
const baca = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
const pesan = baca('../functions/lib/pesan.js').replace("'use strict';\n", '').replace(/\nmodule\.exports = [^\n]+\n?$/, '\n');
const isi = '// Bot WhatsApp grup marketing untuk Simulasi CND x Capital (Google Apps Script).\n// Dibuat otomatis oleh buat.js. Jangan diubah langsung.\n\n' + baca('sumber.gs') + '\n/* ===== Pembacaan pesan dan teks balasan ===== */\n' + pesan;
if (process.argv[2] === '--cek') { if (baca('Kode.gs') !== isi) { console.error('Kode.gs belum diperbarui: jalankan node buat.js'); process.exit(1); } }
else fs.writeFileSync(path.join(__dirname, 'Kode.gs'), isi);
