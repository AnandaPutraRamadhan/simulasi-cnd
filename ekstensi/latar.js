/* Pekerja latar: membuka portal Capital, menjalankan capital.js (sama dengan aplikasi Android), dan mengantar hasilnya.
   Password tidak pernah dibaca; admin login sendiri di portal. Tugas & hasil hanya di memori sesi (hilang saat Chrome ditutup). */
const SITUS = 'https://anandaputraramadhan.github.io/simulasi-cnd/', PORTAL = 'https://calc.capbnk.net/', HOME = PORTAL + 'Dashboard/Home';
const MODE = { tif: 'Pengajuan TIF', approval: 'Data Approval', pcm: 'Pencairan Mitra', sync: 'Perbarui data' };
// Isi sesi: { tugas: { [tabId]: { task, asal, simpan? } }, hasil: [] }. Semua perubahan diantre agar tidak saling menimpa.
let antrean = Promise.resolve();
const baca = async () => Object.assign({ tugas: {}, hasil: [] }, await chrome.storage.session.get(['tugas', 'hasil']));
const ubah = f => { const p = antrean.then(async () => { const d = await baca(), r = await f(d); await chrome.storage.session.set(d); return r; }); antrean = p.catch(() => {}); return p; };
const kabari = asal => chrome.tabs.sendMessage(asal, { t: 'kabar' }).catch(() => {});
const fokus = async id => { try { const t = await chrome.tabs.update(id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); return true; } catch (e) { return false; } };
const kunciTugas = t => t.mode === 'tif' ? 'tif:' + t.tifId : t.mode;

