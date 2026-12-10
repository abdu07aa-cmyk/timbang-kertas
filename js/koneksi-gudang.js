// ========== KONEKSI SUPABASE GUDANG PRO (login email + modul gudang) ==========
// URL & anon key diambil dari config.js (file terpisah, supaya tidak perlu diisi ulang tiap update index.html)
window.GUDANG_URL = window.GUDANG_URL || 'https://txvgclavcmhyxamxgvsi.supabase.co';
window.GP_KEY_OK = !!window.GUDANG_KEY && !/^ISI_/.test(window.GUDANG_KEY);
/* Sesi login PER TAB: tab 1 = Admin, tab 2 = Leader dalam satu Chrome tidak saling menimpa.
   - tiap tab punya kunci sesi sendiri (id tab disimpan di sessionStorage, selamat dari refresh)
   - tab baru: kalau tidak ada tab lain yang sedang terbuka, otomatis memakai sesi terakhir (tidak perlu login ulang);
     kalau ada tab lain yang terbuka, tab baru meminta login sendiri */
window.GP_TAB = (function () {
  var tid; try { tid = sessionStorage.getItem('gp_tabid'); if (!tid) { tid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); sessionStorage.setItem('gp_tabid', tid); } } catch (e) { tid = 'x' + Math.random().toString(36).slice(2, 8); }
  var OWN = 'gp_auth_' + tid, LAST = 'gp_auth_last', bc = null, lainP = null;
  try { bc = new BroadcastChannel('gp_tabs'); bc.onmessage = function (e) { if (e.data && e.data.t === 'ping') bc.postMessage({ t: 'pong', id: tid }); }; } catch (e) { bc = null; }
  function adaLain() {
    if (lainP) return lainP;
    lainP = new Promise(function (res) {
      if (!bc) return res(false);
      var d = false, h = function (e) { if (e.data && e.data.t === 'pong' && e.data.id !== tid) d = true; };
      bc.addEventListener('message', h); bc.postMessage({ t: 'ping' });
      setTimeout(function () { bc.removeEventListener('message', h); res(d); }, 250);
    });
    return lainP;
  }
  var store = {
    getItem: async function (k) {
      var v = localStorage.getItem(k); if (v !== null || k !== OWN) return v;
      if (await adaLain()) return null;
      v = localStorage.getItem(LAST) || localStorage.getItem('gp_auth');
      if (v) localStorage.setItem(OWN, v);
      return v;
    },
    setItem: function (k, v) { localStorage.setItem(k, v); if (k === OWN) localStorage.setItem(LAST, v); },
    removeItem: function (k) { var old = localStorage.getItem(k); localStorage.removeItem(k); if (k === OWN) { if (localStorage.getItem(LAST) === old) localStorage.removeItem(LAST); localStorage.removeItem('gp_auth'); } }
  };
  return { key: OWN, store: store };
})();
window.sbG = window.supabase.createClient(window.GUDANG_URL, window.GP_KEY_OK ? window.GUDANG_KEY : 'x.y.z', { auth: { persistSession: true, storageKey: window.GP_TAB.key, storage: window.GP_TAB.store } });
window.GP = { mods: {}, params: new URLSearchParams(), me: null, toast: function(m){ alert(m); }, log: function(){}, go: function(){} };// ========== KONEKSI SUPABASE GUDANG PRO (login email + modul gudang) ==========
// URL & anon key diambil dari config.js (file terpisah, supaya tidak perlu diisi ulang tiap update index.html)
window.GUDANG_URL = window.GUDANG_URL || 'https://txvgclavcmhyxamxgvsi.supabase.co';
window.GP_KEY_OK = !!window.GUDANG_KEY && !/^ISI_/.test(window.GUDANG_KEY);
window.sbG = window.supabase.createClient(window.GUDANG_URL, window.GP_KEY_OK ? window.GUDANG_KEY : 'x.y.z', { auth: { persistSession: true, storageKey: 'gp_auth' } });
window.GP = { mods: {}, params: new URLSearchParams(), me: null, toast: function(m){ alert(m); }, log: function(){}, go: function(){} };
