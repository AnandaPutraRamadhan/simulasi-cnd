/* Jembatan halaman Simulasi CND <-> ekstensi. */
const kePage = o => window.postMessage(Object.assign({ cndDari: 'ekstensi' }, o), location.origin);
const keLatar = async o => { try { return await chrome.runtime.sendMessage(o); } catch (e) { return null; } };
const halo = async () => { const r = await keLatar({ t: 'halo' }); if (r) kePage({ jenis: 'siap', versi: chrome.runtime.getManifest().version, antre: r.antre, ada: r.ada }); };
window.addEventListener('message', async e => {
  const m = e.data; if (e.source !== window || e.origin !== location.origin || !m || m.cndKe !== 'ekstensi') return;
  if (m.jenis === 'halo') halo();
  else if (m.jenis === 'buka') { const r = await keLatar({ t: 'buka', tugas: m.tugas }); if (!r || r.err) kePage({ jenis: 'gagal', pesan: (r && r.err) || 'Ekstensi baru saja diperbarui. Muat ulang halaman ini, lalu coba lagi.' }); }
  else if (m.jenis === 'ambil') { const r = await keLatar({ t: 'ambil' }); if (r && r.length) kePage({ jenis: 'hasil', daftar: r }); }
});
chrome.runtime.onMessage.addListener(m => { if (m.t === 'kabar') halo(); });
halo();