async function buka(task, asal) {
  if (!task || !MODE[task.mode]) return { err: 'Tugas tidak dikenali.' };
  // Tugas yang sama masih berjalan: tampilkan tab itu, jangan ajukan dua kali
  const lama = Object.entries((await baca()).tugas).find(([, v]) => kunciTugas(v.task) === kunciTugas(task));
  if (lama && await fokus(+lama[0])) return { ok: true };
  if (task.mode === 'tif') task = Object.assign({}, task, { bg: false, tries: 28 });
  const tab = await chrome.tabs.create({ url: 'about:blank', active: true, openerTabId: asal });
  await ubah(d => { d.tugas[tab.id] = { task, asal }; });
  await chrome.tabs.update(tab.id, { url: HOME }); return { ok: true };
}
// Hasil disimpan, lalu halaman Simulasi CND diberi tahu untuk mengambilnya
async function antar(tabId, r, tutup) {
  const v = await ubah(d => { const v = d.tugas[tabId]; if (!v) return null; if (tutup) delete d.tugas[tabId]; d.hasil.push(Object.assign({}, r, { mode: v.task.mode, tifId: v.task.tifId })); return v; });
  if (!v) return;
  if (tutup) chrome.tabs.remove(tabId).catch(() => {});
  if (r.bg !== true) await fokus(v.asal);
  kabari(v.asal);
}
// Tab ditutup admin. Bila data sudah diantar, cukup kabarkan bahwa gambarnya tidak jadi diambil.
const tutupHasil = v => v.reff ? { ok: true, susulan: true, noImg: true, reffId: v.reff, bg: true } : { ok: false, cancel: true, phase: v.task.phase || 'submit', bg: !!v.task.lanjut };
async function selesai(tabId, r) {
  const v = (await baca()).tugas[tabId]; if (!v) return;
  if (v.task.lanjut) r.bg = true; // sudah kembali ke Simulasi CND sejak SAVE: jangan pindahkan layar admin lagi
  if (r.ok && r.flagUrl) {
    const asal = [...new Set([r.flagUrl, r.estUrl].map(u => { try { const x = new URL(u); return x.protocol === 'https:' ? x.origin + '/*' : ''; } catch (e) { return ''; } }))].filter(Boolean);
    if (!v.dijawab && asal.length && !(await chrome.permissions.contains({ origins: asal }))) {
      await ubah(d => { d.tugas[tabId].simpan = r; d.tugas[tabId].origins = asal; });
      const t = await chrome.tabs.create({ url: 'izin.html?tab=' + tabId, active: true }); await ubah(d => { if (d.tugas[tabId]) d.tugas[tabId].izin = t.id; }); return;
    }
    try { r.flagImg = await jpeg(r.flagUrl); r.estImg = await jpeg(r.estUrl); } catch (e) { delete r.flagImg; delete r.estImg; r.imgErr = String((e && e.message) || e); }
  }
  delete r.flagUrl; delete r.estUrl; // tautan bertanda tangan tidak disimpan
  await antar(tabId, r, true);
}
/* Unduh gambar, kecilkan ke JPEG < 650 KB (aturan sama dengan aplikasi Android). */
async function jpeg(u) {
  const x = await fetch(u, { credentials: u.startsWith(PORTAL) ? 'include' : 'omit' }); if (!x.ok) throw Error('HTTP ' + x.status);
  const bm = await createImageBitmap(await x.blob()); let max = 1600;
  for (let i = 0; i < 6; i++) {
    const sc = Math.min(1, max / Math.max(bm.width, bm.height)), c = new OffscreenCanvas(Math.round(bm.width * sc), Math.round(bm.height * sc)), g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bm, 0, 0, c.width, c.height);
    for (const q of [0.85, 0.75, 0.65]) {
      const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer());
      if (b.length < 650000) { let s = ''; for (let k = 0; k < b.length; k += 32768) s += String.fromCharCode.apply(null, b.subarray(k, k + 32768)); return 'data:image/jpeg;base64,' + btoa(s); }
    }
    max = Math.round(max * 0.8);
  }
  throw Error('gambar terlalu besar');
}
// Dijalankan di halaman portal: tugas + jembatan yang dipakai capital.js
function pasang(task) {
  const p = (jenis, isi, kunci) => window.postMessage({ cndCap: jenis, isi, kunci }, location.origin);
  window.__CAPTASK = task;
  window.CapBridge = { status: m => p('status', m), phase: x => p('phase', x), put: (k, v) => p('put', v, k), done: j => p('done', j), data: j => p('data', j) };
}
async function tangani(m, sender) {
  const url = sender.url || '', tab = sender.tab && sender.tab.id;
  if (url.startsWith(SITUS)) {
    if (m.t === 'halo') { const d = await baca(); return { antre: Object.values(d.tugas).filter(v => v.task.lanjut).map(v => v.task.tifId), ada: d.hasil.length }; }
    if (m.t === 'buka') return buka(m.tugas, tab);
    if (m.t === 'ambil') return ubah(d => d.hasil.splice(0));
  }
  if (url.startsWith(PORTAL) && tab != null) {
    const v = (await baca()).tugas[tab]; if (!v) return null;
    if (m.t === 'portal') return v.simpan ? null : { judul: MODE[v.task.mode] + (v.task.nama && v.task.mode === 'tif' ? ' · ' + v.task.nama : '') };
    if (m.t === 'batal') { await antar(tab, tutupHasil(v), true); return null; }
    if (m.t === 'jalankan') {
      await chrome.scripting.executeScript({ target: { tabId: tab }, world: 'MAIN', func: pasang, args: [v.task] });
      await chrome.scripting.executeScript({ target: { tabId: tab }, world: 'MAIN', files: ['capital.js'] }); return null;
    }
    if (m.t === 'cap') {
      if (m.jenis === 'put' && m.kunci === 'nip') await ubah(d => { if (d.tugas[tab]) d.tugas[tab].task.nip = String(m.isi); });
      if (m.jenis === 'phase' && m.isi === 'check') {
        // SAVE berhasil: catat "sudah diajukan", kembali ke Simulasi CND; tab portal tetap mengambil hasil di belakang
        const baru = await ubah(d => { const x = d.tugas[tab]; if (!x || x.task.lanjut) return false; x.task.phase = 'check'; x.task.lanjut = true; return true; });
        if (baru) await antar(tab, { ok: false, queued: true, phase: 'check', nip: (await baca()).tugas[tab]?.task.nip }, false);
      }
      if (m.jenis === 'data') {
        // Approved: data kolom diantar sekarang, tab ini tetap menunggu gambarnya
        let r; try { r = JSON.parse(m.isi); } catch (e) { return null; }
        const bg = await ubah(d => { const x = d.tugas[tab]; if (!x) return null; const l = !!x.task.lanjut; x.task.phase = 'check'; x.task.lanjut = true; x.reff = r.reffId; return l; });
        if (bg !== null) await antar(tab, Object.assign(r, { nanti: true, bg }), false);
      }
      if (m.jenis === 'done') { let r; try { r = JSON.parse(m.isi); } catch (e) { return null; } await selesai(tab, r); }
    }
    return null;
  }
  if (url.startsWith(chrome.runtime.getURL('izin.html')) && m.t === 'izin') {
    const v = await ubah(d => { const x = d.tugas[m.tab]; if (!x || !x.simpan) return null; const r = x.simpan; delete x.simpan; x.dijawab = true; return { r, asal: x.asal }; });
    if (v) { await fokus(v.asal); await selesai(m.tab, v.r); } return null;
  }
  if (url.startsWith(chrome.runtime.getURL('izin.html')) && m.t === 'origins') return ((await baca()).tugas[m.tab] || {}).origins || [];
  return null;
}
chrome.runtime.onMessage.addListener((m, sender, jawab) => { if (sender.id !== chrome.runtime.id) return; tangani(m, sender).then(jawab, e => jawab({ err: String((e && e.message) || e) })); return true; });
chrome.tabs.onRemoved.addListener(async id => {
  const d = await baca(), iz = Object.entries(d.tugas).find(([, v]) => v.izin === id && v.simpan);
  if (iz) { const r = await ubah(x => { const v = x.tugas[iz[0]]; if (!v || !v.simpan) return null; const r = v.simpan; delete v.simpan; v.dijawab = true; return r; }); if (r) await selesai(+iz[0], r); return; }
  const v = d.tugas[id]; if (!v) return;
  if (v.simpan) return ubah(() => {}); // tab portal ditutup saat menunggu izin gambar: hasil tetap diantar setelah dijawab
  await antar(id, tutupHasil(v), true);
});
