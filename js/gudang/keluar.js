/* Modul Gudang: keluar */
(function(){
const sb = window.sbG, GP = window.GP;
const NS = GP.mods.keluar = {};
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => Number(n || 0).toLocaleString('id-ID');
let items = [], histRows = [], sampahRows = [];
NS.mount = async function(host){
  host.innerHTML = '<div class="gm-klr"><div class="card"><div class="card-title">📤 Barang Keluar</div>' +
    '<label>No PI</label><select id="klrPi"><option value="">-- Pilih No PI --</option></select>' +
    '<label>Item</label><select id="klrItem"><option value="">-- Pilih Item --</option></select>' +
    '<div id="klrInfo" style="margin:8px 0;font-size:13px;color:#475569"></div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><div style="flex:1;min-width:140px"><label>Tanggal</label><input type="date" id="klrTgl"></div><div style="flex:1;min-width:140px"><label>Jumlah (pcs)</label><input type="number" id="klrQty" min="1"></div></div>' +
    '<label>Keterangan / Tujuan</label><input id="klrKet" placeholder="mis. kirim ke customer, sample, dll">' +
    '<div id="klrBanner"></div><button class="btn-primary" id="klrSave" style="margin-top:12px">Simpan Barang Keluar</button><div id="klrMsg" style="margin-top:8px;font-size:13px"></div></div>' +
    '<div class="card"><div class="card-title">📋 Histori Barang Keluar</div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><div style="flex:1;min-width:140px"><label style="font-size:12px;color:#64748b">Dari tanggal</label><input type="date" id="klrF1"></div><div style="flex:1;min-width:140px"><label style="font-size:12px;color:#64748b">Sampai tanggal</label><input type="date" id="klrF2"></div><button id="klrCsv" style="background:#10b981;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer">📎 Export</button><button id="klrSampah" style="background:#64748b;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer">♻️ Pulihkan yang terhapus</button></div>' +
    '<div id="klrList"></div></div>' +
    '<div class="card" id="klrPenuhCard" style="display:none"><div class="card-title">🎯 Status Pemenuhan PI</div><div id="klrPenuh"></div></div>' +
    '</div>';
  /* tanggal dikosongkan: riwayat PI tampil lengkap (filter tanggal opsional) */
  document.getElementById('klrF1').onchange = document.getElementById('klrF2').onchange = () => loadHist();
  document.getElementById('klrCsv').onclick = exportCsv; document.getElementById('klrSampah').onclick = () => NS.sampah();
  document.getElementById('klrTgl').value = new Date().toISOString().split('T')[0];
  document.getElementById('klrPi').onchange = async () => { await loadItems(); await loadHist(); };
  document.getElementById('klrItem').onchange = () => { showInfo(); loadHist(); cekBanner(); };
  document.getElementById('klrSave').onclick = save;
  const { data } = await sb.from('pi_header').select('id,no_pi,tanggal').eq('is_archived', false).order('id', { ascending: false });
  document.getElementById('klrPi').innerHTML += (data || []).map(p => `<option value="${p.id}">${esc(p.no_pi)}</option>`).join('');
  await loadHist();
};
async function stokMap(ids){
  const m = {}; ids.forEach(i => m[i] = 0); stokMap.masuk = {}; stokMap.keluar = {}; ids.forEach(i => { stokMap.masuk[i] = 0; stokMap.keluar[i] = 0; });
  if (!ids.length) return m;
  const [a, b] = await Promise.all([sb.from('barang_masuk').select('detail_id,qty,keterangan').in('detail_id', ids), sb.from('barang_keluar').select('detail_id,qty').in('detail_id', ids)]);
  (a.data || []).filter(x => !String(x.keterangan || '').startsWith('[📄')).forEach(x => { m[x.detail_id] += Number(x.qty || 0); stokMap.masuk[x.detail_id] += Number(x.qty || 0); });
  (b.data || []).forEach(x => { m[x.detail_id] -= Number(x.qty || 0); stokMap.keluar[x.detail_id] += Number(x.qty || 0); });
  return m;
}
const BUKAN_KIRIM = k => /^(NG Diecut|Pindah ke stok pendukung)/i.test(String(k || ''));
async function terkirimMap(ids){
  const m = {}; ids.forEach(i => m[i] = 0); if (!ids.length) return m;
  ((await sb.from('barang_keluar').select('detail_id,qty,keterangan').in('detail_id', ids)).data || []).filter(x => !BUKAN_KIRIM(x.keterangan)).forEach(x => m[x.detail_id] += Number(x.qty || 0));
  return m;
}
async function loadItems(){
  const pid = document.getElementById('klrPi').value, sel = document.getElementById('klrItem');
  sel.innerHTML = '<option value="">-- Pilih Item --</option>'; items = []; showInfo();
  if (!pid) { renderPenuh(); return; }
  const { data } = await sb.from('pi_detail').select('id,brand,jenis,paper,size,qty_pi').eq('pi_id', pid).order('id');
  const sm = await stokMap((data || []).map(d => d.id));
  const tk = await terkirimMap((data || []).map(d => d.id));
  items = (data || []).map(d => ({ ...d, tm: stokMap.masuk[d.id] || 0, tk: stokMap.keluar[d.id] || 0, stok: sm[d.id] || 0, kirim: tk[d.id] || 0 }));
  sel.innerHTML += items.map(d => `<option value="${d.id}">${esc(d.brand)} | ${esc(d.jenis)} | ${esc(d.paper)} | ${esc(d.size)} — stok ${fmt(d.stok)}</option>`).join('');
  renderPenuh();
}
function stPenuh(d){ const q = Number(d.qty_pi || 0), k = d.kirim; return q > 0 && k >= q ? ['ok', '✅ TERPENUHI', '#15803d', '#dcfce7'] : k > 0 ? ['sb', '🟡 Sebagian', '#b45309', '#fef3c7'] : ['bl', '⚪ Belum dikirim', '#64748b', '#f1f5f9']; }
function renderPenuh(){
  const card = document.getElementById('klrPenuhCard'), el = document.getElementById('klrPenuh');
  if (!card) return; if (!items.length) { card.style.display = 'none'; return; }
  card.style.display = '';
  const semua = items.every(d => stPenuh(d)[0] === 'ok'), n = items.filter(d => stPenuh(d)[0] === 'ok').length;
  el.innerHTML = `<div style="padding:10px;border-radius:8px;margin-bottom:10px;font-size:14px;background:${semua ? '#dcfce7' : '#f1f5f9'};color:${semua ? '#15803d' : '#334155'}"><b>${semua ? '✅ PI TERPENUHI — semua item sudah terkirim sesuai Qty PI.' : `${n} dari ${items.length} item terpenuhi.`}</b>${semua ? '<div style="margin-top:6px;font-weight:400;font-size:13px">PI yang sudah selesai sebaiknya diarsipkan supaya tidak menumpuk di dropdown. Datanya tidak hilang dan bisa dibuka lagi dari Input PI (Buka dari Arsip).<br><button type="button" onclick="GP.mods.keluar.arsipPi()" style="margin-top:6px;background:#475569;color:#fff;border:0;border-radius:8px;padding:6px 12px;cursor:pointer">🗄️ Arsipkan PI ini</button></div>' : ''}</div>` +
    items.map(d => { const st = stPenuh(d), kurang = Math.max(0, Number(d.qty_pi || 0) - d.kirim), lebih = Math.max(0, d.kirim - Number(d.qty_pi || 0));
      const kot = (l, v) => `<div style="flex:1;min-width:70px;background:#f8fafc;border-radius:8px;padding:6px 8px"><div style="font-size:11px;color:#64748b">${l}</div><div style="font-size:15px;font-weight:700">${v}</div></div>`;
      return `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:8px;background:#fff">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div style="font-weight:600;font-size:14px;word-break:break-word">${esc(d.brand)} ${esc(d.jenis)}<div style="font-size:12px;font-weight:400;color:#64748b">${esc(d.paper || '')} ${esc(d.size || '')}</div></div><span style="background:${st[3]};color:${st[2]};border-radius:10px;padding:2px 8px;font-size:12px;white-space:nowrap">${st[1]}</span></div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${kot('Qty PI', fmt(d.qty_pi))}${kot('Terkirim', fmt(d.kirim) + (lebih ? ` <span style="color:#b45309;font-size:11px;font-weight:400">(lebih ${fmt(lebih)})</span>` : ''))}${kot('Kurang', kurang ? '<span style="color:#b91c1c">' + fmt(kurang) + '</span>' : '-')}${kot('Sisa di gudang', `<span style="color:${d.stok > 0 ? '#0369a1' : '#64748b'}">${fmt(d.stok)}</span>`)}</div>
        ${d.stok > 0 ? `<button onclick="GP.mods.keluar.keStokPendukung(${d.id})" style="margin-top:8px;background:#f59e0b;color:#fff;border:0;border-radius:8px;padding:8px 12px;cursor:pointer;font-size:12px">📦 Tarik sisa ke Stok Pendukung</button>` : ''}</div>`; }).join('');
}
NS.arsipPi = async function(){
  const sel = document.getElementById('klrPi'), pid = sel.value; if (!pid) return;
  const nama = sel.selectedOptions[0].textContent, sisa = items.reduce((a, d) => a + Math.max(0, d.stok), 0);
  if (!confirm(`Arsipkan PI ${nama}?\n\n` + (sisa > 0 ? `⚠️ Masih ada sisa stok ${fmt(sisa)} pcs di gudang untuk PI ini. Tarik dulu ke Stok Pendukung kalau mau dipakai lagi.\n\n` : '') + 'PI hilang dari dropdown (Barang Keluar, Permintaan, dll). Datanya TIDAK dihapus dan bisa dibuka lagi dari menu Input PI (📤 Buka dari Arsip).')) return;
  const { error } = await sb.from('pi_header').update({ is_archived: true }).eq('id', parseInt(pid));
  if (error) { alert('❌ ' + error.message); return; }
  GP.log('ARSIP PI (terpenuhi)', nama);
  const o = sel.selectedOptions[0]; o.remove(); sel.value = '';
  await loadItems(); await loadHist(); GP.toast('🗄️ PI ' + nama + ' diarsipkan', 'success');
};
NS.keStokPendukung = async function(id){
  const d = items.find(x => x.id === id); if (!d) return;
  if (!(d.stok > 0)) { alert('Tidak ada sisa stok untuk item ini.'); return; }
  const piNo = document.getElementById('klrPi').selectedOptions[0].textContent;
  const a = prompt(`Tarik sisa ke Stok Pendukung\n${d.brand} ${d.jenis} (PI ${piNo})\nSisa di gudang: ${fmt(d.stok)} pcs\n\nBerapa yang dipindahkan?`, String(d.stok)); if (a === null) return;
  const qty = parseInt(a); if (!qty || qty <= 0) { alert('Jumlah tidak valid'); return; }
  if (qty > d.stok) { alert('Melebihi sisa stok (' + fmt(d.stok) + ').'); return; }
  const brand = String(d.brand || 'GENERAL').toUpperCase(), jenis = String(d.jenis || '').toUpperCase();
  const nrm = v => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toUpperCase();
  const sp = ((await sb.from('stok_pendukung').select('*')).data || []).filter(x => nrm(x.brand) === nrm(brand) && nrm(x.jenis) === nrm(jenis));
  const cocok = sp.find(x => nrm(x.size) === nrm(d.size) && nrm(x.papers) === nrm(d.paper));
  if (!confirm(`Pindahkan ${fmt(qty)} pcs ke Stok Pendukung?\n\n• Stok PI ${piNo} berkurang ${fmt(qty)} (tercatat sebagai Barang Keluar)\n• ` + (cocok ? `Ditambahkan ke stok pendukung yang sudah ada (sekarang ${fmt(cocok.stok)} → ${fmt(Number(cocok.stok) + qty)})` : 'Dibuat baris baru di Stok Pendukung'))) return;
  const ket = `Pindah ke stok pendukung (sisa PI ${piNo})`;
  const tgl = new Date(Date.now() + 7 * 3600e3).toISOString().split('T')[0];
  const ins = await sb.from('barang_keluar').insert([{ detail_id: d.id, tanggal: tgl, qty, keterangan: ket, created_by: GP.me.email }]).select();
  if (ins.error) { alert('❌ ' + ins.error.message); return; }
  const bid = ins.data && ins.data[0] && ins.data[0].id;
  const undo = async m => { if (bid) await sb.from('barang_keluar').delete().eq('id', bid); alert('❌ Gagal menambah ke Stok Pendukung: ' + m + '\nPemindahan dibatalkan, stok PI tidak berubah.'); };
  let spId;
  if (cocok) {
    const u = await sb.from('stok_pendukung').update({ stok: Number(cocok.stok) + qty }).eq('id', cocok.id).select(); if (u.error || !u.data || !u.data.length) { await undo(u.error ? u.error.message : 'ditolak database'); return; } spId = cocok.id;
  } else {
    const n = await sb.from('stok_pendukung').insert([{ brand, jenis, size: d.size || null, papers: d.paper || null, stok: qty, stok_minimum: 0 }]).select(); if (n.error || !n.data || !n.data[0]) { await undo(n.error ? n.error.message : 'ditolak database'); return; } spId = n.data[0].id;
  }
  await sb.from('histori_stok_pendukung').insert([{ stok_pendukung_id: spId, jenis: 'MASUK', qty, keterangan: `Sisa dari PI ${piNo}`, created_by: GP.me.email }]);
  GP.log('SISA KE STOK PENDUKUNG', `${qty} ${brand} ${jenis} dari PI ${piNo}`);
  GP.toast('✅ ' + fmt(qty) + ' pcs dipindahkan ke Stok Pendukung', 'success');
  await loadItems(); await loadHist();
};
function showInfo(){
  const d = items.find(x => String(x.id) === document.getElementById('klrItem').value);
  document.getElementById('klrInfo').innerHTML = d ? `Qty PI: <b>${fmt(d.qty_pi)}</b> · Stok gudang saat ini: <b style="color:${d.stok > 0 ? '#15803d' : '#b91c1c'}">${fmt(d.stok)}</b><div style="font-size:12px;color:#64748b;margin-top:2px">Rincian: total masuk ${fmt(d.tm)} − total keluar ${fmt(d.tk)} = ${fmt(d.stok)} <a href="#" onclick="GP.go&&GP.go('gp:masuk');return false" style="color:#2563eb">(cek di Barang Masuk)</a></div>` : '';
}
function msg(t, ok){ const m = document.getElementById('klrMsg'); m.style.color = ok ? '#15803d' : '#b91c1c'; m.textContent = t; }
async function permAktif(detailId){
  const r = (await sb.from('permintaan_produksi').select('id,qty_diminta,approved_qty,status,requested_by').eq('detail_id', detailId).in('status', ['PENDING', 'DISETUJUI']).order('id')).data || [];
  return r;
}
const nm = e => String(e || '-').split('@')[0];
async function cekBanner(){
  const b = document.getElementById('klrBanner'); if (!b) return;
  const id = document.getElementById('klrItem').value; if (!id) { b.innerHTML = ''; return; }
  const r = await permAktif(parseInt(id));
  b.innerHTML = r.length ? '<div style="margin-top:10px;padding:10px;border-radius:8px;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;font-size:13px">⚠️ <b>Ada permintaan Produksi yang masih terbuka untuk item ini:</b><br>' +
    r.map(x => `#${x.id} · ${esc(nm(x.requested_by))} · ${fmt(x.status === 'DISETUJUI' ? x.approved_qty : x.qty_diminta)} pcs (${x.status})`).join('<br>') +
    '<br><span style="font-size:12px">Disarankan mengeluarkan lewat menu <b>Permintaan Produksi → Proses</b> supaya tercatat rapi dan ada bukti serah terima. Kalau tetap dicatat di sini, tutup permintaannya dengan tombol "Sudah dikirim manual".</span></div>' : '';
}
async function save(){
  const d = items.find(x => String(x.id) === document.getElementById('klrItem').value);
  const qty = parseInt(document.getElementById('klrQty').value);
  if (!d) { msg('Pilih PI dan item dulu'); return; }
  if (!qty || qty <= 0) { msg('Jumlah tidak valid'); return; }
  const tgl = document.getElementById('klrTgl').value; if (!tgl) { msg('Isi tanggal'); return; }
  if (qty > d.stok && !confirm(`Stok hanya ${fmt(d.stok)}. Tetap keluarkan ${fmt(qty)}? (stok akan minus)`)) return;
  const aktif = await permAktif(d.id);
  if (aktif.length && !confirm(`⚠️ Ada permintaan Produksi yang masih terbuka untuk item ini:\n` + aktif.map(x => `#${x.id} ${nm(x.requested_by)} ${fmt(x.status === 'DISETUJUI' ? x.approved_qty : x.qty_diminta)} pcs (${x.status})`).join('\n') + `\n\nDisarankan keluarkan lewat menu Permintaan Produksi → Proses.\n\nOK = tetap catat di sini sebagai keluar manual (nanti tutup permintaannya dengan "Sudah dikirim manual").\nBatal = jangan simpan.`)) return;
  const { error } = await sb.from('barang_keluar').insert([{ detail_id: d.id, tanggal: tgl, qty, keterangan: document.getElementById('klrKet').value.trim(), created_by: GP.me.email }]);
  if (error) { msg('❌ ' + error.message); return; }
  GP.log('BARANG KELUAR', `${qty} ${d.brand} ${d.jenis} (${document.getElementById('klrPi').selectedOptions[0].textContent})`);
  GP.toast('Barang keluar tersimpan', 'success');
  document.getElementById('klrQty').value = ''; document.getElementById('klrKet').value = ''; msg('');
  await loadItems(); document.getElementById('klrItem').value = String(d.id); showInfo(); await loadHist(); cekBanner();
}
async function loadHist(){
  const el = document.getElementById('klrList');
  const pid = document.getElementById('klrPi').value;
  if (!pid) { el.innerHTML = '<div style="padding:10px;color:#64748b">Pilih No PI untuk melihat riwayat barang keluarnya.</div>'; return; }
  const itemSel = document.getElementById('klrItem').value;
  let ids = ((await sb.from('pi_detail').select('id').eq('pi_id', pid)).data || []).map(x => x.id);
  if (!ids.length) { el.innerHTML = '<div style="padding:10px;color:#64748b">PI ini belum punya item.</div>'; return; }
  if (itemSel) ids = [parseInt(itemSel)];
  let q = sb.from('barang_keluar').select('*').in('detail_id', ids).order('tanggal', { ascending: false }).order('id', { ascending: false }).limit(500);
  const f1 = document.getElementById('klrF1').value, f2 = document.getElementById('klrF2').value;
  if (f1) q = q.gte('tanggal', f1); if (f2) q = q.lte('tanggal', f2);
  const { data, error } = await q;
  if (error) { el.innerHTML = '<div style="color:#b91c1c">❌ ' + esc(error.message) + '</div>'; return; }
  const rows = data || []; histRows = rows;
  if (!rows.length) { el.innerHTML = '<div style="padding:10px;color:#64748b">Belum ada barang keluar untuk periode ini.</div>'; return; }
  const dids = [...new Set(rows.map(r => r.detail_id))];
  const det = (await sb.from('pi_detail').select('id,brand,jenis,pi_id').in('id', dids)).data || [];
  const pids = [...new Set(det.map(d => d.pi_id))];
  const hd = pids.length ? (await sb.from('pi_header').select('id,no_pi').in('id', pids)).data || [] : [];
  const dm = {}; det.forEach(d => dm[d.id] = d); const hm = {}; hd.forEach(h => hm[h.id] = h.no_pi);
  const tot = rows.reduce((a, r) => a + Number(r.qty || 0), 0);
  /* tanggal tampil = tanggal DIBUTUHKAN dari Permintaan Produksi (jika lebih awal dari tanggal input) */
  const pmIds = [...new Set(rows.map(r => (/^Permintaan produksi #(\d+)/.exec(String(r.keterangan || '')) || [])[1]).filter(Boolean).map(Number))];
  const butuhMap = {};
  if (pmIds.length) { const pm = await sb.from('permintaan_produksi').select('id,tanggal_dibutuhkan').in('id', pmIds); (pm.data || []).forEach(p => { if (p.tanggal_dibutuhkan) butuhMap[p.id] = String(p.tanggal_dibutuhkan).slice(0, 10); }); }
  const tglTampil = r => { const m = /^Permintaan produksi #(\d+)/.exec(String(r.keterangan || '')); const b = m && butuhMap[Number(m[1])]; return (b && b < String(r.tanggal)) ? b : r.tanggal; };
  rows.sort((a, b) => String(tglTampil(b)).localeCompare(String(tglTampil(a))) || b.id - a.id);   /* urut dari tanggal terbaru ke terlama (sesuai tanggal yang tampil) */
  const tglId = t => { const p = String(t || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : esc(t); };
  el.innerHTML = `<div style="margin-bottom:10px;padding:10px;background:#fee2e2;border-radius:8px;font-size:13px">📊 Total Keluar (periode): <b style="color:#b91c1c">${fmt(tot)}</b> | Jumlah Transaksi: ${rows.length}</div>` +
    rows.map(r => { const d = dm[r.detail_id] || {}; const oleh = esc(String(r.created_by || '').split('@')[0]);
      return `<div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-bottom:8px;background:#fff">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px"><span style="font-size:13px;color:#475569">📅 ${tglId(tglTampil(r))}${tglTampil(r) !== r.tanggal ? ` <span style="font-size:11px;color:#94a3b8">(diinput ${tglId(r.tanggal)})</span>` : ''}</span><b style="font-size:17px;color:#b91c1c">${fmt(r.qty)} <span style="font-size:11px;font-weight:600;color:#64748b">pcs</span></b></div>
        <div style="font-weight:600;font-size:14px;margin-top:4px;word-break:break-word">${esc(d.brand)} ${esc(d.jenis)}</div>
        <div style="font-size:12px;color:#64748b;word-break:break-word">PI: ${esc(hm[d.pi_id] || '-')}</div>
        ${r.keterangan ? `<div style="font-size:13px;margin-top:6px;padding:6px 8px;background:#f8fafc;border-radius:6px;word-break:break-word">${esc(r.keterangan)}</div>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:12px;color:#64748b"><span>👤 ${oleh || '-'}</span>` + (GP.me.admin ? `<span style="white-space:nowrap"><button onclick="GP.mods.keluar.editar(${r.id})" title="Edit" style="padding:6px 12px">✏️ Edit</button> <button onclick="GP.mods.keluar.hapus(${r.id})" title="Hapus" style="padding:6px 12px">🗑️</button></span>` : '') + `</div></div>`; }).join('');
}
function exportCsv(){
  if (!histRows.length) { alert('Tidak ada data untuk diexport'); return; }
  const c = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const csv = ['Tanggal,Qty,Keterangan,Oleh'].concat(histRows.map(r => [r.tanggal, r.qty, r.keterangan, r.created_by].map(c).join(','))).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'Riwayat_Barang_Keluar_' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
}
NS.editar = async function(id){
  const { data: r } = await sb.from('barang_keluar').select('*').eq('id', id).single();
  if (!r) { alert('Data tidak ditemukan'); return; }
  const auto = String(r.keterangan || '').startsWith('NG Diecut');
  const tgl = prompt('Tanggal (YYYY-MM-DD):', r.tanggal); if (tgl === null) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl.trim())) { alert('Format tanggal salah'); return; }
  let qty = r.qty;
  if (!auto) { const q = prompt('Jumlah (pcs):', r.qty); if (q === null) return; qty = parseInt(q); if (!qty || qty <= 0) { alert('Jumlah tidak valid'); return; } }
  const ket = prompt('Keterangan:', r.keterangan || ''); if (ket === null) return;
  if (qty !== r.qty) {
    const sm = await stokMap([r.detail_id]); const sisa = (sm[r.detail_id] || 0) + Number(r.qty) - qty;
    if (sisa < 0 && !confirm(`Stok akan menjadi ${fmt(sisa)} (minus). Tetap simpan?`)) return;
  }
  const { error } = await sb.from('barang_keluar').update({ tanggal: tgl.trim(), qty, keterangan: ket.trim() }).eq('id', id);
  if (error) { alert('❌ ' + error.message); return; }
  GP.log('EDIT BARANG KELUAR', `#${id} qty ${r.qty}→${qty}, tgl ${r.tanggal}→${tgl.trim()}`);
  GP.toast('Perubahan tersimpan', 'success');
  await loadItems(); await loadHist();
};
NS.hapus = async function(id){
  const { data: r } = await sb.from('barang_keluar').select('*').eq('id', id).single();
  if (!r) { alert('Data sudah tidak ada.'); await loadHist(); return; }
  const d = items.find(x => x.id === r.detail_id) || {};
  if (!confirm(`HAPUS catatan barang keluar ini?\n\n${d.brand || ''} ${d.jenis || ''}\n${fmt(r.qty)} pcs · ${r.tanggal}\n${r.keterangan || '-'}\n\nStok akan bertambah kembali. (Bisa dipulihkan lewat tombol "Pulihkan yang terhapus".)`)) return;
  const { error } = await sb.from('barang_keluar').delete().eq('id', id);
  if (error) { alert('❌ ' + error.message); return; }
  GP.log('HAPUS BARANG KELUAR', `#${id} · ${d.brand || ''} ${d.jenis || ''} · ${r.qty} pcs · ${r.tanggal} · ${r.keterangan || '-'} |${JSON.stringify(r)}`);
  await loadItems(); await loadHist();
};
NS.sampah = async function(){
  const el = document.getElementById('klrList');
  const { data, error } = await GP.tsb.from('log_aktivitas_timbang').select('id,waktu,detail').eq('aksi', 'HAPUS BARANG KELUAR').order('id', { ascending: false }).limit(150);
  if (error) { alert('❌ ' + error.message); return; }
  const ada = new Set((await sb.from('barang_keluar').select('id').limit(100000)).data.map(x => x.id));
  sampahRows = [];
  (data || []).forEach(l => { const i = String(l.detail || '').indexOf('|{'); if (i < 0) return; try { const r = JSON.parse(l.detail.slice(i + 1)); if (!ada.has(r.id)) sampahRows.push({ log: l, r, info: l.detail.slice(0, i) }); } catch (e) {} });
  el.innerHTML = '<div style="margin-bottom:8px"><b>♻️ Barang keluar yang terhapus</b> (dari log) <button class="b" onclick="GP.mods.keluar.tutupSampah()" style="margin-left:8px">Tutup</button></div>' +
    (sampahRows.length ? '<table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Dihapus</th><th style="text-align:left">Barang</th><th>Qty</th><th></th></tr></thead><tbody>' +
      sampahRows.map((x, i) => `<tr><td style="padding:6px;border-bottom:1px solid #e2e8f0;font-size:12px">${esc(String(x.log.waktu || '').slice(0, 16).replace('T', ' '))}</td><td style="padding:6px;border-bottom:1px solid #e2e8f0;font-size:12px">${esc(x.info)}</td><td style="padding:6px;border-bottom:1px solid #e2e8f0;text-align:center">${fmt(x.r.qty)}</td><td style="padding:6px;border-bottom:1px solid #e2e8f0"><button onclick="GP.mods.keluar.pulihkan(${i})">↩ Pulihkan</button></td></tr>`).join('') + '</tbody></table>'
      : '<div style="padding:10px;color:#64748b">Tidak ada data terhapus yang bisa dipulihkan dari log. (Hanya penghapusan setelah pembaruan ini yang menyimpan isinya.)</div>');
};
NS.tutupSampah = function(){ loadHist(); };
NS.pulihkan = async function(i){
  const x = sampahRows[i]; if (!x) return;
  if (!confirm(`Pulihkan barang keluar ini?\n\n${x.info}\n\nStok akan berkurang lagi.`)) return;
  const r = x.r; const row = { detail_id: r.detail_id, tanggal: r.tanggal, qty: r.qty, keterangan: r.keterangan, created_by: r.created_by };
  let ins = await sb.from('barang_keluar').insert([{ ...row, id: r.id }]);
  if (ins.error) ins = await sb.from('barang_keluar').insert([row]);
  if (ins.error) { alert('❌ ' + ins.error.message); return; }
  GP.log('PULIHKAN BARANG KELUAR', x.info);
  GP.toast('Dipulihkan', 'success'); await loadItems(); await NS.sampah();
};
})();
