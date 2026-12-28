const tab = +new URLSearchParams(location.search).get('tab'), el = id => document.getElementById(id);
let origins = [];
const lanjut = async () => { await chrome.runtime.sendMessage({ t: 'izin', tab }); window.close(); };
chrome.runtime.sendMessage({ t: 'origins', tab }).then(o => { origins = o || []; el('o').textContent = origins.map(x => x.replace('/*', '')).join(', '); });
el('ya').onclick = async () => { if (origins.length) await chrome.permissions.request({ origins }); lanjut(); };
el('tidak').onclick = lanjut;
