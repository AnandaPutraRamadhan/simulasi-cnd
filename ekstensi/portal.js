/* Di calc.capbnk.net: hanya bekerja di tab yang dibuka dari Simulasi CND. Menampilkan bilah status dan meneruskan pesan capital.js. */
(async () => {
  const kirim = async o => { try { return await chrome.runtime.sendMessage(o); } catch (e) { return null; } };
  const j = await kirim({ t: 'portal' }); if (!j || !j.judul) return;
  const host = document.createElement('div'), s = host.attachShadow({ mode: 'closed' });
  host.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647';
  s.innerHTML = `<div style="background:#031B3F;color:#fff;border-top:3px solid #E2101A;padding:10px 16px;display:flex;align-items:center;gap:14px;font:14px system-ui,sans-serif"><div style="flex:1"><b id="j"></b><div id="s" role="status" style="color:#FFD54F;margin-top:2px">Menyiapkan…</div></div><button id="b" style="font:inherit;padding:8px 14px;border:0;border-radius:8px;cursor:pointer">Batal &amp; tutup</button></div>`;
  s.getElementById('j').textContent = 'Simulasi CND · ' + j.judul; s.getElementById('b').onclick = () => kirim({ t: 'batal' });
  document.documentElement.appendChild(host);
  window.addEventListener('message', e => {
    const m = e.data; if (e.source !== window || e.origin !== location.origin || !m || !m.cndCap) return;
    if (m.cndCap === 'status') s.getElementById('s').textContent = String(m.isi);
    else kirim({ t: 'cap', jenis: m.cndCap, isi: m.isi, kunci: m.kunci });
  });
  kirim({ t: 'jalankan' });
})();
