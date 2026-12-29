/* Simulasi CND x Capital — otomatisasi baca-saja di calc.capbnk.net (dijalankan CapitalActivity).
   Aturan: TIDAK pernah menekan SAVE/Submit/Approve/Delete. Form Pengajuan TIF hanya DIISI; SAVE ditekan admin.
   Data yang dibaca: Report TIF (hasil & 2 capture) dan Data Approval (tabel + Nama Marketing Mitra/catatan). */
(function () {
  if (window.__capRun) return;
  window.__capRun = true;
  var T = window.__CAPTASK || {};
  var B = window.CapBridge || { status: function () {}, phase: function () {}, put: function () {}, done: function () {} };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var say = function (m) { try { B.status(m); } catch (e) {} };
  var $q = function (s, root) { return (root || document).querySelector(s); };
  var vis = function (e) { return !!(e && e.offsetParent !== null); };
  async function waitFor(fn, ms, step) {
    var end = Date.now() + (ms || 20000);
    while (Date.now() < end) { try { var v = fn(); if (v) return v; } catch (e) {} await sleep(step || 250); }
    return null;
  }
  var isLogin = function () { return /^\/login/i.test(location.pathname) || !!$q('input[type=password]'); };
  var closeSwal = function () { var b = $q('.swal2-confirm'); if (vis(b)) b.click(); };
  var ymd = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var norm = function (s) { return String(s || '').replace(/\s+/g, '').toUpperCase(); };
  /* Capital menolak pencarian lebih dari 30 hari ("Tanggal pencarian melebihi batas 30 hari").
     Setiap rentang dipecah menjadi potongan maksimal 30 hari inklusif (awal..awal+29). */
  var MAX_HARI = 30;
  var pdate = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  function splitRange(a, b) {
    var s = pdate(a), e = pdate(b);
    if (!s || !e) return [[a, b]];
    if (s > e) { var x = s; s = e; e = x; }
    var out = [];
    while (s <= e) {
      var t = new Date(s.getFullYear(), s.getMonth(), s.getDate() + MAX_HARI - 1);
      if (t > e) t = e;
      out.push([ymd(s), ymd(t)]);
      s = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
    }
    return out;
  }
  var splitAll = function (ranges) { var out = []; (ranges || []).forEach(function (r) { out = out.concat(splitRange(r[0], r[1])); }); return out; };
  var part = function (i, n) { return n > 1 ? ' (potongan ' + (i + 1) + '/' + n + ')' : ''; };
  // Beri tahu bagian & potongan mana yang gagal; sesi habis tetap diteruskan apa adanya
  function failAt(label, a, b, i, n, e) {
    if (e && e.expired) return e;
    var m = (e && (e.msg || e.message)) || String(e);
    return { msg: label + ' ' + a + ' s.d. ' + b + part(i, n) + ': ' + m };
  }
  var finish = function (o) { try { B.done(JSON.stringify(o)); } catch (e) {} };

  async function post(url, data) {
    var body = new URLSearchParams();
    Object.keys(data).forEach(function (k) { body.append(k, data[k] == null ? '' : data[k]); });
    var r = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }, body: body });
    if (r.status === 401 || (r.redirected && /login/i.test(r.url))) throw { expired: true };
    var txt = await r.text(), j;
    try { j = JSON.parse(txt); } catch (e) { throw { msg: 'Respons Capital tidak terbaca (' + r.status + ').' }; }
    if (j && j.Code === 95) throw { expired: true };
    return j;
  }
  async function getHtml(url) {
    var r = await fetch(url, { credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    if (r.status === 401 || (r.redirected && /login/i.test(r.url))) throw { expired: true };
    return r.text();
  }
  async function goView(code, sel) {
    closeSwal();
    if (typeof window.GoToView === 'function') window.GoToView(code);
    else { var a = $q('#a-' + code); if (a) a.click(); }
    var el = await waitFor(function () { return $q(sel); }, 20000);
    if (!el) throw { msg: 'Menu ' + code + ' tidak terbuka.' };
    await sleep(600); closeSwal(); await sleep(200); closeSwal();
    return el;
  }

  /* ---------- Pengajuan TIF ---------- */
  function fill(sel, v) {
    var e = $q('#ModalForm ' + sel); if (!e) return;
    var val = String(v || '').toUpperCase();
    if (window.jQuery) window.jQuery(e).val(val).trigger('input').trigger('change').trigger('blur');
    else { e.value = val; ['input', 'change', 'blur'].forEach(function (t) { e.dispatchEvent(new Event(t, { bubbles: true })); }); }
  }
  function waitSave() {
    return new Promise(function (res) {
      var done = false, clicked = false;
      var fin = function (j) {
        if (done) return;
        if (j && j.Success) { done = true; res(j); }
        else say('Capital menolak: ' + ((j && j.Message) || 'gagal menyimpan') + '. Perbaiki data lalu tekan SAVE lagi.');
      };
      document.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('#btn-SaveModal')) {
          clicked = true;
          // NIP yang benar-benar disimpan (admin boleh membetulkan di form)
          var n = $q('#ModalForm #NIP'); if (n && n.value.trim()) T.nip = n.value.trim();
          say('Menyimpan di Capital…');
        }
      }, true);
      if (window.jQuery) window.jQuery(document).ajaxComplete(function (ev, xhr, o) {
        if (!/SaveEditRequest/i.test((o && o.url) || '')) return;
        var j = xhr.responseJSON; if (!j) { try { j = JSON.parse(xhr.responseText); } catch (e) { j = null; } }
        fin(j || { Success: false, Message: 'HTTP ' + xhr.status });
      });
      var iv = setInterval(function () {
        if (done) return clearInterval(iv);
        if (clicked && vis($q('.swal2-icon-success'))) fin({ Success: true });
      }, 500);
    });
  }
  var COLS = [null, null, 'ReffId', 'NoPensiun', 'NamaNasabah', 'PerusahaanMitra', 'Entitas', 'StatusTif', 'TMTPensiun', 'Gaji', 'InstansiJuruBayar', 'StatusPersetujuan', 'DiajukanOleh', 'TanggalDiajukan', 'DisetujuiOleh', 'DisetujuiTanggal'];
  // Tabel Report TIF di Capital tampil 10 baris per halaman dan filter NoTas tidak selalu menyaring di server,
  // jadi NIP di baris ke-11 dst dulu tidak terbaca. Sekarang NIP diisi di kotak Search tabel (seperti cara manual),
  // sehingga baris NIP itu yang dikembalikan Capital.
  var PAGE = 100;
  var rowsOf = function (j) { return (j && (j.data || j.Data)) || []; };
  async function reportRows(a, b, nip, mitra) {
    var J = window.jQuery;
    // Cara utama: pakai tabel DataTables milik halaman (parameter persis seperti tombol LOAD + Search)
    if (J && J.fn && J.fn.dataTable && J('#list-report-request-tif-table').length) {
      J('#TanggalPengajuanStart').val(a); J('#TanggalPengajuanEnd').val(b); J('#NoTas').val(nip);
      var dt = J('#list-report-request-tif-table').DataTable();
      try { dt.search(nip || ''); dt.order([13, 'desc']); dt.page.len(PAGE); } catch (e) { }
      var json = await new Promise(function (res) {
        var t = setTimeout(function () { res(null); }, 20000);
        dt.one('xhr.dt', function (e, s, j) { clearTimeout(t); res(j || {}); });
        dt.ajax.reload(null, true);
      });
      setTimeout(closeSwal, 300); setTimeout(closeSwal, 900);
      if (json && json.Code === 95) throw { expired: true };
      if (json) return rowsOf(json);
    }
    // Cadangan: kirim permintaan yang sama langsung, NIP di Search
    var d = { draw: 1, start: 0, length: PAGE, 'search[value]': nip || '', 'search[regex]': 'false', 'order[0][column]': 13, 'order[0][dir]': 'desc', TanggalPengajuanStart: a, TanggalPengajuanEnd: b, NamaDebitur: '', Status: 'All', NoTas: nip, CompanyMitraId: mitra };
    COLS.forEach(function (c, i) {
      d['columns[' + i + '][data]'] = c == null ? '' : c; d['columns[' + i + '][name]'] = ''; d['columns[' + i + '][searchable]'] = 'true';
      d['columns[' + i + '][orderable]'] = c ? 'true' : 'false'; d['columns[' + i + '][search][value]'] = ''; d['columns[' + i + '][search][regex]'] = 'false';
    });
    return rowsOf(await post('/Dashboard/TIF/GetDataReportRequest', d));
  }
  var notFound = function (r) {
    var st = String(r.StatusTif || '').trim(), est = String(r.Gaji || '') + ' ' + String(r.EstimasiTHT || ''), tmt = String(r.TMTPensiun || '').trim();
    return !st || /tidak ada status/i.test(st) || /tidak ada data/i.test(est) || /^-\d*$/.test(tmt);
  };
  // Gambar susulan setelah data terkirim. Tidak pernah gagal: bila gambar tidak muncul, hasilnya tanpa flagUrl.
  async function gambar(d, tries, jeda) {
    var err = 0; d.susulan = true;
    for (var i = 1; i <= tries; i++) {
      try {
        var j = await post('/Dashboard/Template/GetDetailViewCaptureTIF', { ReffId: d.reffId }), files = (j && j.Files) || [];
        var f = files.filter(function (x) { return /^flagging/i.test(x.Text || ''); })[0], e = files.filter(function (x) { return /^estimasi/i.test(x.Text || ''); })[0];
        if (f && e) { delete d.noImg; d.flagName = f.Text; d.estName = e.Text; d.flagUrl = f.Id; d.estUrl = e.Id; return d; }
        say('Data sudah terkirim. Menunggu gambar (' + files.length + '/2)… (cek ' + i + '/' + tries + ')');
      } catch (x) { if ((x && x.expired) || ++err >= 3) return d; }
      if (i < tries) await jeda(i);
    }
    return d;
  }
  async function check() {
    say('Pengajuan tersimpan. Menunggu hasil di Report TIF…');
    await goView('RPT-TIF', '#list-report-request-tif-table');
    var mitra = ($q('#CompanyMitraId') || {}).value || T.mitra || '';
    var today = new Date(), from = new Date(today.getTime() - (T.days || 0) * 864e5);
    var tries = T.tries || 22, seenNip = false;
    // Menit pertama dicek tiap 5 detik (hasil biasanya keluar cepat), sesudahnya tiap 15 detik
    var jeda = function (n) { return sleep(T.every || (n <= 12 ? 5000 : 15000)); };
    var kolom = function (mine) {
      return { ok: true, noImg: true, nip: T.nip, reffId: mine.ReffId, statusTif: mine.StatusTif || '', estimasi: mine.Gaji || mine.EstimasiTHT || '', tmt: mine.TMTPensiun || '',
        instansi: mine.InstansiJuruBayar || '', persetujuan: mine.StatusPersetujuan || '', disetujui: mine.DisetujuiTanggal || '', disetujuiOleh: mine.DisetujuiOleh || '', notFound: notFound(mine) };
    };
    for (var i = 1; i <= tries; i++) {
      var rows = await reportRows(ymd(from), ymd(today), T.nip, mitra);
      var mine = rows.filter(function (r) { return norm(r.NoPensiun) === norm(T.nip); })
        .sort(function (x, y) { return String(y.TanggalDiajukan || '').localeCompare(String(x.TanggalDiajukan || '')); })[0];
      if (mine) seenNip = true;
      if (!mine) say('NIP ' + T.nip + ' belum ditemukan lewat Search Report TIF. Menunggu… (cek ' + i + '/' + tries + ')');
      else if (!/approved/i.test(mine.StatusPersetujuan || '')) say('Status Capital: ' + (mine.StatusPersetujuan || '-') + '… (cek ' + i + '/' + tries + ')');
      else {
        // v1.4.18: begitu Approved, data kolom langsung dikirim tanpa menunggu gambar.
        // Android: gambar diambil TifCheckService. Ekstensi Chrome (punya B.data): gambar ditunggu di tab ini.
        var d = kolom(mine);
        if (!B.data) { say('Approved. Data diambil, gambar menyusul.'); return finish(d); }
        B.data(JSON.stringify(d));
        return finish(await gambar(d, tries, jeda));
      }
      if (i < tries) await jeda(i);
    }
    finish({ ok: false, timeout: true, noNip: !seenNip, nip: T.nip });
  }
  // Sudah diajukan hari ini? (mencegah pengajuan ganda bila admin menekan "Ajukan" dua kali)
  async function alreadyToday() {
    say('Memeriksa Report TIF hari ini…');
    await goView('RPT-TIF', '#list-report-request-tif-table');
    T.mitra = ($q('#CompanyMitraId') || {}).value || T.mitra || '';
    var d = ymd(new Date());
    var rows = await reportRows(d, d, T.nip, T.mitra);
    return rows.some(function (r) { return norm(r.NoPensiun) === norm(T.nip); });
  }
  function handoff() {
    if (T.bg && B.handoff) { say('Tersimpan. Hasil diambil di latar belakang…'); B.handoff(JSON.stringify({ nip: T.nip, mitra: T.mitra || '' })); return true; }
    return false;
  }
  async function tif() {
    if ((T.phase || 'submit') === 'submit') {
      var dup = false;
      if (T.dedupe) { try { dup = await alreadyToday(); } catch (e) { if (e && e.expired) throw e; } }
      if (dup) {
        say('NIP ini sudah diajukan hari ini. Tidak diajukan ulang, langsung mengambil hasil.');
      } else {
        say('Membuka Pengajuan TIF…');
        await goView('DE-TIF', '#btnAdd');
        T.mitra = ($q('#CompanyMitraId') || {}).value || T.mitra || '';
        $q('#btnAdd').click();
        var nip = await waitFor(function () { var e = $q('#ModalForm #NIP'); return vis(e) && e; }, 10000);
        if (!nip) throw { msg: 'Form Request Pengajuan TIF tidak terbuka.' };
        await sleep(400);
        fill('#NIP', T.nip); fill('#Nama', T.nama); fill('#NIK', T.nik);
        var saved = waitSave();
        if (T.autoSave) {
          await sleep(700);
          var btn = $q('#ModalForm #btn-SaveModal') || $q('#btn-SaveModal');
          if (vis(btn)) { say('Menekan SAVE…'); btn.click(); }
          else say('Tombol SAVE tidak ditemukan. Tekan SAVE di form ini.');
        } else say('Data sudah diisi. Periksa, lalu tekan SAVE di form ini.');
        await saved;
        await sleep(1200); closeSwal();
      }
      T.phase = 'check'; try { B.phase('check'); B.put('nip', T.nip); } catch (e) {}
      if (handoff()) return;
    }
    await check();
  }

  /* ---------- tabel HTML dari JSON {TableHeader, TableBody} ---------- */
  function parseTable(th, tb) {
    var doc = new DOMParser().parseFromString('<table>' + (th || '') + (tb || '') + '</table>', 'text/html');
    var heads = Array.prototype.map.call(doc.querySelectorAll('thead th'), function (x) { return x.textContent.replace(/\s+/g, ' ').trim().toUpperCase(); });
    var rows = Array.prototype.map.call(doc.querySelectorAll('tbody tr'), function (tr) {
      var td = Array.prototype.map.call(tr.children, function (x) { return x.textContent.replace(/\s+/g, ' ').trim(); });
      var o = {}; heads.forEach(function (h, i) { if (h) o[h] = td[i] == null ? '' : td[i]; });
      var det = tr.querySelector('[id^="det-"]'); o.TICKET = (det && det.id.slice(4)) || o['TICKET NO'] || '';
      return o;
    }).filter(function (o) { return o.TICKET; });
    return { heads: heads, rows: rows };
  }

  /* ---------- Data Approval ---------- */
  async function approvalData(from, to, opt) {
    opt = opt || {};
    await goView('INQ-APRV', '#TanggalApprovalStart');
    var mitra = ($q('#CompanyMitraId') || {}).value || '', st = ($q('#StatusApproval') || {}).value || '4';
    var ranges = splitRange(from, to), heads = [], rows = [], seen = {};
    for (var i = 0; i < ranges.length; i++) {
      var a = ranges[i][0], b = ranges[i][1];
      say('Mengambil data approval ' + a + ' s.d. ' + b + part(i, ranges.length) + '…');
      try {
        var j = await post('/Dashboard/Inquiry/GetListInquiryDataApproval', { TanggalApprovalStart: a, TanggalApprovalEnd: b, NamaDebitur: opt.nama || '', CompanyMitraId: mitra, StatusApproval: st, NomorKontrakMitra: opt.ticket || '' });
        if (!j || !j.Data || !j.Data.TableBody) {
          if (j && (String(j.Code) === '98' || /tidak ditemukan/i.test(j.Message || ''))) continue;
          throw { msg: (j && j.Message) || 'Data approval tidak terbaca.' };
        }
      } catch (e) { throw failAt('Data Approval', a, b, i, ranges.length, e); }
      var t = parseTable(j.Data.TableHeader, j.Data.TableBody); heads = t.heads;
      // potongan diingat per tiket: halaman detail dibuka dengan rentang tempat tiket itu ditemukan
      t.rows.forEach(function (r) { if (!seen[r.TICKET]) { seen[r.TICKET] = 1; r.__a = a; r.__b = b; rows.push(r); } });
    }
    // Halaman DETAIL dibuka hanya untuk Nama Marketing Mitra & catatan (tanpa alamat, NPWP, rekening, dll.)
    var known = opt.known || {}, need = rows.filter(function (r) { return !known[r.TICKET]; }), k = 0;
    for (var n = 0; n < need.length; n++) {
      var r = need[n]; k++;
      say('Membaca Nama Marketing Mitra ' + k + '/' + need.length + '…');
      try {
        var q = new URLSearchParams({ ticketNo: r.TICKET, TanggalApprovalStart: r.__a, TanggalApprovalEnd: r.__b, NamaDebitur: '', CompanyMitraId: mitra, StatusApproval: st, NomorKontrakMitra: '' });
        var d = new DOMParser().parseFromString(await getHtml('/Dashboard/Inquiry/DetailDataInquiryDataApproval?' + q.toString()), 'text/html');
        var v = function (s) { var e = d.querySelector(s); return e ? String(e.getAttribute('value') || e.value || '').trim() : ''; };
        r.MKT = v('#nama_marketing_mitra'); r.CAT_APR = v('#catatan_approval'); r.CAT_CAIR = v('#catatan_pencairan');
      } catch (e) { if (e && e.expired) throw e; r.MKT = ''; }
    }
    rows.forEach(function (r) { delete r.__a; delete r.__b; });
    return { heads: heads, rows: rows };
  }
  async function approval() {
    say('Membuka Data Approval…');
    var t = await approvalData(T.from, T.to, { nama: T.nama, ticket: T.ticket, known: T.known });
    finish({ ok: true, from: T.from, to: T.to, heads: t.heads, rows: t.rows });
  }

  /* ---------- Data Pengajuan (INQ-BY), maksimal 31 hari per permintaan ---------- */
  async function pengData(ranges) {
    await goView('INQ-BY', '#TanggalPengajuanStart');
    var mitra = ($q('#CompanyMitraId') || {}).value || '', seen = {}, heads = [], all = [];
    ranges = splitAll(ranges);
    for (var i = 0; i < ranges.length; i++) {
      var a = ranges[i][0], b = ranges[i][1];
      say('Membaca Data Pengajuan ' + a + ' s.d. ' + b + part(i, ranges.length) + '…');
      try {
        var j = await post('/Dashboard/Inquiry/GetListInquiry', { TanggalPengajuanStart: a, TanggalPengajuanEnd: b, NamaDebitur: '', CompanyMitraId: mitra, StatusApproval: 'All', NomorKontrakMitra: '' });
        if (!j || !j.Data || !j.Data.TableBody) {
          if (j && String(j.Code) === '98') continue;
          throw { msg: (j && j.Message) || 'Data Pengajuan tidak terbaca.' };
        }
      } catch (e) { throw failAt('Data Pengajuan', a, b, i, ranges.length, e); }
      var t = parseTable(j.Data.TableHeader, j.Data.TableBody); heads = t.heads;
      t.rows.forEach(function (r) { if (!seen[r.TICKET]) { seen[r.TICKET] = 1; all.push(r); } });
    }
    return { heads: heads, rows: all };
  }

  /* ---------- Report Pencairan Mitra (RPT-PCM) ----------
     Filter "Tanggal Pengajuan" di menu ini sebenarnya menyaring Tanggal Approval Pencairan (= tanggal akad). */
  async function pcmData(ranges) {
    await goView('RPT-PCM', '#TanggalPengajuanStart');
    var uid = ($q('#sessionuserid') || {}).value || '', heads = [], all = [], seen = {};
    ranges = splitAll(ranges);
    for (var i = 0; i < ranges.length; i++) {
      var a = ranges[i][0], b = ranges[i][1], doc, tb;
      say('Mengambil pencairan ' + a + ' s.d. ' + b + part(i, ranges.length) + '…');
      try {
        var fp = 'TanggalPengajuanStart:' + a + ';TanggalPengajuanEnd:' + b + ';NamaDebitur:;Nik:;sessionuserid:' + uid;
        var html = await getHtml('/Dashboard/Maintenance/ScreenMenuPage?Id=RPT-PCM&autoLoad=1&hasFilter=3&filterParam=' + encodeURIComponent(fp));
        doc = new DOMParser().parseFromString(html, 'text/html'); tb = doc.querySelector('#table-screen-menu');
        if (!tb) {
          if (doc.querySelector('input[type=password]')) throw { expired: true };
          var pesan = (/[^.]*melebihi batas[^.<]*/i.exec(doc.body ? doc.body.textContent : '') || [])[0];
          throw { msg: pesan ? pesan.trim() : 'Tabel Report Pencairan Mitra tidak terbaca.' };
        }
      } catch (e) { throw failAt('Pencairan Mitra', a, b, i, ranges.length, e); }
      heads = Array.prototype.map.call(tb.querySelectorAll('thead th'), function (th) { return th.textContent.replace(/\s+/g, ' ').trim().toUpperCase(); });
      Array.prototype.forEach.call(tb.querySelectorAll('tbody tr'), function (tr) {
        var td = Array.prototype.map.call(tr.children, function (x) { return x.textContent.replace(/\s+/g, ' ').trim(); });
        if (td.length < heads.length - 1) return; // "No data available"
        var o = {}; heads.forEach(function (h, k) { if (h) o[h] = td[k] == null ? '' : td[k]; });
        var cb = tr.querySelector('input[type=checkbox]'); o.TICKET = o['TICKET NO'] || (cb && cb.id) || '';
        if (o.TICKET && !seen[o.TICKET]) { seen[o.TICKET] = 1; all.push(o); }
      });
    }
    return { heads: heads, rows: all };
  }
  async function pcm() {
    say('Membuka Report Pencairan Mitra…');
    var t = await pcmData(T.ranges || []);
    finish({ ok: true, ranges: T.ranges || [], heads: t.heads, rows: t.rows });
  }

  /* ---------- Perbarui data Capital: Data Pengajuan + Approval + Pencairan, sekali login ---------- */
  async function sync() {
    var peng = await pengData(T.peng || []);
    var apr = await approvalData(T.apr[0], T.apr[1], { known: T.known });
    var pc = await pcmData(T.pcm || []);
    finish({ ok: true, peng: peng.rows, apr: { from: T.apr[0], to: T.apr[1], heads: apr.heads, rows: apr.rows }, pcm: { ranges: T.pcm || [], heads: pc.heads, rows: pc.rows } });
  }

  async function main() {
    if (isLogin()) { say('Silakan login ke Capital. Setelah masuk, proses berlanjut otomatis.'); return; }
    if (!/\/dashboard/i.test(location.pathname)) { location.href = '/Dashboard/Home'; return; }
    await waitFor(function () { return typeof window.GoToView === 'function' || $q('#a-DE-TIF'); }, 15000);
    try {
      if (T.mode === 'tif') await tif();
      else if (T.mode === 'approval') await approval();
      else if (T.mode === 'pcm') await pcm();
      else if (T.mode === 'sync') await sync();
    } catch (e) {
      if (e && e.expired) {
        say('Sesi Capital habis. Silakan login lagi, proses akan dilanjutkan.');
        window.__capRun = false;
        setTimeout(function () { location.href = '/Dashboard/Home'; }, 1800);
        return;
      }
      finish({ ok: false, err: (e && (e.msg || e.message)) || String(e), phase: T.phase || 'submit', nip: T.nip });
    }
  }
  main();
})();
