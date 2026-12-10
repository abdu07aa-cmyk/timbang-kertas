/* Modul Gudang: perm */
(function(){
const sb = window.sbG, GP = window.GP;
function showToast(m,t){ GP.toast(m,t); }
function addLog(a,d){ return GP.log(a,d); }
const NS = GP.mods.perm = {};

    let isAdminUser = false;
    let currentUserEmail = '';
    let piItems = [];        // item PI yang masih kurang (belum selesai)
    let piSelesaiCount = 0;  // jumlah item PI yang sudah selesai (disembunyikan)
    let allRequests = [];    // daftar permintaan yang termuat
    let stokMap = {};        // detail_id -> stok gudang (khusus admin)
    let activeStatus = 'aktif';
    let editingId = null;
    let editMode = 'diminta';
    let editStatus = '';
    let editBatas = null;

    const STATUS_LABEL = {
        PENDING: '⏳ PENDING', DISETUJUI: '✅ DISETUJUI', DITOLAK: '❌ DITOLAK',
        SELESAI: '📦 SELESAI', DIBATALKAN: '🚫 DIBATALKAN'
    };

    // ---------- helper ----------
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function fmt(n) { return (n || 0).toLocaleString('id-ID'); }
    function fmtTanggal(s) {
        if (!s) return '-';
        const p = String(s).split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
    }
    function fmtWaktu(iso) {
        if (!iso) return '-';
        return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: '2-digit' });
    }
    function namaPendek(email) { return (email || '-').split('@')[0]; }

    // ============================================================
    // FORM AJUKAN PERMINTAAN
    // ============================================================
    let piTerpenuhi = new Set(), piHeaders = [], modeTambahan = false;
    async function ambilSemua(tabel, kolom) { let out = [], dari = 0; for (;;) { const { data, error } = await sb.from(tabel).select(kolom).range(dari, dari + 999); if (error || !data) break; out = out.concat(data); if (data.length < 1000) break; dari += 1000; } return out; }
    function isiPiSelect() {
        const tampil = document.getElementById('req_pi_semua') && document.getElementById('req_pi_semua').checked;
        const sel = document.getElementById('req_pi_select'), cur = sel.value;
        let options = '<option value="">-- Pilih No PI --</option>';
        for (const h of piHeaders) { const done = piTerpenuhi.has(h.id); if (done && !tampil && String(h.id) !== cur) continue; options += `<option value="${h.id}">${done ? '✅ ' : ''}${esc(h.no_pi)} - ${esc(h.tanggal)}</option>`; }
        sel.innerHTML = options; sel.value = cur;
        const info = document.getElementById('req_pi_info'); if (info) info.textContent = piTerpenuhi.size && !tampil ? `${piTerpenuhi.size} PI yang sudah terpenuhi disembunyikan.` : '';
    }
    async function loadPiList() {
        const { data: headers } = await sb.from('pi_header').select('*').eq('is_archived', false).order('created_at', { ascending: false });
        piHeaders = headers || []; piTerpenuhi = new Set();
        try {
            const [det, kel] = await Promise.all([ambilSemua('pi_detail', 'id,pi_id,qty_pi'), ambilSemua('barang_keluar', 'detail_id,qty,keterangan')]);
            const kirim = {}; kel.filter(x => !/^(NG Diecut|Pindah ke stok pendukung)/i.test(String(x.keterangan || ''))).forEach(x => { kirim[x.detail_id] = (kirim[x.detail_id] || 0) + Number(x.qty || 0); });
            const per = {}; det.forEach(d => { const o = per[d.pi_id] || (per[d.pi_id] = { n: 0, ok: 0 }); o.n++; if (Number(d.qty_pi || 0) > 0 && (kirim[d.id] || 0) >= Number(d.qty_pi)) o.ok++; });
            Object.keys(per).forEach(k => { if (per[k].n > 0 && per[k].ok === per[k].n) piTerpenuhi.add(Number(k)); });
        } catch (e) { piTerpenuhi = new Set(); }
        const sel = document.getElementById('req_pi_select');
        if (sel && !document.getElementById('req_pi_semua')) { sel.insertAdjacentHTML('afterend', '<div style="font-size:12px;margin:4px 0 8px;color:#64748b"><label style="cursor:pointer"><input type="checkbox" id="req_pi_semua" onchange="GP.mods.perm.isiPiSelect()" style="width:auto;margin-right:4px">Tampilkan juga PI yang sudah terpenuhi</label> <span id="req_pi_info"></span></div>'); }
        if (sel && !document.getElementById('req_tambahan')) { const w = document.getElementById('req_pi_semua').parentElement.parentElement; w.insertAdjacentHTML('afterend', '<div style="margin:4px 0 10px;padding:8px 10px;border:1.5px dashed #fb923c;border-radius:10px;background:#fff7ed;font-size:13px"><label style="cursor:pointer"><input type="checkbox" id="req_tambahan" onchange="GP.mods.perm.setTambahan()" style="width:auto;margin-right:4px"><b>➕ Permintaan TAMBAHAN</b> (PI sudah terpenuhi tapi produksi butuh lagi, mis. NG banyak / barang tidak sesuai)</label><div id="req_tambahan_box" style="display:none;margin-top:6px"><select id="req_alasan_tambahan"><option value="">-- Pilih alasan --</option><option>NG banyak</option><option>Barang tidak sesuai yang dikirim</option><option>Kurang kirim</option><option>Rusak / hilang di produksi</option><option>Lainnya (jelaskan di catatan)</option></select></div></div>'); }
        isiPiSelect();
    }
    NS.isiPiSelect = isiPiSelect;
    NS.setTambahan = function () { modeTambahan = document.getElementById('req_tambahan').checked; document.getElementById('req_tambahan_box').style.display = modeTambahan ? '' : 'none'; if (modeTambahan) document.getElementById('req_pi_semua').checked = true; isiPiSelect(); if (document.getElementById('req_pi_select').value) onReqPiChange(); else renderItemRows(); };

    async function onReqPiChange() {
        const piId = document.getElementById('req_pi_select').value;
        piItems = [];
        piSelesaiCount = 0;
        if (!piId) { renderItemRows(); return; }

        document.getElementById('reqItemContainer').innerHTML = '<div class="info-text">⏳ Memuat item PI...</div>';

        const { data: details } = await sb.from('pi_detail').select('*').eq('pi_id', parseInt(piId)).order('id', { ascending: true });
        const ids = (details || []).map(d => d.id);

        const keluarMap = {};   // barang yang benar-benar sudah keluar ke produksi (NG otomatis tidak dihitung)
        const sedangMap = {};   // sudah diminta tapi belum selesai (PENDING / DISETUJUI)
        if (ids.length > 0) {
            const [keluarRes, reqRes] = await Promise.all([
                sb.from('barang_keluar').select('detail_id, qty, keterangan').in('detail_id', ids),
                sb.from('permintaan_produksi').select('detail_id, qty_diminta, approved_qty, status').in('detail_id', ids).in('status', ['PENDING', 'DISETUJUI'])
            ]);
            (keluarRes.data || []).forEach(k => {
                if (!(k.keterangan || '').startsWith('NG ')) {
                    keluarMap[k.detail_id] = (keluarMap[k.detail_id] || 0) + (k.qty || 0);
                }
            });
            (reqRes.data || []).forEach(r => {
                const q = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
                sedangMap[r.detail_id] = (sedangMap[r.detail_id] || 0) + q;
            });
        }

        for (const d of (details || [])) {
            const sudah = keluarMap[d.id] || 0;
            const kurang = (d.qty_pi || 0) - sudah;
            if (kurang <= 0 && !modeTambahan) { piSelesaiCount++; continue; }   // item selesai tidak ditampilkan
            const sedang = sedangMap[d.id] || 0;
            piItems.push({
                id: d.id, brand: d.brand, jenis: d.jenis, paper: d.paper, size: d.size,
                qtyPi: d.qty_pi || 0, sudah, kurang: Math.max(0, kurang), sedang,
                maxMinta: modeTambahan ? 9999999 : Math.max(0, kurang - sedang)
            });
        }
        renderItemRows();
    }

    function renderItemRows() {
        const container = document.getElementById('reqItemContainer');
        if (!container) return;
        const piId = document.getElementById('req_pi_select')?.value;

        if (!piId) {
            container.innerHTML = '<div class="info-text">Pilih No PI dulu. Semua item yang masih kurang akan muncul di sini.</div>';
            return;
        }
        if (piItems.length === 0) {
            container.innerHTML = '<div class="alert alert-success">✅ Semua item di PI ini sudah terpenuhi, tidak ada yang perlu diminta.</div>';
            return;
        }

        let html = modeTambahan ? '<div class="alert" style="background:#fff7ed;border:1.5px solid #fb923c;color:#9a3412;margin-bottom:8px;">➕ <b>MODE PERMINTAAN TAMBAHAN</b> — semua item PI tampil walau sudah terpenuhi. Jumlah di sini <b>di luar Qty PI</b> (mis. karena NG banyak atau barang tidak sesuai). Admin akan melihat tanda TAMBAHAN beserta alasannya.</div>' : '<div class="info-text" style="margin-bottom:8px;">Isi jumlah hanya untuk item yang mau diminta sekarang. Item yang dikosongkan akan dilewati.</div>';
        for (const it of piItems) {
            const habis = it.maxMinta <= 0;
            html += `
                <div class="req-card ${habis ? 'req-card-disabled' : ''}">
                    <div class="req-card-title">${esc(it.brand)} | ${esc(it.jenis)}</div>
                    <div class="req-card-sub">Paper: ${esc(it.paper || '-')} · Size: ${esc(it.size || '-')}</div>
                    <div class="req-stats">
                        <div class="req-stat"><span>Qty PI</span><b>${fmt(it.qtyPi)}</b></div>
                        <div class="req-stat"><span>Sudah Keluar</span><b>${fmt(it.sudah)}</b></div>
                        <div class="req-stat req-stat-kurang"><span>Kurang</span><b>${fmt(it.kurang)}</b></div>
                        ${it.sedang > 0 ? `<div class="req-stat req-stat-sedang"><span>Sedang Diminta</span><b>${fmt(it.sedang)}</b></div>` : ''}
                    </div>
                    ${habis
                        ? '<div class="info-text" style="color:#92400e;">⏳ Seluruh kekurangan sudah diminta dan menunggu diproses gudang.</div>'
                        : `<div class="req-input-row">
                               <input type="number" id="reqQty_${it.id}" min="1" max="${it.maxMinta}" placeholder="${modeTambahan ? 'Jumlah TAMBAHAN yang dibutuhkan' : 'Jumlah diminta (maks ' + fmt(it.maxMinta) + ')'}">
                               ${modeTambahan ? '' : `<button type="button" class="btn-isi" onclick="GP.mods.perm.isiKurang(${it.id})">Isi ${fmt(it.maxMinta)}</button>`}
                           </div>`}
                </div>
            `;
        }
        if (piSelesaiCount > 0) {
            html += `<div class="info-text">✅ ${piSelesaiCount} item lain di PI ini sudah selesai dan tidak ditampilkan.</div>`;
        }
        container.innerHTML = html;
    }

    function isiKurang(id) {
        const it = piItems.find(x => x.id === id);
        const el = document.getElementById('reqQty_' + id);
        if (it && el) el.value = it.maxMinta;
    }

    async function simpanPermintaan() {
        const piId = document.getElementById('req_pi_select').value;
        const tanggalButuh = document.getElementById('req_tanggal').value;
        const catatan = document.getElementById('req_catatan').value;
        const msg = document.getElementById('msgReq');

        if (!piId) { msg.innerHTML = '<div class="alert alert-error">Pilih No PI dulu!</div>'; return; }

        const dipilih = [];
        for (const it of piItems) {
            const el = document.getElementById('reqQty_' + it.id);
            if (!el || el.value === '') continue;
            const qty = parseInt(el.value);
            if (!qty || qty <= 0) { msg.innerHTML = `<div class="alert alert-error">Jumlah untuk ${esc(it.brand)} - ${esc(it.jenis)} tidak valid!</div>`; return; }
            if (qty > it.maxMinta) {
                msg.innerHTML = `<div class="alert alert-error">Jumlah ${esc(it.brand)} - ${esc(it.jenis)} (${fmt(qty)}) melebihi sisa yang boleh diminta (${fmt(it.maxMinta)})!</div>`;
                return;
            }
            dipilih.push({ it, qty });
        }
        if (dipilih.length === 0) {
            msg.innerHTML = '<div class="alert alert-error">Isi jumlah minimal untuk 1 item!</div>';
            return;
        }
        let tagTambahan = '';
        if (modeTambahan) {
            const al = (document.getElementById('req_alasan_tambahan') || {}).value || '';
            if (!al) { msg.innerHTML = '<div class="alert alert-error">Pilih ALASAN permintaan tambahan dulu (NG banyak / barang tidak sesuai / dll).</div>'; return; }
            tagTambahan = '[TAMBAHAN: ' + al + '] ';
            if (!confirm('Permintaan TAMBAHAN di luar Qty PI.\nAlasan: ' + al + '\n\n' + dipilih.map(d => '• ' + d.it.brand + ' ' + d.it.jenis + ': ' + fmt(d.qty)).join('\n') + '\n\nAjukan?')) return;
        }

        const { data: header } = await sb.from('pi_header').select('no_pi').eq('id', piId).single();
        const { data: { user } } = await sb.auth.getUser();
        const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const rows = dipilih.map(({ it, qty }) => ({
            pi_id: parseInt(piId),
            detail_id: it.id,
            no_pi: header?.no_pi || '-',
            brand: it.brand || '-',
            jenis: it.jenis || '-',
            qty_diminta: qty,
            tanggal_dibutuhkan: tanggalButuh || null,
            catatan: ((tagTambahan + (catatan || '')).trim()) || null,
            status: 'PENDING',
            requested_by: user.email,
            batch_id: batchId
        }));

        const { error } = await sb.from('permintaan_produksi').insert(rows);

        if (error) {
            msg.innerHTML = '<div class="alert alert-error">' + esc(error.message) + '</div>';
        } else {
            if (typeof addLog === 'function') {
                try { await addLog('PERMINTAAN PRODUKSI', `${user.email} mengajukan ${rows.length} jenis untuk PI ${header?.no_pi}`); } catch (e) {}
            }
            msg.innerHTML = `<div class="alert alert-success">✅ ${rows.length} permintaan berhasil diajukan! Menunggu persetujuan gudang.</div>`;
            document.getElementById('req_tanggal').value = '';
            document.getElementById('req_catatan').value = '';
            document.getElementById('req_pi_select').value = '';
            piItems = [];
            piSelesaiCount = 0;
            renderItemRows();
            await loadDaftarPermintaan();
        }
    }

    // ============================================================
    // BATAS PERMINTAAN (kurang PI - permintaan lain yang masih berjalan)
    // ============================================================
    async function hitungBatas(detailId, excludeId) {
        const [d, k, rq] = await Promise.all([
            sb.from('pi_detail').select('qty_pi').eq('id', detailId).single(),
            sb.from('barang_keluar').select('qty, keterangan').eq('detail_id', detailId),
            sb.from('permintaan_produksi').select('id, qty_diminta, approved_qty, status').eq('detail_id', detailId).in('status', ['PENDING', 'DISETUJUI'])
        ]);
        const qtyPi = d.data?.qty_pi || 0;
        let sudah = 0;
        (k.data || []).forEach(x => { if (!(x.keterangan || '').startsWith('NG ')) sudah += x.qty || 0; });
        let sedangLain = 0;
        (rq.data || []).forEach(x => {
            if (String(x.id) === String(excludeId)) return;
            sedangLain += x.status === 'DISETUJUI' ? (x.approved_qty || 0) : (x.qty_diminta || 0);
        });
        const kurang = qtyPi - sudah;
        return { qtyPi, sudah, kurang, sedangLain, maxMinta: Math.max(0, kurang - sedangLain) };
    }

    // ============================================================
    // DAFTAR PERMINTAAN
    // ============================================================
    async function loadDaftarPermintaan() {
        const container = document.getElementById('daftarPermintaanList');
        let q = sb.from('permintaan_produksi').select('*')
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .limit(300);
        if (!isAdminUser) q = q.eq('requested_by', currentUserEmail);
        const { data, error } = await q;

        if (error) {
            container.innerHTML = '<div class="info-text">❌ Error: ' + esc(error.message) + '</div>';
            return;
        }
        allRequests = data || [];
        retMap = {};
        try {
            const sid = allRequests.filter(r => r.status === 'SELESAI').map(r => r.id);
            if (sid.length) { const rr = await sb.from('return_produksi').select('permintaan_id,tipe,qty,status').in('permintaan_id', sid);
                (rr.data || []).filter(x => x.status !== 'DITOLAK').forEach(x => { const o = retMap[x.permintaan_id] || (retMap[x.permintaan_id] = {}); o[x.tipe] = (o[x.tipe] || 0) + (x.qty || 0); }); }
        } catch (e) { }

        // Admin: hitung stok gudang untuk item yang masih aktif
        stokMap = {};
        if (isAdminUser) {
            const ids = [...new Set(allRequests.filter(r => ['PENDING', 'DISETUJUI'].includes(r.status)).map(r => r.detail_id))];
            if (ids.length > 0) {
                const [m, k] = await Promise.all([
                    sb.from('barang_masuk').select('detail_id, qty, keterangan').in('detail_id', ids),
                    sb.from('barang_keluar').select('detail_id, qty').in('detail_id', ids)
                ]);
                ids.forEach(id => { stokMap[id] = 0; });
                (m.data || []).filter(x => !String(x.keterangan||'').startsWith('[📄')).forEach(x => { stokMap[x.detail_id] += x.qty || 0; });
                (k.data || []).forEach(x => { stokMap[x.detail_id] -= x.qty || 0; });
            }
        }

        try { manualMap = isAdminUser ? await manualBelumTerhubung(allRequests.filter(r => ['PENDING', 'DISETUJUI'].includes(r.status)).map(r => r.detail_id)) : {}; } catch (e) { manualMap = {}; }
        try { const ids = [...new Set(allRequests.map(r => r.detail_id).filter(Boolean))]; piQty = {}; if (ids.length) { const pr = await sb.from('pi_detail').select('id,qty_pi').in('id', ids); (pr.data || []).forEach(x => piQty[x.id] = x.qty_pi); } } catch (e) { }
        await muatTandaLog();
        renderDaftar(); autoMulai();
        
    }

    function hitungStatus() {
        const c = { all: allRequests.length, aktif: allRequests.filter(r => r.status === 'PENDING' || r.status === 'DISETUJUI').length, PENDING: 0, DISETUJUI: 0, DITOLAK: 0, SELESAI: 0, DIBATALKAN: 0 };
        allRequests.forEach(r => { if (c[r.status] !== undefined) c[r.status]++; });
        c.aktif = allRequests.filter(r => lolosK(r, 'aktif')).length; c.cetak = allRequests.filter(r => lolosK(r, 'cetak')).length; c.arsip = allRequests.filter(r => lolosK(r, 'arsip')).length;
        return c;
    }

    function setStatusFilter(k) {
        activeStatus = k;
        renderDaftar();
    }

    function renderChips() {
        const c = hitungStatus();
        const defs = [['aktif', '🟢 Aktif'], ['cetak', '🖨️ Belum dicetak'], ['arsip', '🗄️ Arsip'], ['all', 'Semua'], ['PENDING', '⏳ Pending'], ['DISETUJUI', '✅ Disetujui'], ['DITOLAK', '❌ Ditolak'], ['DIBATALKAN', '🚫 Dibatalkan']];
        document.getElementById('chipsBar').innerHTML = defs.map(([k, l]) =>
            `<button type="button" class="chip ${activeStatus === k ? 'active' : ''}" onclick="GP.mods.perm.setStatusFilter('${k}')">${l}<span class="n">${c[k]}</span></button>`
        ).join('');

        const info = document.getElementById('ringkasanAdmin');
        if (info) {
            info.innerHTML = (isAdminUser && (c.PENDING + c.DISETUJUI) > 0)
                ? `<div class="alert alert-strip">🔔 ${c.PENDING} menunggu persetujuan · ${c.DISETUJUI} siap diproses</div>`
                : '';
        }
    }

    function stokHtml(r) {
        if (!['PENDING', 'DISETUJUI'].includes(r.status)) return '<span class="sub">-</span>';
        const stok = stokMap[r.detail_id];
        if (stok === undefined) return '<span class="sub">-</span>';
        const butuh = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
        const kurang = stok < butuh;
        return `<b style="color:${kurang ? '#dc2626' : '#065f46'};">${fmt(stok)}</b>${kurang ? '<div class="sub" style="color:#dc2626;">⚠️ kurang</div>' : ''}`;
    }

    function qtyDisetujuiHtml(r) {
        if (r.status === 'DISETUJUI') {
            const beda = r.approved_qty !== r.qty_diminta;
            return `<b${beda ? ' style="color:#b45309;"' : ''}>${fmt(r.approved_qty)}</b>`;
        }
        if (r.status === 'SELESAI') {
            const beda = r.qty_diberikan !== r.qty_diminta;
            return `<b${beda ? ' style="color:#b45309;"' : ''}>${fmt(r.qty_diberikan)}</b><div class="sub">diberikan</div>`;
        }
        return '<span class="sub">-</span>';
    }

    function aksiHtml(r) { return aksiAsli(r) + manualNote(r) + cetakNote(r); }
    function aksiAsli(r) {
        const own = r.requested_by === currentUserEmail;
        if (isAdminUser) {
            if (r.status === 'PENDING') {
                return `<div style="white-space:nowrap;">
                    <input type="number" class="qty-approve-input" id="approveQty_${r.id}" value="${r.qty_diminta}" min="1">
                    <button class="btn-small btn-setujui" onclick="GP.mods.perm.setujuiPermintaan(${r.id})">✅ Setujui</button>
                    <button class="btn-small btn-tolak" onclick="GP.mods.perm.tolakPermintaan(${r.id})">❌ Tolak</button>
                    <button class="btn-small btn-edit" title="Edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️</button>
                    <button class="btn-small btn-batal" title="Batalkan" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫</button>
                </div>`;
            }
            if (r.status === 'DISETUJUI') {
                return `<div style="white-space:nowrap;">
                    <button class="btn-small btn-proses" onclick="GP.mods.perm.prosesPermintaan(${r.id})">🚚 Proses (${fmt(r.approved_qty)})</button>
                    <button class="btn-small btn-edit" title="Edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️</button>
                    <button class="btn-small btn-batal" title="Batalkan" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫</button>
                </div>`;
            }
            if (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') {
                return `<div style="white-space:nowrap;">
                    <button class="btn-small btn-buka" onclick="GP.mods.perm.bukaKembali(${r.id})">🔄 Buka Kembali</button>
                    <button class="btn-small btn-hapus" title="Hapus permanen" onclick="GP.mods.perm.hapusPermintaan(${r.id})">🗑️</button>
                </div>`;
            }
            return `<div style="white-space:nowrap;">
                ${selesaiAksi(r)}
                <button class="btn-small btn-hapus" title="Hapus permanen" onclick="GP.mods.perm.hapusPermintaan(${r.id})">🗑️</button>
            </div>`;
        }
        // leader
        if (r.status === 'PENDING' && own) {
            return `<div style="white-space:nowrap;">
                <button class="btn-small btn-edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️ Edit</button>
                <button class="btn-small btn-batal" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫 Batalkan</button>
            </div>`;
        }
        if (r.status === 'PENDING') return '<span class="sub">Menunggu persetujuan gudang</span>';
        if (r.status === 'DISETUJUI') return '<span class="sub">Disetujui, menunggu diproses gudang</span>';
        if (r.status === 'SELESAI') return selesaiAksi(r);
        return '<span class="sub">-</span>';
    }

    function layarHP() {
        return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px)').matches;
    }

    function renderCards(rows) {
        let html = '';
        for (const r of rows) {
            let lbl = 'Disetujui', val = '-', beda = false;
            if (r.status === 'DISETUJUI') { val = fmt(r.approved_qty); beda = r.approved_qty !== r.qty_diminta; }
            else if (r.status === 'SELESAI') { lbl = 'Diberikan'; val = fmt(r.qty_diberikan); beda = r.qty_diberikan !== r.qty_diminta; }
            const alasan = (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') && r.alasan_tolak
                ? `<div class="req-list-note" style="color:#991b1b;">Alasan: ${esc(r.alasan_tolak)}</div>` : '';
            const catatan = catBersih(r.catatan) ? `<div class="req-list-note">📝 ${esc(catBersih(r.catatan))}</div>` : '';
            html += `<div class="req-list-card">
                <div class="req-list-head">
                    <div><div class="req-list-pi">${esc(r.no_pi)}</div><div class="req-list-barang">${esc(r.brand)} | ${esc(r.jenis)}</div></div>
                    <span class="status-badge status-${esc(String(r.status).toLowerCase())}">${STATUS_LABEL[r.status] || esc(r.status)}</span>
                </div>
                <div class="req-list-grid">
                    <div><span>Diminta</span><b>${fmt(r.qty_diminta)}</b></div>
                    <div><span>${lbl}</span><b${beda ? ' style="color:#b45309;"' : ''}>${val}</b></div>
                    ${isAdminUser ? `<div><span>Stok Gudang</span>${stokHtml(r)}</div>` : ''}
                    <div><span>Butuh Tgl</span><b>${fmtTanggal(r.tanggal_dibutuhkan)}</b></div>
                </div>
                <div class="req-list-meta">Diajukan ${fmtWaktu(r.created_at)}${isAdminUser ? ' oleh ' + esc(namaPendek(r.requested_by)) : ''}</div>
                ${catatan}${alasan}
                <div class="req-list-aksi">${aksiHtml(r)}</div>
            </div>`;
        }
        return html;
    }

    function renderDaftar() {
        renderChips();
        const container = document.getElementById('daftarPermintaanList');
        let rp = document.getElementById('ringkasanPI'); if (!rp) { rp = document.createElement('div'); rp.id = 'ringkasanPI'; container.parentNode.insertBefore(rp, container); }
        rp.innerHTML = activeStatus === 'arsip' ? '' : ringkasanPI();
        const cari = (document.getElementById('searchReq')?.value || '').toLowerCase().trim();

        const rows = allRequests.filter(r => {
            if (!lolosTab(r)) return false;
            if (!cari) return true;
            return [r.no_pi, r.brand, r.jenis, r.requested_by, r.catatan].join(' ').toLowerCase().includes(cari);
        });

        if (rows.length === 0) {
            container.innerHTML = '<div class="info-text" style="padding:15px;text-align:center;">' + (activeStatus === 'aktif' ? '✅ Tidak ada yang perlu dikerjakan atau dicetak. Permintaan yang sudah selesai dan dicetak ada di tab 🗄️ Arsip.' : 'Tidak ada permintaan') + '</div>';
            return;
        }

        if (layarHP()) {
            container.innerHTML = renderCards(rows);
            return;
        }

        let html = '<div class="table-wrapper"><table><thead><tr>' +
            '<th>Diajukan</th><th>PI / Barang</th><th>Diminta</th><th>Disetujui</th>' +
            (isAdminUser ? '<th>Stok Gudang</th>' : '') +
            '<th>Butuh Tgl</th><th>Catatan</th><th>Status</th><th>Aksi</th>' +
            '</tr></thead><tbody>';

        for (const r of rows) {
            const alasan = (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') && r.alasan_tolak
                ? `<div class="sub" style="color:#991b1b;">Alasan: ${esc(r.alasan_tolak)}</div>` : '';
            html += `<tr>
                <td>${fmtWaktu(r.created_at)}${isAdminUser ? `<div class="sub">${esc(namaPendek(r.requested_by))}</div>` : ''}</td>
                <td><b>${esc(r.no_pi)}</b><div class="sub">${esc(r.brand)} | ${esc(r.jenis)}</div></td>
                <td>${fmt(r.qty_diminta)}</td>
                <td>${qtyDisetujuiHtml(r)}</td>
                ${isAdminUser ? `<td>${stokHtml(r)}</td>` : ''}
                <td>${fmtTanggal(r.tanggal_dibutuhkan)}</td>
                <td class="catatan">${esc(catBersih(r.catatan) || '-')}</td>
                <td><span class="status-badge status-${esc(String(r.status).toLowerCase())}">${STATUS_LABEL[r.status] || esc(r.status)}</span>${alasan}</td>
                <td>${aksiHtml(r)}</td>
            </tr>`;
        }
        html += '</tbody></table></div>';
        container.innerHTML = html;
    }

    // ============================================================
    // AKSI (dengan penjagaan status supaya tidak bentrok)
    // ============================================================
    async function ubahStatus(id, dariStatus, patch, logAksi, logDetail) {
        const { data, error } = await sb.from('permintaan_produksi').update(patch).eq('id', id).in('status', dariStatus).select();
        if (error) { alert('Gagal: ' + error.message); return false; }
        if (!data || data.length === 0) {
            alert('Status permintaan ini sudah berubah (mungkin sudah diproses atau dibatalkan). Daftar akan dimuat ulang.');
            await loadDaftarPermintaan();
            return false;
        }
        if (typeof addLog === 'function') {
            try { await addLog(logAksi, logDetail); } catch (e) {}
        }
        await loadDaftarPermintaan();
        return true;
    }

    async function setujuiPermintaan(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        const approvedQty = parseInt(document.getElementById('approveQty_' + id).value);
        if (!approvedQty || approvedQty <= 0) { alert('Qty disetujui tidak valid!'); return; }

        const batas = await hitungBatas(r.detail_id, id);
        let pesan = `Setujui "${r.brand} - ${r.jenis}" sebanyak ${fmt(approvedQty)}?`;
        if (approvedQty !== r.qty_diminta) pesan += `\n(Beda dari yang diminta: ${fmt(r.qty_diminta)})`;
        if (approvedQty > batas.maxMinta) pesan += `\n\n⚠️ Melebihi batas kekurangan PI (maks ${fmt(batas.maxMinta)}).`;
        const stok = stokMap[r.detail_id];
        if (stok !== undefined && approvedQty > stok) pesan += `\n⚠️ Stok gudang saat ini hanya ${fmt(stok)}.`;
        if (!confirm(pesan)) return;

        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['PENDING'], {
            status: 'DISETUJUI', approved_qty: approvedQty, approved_by: user.email, approved_at: new Date().toISOString()
        }, 'SETUJUI PERMINTAAN', `${user.email} menyetujui permintaan #${id} (${r.brand} - ${r.jenis}) sebanyak ${approvedQty}`);
    }

    async function tolakPermintaan(id) {
        const alasan = prompt('Alasan menolak permintaan ini?');
        if (alasan === null) return;
        if (!alasan.trim()) { alert('Alasan wajib diisi!'); return; }
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['PENDING'], {
            status: 'DITOLAK', alasan_tolak: alasan.trim(), approved_by: user.email, approved_at: new Date().toISOString()
        }, 'TOLAK PERMINTAAN', `${user.email} menolak permintaan #${id}: ${alasan.trim()}`);
    }

    async function batalkanPermintaan(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Batalkan permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)})?`)) return;

        let alasan = null;
        if (isAdminUser && r.requested_by !== currentUserEmail) {
            alasan = prompt('Alasan pembatalan (opsional, akan terlihat oleh pemohon):');
            if (alasan === null) return;
        }
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, isAdminUser ? ['PENDING', 'DISETUJUI'] : ['PENDING'], {
            status: 'DIBATALKAN', alasan_tolak: (alasan && alasan.trim()) ? alasan.trim() : null
        }, 'BATAL PERMINTAAN', `${user.email} membatalkan permintaan #${id} (${r.brand} - ${r.jenis})`);
    }

    async function bukaKembali(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Buka kembali permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)}) menjadi PENDING?`)) return;
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['DITOLAK', 'DIBATALKAN'], {
            status: 'PENDING', alasan_tolak: null, approved_qty: null, approved_by: null, approved_at: null
        }, 'BUKA KEMBALI PERMINTAAN', `${user.email} membuka kembali permintaan #${id} (${r.brand} - ${r.jenis})`);
    }



    // ============================================================
    // HAPUS PERMANEN (khusus admin)
    // ============================================================
    async function hapusPermintaan(id) {
        if (!isAdminUser || !id) return;
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) {
            alert('Permintaan tidak ditemukan (mungkin sudah dihapus). Daftar akan dimuat ulang.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        let pesan = `HAPUS PERMANEN permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)}) dari ${namaPendek(r.requested_by)}?\n\nData tidak bisa dikembalikan.`;
        if (r.status === 'SELESAI') {
            pesan += '\n\n⚠️ Permintaan ini sudah SELESAI. Catatan Barang Keluar-nya TIDAK ikut terhapus. Kalau itu juga data uji coba, hapus juga di histori Barang Keluar.';
        }
        if (!confirm(pesan)) return;

        const { data: terhapus, error } = await sb.from('permintaan_produksi').delete().eq('id', id).select();
        if (error) { alert('Gagal menghapus: ' + error.message); return; }
        if (!terhapus || terhapus.length === 0) {
            alert('Tidak ada data yang terhapus (kemungkinan ditolak oleh aturan akses database). Pastikan akun ini admin.');
            return;
        }

        const { data: { user } } = await sb.auth.getUser();
        if (typeof addLog === 'function') {
            try { await addLog('HAPUS PERMINTAAN', `${user.email} menghapus permintaan #${id} (${r.brand} - ${r.jenis}, ${r.qty_diminta}, status ${r.status})`); } catch (e) {}
        }
        tutupEdit();
        await loadDaftarPermintaan();
    }

    // ============================================================
    // EDIT
    // ============================================================
    async function bukaEdit(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        const own = r.requested_by === currentUserEmail;
        const boleh = isAdminUser ? ['PENDING', 'DISETUJUI'].includes(r.status) : (own && r.status === 'PENDING');
        if (!boleh) {
            alert('Permintaan ini sudah tidak bisa diedit (status: ' + r.status + ').');
            await loadDaftarPermintaan();
            return;
        }

        editingId = id;
        editStatus = r.status;
        editMode = r.status === 'DISETUJUI' ? 'disetujui' : 'diminta';
        editBatas = null;

        document.getElementById('editInfo').innerHTML =
            `<b>${esc(r.no_pi)}</b> · ${esc(r.brand)} | ${esc(r.jenis)} · Diminta: ${fmt(r.qty_diminta)}` +
            (r.status === 'DISETUJUI' ? ` · Disetujui: ${fmt(r.approved_qty)}` : '');
        document.getElementById('editQtyLabel').textContent = editMode === 'disetujui' ? 'Jumlah disetujui' : 'Jumlah diminta';
        document.getElementById('editQty').value = editMode === 'disetujui' ? r.approved_qty : r.qty_diminta;
        document.getElementById('editTanggal').value = r.tanggal_dibutuhkan || '';
        document.getElementById('editCatatan').value = r.catatan || '';
        document.getElementById('editMsg').innerHTML = '';
        document.getElementById('editBatas').textContent = 'Menghitung batas...';
        document.getElementById('btnHapusEdit').style.display = isAdminUser ? 'inline-block' : 'none';
        document.getElementById('editModal').style.display = 'flex';

        editBatas = await hitungBatas(r.detail_id, r.id);
        document.getElementById('editBatas').innerHTML =
            `Qty PI: ${fmt(editBatas.qtyPi)} · Sudah keluar: ${fmt(editBatas.sudah)} · Kurang: <b>${fmt(editBatas.kurang)}</b> · ` +
            `Permintaan lain yang berjalan: ${fmt(editBatas.sedangLain)} · <b>Maks: ${fmt(editBatas.maxMinta)}</b>`;
    }

    function tutupEdit() {
        document.getElementById('editModal').style.display = 'none';
        editingId = null;
    }

    async function simpanEdit() {
        if (!editingId) return;
        const msg = document.getElementById('editMsg');
        const qty = parseInt(document.getElementById('editQty').value);
        const tanggal = document.getElementById('editTanggal').value || null;
        const catatan = document.getElementById('editCatatan').value.trim();

        if (!qty || qty <= 0) { msg.innerHTML = '<div class="alert alert-error">Jumlah harus lebih dari 0!</div>'; return; }

        const { data: cur } = await sb.from('permintaan_produksi').select('*').eq('id', editingId).single();
        if (!cur || cur.status !== editStatus) {
            alert('Status permintaan sudah berubah, edit dibatalkan. Daftar akan dimuat ulang.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        if (!editBatas) editBatas = await hitungBatas(cur.detail_id, cur.id);
        if (qty > editBatas.maxMinta) {
            if (!isAdminUser) {
                msg.innerHTML = `<div class="alert alert-error">Jumlah ${fmt(qty)} melebihi batas yang boleh diminta (${fmt(editBatas.maxMinta)}).</div>`;
                return;
            }
            if (!confirm(`Jumlah ${fmt(qty)} melebihi batas kekurangan PI (maks ${fmt(editBatas.maxMinta)}). Tetap simpan?`)) return;
        }

        const patch = { tanggal_dibutuhkan: tanggal, catatan: catatan || null };
        if (editMode === 'disetujui') patch.approved_qty = qty; else patch.qty_diminta = qty;

        const { data, error } = await sb.from('permintaan_produksi').update(patch).eq('id', editingId).eq('status', editStatus).select();
        if (error) { msg.innerHTML = '<div class="alert alert-error">' + esc(error.message) + '</div>'; return; }
        if (!data || data.length === 0) {
            alert('Status permintaan sudah berubah, edit tidak tersimpan.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        const { data: { user } } = await sb.auth.getUser();
        if (typeof addLog === 'function') {
            try { await addLog('EDIT PERMINTAAN', `${user.email} mengubah permintaan #${editingId} (${cur.brand} - ${cur.jenis}) jumlah ${editMode === 'disetujui' ? cur.approved_qty : cur.qty_diminta} → ${qty}`); } catch (e) {}
        }
        tutupEdit();
        await loadDaftarPermintaan();
    }

    // ============================================================
    // HALAMAN
    // ============================================================
    async function loadHalaman() {
        document.getElementById('gpMain').innerHTML = `
            <div class="card">
                <div class="card-title">🙋 Ajukan Permintaan Barang</div>
                <div id="msgReq"></div>

                <label>Pilih No PI</label>
                <select id="req_pi_select" onchange="GP.mods.perm.onReqPiChange()">
                    <option value="">Loading...</option>
                </select>

                <label>Item di PI ini</label>
                <div id="reqItemContainer"></div>

                <label>Tanggal Dibutuhkan (opsional)</label>
                <input type="date" id="req_tanggal">

                <label>Catatan (opsional, berlaku untuk semua item di atas)</label>
                <textarea id="req_catatan" placeholder="Contoh: untuk line A, urgent, dll."></textarea>

                <button onclick="GP.mods.perm.simpanPermintaan()">🙋 Ajukan Permintaan</button>
                <span class="info-text">📌 Semua item PI yang masih kurang muncul otomatis. "Sudah Keluar" hanya menghitung barang yang benar-benar sudah diserahkan ke produksi. Setiap item disetujui/ditolak terpisah oleh gudang.</span>
            </div>

            <div class="card">
                <div class="card-title">
                    <span>${isAdminUser ? '📋 Daftar Permintaan (semua pemohon)' : '📋 Permintaan Saya'}</span>
                    <button type="button" class="btn-refresh" onclick="GP.mods.perm.loadDaftarPermintaan()">🔄 Refresh</button>
                </div>
                <div id="ringkasanAdmin"></div>
                <div id="chipsBar" class="chips"></div>
                <input type="text" id="searchReq" class="search-input" placeholder="🔍 Cari No PI, brand, jenis${isAdminUser ? ', pemohon' : ''}..." oninput="GP.mods.perm.renderDaftar()">
                <div id="daftarPermintaanList">
                    <div class="info-text">⏳ Memuat...</div>
                </div>
            </div>
        `;
        renderItemRows();

        // Ganti tampilan tabel <-> kartu otomatis saat ukuran layar berubah (mis. HP diputar)
        if (typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(max-width: 700px)');
            const saatBerubah = () => { if (allRequests.length) renderDaftar(); };
            if (mq.addEventListener) mq.addEventListener('change', saatBerubah);
            else if (mq.addListener) mq.addListener(saatBerubah);
        }

        await loadPiList();
        await loadDaftarPermintaan();
    }

    async function prosesPermintaan(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        if (r.status !== 'DISETUJUI') {
            alert('Permintaan ini tidak lagi berstatus DISETUJUI (status sekarang: ' + r.status + ').');
            await loadDaftarPermintaan();
            return;
        }
        const [m, k] = await Promise.all([
            sb.from('barang_masuk').select('qty,keterangan').eq('detail_id', r.detail_id),
            sb.from('barang_keluar').select('qty').eq('detail_id', r.detail_id)
        ]);
        let stok = 0;
        (m.data || []).filter(x => !String(x.keterangan||'').startsWith('[📄')).forEach(x => stok += x.qty || 0);
        (k.data || []).forEach(x => stok -= x.qty || 0);
        { const mm = (await manualBelumTerhubung([r.detail_id]))[r.detail_id] || 0;
          if (mm > 0 && !confirm(`⚠️ PERHATIAN\n\nUntuk item ini sudah ada Barang Keluar MANUAL ${fmt(mm)} pcs yang belum terhubung ke permintaan.\n\nKalau barang itu memang pengiriman untuk permintaan ini, JANGAN diproses lagi (stok akan terpotong dobel). Pilih Batal, lalu klik "Sudah dikirim manual".\n\nOK = tetap Proses (mengeluarkan lagi).`)) return; }
        const def = Math.min(r.approved_qty || 0, Math.max(stok, 0));
        const s = prompt(`Serahkan berapa untuk "${r.brand} - ${r.jenis}" (PI ${r.no_pi})?\n\nDisetujui: ${fmt(r.approved_qty)}\nStok gudang saat ini: ${fmt(stok)}`, def > 0 ? def : r.approved_qty);
        if (s === null) return;
        const qty = parseInt(s);
        if (!qty || qty <= 0) { alert('Jumlah tidak valid!'); return; }
        if (qty > stok && !confirm(`Stok gudang hanya ${fmt(stok)}. Tetap serahkan ${fmt(qty)}? (stok akan minus)`)) return;
        const sisaP = (r.approved_qty || 0) - qty;
        let partial = false;
        if (sisaP > 0) {
            if (confirm(`Diserahkan ${fmt(qty)} dari ${fmt(r.approved_qty)} yang disetujui.\n\nOK = KIRIM SEBAGIAN (PARTIAL): sisa ${fmt(sisaP)} tetap menunggu dan dikirim di pengiriman berikutnya.\nBatal = pilihan lain.`)) partial = true;
            else if (!confirm(`Tutup permintaan dengan ${fmt(qty)} saja? Sisa ${fmt(sisaP)} dianggap tidak dikirim.`)) return;
        } else if (qty !== r.approved_qty && !confirm(`Jumlah (${fmt(qty)}) berbeda dari yang disetujui (${fmt(r.approved_qty)}). Lanjutkan?`)) return;
        const { data: { user } } = await sb.auth.getUser();
        const today = new Date().toISOString().split('T')[0];
        /* tanggal histori = tanggal DIBUTUHKAN (barang sudah keluar saat itu); tanggal input asli dicatat di keterangan */
        const tglButuh = /^\d{4}-\d{2}-\d{2}$/.test(String(r.tanggal_dibutuhkan || '').slice(0, 10)) ? String(r.tanggal_dibutuhkan).slice(0, 10) : '';
        const tglKeluar = (tglButuh && tglButuh < today) ? tglButuh : today;
        const infoInput = tglKeluar !== today ? ' · diinput ' + today.split('-').reverse().join('/') : '';
        const ins = await sb.from('barang_keluar').insert([{
            detail_id: r.detail_id, tanggal: tglKeluar, qty: qty,
            keterangan: `Permintaan produksi #${r.id} (${namaPendek(r.requested_by)})${infoInput}`, created_by: user.email
        }]).select();
        if (ins.error) { alert('Gagal mencatat barang keluar: ' + ins.error.message); return; }
        const upd = await sb.from('permintaan_produksi').update({
            status: 'SELESAI', qty_diberikan: qty, processed_by: user.email, processed_at: new Date().toISOString()
        }).eq('id', id).eq('status', 'DISETUJUI').select();
        if (upd.error || !upd.data || upd.data.length === 0) {
            const bid = ins.data && ins.data[0] && ins.data[0].id;
            if (bid) await sb.from('barang_keluar').delete().eq('id', bid);
            alert('Gagal memperbarui status permintaan' + (upd.error ? ': ' + upd.error.message : ' (status sudah berubah)') + '. Catatan barang keluar dibatalkan.');
            await loadDaftarPermintaan();
            return;
        }
        if (partial) {
            const baru = { pi_id: r.pi_id, detail_id: r.detail_id, no_pi: r.no_pi, brand: r.brand, jenis: r.jenis, qty_diminta: sisaP, approved_qty: sisaP, tanggal_dibutuhkan: r.tanggal_dibutuhkan,
                catatan: (catBersih(r.catatan) ? catBersih(r.catatan) + ' · ' : '') + `Sisa pengiriman partial dari #${r.id}`, status: 'DISETUJUI', requested_by: r.requested_by, batch_id: r.batch_id, approved_by: r.approved_by, approved_at: r.approved_at, parent_id: r.id };
            let i2 = await sb.from('permintaan_produksi').insert([baru]);
            if (i2.error && /parent_id/.test(i2.error.message || '')) { delete baru.parent_id; i2 = await sb.from('permintaan_produksi').insert([baru]); }
            if (i2.error) alert('⚠️ Pengiriman ' + fmt(qty) + ' tercatat, tetapi sisa ' + fmt(sisaP) + ' gagal dibuat otomatis: ' + i2.error.message + '\nBuat permintaan sisa secara manual.');
        }
        addLog('PROSES PERMINTAAN', `${user.email} menyerahkan ${qty}${partial ? ' (PARTIAL, sisa ' + sisaP + ')' : ''} untuk permintaan #${id} (${r.brand} - ${r.jenis})`);
        await loadDaftarPermintaan();
    }

    // ===== Bukti serah terima ke Produksi (1 bukti = 1 PI, banyak item) + konfirmasi Terima + pengiriman partial =====
    let retMap = {};
    let manualMap = {};
    const hariKey = iso => { const d = new Date(iso); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
    function grupBukti(r) {
        const k = hariKey(r.processed_at);
        /* satu nota = satu hari + satu pengajuan (batch_id) + satu "gelombang cetak": item yang sudah dicetak (stempel waktu sama) tidak bercampur dengan item yang belum dicetak */
        const stp = x => { const t = tanda(x); return t ? String(t[2] || t[1] || 'x') : ''; };
        const sr = stp(r);
        return allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && hariKey(x.processed_at) === k && stp(x) === sr && (x.batch_id || '') === (r.batch_id || '')).sort((a, b) => a.id - b.id);
    }
    const bstNo = r => { const g = grupBukti(r); return 'BST-' + hariKey(r.processed_at) + '-' + String(g.length ? g[0].id : r.id).padStart(4, '0'); };
    const anak = r => allRequests.filter(x => x.id !== r.id && x.status !== 'DIBATALKAN' && x.status !== 'DITOLAK' && (x.parent_id === r.id || (x.catatan || '').includes('partial dari #' + r.id + '')));
    const sisaPartial = r => anak(r).reduce((a, x) => a + (x.approved_qty || x.qty_diminta || 0), 0);
    function selesaiAksi(r) {
        const own = r.requested_by === currentUserEmail;
        const g = grupBukti(r);
        const ret = retMap[r.id];
        const retTxt = ret ? `<div class="sub" style="color:#b45309;">↩ Return: ${ret.NG ? 'NG ' + fmt(ret.NG) : ''}${ret.NG && ret.KURANG ? ' · ' : ''}${ret.KURANG ? 'Kurang ' + fmt(ret.KURANG) : ''}</div>` : '';
        const sp = sisaPartial(r);
        const partTxt = sp > 0 ? `<div class="sub" style="color:#1d4ed8;">📦 Partial — sisa ${fmt(sp)} menyusul</div>` : '';
        const trm = r.diterima_at
            ? `<div class="sub" style="color:#166534;">✅ Diterima ${esc(namaPendek(r.diterima_oleh))} · ${fmtWaktu(r.diterima_at)}</div>`
            : `<div class="sub" style="color:#b45309;">⏳ Belum dikonfirmasi penerima</div>`;
        const belum = g.filter(x => !x.diterima_at).length;
        const btnCat = (r.diterima_at && (own || isAdminUser)) ? ` <button class="btn-small btn-edit" onclick="GP.mods.perm.catatLeader(${r.id})">📝 Catatan</button>` : '';
        const btnTerima = (!r.diterima_at && (own || isAdminUser)) ? `<button class="btn-small btn-proses" onclick="GP.mods.perm.terimaPermintaan(${r.id})">✅ Terima${g.length > 1 ? ' semua (' + belum + ' item)' : ' barang'}</button>` : '';
        return `<div style="white-space:normal;">
            <div class="sub">${bstNo(r)}${g.length > 1 ? ' · ' + g.length + ' item' : ''} · diserahkan ${fmtWaktu(r.processed_at)}${r.processed_by ? ' oleh ' + esc(namaPendek(r.processed_by)) : ''}</div>
            ${trm}${catLeaderTxt(r)}${partTxt}${retTxt}${String(r.catatan || '').includes(MANUAL_TAG) ? '<div class="sub" style="color:#475569;">✋ Dikirim manual (tercatat lewat Barang Keluar)</div>' : ''}
            <div style="margin-top:4px;white-space:nowrap;">${btnTerima}${btnCat} <button class="btn-small btn-edit" onclick="GP.mods.perm.cetakBukti(${r.id})">🖨️ Bukti${g.length > 1 ? ' (' + g.length + ' item)' : ''}</button>${isAdminUser ? ' <button class="btn-small btn-edit" onclick="GP.mods.perm.editSelesai(' + r.id + ')" title="Ubah jumlah (salah input)">✏️ Edit jumlah</button>' : ''}</div></div>`;
    }
    async function terimaPermintaan(id) {
        const r = allRequests.find(x => x.id === id); if (!r) return;
        const g = grupBukti(r).filter(x => !x.diterima_at);
        const daftar = g.map(x => `• ${x.jenis}: ${fmt(x.qty_diberikan)}`).join('\n');
        if (!confirm(`Konfirmasi: kamu SUDAH MENERIMA barang berikut (PI ${r.no_pi})?\n\n${daftar}\n\nHitung dulu barangnya. Kalau ada yang NG atau kurang, ajukan di menu Return Produksi setelah ini.`)) return;
        const catLeader = prompt('Ada kejanggalan pada barang yang diterima?\n(mis. jumlah kurang, ada NG, salah jenis/ukuran)\n\nTulis di sini, atau kosongkan kalau semuanya sesuai:', ''); if (catLeader === null) return;
        let gagal = '';
        for (const x of g) {
            const { error } = await sb.rpc('terima_permintaan_produksi', { p_id: x.id });
            if (error) { gagal = error.message; break; }
        }
        if (gagal) { alert('❌ ' + gagal + '\n\nKalau pesannya "function ... not found", jalankan dulu file supabase_gudang_serah_produksi.sql di Supabase Gudang Pro.'); await loadDaftarPermintaan(); return; }
        if (String(catLeader || '').trim()) { for (const x of g) { const c = await sb.rpc('catat_kejanggalan_produksi', { p_id: x.id, p_teks: catLeader }); if (c.error) { alert('Barang tercatat DITERIMA, tapi catatan gagal disimpan: ' + c.error.message + '\n\nJalankan dulu tambahan SQL di supabase_gudang_serah_produksi.sql (Supabase Gudang Pro).'); break; } } }
        addLog('TERIMA BARANG PRODUKSI', `${currentUserEmail} menerima ${g.length} item PI ${r.no_pi} (${bstNo(r)})`);
        showToast('Penerimaan barang tercatat', 'success');
        await loadDaftarPermintaan();
    }
function fitNota(w){ try{ const d=w.document, hs=[...d.querySelectorAll('.hal')], fs=[...d.querySelectorAll('.fit')]; if(!hs.length) return;
        const cs=w.getComputedStyle(hs[0]); const avail=hs[0].clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-3;
        let sc=1; fs.forEach(f=>{ if(f.offsetHeight>avail) sc=Math.min(sc,avail/f.offsetHeight); });
        if(sc<1) fs.forEach(f=>{ f.style.transformOrigin='top left'; f.style.transform='scale('+sc+')'; f.style.width=(100/sc)+'%'; }); }catch(e){} }
    async function cetakBukti(id) {
        const r = allRequests.find(x => x.id === id); if (!r) return;
        let g = grupBukti(r);
        {   // item lain dari PI & peminta yang sama, hari lain, yang BELUM pernah dicetak -> tawarkan dicetak gabungan
            const idG = new Set(g.map(x => x.id));
            const lain = allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && !idG.has(x.id) && !sudahCetak(x)).sort((a, b) => a.id - b.id);
            if (lain.length) {
                const perHari = {}; lain.forEach(x => { const k = fmtWaktu(x.processed_at).split(',')[0]; perHari[k] = (perHari[k] || 0) + 1; });
                if (confirm(`PI ${r.no_pi} masih punya ${lain.length} item lain yang BELUM dicetak (tanggal berbeda):\n` + Object.keys(perHari).map(k => `• ${k}: ${perHari[k]} item`).join('\n') + `\n\nOK = cetak GABUNGAN (${g.length + lain.length} item) dalam satu nota.\nBatal = cetak hanya ${g.length} item tanggal ini.\n(Item yang sudah pernah dicetak tidak ikut.)`)) g = g.concat(lain).sort((a, b) => a.id - b.id);
            }
        }
        {   // item lain di hari yang sama yang SUDAH dicetak (nota terpisah) -> tawarkan digabung jadi satu nota (cetak ulang)
            const idG2 = new Set(g.map(x => x.id)), kHari = hariKey(r.processed_at);
            const sama = allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && hariKey(x.processed_at) === kHari && !idG2.has(x.id)).sort((a, b) => a.id - b.id);
            if (sama.length) {
                const daftar = sama.map(x => '• ' + (x.jenis || '-') + ' (' + fmt(x.qty_diberikan) + ')').join('\n');
                if (confirm(`PI ${r.no_pi} hari ini punya ${sama.length} item lain yang sudah dicetak di nota terpisah:\n${daftar}\n\nOK = GABUNGKAN semua jadi 1 nota (${g.length + sama.length} item).\nBatal = cetak ${g.length} item ini saja.`)) g = g.concat(sama).sort((a, b) => a.id - b.id);
            }
        }
        const no = 'BST-' + hariKey(g[0].processed_at) + '-' + String(g[0].id).padStart(4, '0');
        /* tanggal KELUAR tiap item = tanggal dibutuhkan (jika lebih awal dari tanggal input), selain itu tanggal serah */
        const kunciKeluar = x => { const p = hariKey(x.processed_at), b = String(x.tanggal_dibutuhkan || '').slice(0, 10).replace(/-/g, ''); return (/^\d{8}$/.test(b) && b < p) ? b : p; };
        const tglPendek = k => k.slice(6, 8) + '/' + k.slice(4, 6) + '/' + k.slice(2, 4);
        g = g.slice().sort((a, b) => kunciKeluar(a).localeCompare(kunciKeluar(b)) || a.id - b.id);
        const hariUnik = [...new Set(g.map(kunciKeluar))];
        const waktuTxt = hariUnik.length > 1 ? tglPendek(hariUnik[0]) + ' s/d ' + tglPendek(hariUnik[hariUnik.length - 1]) : tglPendek(hariUnik[0]);
        const perTgl = hariUnik.map(k => ({ k, n: g.filter(x => kunciKeluar(x) === k).length, q: g.filter(x => kunciKeluar(x) === k).reduce((a, x) => a + (x.qty_diberikan || 0), 0) }));
        const kk = 'bst_ket_' + no; let ket = ''; try { ket = localStorage.getItem(kk) || ''; } catch (e) { }
        const jawab = prompt('Keterangan yang mau dicetak di nota (boleh dikosongkan):', ket); if (jawab === null) return;
        ket = jawab.trim(); try { localStorage.setItem(kk, ket); } catch (e) { }
        /* brand = nama di dalam kurung pada No. PI (tanpa "PO#..."), mis. "335.11.26.ZPD (HIGH PROFILE)" -> HIGH PROFILE; cadangan: brand item yang paling sering muncul */
        const dalamKurung = ((/\(([^)]+)\)/.exec(String(r.no_pi || '')) || [])[1] || '').replace(/\s*PO\s*#.*$/i, '').trim();
        const cnt = {}; g.forEach(x => { const b = String(x.brand || '').trim(); if (b) cnt[b] = (cnt[b] || 0) + 1; });
        const brands = dalamKurung || Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0] || '';
        const diterimaOleh = (g.find(x => x.diterima_oleh) || {}).diterima_oleh, diterimaAt = (g.find(x => x.diterima_at) || {}).diterima_at;
        /* nama penerima: kalau sama dengan penyerah (mis. permintaan dibuat/diterima dari akun Admin), tanyakan nama Leader Produksi yang sebenarnya */
        let namaTerima = namaPendek(diterimaOleh || r.requested_by);
        if (namaTerima === namaPendek(r.processed_by)) {
            let simpan = ''; try { simpan = localStorage.getItem('gp_leader_prod') || ''; } catch (e) { }
            const jwb = prompt(`Penerima tercatat "${namaTerima}" (sama dengan penyerah).\nKetik nama Leader Produksi yang menerima barang (mis. wismo).\nKosongkan = tetap "${namaTerima}".`, simpan);
            if (jwb && jwb.trim()) { namaTerima = jwb.trim(); try { localStorage.setItem('gp_leader_prod', namaTerima); } catch (e) { } }
        }
        const semuaTerima = g.every(x => x.diterima_at);
        const total = g.reduce((a, x) => a + (x.qty_diberikan || 0), 0);
        const baris = g.map((x, i) => {
            const sp = sisaPartial(x), rt = retMap[x.id] || {};
            const ket = [x.qty_diberikan !== x.qty_diminta ? (sp > 0 ? 'PARTIAL, sisa ' + fmt(sp) + ' menyusul' : 'berbeda dari permintaan') : 'sesuai', rt.NG ? 'NG ' + fmt(rt.NG) : '', rt.KURANG ? 'kurang ' + fmt(rt.KURANG) : ''].filter(Boolean).join(' · ');
            const cat = (x.qty_diberikan !== x.qty_diminta || rt.NG || rt.KURANG) ? `<div style="font-size:8px;color:#b91c1c">${esc(ket)}</div>` : '';
            return `<tr><td>${i + 1}</td><td style="text-align:left">${esc(x.jenis)}${cat}</td><td>${fmt(x.qty_diminta)}</td><td>${fmt(x.approved_qty)}</td><td><b>${fmt(x.qty_diberikan)}</b></td><td style="white-space:nowrap">${tglPendek(kunciKeluar(x))}</td><td class="isi"></td><td class="isi"></td><td class="isi" style="width:22%"></td></tr>`;
        }).join('');
        const padat = g.length > 8;   // nota panjang: tata letak dipadatkan (huruf & jarak kecil) supaya 2 salinan tetap muat 1 lembar A4 tanpa diperkecil
        const kecil = '';
        const hal = (label, warna) => `<div class="hal"><div class="fit"><div class="hd"><div><b class="firma">THE ROLLING PAPER COMPANY</b><br><span class="jdl">BUKTI SERAH TERIMA BARANG KE PRODUKSI</span></div><div class="lbl" style="color:${warna};border-color:${warna};">${label}</div></div>
            <div class="nomor">No. ${no} &nbsp;|&nbsp; ${esc(waktuTxt)}</div>
            <div class="info"><b>PI:</b> ${esc(r.no_pi)} &nbsp;&nbsp; <b>Brand:</b> ${esc(brands)}</div>${ket ? '<div class="info"><b>Keterangan:</b> ' + esc(ket) + '</div>' : ''}
            <table class="items"${kecil}><thead><tr><th>No</th><th>Barang / Jenis</th><th>Diminta</th><th>Disetujui</th><th>DISERAHKAN</th><th>Tgl Keluar</th><th>Diterima</th><th>NG/Kurang</th><th>Catatan Produksi</th></tr></thead><tbody>${baris}</tbody>
            <tfoot><tr><td colspan="4" style="text-align:right"><b>Total diserahkan</b></td><td><b>${fmt(total)}</b></td><td colspan="4"></td></tr></tfoot></table>
            ${perTgl.length > 1 ? '<div class="kond" style="margin-top:3px"><b>Rincian per tanggal keluar:</b> ' + perTgl.map(t => tglPendek(t.k) + ' = ' + fmt(t.q) + ' (' + t.n + ' item)').join(' &nbsp;|&nbsp; ') + '</div>' : ''}
            <div class="kond">Hitung &amp; cek kondisi saat serah terima, isi kolom <b>Diterima</b> dan <b>NG/Kurang</b>. Jika ada NG atau kekurangan, ajukan di aplikasi menu <b>Return Produksi</b> dengan menyebut <b>${no}</b>.</div>
            <div class="ttd"><div class="tb"><div>Diserahkan (Gudang)</div><div class="sp"></div><div class="tl"></div><b>${esc(namaPendek(r.processed_by))}</b></div>
            <div class="tb"><div>Diterima (Leader Produksi)</div><div class="sp"></div><div class="tl"></div><b>${esc(namaTerima)}</b>${semuaTerima && diterimaAt ? `<div style="font-size:9px">Konfirmasi di aplikasi ${esc(fmtWaktu(diterimaAt))}</div>` : ''}</div></div>
            <div class="ft">Dicetak ${new Date().toLocaleString('id-ID')}</div></div></div>`;
        const css = `@page{size:A4 portrait;margin:0}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#000}
            html,body{width:210mm;height:295mm;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}.lembar{width:210mm;height:294mm;display:block;overflow:hidden}.hal{display:block;width:210mm;height:147mm;padding:8mm 12mm 4mm;overflow:hidden;position:relative}.hal+.hal{border-top:1.5px dashed #888}.fit{width:100%}
            .hd{display:flex;justify-content:space-between;border-bottom:2px solid #1e3a8a;padding-bottom:3px}.firma{font-size:14px;color:#1e3a8a;letter-spacing:1px}.jdl{font-size:11px;font-weight:bold}
            .lbl{font-weight:bold;border:2px solid;padding:2px 8px;border-radius:5px;font-size:10px;height:fit-content}.nomor{background:#f1f5f9;text-align:center;font-weight:bold;padding:2px;margin:4px 0;font-size:10px}
            .info{border:1px solid #999;padding:3px 6px;margin-bottom:4px}table.items{width:100%;border-collapse:collapse}table.items th,table.items td{border:1px solid #999;padding:2px 4px;text-align:center}table.items th{background:#1e3a8a;color:#fff;font-size:9px}table.items td.isi{width:15%}table.items tfoot td{background:#fef9c3}
            .kond{border:1px dashed #666;padding:3px 6px;margin:5px 0;line-height:1.5;font-size:9.5px}.ttd{display:flex;justify-content:space-around;text-align:center;font-size:10px;margin-top:3px}.tb{width:44%}.tl{border-top:1px solid #000;margin-bottom:2px}.ft{margin-top:4px;text-align:center;font-size:8px;color:#555}.sp{height:42px}
            .padat table.items td{padding:1.5px 4px;font-size:10px;line-height:1.15}.padat table.items th{font-size:8px;padding:2px}.padat .kond{padding:1px 5px;margin:2px 0;line-height:1.25;font-size:8px}.padat .sp{height:20px}.padat .info{padding:1px 5px;margin-bottom:2px}.padat .nomor{margin:2px 0;padding:1px}.padat .hd{padding-bottom:1px}.padat .ft{margin-top:1px}`;
        const w = window.open('', '_blank'); if (!w) { alert('Pop-up diblokir browser. Izinkan pop-up lalu coba lagi.'); return; }
        w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${no}</title><style>${css}</style></head><body><div class="lembar${padat ? ' padat' : ''}">${hal('ASLI - arsip Gudang', '#1e3a8a')}${hal('SALINAN - Leader Produksi', '#166534')}</div></body></html>`);
        w.document.close(); setTimeout(() => { fitNota(w); w.print(); }, 300);
        addLog('CETAK BUKTI PRODUKSI', `${no} (${g.length} item) oleh ${currentUserEmail}`);
        if (isAdminUser) { await tandaiGrup(g, '🖨️ dicetak'); await loadDaftarPermintaan(); }
    }

    function hapusEditing() { return hapusPermintaan(editingId); }

    // ===== Barang yang sudah dikeluarkan manual (lewat menu Barang Keluar) tapi permintaannya masih terbuka =====
    const MANUAL_TAG = '[dikirim manual]';
    const bukanManual = k => { k = String(k || ''); return k.startsWith('Permintaan produksi #') || k.startsWith('NG '); };
    let manualTgl = {};
    async function manualBelumTerhubung(ids) {
        const out = {}; ids = [...new Set(ids)].filter(Boolean); if (!ids.length) return out;
        const [k, p] = await Promise.all([
            sb.from('barang_keluar').select('detail_id, qty, keterangan, tanggal').in('detail_id', ids),
            sb.from('permintaan_produksi').select('detail_id, qty_diberikan, catatan').in('detail_id', ids).eq('status', 'SELESAI')
        ]);
        ids.forEach(i => { out[i] = 0; });
        (k.data || []).filter(x => !bukanManual(x.keterangan)).forEach(x => { out[x.detail_id] += x.qty || 0; if (x.tanggal && (!manualTgl[x.detail_id] || x.tanggal > manualTgl[x.detail_id])) manualTgl[x.detail_id] = x.tanggal; });
        (p.data || []).filter(x => String(x.catatan || '').includes(MANUAL_TAG)).forEach(x => { out[x.detail_id] -= x.qty_diberikan || 0; });
        ids.forEach(i => { if (out[i] < 0) out[i] = 0; });
        return out;
    }
    function manualNote(r) {
        if (!isAdminUser || !['PENDING', 'DISETUJUI'].includes(r.status)) return '';
        const m = manualMap[r.detail_id] || 0;
        const warn = m > 0 ? `<div class="sub" style="color:#b45309;white-space:normal;margin-top:4px;max-width:260px">⚠️ ${fmt(m)} pcs sudah dikeluarkan manual lewat Barang Keluar. Kalau itu untuk permintaan ini, <b>jangan Proses</b> — klik "Sudah dikirim manual".</div>` : '';
        return `<div style="margin-top:4px;white-space:nowrap"><button class="btn-small ${m > 0 ? 'btn-proses' : 'btn-buka'}" onclick="GP.mods.perm.kirimManual(${r.id})" title="Tutup permintaan tanpa memotong stok lagi (barang sudah keluar lewat Barang Keluar)">✔ Sudah dikirim manual</button></div>${warn}`;
    }
    async function kirimManual(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        if (!['PENDING', 'DISETUJUI'].includes(r.status)) { alert('Permintaan ini sudah berstatus ' + r.status + '.'); await loadDaftarPermintaan(); return; }
        const target = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
        const man = (await manualBelumTerhubung([r.detail_id]))[r.detail_id] || 0;
        const s = prompt(`Tandai SUDAH DIKIRIM MANUAL (stok tidak dipotong lagi)\n\n${r.brand} - ${r.jenis} (PI ${r.no_pi})\nDiminta/disetujui: ${fmt(target)}\nBarang Keluar manual yang tercatat & belum terhubung: ${fmt(man)}\n\nTanggal serah terima otomatis diambil dari Barang Keluar${manualTgl[r.detail_id] ? ' (' + manualTgl[r.detail_id] + ')' : ''}.\n\nBerapa yang sudah diberikan ke Produksi?`, man > 0 ? Math.min(target, man) : target);
        if (s === null) return;
        const qty = parseInt(s);
        if (!qty || qty <= 0) { alert('Jumlah tidak valid!'); return; }
        if (qty > man && !confirm(`Barang Keluar manual hanya mencatat ${fmt(man)} pcs, kurang dari ${fmt(qty)}.\n\nSelisih ${fmt(qty - man)} pcs TIDAK tercatat memotong stok. Sebaiknya tambahkan lewat menu Barang Keluar.\n\nTetap lanjutkan?`)) return;
        let tglIn = manualTgl[r.detail_id] || '';   // tanggal diambil dari Barang Keluar yang sudah dicatat
        if (!tglIn) {
            tglIn = prompt('Tanggal barang diserahkan ke Produksi (YYYY-MM-DD):', new Date().toISOString().split('T')[0]);
            if (tglIn === null) return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(tglIn.trim())) { alert('Format tanggal salah'); return; }
        const sisaP = target - qty; let partial = false;
        if (sisaP > 0) {
            if (confirm(`Diberikan ${fmt(qty)} dari ${fmt(target)}.\n\nOK = sisa ${fmt(sisaP)} TETAP MENUNGGU (pengiriman berikutnya).\nBatal = tutup permintaan dengan ${fmt(qty)} saja.`)) partial = true;
            else if (!confirm(`Tutup dengan ${fmt(qty)} saja? Sisa ${fmt(sisaP)} dianggap tidak dikirim.`)) return;
        }
        const { data: { user } } = await sb.auth.getUser();
        const waktu = new Date(tglIn.trim() + 'T12:00:00').toISOString();
        const patch = { status: 'SELESAI', qty_diberikan: qty, processed_by: user.email, processed_at: waktu,
            catatan: ((r.catatan ? r.catatan + ' · ' : '') + MANUAL_TAG + ' dicatat Admin ' + tglIn.trim()) };
        if (r.status === 'PENDING') { patch.approved_qty = r.qty_diminta; patch.approved_by = user.email; patch.approved_at = new Date().toISOString(); }
        let upd = await sb.from('permintaan_produksi').update({ ...patch, diterima_at: waktu, diterima_oleh: user.email }).eq('id', id).in('status', ['PENDING', 'DISETUJUI']).select();
        if (upd.error && /diterima/.test(upd.error.message || '')) upd = await sb.from('permintaan_produksi').update(patch).eq('id', id).in('status', ['PENDING', 'DISETUJUI']).select();
        if (upd.error || !upd.data || !upd.data.length) { alert('Gagal memperbarui permintaan' + (upd.error ? ': ' + upd.error.message : ' (status sudah berubah)')); await loadDaftarPermintaan(); return; }
        if (partial) {
            const baru = { pi_id: r.pi_id, detail_id: r.detail_id, no_pi: r.no_pi, brand: r.brand, jenis: r.jenis, qty_diminta: sisaP, approved_qty: sisaP, tanggal_dibutuhkan: r.tanggal_dibutuhkan,
                catatan: (catBersih(r.catatan) ? catBersih(r.catatan) + ' · ' : '') + `Sisa pengiriman partial dari #${r.id}`, status: 'DISETUJUI', requested_by: r.requested_by, batch_id: r.batch_id, approved_by: r.approved_by || user.email, approved_at: r.approved_at || new Date().toISOString(), parent_id: r.id };
            let i2 = await sb.from('permintaan_produksi').insert([baru]);
            if (i2.error && /parent_id/.test(i2.error.message || '')) { delete baru.parent_id; i2 = await sb.from('permintaan_produksi').insert([baru]); }
            if (i2.error) alert('⚠️ Permintaan ditutup, tetapi sisa ' + fmt(sisaP) + ' gagal dibuat otomatis: ' + i2.error.message + '\nBuat permintaan sisa secara manual.');
        }
        addLog('KIRIM MANUAL', `${user.email} menandai permintaan #${id} (${r.brand} - ${r.jenis}, PI ${r.no_pi}) sudah dikirim manual ${qty}${partial ? ' (PARTIAL, sisa ' + sisaP + ')' : ''}`);
        await loadDaftarPermintaan();
    }

    // ===== Admin: ubah jumlah pada permintaan yang sudah SELESAI (salah input) =====
    async function editSelesai(id) {
        if (!isAdminUser) return;
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r || r.status !== 'SELESAI') { alert('Permintaan ini sudah tidak berstatus SELESAI.'); await loadDaftarPermintaan(); return; }
        const manual = String(r.catatan || '').includes(MANUAL_TAG);
        const bk = (await sb.from('barang_keluar').select('*').eq('detail_id', r.detail_id).like('keterangan', `Permintaan produksi #${id} (%`)).data || [];
        if (bk.length > 1) { alert('Ada lebih dari satu catatan Barang Keluar untuk permintaan ini. Ubah lewat menu Barang Keluar.'); return; }
        const row = bk[0] || null;
        if (!row && !manual && !confirm('Catatan Barang Keluar untuk permintaan ini tidak ditemukan (mungkin sudah dihapus). Perubahan hanya mengubah data permintaan dan TIDAK mengubah stok.\n\nLanjut?')) return;
        const sD = prompt(`EDIT JUMLAH — ${r.brand} - ${r.jenis} (PI ${r.no_pi})\n\nJumlah DIMINTA:`, r.qty_diminta); if (sD === null) return;
        const sG = prompt(`Jumlah DIBERIKAN ke Produksi${row ? ' (ikut mengubah Barang Keluar dan stok)' : manual ? ' (dikirim manual: stok tidak diubah dari sini, ubah di menu Barang Keluar bila perlu)' : ''}:`, r.qty_diberikan); if (sG === null) return;
        const qD = parseInt(sD), qG = parseInt(sG);
        if (!qD || qD <= 0 || !qG || qG <= 0) { alert('Jumlah tidak valid!'); return; }
        if (row && qG > row.qty) {
            const [m, k] = await Promise.all([sb.from('barang_masuk').select('qty,keterangan').eq('detail_id', r.detail_id), sb.from('barang_keluar').select('qty').eq('detail_id', r.detail_id)]);
            const stok = (m.data || []).filter(x => !String(x.keterangan || '').startsWith('[📄')).reduce((a, x) => a + (x.qty || 0), 0) - (k.data || []).reduce((a, x) => a + (x.qty || 0), 0);
            if (stok - (qG - row.qty) < 0 && !confirm(`Stok akan menjadi ${fmt(stok - (qG - row.qty))} (minus). Tetap simpan?`)) return;
        }
        const u = await sb.from('permintaan_produksi').update({ qty_diminta: qD, qty_diberikan: qG }).eq('id', id).eq('status', 'SELESAI').select();
        if (u.error || !u.data || !u.data.length) { alert('Gagal menyimpan' + (u.error ? ': ' + u.error.message : ' (status sudah berubah)')); await loadDaftarPermintaan(); return; }
        if (row && qG !== row.qty) {
            const b2 = await sb.from('barang_keluar').update({ qty: qG }).eq('id', row.id);
            if (b2.error) { alert('⚠️ Permintaan sudah diubah tetapi Barang Keluar gagal diperbarui: ' + b2.error.message + '\nUbah manual di menu Barang Keluar (#' + row.id + ').'); }
        }
        addLog('EDIT PERMINTAAN SELESAI', `#${id} (${r.brand} - ${r.jenis}, PI ${r.no_pi}) diminta ${r.qty_diminta}→${qD}, diberikan ${r.qty_diberikan}→${qG}${row ? ', Barang Keluar #' + row.id + ' ikut diubah' : ''}`);
        await loadDaftarPermintaan();
    }

/* ===== Catatan kejanggalan dari Leader Produksi (disimpan di kolom catatan sebagai [⚠️ Leader: ...]) ===== */
const CAT_RE = /\[⚠️ Leader: ([^\]]*)\]/;
function catLeaderOf(g) { for (const x of g) { const m = CAT_RE.exec(String(x.catatan || '')); if (m) return m[1]; } return ''; }
function catLeaderTxt(r) { const t = catLeaderOf(grupBukti(r)); return t ? `<div class="sub" style="color:#b91c1c;font-weight:600;white-space:normal;">⚠️ Catatan Leader: ${esc(t)}</div>` : ''; }
async function catatLeader(id) {
  const r = allRequests.find(x => x.id === id); if (!r) return;
  const g = grupBukti(r);
  const t = prompt('Catatan kejanggalan barang yang diterima (kosongkan untuk menghapus catatan):', catLeaderOf(g)); if (t === null) return;
  for (const x of g) {
    const { error } = await sb.rpc('catat_kejanggalan_produksi', { p_id: x.id, p_teks: t });
    if (error) { alert('❌ ' + error.message + '\n\nKalau pesannya "function ... not found", jalankan dulu tambahan SQL di supabase_gudang_serah_produksi.sql (Supabase Gudang Pro).'); return; }
  }
  addLog('CATATAN LEADER PRODUKSI', `${currentUserEmail} PI ${r.no_pi} (${bstNo(r)}): ${t || '(dihapus)'}`);
  showToast('Catatan tersimpan', 'success'); await loadDaftarPermintaan();
}
NS.catatLeader = catatLeader;

/* ===== Penanda cetak/arsip + tab + ringkasan per PI ===== */
const PRINT_RE = /\[(🖨️ dicetak|🗄️ arsip) ([^\]]*)\]/;
const catBersih = t => String(t || '').replace(/\s*\[(?:🖨️ dicetak|🗄️ arsip|⚠️ Leader:)[^\]]*\]/g, '').trim();
let tandaLog = {};   // cadangan: penanda cetak/arsip yang disimpan di Log bila database menolak update catatan
function tanda(r) { const m = PRINT_RE.exec(String(r.catatan || '')); if (m) return m; const t = tandaLog[r.id]; return t ? [null, t.j, t.s] : null; }
async function muatTandaLog() {
    tandaLog = {};
    try { const { data } = await GP.tsb.from('log_aktivitas_timbang').select('detail').eq('aksi', 'TANDA PERMINTAAN').order('id', { ascending: false }).limit(1500);
        (data || []).forEach(l => { try { const o = JSON.parse(l.detail); (o.ids || []).forEach(i => { if (!tandaLog[i]) tandaLog[i] = { j: o.j, s: o.s }; }); } catch (e) { } }); } catch (e) { }
}
const sudahCetak = r => !!tanda(r);
const manualTutup = r => String(r.catatan || '').includes('[dikirim manual]');
const arsipOtomatis = r => r.status === 'SELESAI' && (sudahCetak(r) || manualTutup(r));
function lolosK(r, k) {
    if (k === 'all') return true;
    if (k === 'aktif') return r.status === 'PENDING' || r.status === 'DISETUJUI' || (r.status === 'SELESAI' && !arsipOtomatis(r));
    if (k === 'cetak') return r.status === 'SELESAI' && !arsipOtomatis(r);
    if (k === 'arsip') return arsipOtomatis(r);
    return r.status === k;
}
const lolosTab = r => lolosK(r, activeStatus);
function cetakNote(r) {
    if (r.status !== 'SELESAI' || manualTutup(r)) return '';
    const m = tanda(r);
    if (m) return `<div class="sub" style="color:#15803d;">${m[1] === '🖨️ dicetak' ? '🖨️ Sudah dicetak' : '🗄️ Diarsipkan'} ${esc(m[2])}</div>`;
    return `<div style="margin-top:5px"><span style="display:inline-block;background:#fff7ed;border:1.5px solid #fb923c;color:#c2410c;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:700;white-space:nowrap">🖨️ BELUM DICETAK</span> <button type="button" class="btn-small" onclick="GP.mods.perm.arsipkan(${r.id})">🗄️ Arsipkan</button></div>`;
}
async function tandaiGrup(g, jenis) {
    const stamp = new Date().toLocaleString('id-ID', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const todo = g.filter(x => !tanda(x));
    if (!todo.length) return true;
    const tag = '[' + jenis + ' ' + stamp + ']';
    let ok = false, err = '';
    const r = await sb.rpc('tandai_permintaan_produksi', { p_ids: todo.map(x => x.id), p_tag: tag });
    if (!r.error) ok = true; else err = r.error.message;
    if (!ok) { // cadangan: update langsung (bisa ditolak oleh RLS)
        ok = true;
        for (const x of todo) { const baru = (String(x.catatan || '') + ' ' + tag).trim(); const u = await sb.from('permintaan_produksi').update({ catatan: baru }).eq('id', x.id).select(); if (u.error || !u.data || !u.data.length) { ok = false; err = err || (u.error ? u.error.message : 'ditolak database (RLS)'); break; } }
    }
    if (ok) { todo.forEach(x => { x.catatan = (String(x.catatan || '') + ' ' + tag).trim(); }); return true; }
    // cadangan terakhir: simpan penanda di Log (tidak bergantung pada izin tabel permintaan)
    try { await GP.log('TANDA PERMINTAAN', JSON.stringify({ ids: todo.map(x => x.id), j: jenis, s: stamp })); todo.forEach(x => { tandaLog[x.id] = { j: jenis, s: stamp }; }); return true; } catch (e) { }
    alert('❌ Penanda tidak bisa disimpan: ' + err);
    return false;
}
async function arsipkan(id) {
    const r = allRequests.find(x => x.id === id); if (!r) return;
    const g = grupBukti(r);
    if (!confirm(`Arsipkan PI ${r.no_pi} (${g.length} item) TANPA dicetak?\n\nBarisnya pindah ke tab 🗄️ Arsip. Anda masih bisa mencetak Bukti-nya dari sana.`)) return;
    if (await tandaiGrup(g, '🗄️ arsip')) addLog('ARSIP PERMINTAAN', `${r.no_pi} (${g.length} item)`); await loadDaftarPermintaan();
}
let piQty = {};
function filterPI(no) { const el = document.getElementById('searchReq'); if (el) el.value = no; activeStatus = 'all'; renderDaftar(); }
function ringkasanPI() {
    const per = {};
    allRequests.filter(r => r.status !== 'DITOLAK' && r.status !== 'DIBATALKAN').forEach(r => { (per[r.detail_id] = per[r.detail_id] || []).push(r); });
    const kartu = Object.values(per).filter(L => L.some(r => lolosK(r, 'aktif'))).map(L => {
        const r0 = L[0], qpi = Number(piQty[r0.detail_id] || 0);
        const serah = L.filter(r => r.status === 'SELESAI').reduce((a, r) => a + (r.qty_diberikan || 0), 0);
        const tunggu = L.filter(r => r.status === 'PENDING').reduce((a, r) => a + (r.qty_diminta || 0), 0) + L.filter(r => r.status === 'DISETUJUI').reduce((a, r) => a + (r.approved_qty || r.qty_diminta || 0), 0);
        const belumCetak = [...new Set(L.filter(r => r.status === 'SELESAI' && !arsipOtomatis(r)).map(r => bstNo(r)))].length;
        const dasar = Math.max(qpi, serah + tunggu, 1), sisa = Math.max(0, qpi - serah - tunggu);
        const p = v => Math.round(v / dasar * 1000) / 10;
        const penuh = qpi > 0 && serah >= qpi;
        if (penuh && tunggu === 0) return null;
        return { t: Math.max(...L.map(r => new Date(r.created_at).getTime())), h: `<div onclick="GP.mods.perm.filterPI('${esc(String(r0.no_pi)).replace(/'/g, '')}')" style="cursor:pointer;border:1px solid ${penuh ? '#86efac' : '#e2e8f0'};background:${penuh ? '#f0fdf4' : '#fff'};border-radius:10px;padding:10px;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>${esc(r0.no_pi)}</b> <span style="color:#475569">${esc(r0.brand)} | ${esc(r0.jenis)}</span></div><div>${qpi ? 'Qty PI <b>' + fmt(qpi) + '</b>' : ''}${penuh ? ' <span style="color:#15803d;font-weight:700">✅ TERPENUHI</span>' : ''}</div></div>
            <div style="display:flex;height:12px;border-radius:6px;overflow:hidden;background:#e2e8f0;margin:6px 0"><div style="width:${p(serah)}%;background:#16a34a" title="Diserahkan"></div><div style="width:${p(tunggu)}%;background:#f59e0b" title="Menunggu/diproses"></div></div>
            <div style="font-size:12.5px;line-height:1.6">✅ Sudah diserahkan <b>${fmt(serah)}</b>${qpi ? ' (' + Math.round(serah / qpi * 100) + '%)' : ''} &nbsp;·&nbsp; ⏳ Menunggu <b>${fmt(tunggu)}</b>${qpi ? ' &nbsp;·&nbsp; ◻️ Sisa belum diminta <b>' + fmt(sisa) + '</b>' : ''}${belumCetak ? ' &nbsp;·&nbsp; <span style="color:#c2410c;font-weight:700">🖨️ ' + belumCetak + ' nota belum dicetak</span>' : ''}</div></div>` };
    }).filter(Boolean).sort((a, b) => b.t - a.t);
    const nCetak = allRequests.filter(r => lolosK(r, 'cetak')).length;
    const banner = nCetak ? `<div style="background:#fff7ed;border:1.5px solid #fb923c;border-radius:10px;padding:10px;margin-bottom:10px;font-size:13px">🖨️ <b>${nCetak} permintaan selesai belum ditandai dicetak.</b> Kalau sudah Anda cetak (mis. sebelum fitur ini ada), tandai sekaligus supaya masuk Arsip.<br><button type="button" class="btn-small" style="margin-top:6px" onclick="GP.mods.perm.tandaiSemuaCetak()">☑️ Tandai semua sudah dicetak &amp; arsipkan</button></div>` : '';
    if (!kartu.length) return banner;
    return banner + `<details style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:700;margin-bottom:6px">📊 Progres PI yang belum terpenuhi (${kartu.length}) <span style="font-weight:400;color:#64748b;font-size:12px">— ketuk untuk membuka</span></summary><div style="max-height:340px;overflow-y:auto">${kartu.map(x => x.h).join('')}</div></details>`;
}
NS.arsipkan = arsipkan; NS.filterPI = filterPI;

async function tandaiSemuaCetak() {
    const L = allRequests.filter(r => lolosK(r, 'cetak')); if (!L.length) return;
    if (!confirm(`Tandai ${L.length} permintaan selesai sebagai SUDAH DICETAK dan pindahkan ke Arsip?\n\nPakai ini hanya kalau notanya memang sudah Anda cetak. Bukti masih bisa dicetak ulang dari tab Arsip.`)) return;
    if (await tandaiGrup(L, '🗄️ arsip')) addLog('ARSIP MASAL PERMINTAAN', L.length + ' permintaan'); await loadDaftarPermintaan();
}
NS.tandaiSemuaCetak = tandaiSemuaCetak;

/* ===== Otomatis segar: permintaan baru / perubahan status muncul tanpa refresh ===== */
let autoT = null, autoBusy = false;
function autoMulai() {
    if (autoT) return;
    autoT = setInterval(async () => {
        if (!document.getElementById('daftarPermintaanList')) { clearInterval(autoT); autoT = null; return; }
        if (document.hidden || autoBusy) return;
        autoBusy = true;
        try {
            const lama = {}; allRequests.forEach(r => lama[r.id] = r.status);
            await loadDaftarPermintaan();
            const baru = allRequests.filter(r => !(r.id in lama) && r.status === 'PENDING');
            const ubah = allRequests.filter(r => (r.id in lama) && lama[r.id] !== r.status);
            if (isAdminUser && baru.length) { showToast('🔔 ' + baru.length + ' permintaan baru masuk' + (baru[0] ? ' (' + baru[0].no_pi + ')' : ''), 'success'); }
            else if (ubah.length) { showToast('🔄 ' + ubah.length + ' permintaan berubah status', 'success'); }
        } catch (e) { } finally { autoBusy = false; }
    }, 12000);
}

async function init(){
  currentUserEmail = GP.me.email; isAdminUser = !!GP.me.admin;
  await loadHalaman();
}
NS.esc = esc;
NS.fmt = fmt;
NS.fmtTanggal = fmtTanggal;
NS.fmtWaktu = fmtWaktu;
NS.namaPendek = namaPendek;
NS.ambilSemua = ambilSemua;
NS.isiPiSelect = isiPiSelect;
NS.loadPiList = loadPiList;
NS.onReqPiChange = onReqPiChange;
NS.renderItemRows = renderItemRows;
NS.isiKurang = isiKurang;
NS.simpanPermintaan = simpanPermintaan;
NS.hitungBatas = hitungBatas;
NS.loadDaftarPermintaan = loadDaftarPermintaan;
NS.hitungStatus = hitungStatus;
NS.setStatusFilter = setStatusFilter;
NS.renderChips = renderChips;
NS.stokHtml = stokHtml;
NS.qtyDisetujuiHtml = qtyDisetujuiHtml;
NS.aksiHtml = aksiHtml;
NS.aksiAsli = aksiAsli;
NS.layarHP = layarHP;
NS.renderCards = renderCards;
NS.renderDaftar = renderDaftar;
NS.ubahStatus = ubahStatus;
NS.setujuiPermintaan = setujuiPermintaan;
NS.tolakPermintaan = tolakPermintaan;
NS.batalkanPermintaan = batalkanPermintaan;
NS.bukaKembali = bukaKembali;
NS.hapusPermintaan = hapusPermintaan;
NS.bukaEdit = bukaEdit;
NS.tutupEdit = tutupEdit;
NS.simpanEdit = simpanEdit;
NS.loadHalaman = loadHalaman;
NS.prosesPermintaan = prosesPermintaan;
NS.grupBukti = grupBukti;
NS.selesaiAksi = selesaiAksi;
NS.terimaPermintaan = terimaPermintaan;
NS.fitNota = fitNota;
NS.cetakBukti = cetakBukti;
NS.hapusEditing = hapusEditing;
NS.manualBelumTerhubung = manualBelumTerhubung;
NS.manualNote = manualNote;
NS.kirimManual = kirimManual;
NS.editSelesai = editSelesai;
NS.catLeaderOf = catLeaderOf;
NS.catLeaderTxt = catLeaderTxt;
NS.catatLeader = catatLeader;
NS.tanda = tanda;
NS.muatTandaLog = muatTandaLog;
NS.lolosK = lolosK;
NS.cetakNote = cetakNote;
NS.tandaiGrup = tandaiGrup;
NS.arsipkan = arsipkan;
NS.filterPI = filterPI;
NS.ringkasanPI = ringkasanPI;
NS.tandaiSemuaCetak = tandaiSemuaCetak;
NS.autoMulai = autoMulai;
NS.mount = async function(host){
  host.innerHTML = "<div class=\"gm-perm\"><div id=\"gpMain\">" + "" + "</div>\n<div id=\"editModal\" class=\"modal\">\n    <div class=\"modal-content\">\n        <h3>\u270f\ufe0f Edit Permintaan</h3>\n        <div id=\"editInfo\" class=\"info-text\"></div>\n        <div id=\"editMsg\" style=\"margin-top:8px;\"></div>\n\n        <label id=\"editQtyLabel\" style=\"font-size:13px;display:block;margin-top:8px;\">Jumlah diminta</label>\n        <input type=\"number\" id=\"editQty\" min=\"1\">\n        <div id=\"editBatas\" class=\"info-text\"></div>\n\n        <label style=\"font-size:13px;display:block;margin-top:8px;\">Tanggal dibutuhkan</label>\n        <input type=\"date\" id=\"editTanggal\">\n\n        <label style=\"font-size:13px;display:block;margin-top:8px;\">Catatan</label>\n        <textarea id=\"editCatatan\" placeholder=\"Catatan (opsional)\"></textarea>\n\n        <div class=\"modal-footer\">\n            <button type=\"button\" id=\"btnHapusEdit\" class=\"btn-hapus-modal\" onclick=\"GP.mods.perm.hapusEditing()\">\ud83d\uddd1\ufe0f Hapus</button>\n            <button type=\"button\" class=\"btn-batal-modal\" onclick=\"GP.mods.perm.tutupEdit()\">Batal</button>\n            <button type=\"button\" onclick=\"GP.mods.perm.simpanEdit()\">\ud83d\udcbe Simpan Perubahan</button>\n        </div>\n    </div>\n</div>\n\n</div>";
  
  await init();
};
})();/* Modul Gudang: perm */
(function(){
const sb = window.sbG, GP = window.GP;
function showToast(m,t){ GP.toast(m,t); }
function addLog(a,d){ return GP.log(a,d); }
const NS = GP.mods.perm = {};

    let isAdminUser = false;
    let currentUserEmail = '';
    let piItems = [];        // item PI yang masih kurang (belum selesai)
    let piSelesaiCount = 0;  // jumlah item PI yang sudah selesai (disembunyikan)
    let allRequests = [];    // daftar permintaan yang termuat
    let stokMap = {};        // detail_id -> stok gudang (khusus admin)
    let activeStatus = 'aktif';
    let editingId = null;
    let editMode = 'diminta';
    let editStatus = '';
    let editBatas = null;

    const STATUS_LABEL = {
        PENDING: '⏳ PENDING', DISETUJUI: '✅ DISETUJUI', DITOLAK: '❌ DITOLAK',
        SELESAI: '📦 SELESAI', DIBATALKAN: '🚫 DIBATALKAN'
    };

    // ---------- helper ----------
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function fmt(n) { return (n || 0).toLocaleString('id-ID'); }
    function fmtTanggal(s) {
        if (!s) return '-';
        const p = String(s).split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
    }
    function fmtWaktu(iso) {
        if (!iso) return '-';
        return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: '2-digit' });
    }
    function namaPendek(email) { return (email || '-').split('@')[0]; }

    // ============================================================
    // FORM AJUKAN PERMINTAAN
    // ============================================================
    let piTerpenuhi = new Set(), piHeaders = [], modeTambahan = false;
    async function ambilSemua(tabel, kolom) { let out = [], dari = 0; for (;;) { const { data, error } = await sb.from(tabel).select(kolom).range(dari, dari + 999); if (error || !data) break; out = out.concat(data); if (data.length < 1000) break; dari += 1000; } return out; }
    function isiPiSelect() {
        const tampil = document.getElementById('req_pi_semua') && document.getElementById('req_pi_semua').checked;
        const sel = document.getElementById('req_pi_select'), cur = sel.value;
        let options = '<option value="">-- Pilih No PI --</option>';
        for (const h of piHeaders) { const done = piTerpenuhi.has(h.id); if (done && !tampil && String(h.id) !== cur) continue; options += `<option value="${h.id}">${done ? '✅ ' : ''}${esc(h.no_pi)} - ${esc(h.tanggal)}</option>`; }
        sel.innerHTML = options; sel.value = cur;
        const info = document.getElementById('req_pi_info'); if (info) info.textContent = piTerpenuhi.size && !tampil ? `${piTerpenuhi.size} PI yang sudah terpenuhi disembunyikan.` : '';
    }
    async function loadPiList() {
        const { data: headers } = await sb.from('pi_header').select('*').eq('is_archived', false).order('created_at', { ascending: false });
        piHeaders = headers || []; piTerpenuhi = new Set();
        try {
            const [det, kel] = await Promise.all([ambilSemua('pi_detail', 'id,pi_id,qty_pi'), ambilSemua('barang_keluar', 'detail_id,qty,keterangan')]);
            const kirim = {}; kel.filter(x => !/^(NG Diecut|Pindah ke stok pendukung)/i.test(String(x.keterangan || ''))).forEach(x => { kirim[x.detail_id] = (kirim[x.detail_id] || 0) + Number(x.qty || 0); });
            const per = {}; det.forEach(d => { const o = per[d.pi_id] || (per[d.pi_id] = { n: 0, ok: 0 }); o.n++; if (Number(d.qty_pi || 0) > 0 && (kirim[d.id] || 0) >= Number(d.qty_pi)) o.ok++; });
            Object.keys(per).forEach(k => { if (per[k].n > 0 && per[k].ok === per[k].n) piTerpenuhi.add(Number(k)); });
        } catch (e) { piTerpenuhi = new Set(); }
        const sel = document.getElementById('req_pi_select');
        if (sel && !document.getElementById('req_pi_semua')) { sel.insertAdjacentHTML('afterend', '<div style="font-size:12px;margin:4px 0 8px;color:#64748b"><label style="cursor:pointer"><input type="checkbox" id="req_pi_semua" onchange="GP.mods.perm.isiPiSelect()" style="width:auto;margin-right:4px">Tampilkan juga PI yang sudah terpenuhi</label> <span id="req_pi_info"></span></div>'); }
        if (sel && !document.getElementById('req_tambahan')) { const w = document.getElementById('req_pi_semua').parentElement.parentElement; w.insertAdjacentHTML('afterend', '<div style="margin:4px 0 10px;padding:8px 10px;border:1.5px dashed #fb923c;border-radius:10px;background:#fff7ed;font-size:13px"><label style="cursor:pointer"><input type="checkbox" id="req_tambahan" onchange="GP.mods.perm.setTambahan()" style="width:auto;margin-right:4px"><b>➕ Permintaan TAMBAHAN</b> (PI sudah terpenuhi tapi produksi butuh lagi, mis. NG banyak / barang tidak sesuai)</label><div id="req_tambahan_box" style="display:none;margin-top:6px"><select id="req_alasan_tambahan"><option value="">-- Pilih alasan --</option><option>NG banyak</option><option>Barang tidak sesuai yang dikirim</option><option>Kurang kirim</option><option>Rusak / hilang di produksi</option><option>Lainnya (jelaskan di catatan)</option></select></div></div>'); }
        isiPiSelect();
    }
    NS.isiPiSelect = isiPiSelect;
    NS.setTambahan = function () { modeTambahan = document.getElementById('req_tambahan').checked; document.getElementById('req_tambahan_box').style.display = modeTambahan ? '' : 'none'; if (modeTambahan) document.getElementById('req_pi_semua').checked = true; isiPiSelect(); if (document.getElementById('req_pi_select').value) onReqPiChange(); else renderItemRows(); };

    async function onReqPiChange() {
        const piId = document.getElementById('req_pi_select').value;
        piItems = [];
        piSelesaiCount = 0;
        if (!piId) { renderItemRows(); return; }

        document.getElementById('reqItemContainer').innerHTML = '<div class="info-text">⏳ Memuat item PI...</div>';

        const { data: details } = await sb.from('pi_detail').select('*').eq('pi_id', parseInt(piId)).order('id', { ascending: true });
        const ids = (details || []).map(d => d.id);

        const keluarMap = {};   // barang yang benar-benar sudah keluar ke produksi (NG otomatis tidak dihitung)
        const sedangMap = {};   // sudah diminta tapi belum selesai (PENDING / DISETUJUI)
        if (ids.length > 0) {
            const [keluarRes, reqRes] = await Promise.all([
                sb.from('barang_keluar').select('detail_id, qty, keterangan').in('detail_id', ids),
                sb.from('permintaan_produksi').select('detail_id, qty_diminta, approved_qty, status').in('detail_id', ids).in('status', ['PENDING', 'DISETUJUI'])
            ]);
            (keluarRes.data || []).forEach(k => {
                if (!(k.keterangan || '').startsWith('NG ')) {
                    keluarMap[k.detail_id] = (keluarMap[k.detail_id] || 0) + (k.qty || 0);
                }
            });
            (reqRes.data || []).forEach(r => {
                const q = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
                sedangMap[r.detail_id] = (sedangMap[r.detail_id] || 0) + q;
            });
        }

        for (const d of (details || [])) {
            const sudah = keluarMap[d.id] || 0;
            const kurang = (d.qty_pi || 0) - sudah;
            if (kurang <= 0 && !modeTambahan) { piSelesaiCount++; continue; }   // item selesai tidak ditampilkan
            const sedang = sedangMap[d.id] || 0;
            piItems.push({
                id: d.id, brand: d.brand, jenis: d.jenis, paper: d.paper, size: d.size,
                qtyPi: d.qty_pi || 0, sudah, kurang: Math.max(0, kurang), sedang,
                maxMinta: modeTambahan ? 9999999 : Math.max(0, kurang - sedang)
            });
        }
        renderItemRows();
    }

    function renderItemRows() {
        const container = document.getElementById('reqItemContainer');
        if (!container) return;
        const piId = document.getElementById('req_pi_select')?.value;

        if (!piId) {
            container.innerHTML = '<div class="info-text">Pilih No PI dulu. Semua item yang masih kurang akan muncul di sini.</div>';
            return;
        }
        if (piItems.length === 0) {
            container.innerHTML = '<div class="alert alert-success">✅ Semua item di PI ini sudah terpenuhi, tidak ada yang perlu diminta.</div>';
            return;
        }

        let html = modeTambahan ? '<div class="alert" style="background:#fff7ed;border:1.5px solid #fb923c;color:#9a3412;margin-bottom:8px;">➕ <b>MODE PERMINTAAN TAMBAHAN</b> — semua item PI tampil walau sudah terpenuhi. Jumlah di sini <b>di luar Qty PI</b> (mis. karena NG banyak atau barang tidak sesuai). Admin akan melihat tanda TAMBAHAN beserta alasannya.</div>' : '<div class="info-text" style="margin-bottom:8px;">Isi jumlah hanya untuk item yang mau diminta sekarang. Item yang dikosongkan akan dilewati.</div>';
        for (const it of piItems) {
            const habis = it.maxMinta <= 0;
            html += `
                <div class="req-card ${habis ? 'req-card-disabled' : ''}">
                    <div class="req-card-title">${esc(it.brand)} | ${esc(it.jenis)}</div>
                    <div class="req-card-sub">Paper: ${esc(it.paper || '-')} · Size: ${esc(it.size || '-')}</div>
                    <div class="req-stats">
                        <div class="req-stat"><span>Qty PI</span><b>${fmt(it.qtyPi)}</b></div>
                        <div class="req-stat"><span>Sudah Keluar</span><b>${fmt(it.sudah)}</b></div>
                        <div class="req-stat req-stat-kurang"><span>Kurang</span><b>${fmt(it.kurang)}</b></div>
                        ${it.sedang > 0 ? `<div class="req-stat req-stat-sedang"><span>Sedang Diminta</span><b>${fmt(it.sedang)}</b></div>` : ''}
                    </div>
                    ${habis
                        ? '<div class="info-text" style="color:#92400e;">⏳ Seluruh kekurangan sudah diminta dan menunggu diproses gudang.</div>'
                        : `<div class="req-input-row">
                               <input type="number" id="reqQty_${it.id}" min="1" max="${it.maxMinta}" placeholder="${modeTambahan ? 'Jumlah TAMBAHAN yang dibutuhkan' : 'Jumlah diminta (maks ' + fmt(it.maxMinta) + ')'}">
                               ${modeTambahan ? '' : `<button type="button" class="btn-isi" onclick="GP.mods.perm.isiKurang(${it.id})">Isi ${fmt(it.maxMinta)}</button>`}
                           </div>`}
                </div>
            `;
        }
        if (piSelesaiCount > 0) {
            html += `<div class="info-text">✅ ${piSelesaiCount} item lain di PI ini sudah selesai dan tidak ditampilkan.</div>`;
        }
        container.innerHTML = html;
    }

    function isiKurang(id) {
        const it = piItems.find(x => x.id === id);
        const el = document.getElementById('reqQty_' + id);
        if (it && el) el.value = it.maxMinta;
    }

    async function simpanPermintaan() {
        const piId = document.getElementById('req_pi_select').value;
        const tanggalButuh = document.getElementById('req_tanggal').value;
        const catatan = document.getElementById('req_catatan').value;
        const msg = document.getElementById('msgReq');

        if (!piId) { msg.innerHTML = '<div class="alert alert-error">Pilih No PI dulu!</div>'; return; }

        const dipilih = [];
        for (const it of piItems) {
            const el = document.getElementById('reqQty_' + it.id);
            if (!el || el.value === '') continue;
            const qty = parseInt(el.value);
            if (!qty || qty <= 0) { msg.innerHTML = `<div class="alert alert-error">Jumlah untuk ${esc(it.brand)} - ${esc(it.jenis)} tidak valid!</div>`; return; }
            if (qty > it.maxMinta) {
                msg.innerHTML = `<div class="alert alert-error">Jumlah ${esc(it.brand)} - ${esc(it.jenis)} (${fmt(qty)}) melebihi sisa yang boleh diminta (${fmt(it.maxMinta)})!</div>`;
                return;
            }
            dipilih.push({ it, qty });
        }
        if (dipilih.length === 0) {
            msg.innerHTML = '<div class="alert alert-error">Isi jumlah minimal untuk 1 item!</div>';
            return;
        }
        let tagTambahan = '';
        if (modeTambahan) {
            const al = (document.getElementById('req_alasan_tambahan') || {}).value || '';
            if (!al) { msg.innerHTML = '<div class="alert alert-error">Pilih ALASAN permintaan tambahan dulu (NG banyak / barang tidak sesuai / dll).</div>'; return; }
            tagTambahan = '[TAMBAHAN: ' + al + '] ';
            if (!confirm('Permintaan TAMBAHAN di luar Qty PI.\nAlasan: ' + al + '\n\n' + dipilih.map(d => '• ' + d.it.brand + ' ' + d.it.jenis + ': ' + fmt(d.qty)).join('\n') + '\n\nAjukan?')) return;
        }

        const { data: header } = await sb.from('pi_header').select('no_pi').eq('id', piId).single();
        const { data: { user } } = await sb.auth.getUser();
        const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const rows = dipilih.map(({ it, qty }) => ({
            pi_id: parseInt(piId),
            detail_id: it.id,
            no_pi: header?.no_pi || '-',
            brand: it.brand || '-',
            jenis: it.jenis || '-',
            qty_diminta: qty,
            tanggal_dibutuhkan: tanggalButuh || null,
            catatan: ((tagTambahan + (catatan || '')).trim()) || null,
            status: 'PENDING',
            requested_by: user.email,
            batch_id: batchId
        }));

        const { error } = await sb.from('permintaan_produksi').insert(rows);

        if (error) {
            msg.innerHTML = '<div class="alert alert-error">' + esc(error.message) + '</div>';
        } else {
            if (typeof addLog === 'function') {
                try { await addLog('PERMINTAAN PRODUKSI', `${user.email} mengajukan ${rows.length} jenis untuk PI ${header?.no_pi}`); } catch (e) {}
            }
            msg.innerHTML = `<div class="alert alert-success">✅ ${rows.length} permintaan berhasil diajukan! Menunggu persetujuan gudang.</div>`;
            document.getElementById('req_tanggal').value = '';
            document.getElementById('req_catatan').value = '';
            document.getElementById('req_pi_select').value = '';
            piItems = [];
            piSelesaiCount = 0;
            renderItemRows();
            await loadDaftarPermintaan();
        }
    }

    // ============================================================
    // BATAS PERMINTAAN (kurang PI - permintaan lain yang masih berjalan)
    // ============================================================
    async function hitungBatas(detailId, excludeId) {
        const [d, k, rq] = await Promise.all([
            sb.from('pi_detail').select('qty_pi').eq('id', detailId).single(),
            sb.from('barang_keluar').select('qty, keterangan').eq('detail_id', detailId),
            sb.from('permintaan_produksi').select('id, qty_diminta, approved_qty, status').eq('detail_id', detailId).in('status', ['PENDING', 'DISETUJUI'])
        ]);
        const qtyPi = d.data?.qty_pi || 0;
        let sudah = 0;
        (k.data || []).forEach(x => { if (!(x.keterangan || '').startsWith('NG ')) sudah += x.qty || 0; });
        let sedangLain = 0;
        (rq.data || []).forEach(x => {
            if (String(x.id) === String(excludeId)) return;
            sedangLain += x.status === 'DISETUJUI' ? (x.approved_qty || 0) : (x.qty_diminta || 0);
        });
        const kurang = qtyPi - sudah;
        return { qtyPi, sudah, kurang, sedangLain, maxMinta: Math.max(0, kurang - sedangLain) };
    }

    // ============================================================
    // DAFTAR PERMINTAAN
    // ============================================================
    async function loadDaftarPermintaan() {
        const container = document.getElementById('daftarPermintaanList');
        let q = sb.from('permintaan_produksi').select('*')
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .limit(300);
        if (!isAdminUser) q = q.eq('requested_by', currentUserEmail);
        const { data, error } = await q;

        if (error) {
            container.innerHTML = '<div class="info-text">❌ Error: ' + esc(error.message) + '</div>';
            return;
        }
        allRequests = data || [];
        retMap = {};
        try {
            const sid = allRequests.filter(r => r.status === 'SELESAI').map(r => r.id);
            if (sid.length) { const rr = await sb.from('return_produksi').select('permintaan_id,tipe,qty,status').in('permintaan_id', sid);
                (rr.data || []).filter(x => x.status !== 'DITOLAK').forEach(x => { const o = retMap[x.permintaan_id] || (retMap[x.permintaan_id] = {}); o[x.tipe] = (o[x.tipe] || 0) + (x.qty || 0); }); }
        } catch (e) { }

        // Admin: hitung stok gudang untuk item yang masih aktif
        stokMap = {};
        if (isAdminUser) {
            const ids = [...new Set(allRequests.filter(r => ['PENDING', 'DISETUJUI'].includes(r.status)).map(r => r.detail_id))];
            if (ids.length > 0) {
                const [m, k] = await Promise.all([
                    sb.from('barang_masuk').select('detail_id, qty, keterangan').in('detail_id', ids),
                    sb.from('barang_keluar').select('detail_id, qty').in('detail_id', ids)
                ]);
                ids.forEach(id => { stokMap[id] = 0; });
                (m.data || []).filter(x => !String(x.keterangan||'').startsWith('[📄')).forEach(x => { stokMap[x.detail_id] += x.qty || 0; });
                (k.data || []).forEach(x => { stokMap[x.detail_id] -= x.qty || 0; });
            }
        }

        try { manualMap = isAdminUser ? await manualBelumTerhubung(allRequests.filter(r => ['PENDING', 'DISETUJUI'].includes(r.status)).map(r => r.detail_id)) : {}; } catch (e) { manualMap = {}; }
        try { const ids = [...new Set(allRequests.map(r => r.detail_id).filter(Boolean))]; piQty = {}; if (ids.length) { const pr = await sb.from('pi_detail').select('id,qty_pi').in('id', ids); (pr.data || []).forEach(x => piQty[x.id] = x.qty_pi); } } catch (e) { }
        await muatTandaLog();
        renderDaftar(); autoMulai();
        
    }

    function hitungStatus() {
        const c = { all: allRequests.length, aktif: allRequests.filter(r => r.status === 'PENDING' || r.status === 'DISETUJUI').length, PENDING: 0, DISETUJUI: 0, DITOLAK: 0, SELESAI: 0, DIBATALKAN: 0 };
        allRequests.forEach(r => { if (c[r.status] !== undefined) c[r.status]++; });
        c.aktif = allRequests.filter(r => lolosK(r, 'aktif')).length; c.cetak = allRequests.filter(r => lolosK(r, 'cetak')).length; c.arsip = allRequests.filter(r => lolosK(r, 'arsip')).length;
        return c;
    }

    function setStatusFilter(k) {
        activeStatus = k;
        renderDaftar();
    }

    function renderChips() {
        const c = hitungStatus();
        const defs = [['aktif', '🟢 Aktif'], ['cetak', '🖨️ Belum dicetak'], ['arsip', '🗄️ Arsip'], ['all', 'Semua'], ['PENDING', '⏳ Pending'], ['DISETUJUI', '✅ Disetujui'], ['DITOLAK', '❌ Ditolak'], ['DIBATALKAN', '🚫 Dibatalkan']];
        document.getElementById('chipsBar').innerHTML = defs.map(([k, l]) =>
            `<button type="button" class="chip ${activeStatus === k ? 'active' : ''}" onclick="GP.mods.perm.setStatusFilter('${k}')">${l}<span class="n">${c[k]}</span></button>`
        ).join('');

        const info = document.getElementById('ringkasanAdmin');
        if (info) {
            info.innerHTML = (isAdminUser && (c.PENDING + c.DISETUJUI) > 0)
                ? `<div class="alert alert-strip">🔔 ${c.PENDING} menunggu persetujuan · ${c.DISETUJUI} siap diproses</div>`
                : '';
        }
    }

    function stokHtml(r) {
        if (!['PENDING', 'DISETUJUI'].includes(r.status)) return '<span class="sub">-</span>';
        const stok = stokMap[r.detail_id];
        if (stok === undefined) return '<span class="sub">-</span>';
        const butuh = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
        const kurang = stok < butuh;
        return `<b style="color:${kurang ? '#dc2626' : '#065f46'};">${fmt(stok)}</b>${kurang ? '<div class="sub" style="color:#dc2626;">⚠️ kurang</div>' : ''}`;
    }

    function qtyDisetujuiHtml(r) {
        if (r.status === 'DISETUJUI') {
            const beda = r.approved_qty !== r.qty_diminta;
            return `<b${beda ? ' style="color:#b45309;"' : ''}>${fmt(r.approved_qty)}</b>`;
        }
        if (r.status === 'SELESAI') {
            const beda = r.qty_diberikan !== r.qty_diminta;
            return `<b${beda ? ' style="color:#b45309;"' : ''}>${fmt(r.qty_diberikan)}</b><div class="sub">diberikan</div>`;
        }
        return '<span class="sub">-</span>';
    }

    function aksiHtml(r) { return aksiAsli(r) + manualNote(r) + cetakNote(r); }
    function aksiAsli(r) {
        const own = r.requested_by === currentUserEmail;
        if (isAdminUser) {
            if (r.status === 'PENDING') {
                return `<div style="white-space:nowrap;">
                    <input type="number" class="qty-approve-input" id="approveQty_${r.id}" value="${r.qty_diminta}" min="1">
                    <button class="btn-small btn-setujui" onclick="GP.mods.perm.setujuiPermintaan(${r.id})">✅ Setujui</button>
                    <button class="btn-small btn-tolak" onclick="GP.mods.perm.tolakPermintaan(${r.id})">❌ Tolak</button>
                    <button class="btn-small btn-edit" title="Edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️</button>
                    <button class="btn-small btn-batal" title="Batalkan" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫</button>
                </div>`;
            }
            if (r.status === 'DISETUJUI') {
                return `<div style="white-space:nowrap;">
                    <button class="btn-small btn-proses" onclick="GP.mods.perm.prosesPermintaan(${r.id})">🚚 Proses (${fmt(r.approved_qty)})</button>
                    <button class="btn-small btn-edit" title="Edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️</button>
                    <button class="btn-small btn-batal" title="Batalkan" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫</button>
                </div>`;
            }
            if (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') {
                return `<div style="white-space:nowrap;">
                    <button class="btn-small btn-buka" onclick="GP.mods.perm.bukaKembali(${r.id})">🔄 Buka Kembali</button>
                    <button class="btn-small btn-hapus" title="Hapus permanen" onclick="GP.mods.perm.hapusPermintaan(${r.id})">🗑️</button>
                </div>`;
            }
            return `<div style="white-space:nowrap;">
                ${selesaiAksi(r)}
                <button class="btn-small btn-hapus" title="Hapus permanen" onclick="GP.mods.perm.hapusPermintaan(${r.id})">🗑️</button>
            </div>`;
        }
        // leader
        if (r.status === 'PENDING' && own) {
            return `<div style="white-space:nowrap;">
                <button class="btn-small btn-edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️ Edit</button>
                <button class="btn-small btn-batal" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫 Batalkan</button>
            </div>`;
        }
        if (r.status === 'PENDING') return '<span class="sub">Menunggu persetujuan gudang</span>';
        if (r.status === 'DISETUJUI') return '<span class="sub">Disetujui, menunggu diproses gudang</span>';
        if (r.status === 'SELESAI') return selesaiAksi(r);
        return '<span class="sub">-</span>';
    }

    function layarHP() {
        return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px)').matches;
    }

    function renderCards(rows) {
        let html = '';
        for (const r of rows) {
            let lbl = 'Disetujui', val = '-', beda = false;
            if (r.status === 'DISETUJUI') { val = fmt(r.approved_qty); beda = r.approved_qty !== r.qty_diminta; }
            else if (r.status === 'SELESAI') { lbl = 'Diberikan'; val = fmt(r.qty_diberikan); beda = r.qty_diberikan !== r.qty_diminta; }
            const alasan = (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') && r.alasan_tolak
                ? `<div class="req-list-note" style="color:#991b1b;">Alasan: ${esc(r.alasan_tolak)}</div>` : '';
            const catatan = catBersih(r.catatan) ? `<div class="req-list-note">📝 ${esc(catBersih(r.catatan))}</div>` : '';
            html += `<div class="req-list-card">
                <div class="req-list-head">
                    <div><div class="req-list-pi">${esc(r.no_pi)}</div><div class="req-list-barang">${esc(r.brand)} | ${esc(r.jenis)}</div></div>
                    <span class="status-badge status-${esc(String(r.status).toLowerCase())}">${STATUS_LABEL[r.status] || esc(r.status)}</span>
                </div>
                <div class="req-list-grid">
                    <div><span>Diminta</span><b>${fmt(r.qty_diminta)}</b></div>
                    <div><span>${lbl}</span><b${beda ? ' style="color:#b45309;"' : ''}>${val}</b></div>
                    ${isAdminUser ? `<div><span>Stok Gudang</span>${stokHtml(r)}</div>` : ''}
                    <div><span>Butuh Tgl</span><b>${fmtTanggal(r.tanggal_dibutuhkan)}</b></div>
                </div>
                <div class="req-list-meta">Diajukan ${fmtWaktu(r.created_at)}${isAdminUser ? ' oleh ' + esc(namaPendek(r.requested_by)) : ''}</div>
                ${catatan}${alasan}
                <div class="req-list-aksi">${aksiHtml(r)}</div>
            </div>`;
        }
        return html;
    }

    function renderDaftar() {
        renderChips();
        const container = document.getElementById('daftarPermintaanList');
        let rp = document.getElementById('ringkasanPI'); if (!rp) { rp = document.createElement('div'); rp.id = 'ringkasanPI'; container.parentNode.insertBefore(rp, container); }
        rp.innerHTML = activeStatus === 'arsip' ? '' : ringkasanPI();
        const cari = (document.getElementById('searchReq')?.value || '').toLowerCase().trim();

        const rows = allRequests.filter(r => {
            if (!lolosTab(r)) return false;
            if (!cari) return true;
            return [r.no_pi, r.brand, r.jenis, r.requested_by, r.catatan].join(' ').toLowerCase().includes(cari);
        });

        if (rows.length === 0) {
            container.innerHTML = '<div class="info-text" style="padding:15px;text-align:center;">' + (activeStatus === 'aktif' ? '✅ Tidak ada yang perlu dikerjakan atau dicetak. Permintaan yang sudah selesai dan dicetak ada di tab 🗄️ Arsip.' : 'Tidak ada permintaan') + '</div>';
            return;
        }

        if (layarHP()) {
            container.innerHTML = renderCards(rows);
            return;
        }

        let html = '<div class="table-wrapper"><table><thead><tr>' +
            '<th>Diajukan</th><th>PI / Barang</th><th>Diminta</th><th>Disetujui</th>' +
            (isAdminUser ? '<th>Stok Gudang</th>' : '') +
            '<th>Butuh Tgl</th><th>Catatan</th><th>Status</th><th>Aksi</th>' +
            '</tr></thead><tbody>';

        for (const r of rows) {
            const alasan = (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') && r.alasan_tolak
                ? `<div class="sub" style="color:#991b1b;">Alasan: ${esc(r.alasan_tolak)}</div>` : '';
            html += `<tr>
                <td>${fmtWaktu(r.created_at)}${isAdminUser ? `<div class="sub">${esc(namaPendek(r.requested_by))}</div>` : ''}</td>
                <td><b>${esc(r.no_pi)}</b><div class="sub">${esc(r.brand)} | ${esc(r.jenis)}</div></td>
                <td>${fmt(r.qty_diminta)}</td>
                <td>${qtyDisetujuiHtml(r)}</td>
                ${isAdminUser ? `<td>${stokHtml(r)}</td>` : ''}
                <td>${fmtTanggal(r.tanggal_dibutuhkan)}</td>
                <td class="catatan">${esc(catBersih(r.catatan) || '-')}</td>
                <td><span class="status-badge status-${esc(String(r.status).toLowerCase())}">${STATUS_LABEL[r.status] || esc(r.status)}</span>${alasan}</td>
                <td>${aksiHtml(r)}</td>
            </tr>`;
        }
        html += '</tbody></table></div>';
        container.innerHTML = html;
    }

    // ============================================================
    // AKSI (dengan penjagaan status supaya tidak bentrok)
    // ============================================================
    async function ubahStatus(id, dariStatus, patch, logAksi, logDetail) {
        const { data, error } = await sb.from('permintaan_produksi').update(patch).eq('id', id).in('status', dariStatus).select();
        if (error) { alert('Gagal: ' + error.message); return false; }
        if (!data || data.length === 0) {
            alert('Status permintaan ini sudah berubah (mungkin sudah diproses atau dibatalkan). Daftar akan dimuat ulang.');
            await loadDaftarPermintaan();
            return false;
        }
        if (typeof addLog === 'function') {
            try { await addLog(logAksi, logDetail); } catch (e) {}
        }
        await loadDaftarPermintaan();
        return true;
    }

    async function setujuiPermintaan(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        const approvedQty = parseInt(document.getElementById('approveQty_' + id).value);
        if (!approvedQty || approvedQty <= 0) { alert('Qty disetujui tidak valid!'); return; }

        const batas = await hitungBatas(r.detail_id, id);
        let pesan = `Setujui "${r.brand} - ${r.jenis}" sebanyak ${fmt(approvedQty)}?`;
        if (approvedQty !== r.qty_diminta) pesan += `\n(Beda dari yang diminta: ${fmt(r.qty_diminta)})`;
        if (approvedQty > batas.maxMinta) pesan += `\n\n⚠️ Melebihi batas kekurangan PI (maks ${fmt(batas.maxMinta)}).`;
        const stok = stokMap[r.detail_id];
        if (stok !== undefined && approvedQty > stok) pesan += `\n⚠️ Stok gudang saat ini hanya ${fmt(stok)}.`;
        if (!confirm(pesan)) return;

        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['PENDING'], {
            status: 'DISETUJUI', approved_qty: approvedQty, approved_by: user.email, approved_at: new Date().toISOString()
        }, 'SETUJUI PERMINTAAN', `${user.email} menyetujui permintaan #${id} (${r.brand} - ${r.jenis}) sebanyak ${approvedQty}`);
    }

    async function tolakPermintaan(id) {
        const alasan = prompt('Alasan menolak permintaan ini?');
        if (alasan === null) return;
        if (!alasan.trim()) { alert('Alasan wajib diisi!'); return; }
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['PENDING'], {
            status: 'DITOLAK', alasan_tolak: alasan.trim(), approved_by: user.email, approved_at: new Date().toISOString()
        }, 'TOLAK PERMINTAAN', `${user.email} menolak permintaan #${id}: ${alasan.trim()}`);
    }

    async function batalkanPermintaan(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Batalkan permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)})?`)) return;

        let alasan = null;
        if (isAdminUser && r.requested_by !== currentUserEmail) {
            alasan = prompt('Alasan pembatalan (opsional, akan terlihat oleh pemohon):');
            if (alasan === null) return;
        }
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, isAdminUser ? ['PENDING', 'DISETUJUI'] : ['PENDING'], {
            status: 'DIBATALKAN', alasan_tolak: (alasan && alasan.trim()) ? alasan.trim() : null
        }, 'BATAL PERMINTAAN', `${user.email} membatalkan permintaan #${id} (${r.brand} - ${r.jenis})`);
    }

    async function bukaKembali(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Buka kembali permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)}) menjadi PENDING?`)) return;
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['DITOLAK', 'DIBATALKAN'], {
            status: 'PENDING', alasan_tolak: null, approved_qty: null, approved_by: null, approved_at: null
        }, 'BUKA KEMBALI PERMINTAAN', `${user.email} membuka kembali permintaan #${id} (${r.brand} - ${r.jenis})`);
    }



    // ============================================================
    // HAPUS PERMANEN (khusus admin)
    // ============================================================
    async function hapusPermintaan(id) {
        if (!isAdminUser || !id) return;
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) {
            alert('Permintaan tidak ditemukan (mungkin sudah dihapus). Daftar akan dimuat ulang.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        let pesan = `HAPUS PERMANEN permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)}) dari ${namaPendek(r.requested_by)}?\n\nData tidak bisa dikembalikan.`;
        if (r.status === 'SELESAI') {
            pesan += '\n\n⚠️ Permintaan ini sudah SELESAI. Catatan Barang Keluar-nya TIDAK ikut terhapus. Kalau itu juga data uji coba, hapus juga di histori Barang Keluar.';
        }
        if (!confirm(pesan)) return;

        const { data: terhapus, error } = await sb.from('permintaan_produksi').delete().eq('id', id).select();
        if (error) { alert('Gagal menghapus: ' + error.message); return; }
        if (!terhapus || terhapus.length === 0) {
            alert('Tidak ada data yang terhapus (kemungkinan ditolak oleh aturan akses database). Pastikan akun ini admin.');
            return;
        }

        const { data: { user } } = await sb.auth.getUser();
        if (typeof addLog === 'function') {
            try { await addLog('HAPUS PERMINTAAN', `${user.email} menghapus permintaan #${id} (${r.brand} - ${r.jenis}, ${r.qty_diminta}, status ${r.status})`); } catch (e) {}
        }
        tutupEdit();
        await loadDaftarPermintaan();
    }

    // ============================================================
    // EDIT
    // ============================================================
    async function bukaEdit(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        const own = r.requested_by === currentUserEmail;
        const boleh = isAdminUser ? ['PENDING', 'DISETUJUI'].includes(r.status) : (own && r.status === 'PENDING');
        if (!boleh) {
            alert('Permintaan ini sudah tidak bisa diedit (status: ' + r.status + ').');
            await loadDaftarPermintaan();
            return;
        }

        editingId = id;
        editStatus = r.status;
        editMode = r.status === 'DISETUJUI' ? 'disetujui' : 'diminta';
        editBatas = null;

        document.getElementById('editInfo').innerHTML =
            `<b>${esc(r.no_pi)}</b> · ${esc(r.brand)} | ${esc(r.jenis)} · Diminta: ${fmt(r.qty_diminta)}` +
            (r.status === 'DISETUJUI' ? ` · Disetujui: ${fmt(r.approved_qty)}` : '');
        document.getElementById('editQtyLabel').textContent = editMode === 'disetujui' ? 'Jumlah disetujui' : 'Jumlah diminta';
        document.getElementById('editQty').value = editMode === 'disetujui' ? r.approved_qty : r.qty_diminta;
        document.getElementById('editTanggal').value = r.tanggal_dibutuhkan || '';
        document.getElementById('editCatatan').value = r.catatan || '';
        document.getElementById('editMsg').innerHTML = '';
        document.getElementById('editBatas').textContent = 'Menghitung batas...';
        document.getElementById('btnHapusEdit').style.display = isAdminUser ? 'inline-block' : 'none';
        document.getElementById('editModal').style.display = 'flex';

        editBatas = await hitungBatas(r.detail_id, r.id);
        document.getElementById('editBatas').innerHTML =
            `Qty PI: ${fmt(editBatas.qtyPi)} · Sudah keluar: ${fmt(editBatas.sudah)} · Kurang: <b>${fmt(editBatas.kurang)}</b> · ` +
            `Permintaan lain yang berjalan: ${fmt(editBatas.sedangLain)} · <b>Maks: ${fmt(editBatas.maxMinta)}</b>`;
    }

    function tutupEdit() {
        document.getElementById('editModal').style.display = 'none';
        editingId = null;
    }

    async function simpanEdit() {
        if (!editingId) return;
        const msg = document.getElementById('editMsg');
        const qty = parseInt(document.getElementById('editQty').value);
        const tanggal = document.getElementById('editTanggal').value || null;
        const catatan = document.getElementById('editCatatan').value.trim();

        if (!qty || qty <= 0) { msg.innerHTML = '<div class="alert alert-error">Jumlah harus lebih dari 0!</div>'; return; }

        const { data: cur } = await sb.from('permintaan_produksi').select('*').eq('id', editingId).single();
        if (!cur || cur.status !== editStatus) {
            alert('Status permintaan sudah berubah, edit dibatalkan. Daftar akan dimuat ulang.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        if (!editBatas) editBatas = await hitungBatas(cur.detail_id, cur.id);
        if (qty > editBatas.maxMinta) {
            if (!isAdminUser) {
                msg.innerHTML = `<div class="alert alert-error">Jumlah ${fmt(qty)} melebihi batas yang boleh diminta (${fmt(editBatas.maxMinta)}).</div>`;
                return;
            }
            if (!confirm(`Jumlah ${fmt(qty)} melebihi batas kekurangan PI (maks ${fmt(editBatas.maxMinta)}). Tetap simpan?`)) return;
        }

        const patch = { tanggal_dibutuhkan: tanggal, catatan: catatan || null };
        if (editMode === 'disetujui') patch.approved_qty = qty; else patch.qty_diminta = qty;

        const { data, error } = await sb.from('permintaan_produksi').update(patch).eq('id', editingId).eq('status', editStatus).select();
        if (error) { msg.innerHTML = '<div class="alert alert-error">' + esc(error.message) + '</div>'; return; }
        if (!data || data.length === 0) {
            alert('Status permintaan sudah berubah, edit tidak tersimpan.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        const { data: { user } } = await sb.auth.getUser();
        if (typeof addLog === 'function') {
            try { await addLog('EDIT PERMINTAAN', `${user.email} mengubah permintaan #${editingId} (${cur.brand} - ${cur.jenis}) jumlah ${editMode === 'disetujui' ? cur.approved_qty : cur.qty_diminta} → ${qty}`); } catch (e) {}
        }
        tutupEdit();
        await loadDaftarPermintaan();
    }

    // ============================================================
    // HALAMAN
    // ============================================================
    async function loadHalaman() {
        document.getElementById('gpMain').innerHTML = `
            <div class="card">
                <div class="card-title">🙋 Ajukan Permintaan Barang</div>
                <div id="msgReq"></div>

                <label>Pilih No PI</label>
                <select id="req_pi_select" onchange="GP.mods.perm.onReqPiChange()">
                    <option value="">Loading...</option>
                </select>

                <label>Item di PI ini</label>
                <div id="reqItemContainer"></div>

                <label>Tanggal Dibutuhkan (opsional)</label>
                <input type="date" id="req_tanggal">

                <label>Catatan (opsional, berlaku untuk semua item di atas)</label>
                <textarea id="req_catatan" placeholder="Contoh: untuk line A, urgent, dll."></textarea>

                <button onclick="GP.mods.perm.simpanPermintaan()">🙋 Ajukan Permintaan</button>
                <span class="info-text">📌 Semua item PI yang masih kurang muncul otomatis. "Sudah Keluar" hanya menghitung barang yang benar-benar sudah diserahkan ke produksi. Setiap item disetujui/ditolak terpisah oleh gudang.</span>
            </div>

            <div class="card">
                <div class="card-title">
                    <span>${isAdminUser ? '📋 Daftar Permintaan (semua pemohon)' : '📋 Permintaan Saya'}</span>
                    <button type="button" class="btn-refresh" onclick="GP.mods.perm.loadDaftarPermintaan()">🔄 Refresh</button>
                </div>
                <div id="ringkasanAdmin"></div>
                <div id="chipsBar" class="chips"></div>
                <input type="text" id="searchReq" class="search-input" placeholder="🔍 Cari No PI, brand, jenis${isAdminUser ? ', pemohon' : ''}..." oninput="GP.mods.perm.renderDaftar()">
                <div id="daftarPermintaanList">
                    <div class="info-text">⏳ Memuat...</div>
                </div>
            </div>
        `;
        renderItemRows();

        // Ganti tampilan tabel <-> kartu otomatis saat ukuran layar berubah (mis. HP diputar)
        if (typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(max-width: 700px)');
            const saatBerubah = () => { if (allRequests.length) renderDaftar(); };
            if (mq.addEventListener) mq.addEventListener('change', saatBerubah);
            else if (mq.addListener) mq.addListener(saatBerubah);
        }

        await loadPiList();
        await loadDaftarPermintaan();
    }

    async function prosesPermintaan(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        if (r.status !== 'DISETUJUI') {
            alert('Permintaan ini tidak lagi berstatus DISETUJUI (status sekarang: ' + r.status + ').');
            await loadDaftarPermintaan();
            return;
        }
        const [m, k] = await Promise.all([
            sb.from('barang_masuk').select('qty,keterangan').eq('detail_id', r.detail_id),
            sb.from('barang_keluar').select('qty').eq('detail_id', r.detail_id)
        ]);
        let stok = 0;
        (m.data || []).filter(x => !String(x.keterangan||'').startsWith('[📄')).forEach(x => stok += x.qty || 0);
        (k.data || []).forEach(x => stok -= x.qty || 0);
        { const mm = (await manualBelumTerhubung([r.detail_id]))[r.detail_id] || 0;
          if (mm > 0 && !confirm(`⚠️ PERHATIAN\n\nUntuk item ini sudah ada Barang Keluar MANUAL ${fmt(mm)} pcs yang belum terhubung ke permintaan.\n\nKalau barang itu memang pengiriman untuk permintaan ini, JANGAN diproses lagi (stok akan terpotong dobel). Pilih Batal, lalu klik "Sudah dikirim manual".\n\nOK = tetap Proses (mengeluarkan lagi).`)) return; }
        const def = Math.min(r.approved_qty || 0, Math.max(stok, 0));
        const s = prompt(`Serahkan berapa untuk "${r.brand} - ${r.jenis}" (PI ${r.no_pi})?\n\nDisetujui: ${fmt(r.approved_qty)}\nStok gudang saat ini: ${fmt(stok)}`, def > 0 ? def : r.approved_qty);
        if (s === null) return;
        const qty = parseInt(s);
        if (!qty || qty <= 0) { alert('Jumlah tidak valid!'); return; }
        if (qty > stok && !confirm(`Stok gudang hanya ${fmt(stok)}. Tetap serahkan ${fmt(qty)}? (stok akan minus)`)) return;
        const sisaP = (r.approved_qty || 0) - qty;
        let partial = false;
        if (sisaP > 0) {
            if (confirm(`Diserahkan ${fmt(qty)} dari ${fmt(r.approved_qty)} yang disetujui.\n\nOK = KIRIM SEBAGIAN (PARTIAL): sisa ${fmt(sisaP)} tetap menunggu dan dikirim di pengiriman berikutnya.\nBatal = pilihan lain.`)) partial = true;
            else if (!confirm(`Tutup permintaan dengan ${fmt(qty)} saja? Sisa ${fmt(sisaP)} dianggap tidak dikirim.`)) return;
        } else if (qty !== r.approved_qty && !confirm(`Jumlah (${fmt(qty)}) berbeda dari yang disetujui (${fmt(r.approved_qty)}). Lanjutkan?`)) return;
        const { data: { user } } = await sb.auth.getUser();
        const today = new Date().toISOString().split('T')[0];
        /* tanggal histori = tanggal DIBUTUHKAN (barang sudah keluar saat itu); tanggal input asli dicatat di keterangan */
        const tglButuh = /^\d{4}-\d{2}-\d{2}$/.test(String(r.tanggal_dibutuhkan || '').slice(0, 10)) ? String(r.tanggal_dibutuhkan).slice(0, 10) : '';
        const tglKeluar = (tglButuh && tglButuh < today) ? tglButuh : today;
        const infoInput = tglKeluar !== today ? ' · diinput ' + today.split('-').reverse().join('/') : '';
        const ins = await sb.from('barang_keluar').insert([{
            detail_id: r.detail_id, tanggal: tglKeluar, qty: qty,
            keterangan: `Permintaan produksi #${r.id} (${namaPendek(r.requested_by)})${infoInput}`, created_by: user.email
        }]).select();
        if (ins.error) { alert('Gagal mencatat barang keluar: ' + ins.error.message); return; }
        const upd = await sb.from('permintaan_produksi').update({
            status: 'SELESAI', qty_diberikan: qty, processed_by: user.email, processed_at: new Date().toISOString()
        }).eq('id', id).eq('status', 'DISETUJUI').select();
        if (upd.error || !upd.data || upd.data.length === 0) {
            const bid = ins.data && ins.data[0] && ins.data[0].id;
            if (bid) await sb.from('barang_keluar').delete().eq('id', bid);
            alert('Gagal memperbarui status permintaan' + (upd.error ? ': ' + upd.error.message : ' (status sudah berubah)') + '. Catatan barang keluar dibatalkan.');
            await loadDaftarPermintaan();
            return;
        }
        if (partial) {
            const baru = { pi_id: r.pi_id, detail_id: r.detail_id, no_pi: r.no_pi, brand: r.brand, jenis: r.jenis, qty_diminta: sisaP, approved_qty: sisaP, tanggal_dibutuhkan: r.tanggal_dibutuhkan,
                catatan: (catBersih(r.catatan) ? catBersih(r.catatan) + ' · ' : '') + `Sisa pengiriman partial dari #${r.id}`, status: 'DISETUJUI', requested_by: r.requested_by, batch_id: r.batch_id, approved_by: r.approved_by, approved_at: r.approved_at, parent_id: r.id };
            let i2 = await sb.from('permintaan_produksi').insert([baru]);
            if (i2.error && /parent_id/.test(i2.error.message || '')) { delete baru.parent_id; i2 = await sb.from('permintaan_produksi').insert([baru]); }
            if (i2.error) alert('⚠️ Pengiriman ' + fmt(qty) + ' tercatat, tetapi sisa ' + fmt(sisaP) + ' gagal dibuat otomatis: ' + i2.error.message + '\nBuat permintaan sisa secara manual.');
        }
        addLog('PROSES PERMINTAAN', `${user.email} menyerahkan ${qty}${partial ? ' (PARTIAL, sisa ' + sisaP + ')' : ''} untuk permintaan #${id} (${r.brand} - ${r.jenis})`);
        await loadDaftarPermintaan();
    }

    // ===== Bukti serah terima ke Produksi (1 bukti = 1 PI, banyak item) + konfirmasi Terima + pengiriman partial =====
    let retMap = {};
    let manualMap = {};
    const hariKey = iso => { const d = new Date(iso); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
    function grupBukti(r) {
        const k = hariKey(r.processed_at);
        /* satu nota = satu hari + satu pengajuan (batch_id) + satu "gelombang cetak": item yang sudah dicetak (stempel waktu sama) tidak bercampur dengan item yang belum dicetak */
        const stp = x => { const t = tanda(x); return t ? String(t[2] || t[1] || 'x') : ''; };
        const sr = stp(r);
        return allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && hariKey(x.processed_at) === k && stp(x) === sr && (x.batch_id || '') === (r.batch_id || '')).sort((a, b) => a.id - b.id);
    }
    const bstNo = r => { const g = grupBukti(r); return 'BST-' + hariKey(r.processed_at) + '-' + String(g.length ? g[0].id : r.id).padStart(4, '0'); };
    const anak = r => allRequests.filter(x => x.id !== r.id && x.status !== 'DIBATALKAN' && x.status !== 'DITOLAK' && (x.parent_id === r.id || (x.catatan || '').includes('partial dari #' + r.id + '')));
    const sisaPartial = r => anak(r).reduce((a, x) => a + (x.approved_qty || x.qty_diminta || 0), 0);
    function selesaiAksi(r) {
        const own = r.requested_by === currentUserEmail;
        const g = grupBukti(r);
        const ret = retMap[r.id];
        const retTxt = ret ? `<div class="sub" style="color:#b45309;">↩ Return: ${ret.NG ? 'NG ' + fmt(ret.NG) : ''}${ret.NG && ret.KURANG ? ' · ' : ''}${ret.KURANG ? 'Kurang ' + fmt(ret.KURANG) : ''}</div>` : '';
        const sp = sisaPartial(r);
        const partTxt = sp > 0 ? `<div class="sub" style="color:#1d4ed8;">📦 Partial — sisa ${fmt(sp)} menyusul</div>` : '';
        const trm = r.diterima_at
            ? `<div class="sub" style="color:#166534;">✅ Diterima ${esc(namaPendek(r.diterima_oleh))} · ${fmtWaktu(r.diterima_at)}</div>`
            : `<div class="sub" style="color:#b45309;">⏳ Belum dikonfirmasi penerima</div>`;
        const belum = g.filter(x => !x.diterima_at).length;
        const btnCat = (r.diterima_at && (own || isAdminUser)) ? ` <button class="btn-small btn-edit" onclick="GP.mods.perm.catatLeader(${r.id})">📝 Catatan</button>` : '';
        const btnTerima = (!r.diterima_at && (own || isAdminUser)) ? `<button class="btn-small btn-proses" onclick="GP.mods.perm.terimaPermintaan(${r.id})">✅ Terima${g.length > 1 ? ' semua (' + belum + ' item)' : ' barang'}</button>` : '';
        return `<div style="white-space:normal;">
            <div class="sub">${bstNo(r)}${g.length > 1 ? ' · ' + g.length + ' item' : ''} · diserahkan ${fmtWaktu(r.processed_at)}${r.processed_by ? ' oleh ' + esc(namaPendek(r.processed_by)) : ''}</div>
            ${trm}${catLeaderTxt(r)}${partTxt}${retTxt}${String(r.catatan || '').includes(MANUAL_TAG) ? '<div class="sub" style="color:#475569;">✋ Dikirim manual (tercatat lewat Barang Keluar)</div>' : ''}
            <div style="margin-top:4px;white-space:nowrap;">${btnTerima}${btnCat} <button class="btn-small btn-edit" onclick="GP.mods.perm.cetakBukti(${r.id})">🖨️ Bukti${g.length > 1 ? ' (' + g.length + ' item)' : ''}</button>${isAdminUser ? ' <button class="btn-small btn-edit" onclick="GP.mods.perm.editSelesai(' + r.id + ')" title="Ubah jumlah (salah input)">✏️ Edit jumlah</button>' : ''}</div></div>`;
    }
    async function terimaPermintaan(id) {
        const r = allRequests.find(x => x.id === id); if (!r) return;
        const g = grupBukti(r).filter(x => !x.diterima_at);
        const daftar = g.map(x => `• ${x.jenis}: ${fmt(x.qty_diberikan)}`).join('\n');
        if (!confirm(`Konfirmasi: kamu SUDAH MENERIMA barang berikut (PI ${r.no_pi})?\n\n${daftar}\n\nHitung dulu barangnya. Kalau ada yang NG atau kurang, ajukan di menu Return Produksi setelah ini.`)) return;
        const catLeader = prompt('Ada kejanggalan pada barang yang diterima?\n(mis. jumlah kurang, ada NG, salah jenis/ukuran)\n\nTulis di sini, atau kosongkan kalau semuanya sesuai:', ''); if (catLeader === null) return;
        let gagal = '';
        for (const x of g) {
            const { error } = await sb.rpc('terima_permintaan_produksi', { p_id: x.id });
            if (error) { gagal = error.message; break; }
        }
        if (gagal) { alert('❌ ' + gagal + '\n\nKalau pesannya "function ... not found", jalankan dulu file supabase_gudang_serah_produksi.sql di Supabase Gudang Pro.'); await loadDaftarPermintaan(); return; }
        if (String(catLeader || '').trim()) { for (const x of g) { const c = await sb.rpc('catat_kejanggalan_produksi', { p_id: x.id, p_teks: catLeader }); if (c.error) { alert('Barang tercatat DITERIMA, tapi catatan gagal disimpan: ' + c.error.message + '\n\nJalankan dulu tambahan SQL di supabase_gudang_serah_produksi.sql (Supabase Gudang Pro).'); break; } } }
        addLog('TERIMA BARANG PRODUKSI', `${currentUserEmail} menerima ${g.length} item PI ${r.no_pi} (${bstNo(r)})`);
        showToast('Penerimaan barang tercatat', 'success');
        await loadDaftarPermintaan();
    }
function fitNota(w){ try{ const d=w.document, hs=[...d.querySelectorAll('.hal')], fs=[...d.querySelectorAll('.fit')]; if(!hs.length) return;
        const cs=w.getComputedStyle(hs[0]); const avail=hs[0].clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-3;
        let sc=1; fs.forEach(f=>{ if(f.offsetHeight>avail) sc=Math.min(sc,avail/f.offsetHeight); });
        if(sc<1) fs.forEach(f=>{ f.style.transformOrigin='top left'; f.style.transform='scale('+sc+')'; f.style.width=(100/sc)+'%'; }); }catch(e){} }
    async function cetakBukti(id) {
        const r = allRequests.find(x => x.id === id); if (!r) return;
        let g = grupBukti(r);
        {   // item lain dari PI & peminta yang sama, hari lain, yang BELUM pernah dicetak -> tawarkan dicetak gabungan
            const idG = new Set(g.map(x => x.id));
            const lain = allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && !idG.has(x.id) && !sudahCetak(x)).sort((a, b) => a.id - b.id);
            if (lain.length) {
                const perHari = {}; lain.forEach(x => { const k = fmtWaktu(x.processed_at).split(',')[0]; perHari[k] = (perHari[k] || 0) + 1; });
                if (confirm(`PI ${r.no_pi} masih punya ${lain.length} item lain yang BELUM dicetak (tanggal berbeda):\n` + Object.keys(perHari).map(k => `• ${k}: ${perHari[k]} item`).join('\n') + `\n\nOK = cetak GABUNGAN (${g.length + lain.length} item) dalam satu nota.\nBatal = cetak hanya ${g.length} item tanggal ini.\n(Item yang sudah pernah dicetak tidak ikut.)`)) g = g.concat(lain).sort((a, b) => a.id - b.id);
            }
        }
        {   // item lain di hari yang sama yang SUDAH dicetak (nota terpisah) -> tawarkan digabung jadi satu nota (cetak ulang)
            const idG2 = new Set(g.map(x => x.id)), kHari = hariKey(r.processed_at);
            const sama = allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && hariKey(x.processed_at) === kHari && !idG2.has(x.id)).sort((a, b) => a.id - b.id);
            if (sama.length) {
                const daftar = sama.map(x => '• ' + (x.jenis || '-') + ' (' + fmt(x.qty_diberikan) + ')').join('\n');
                if (confirm(`PI ${r.no_pi} hari ini punya ${sama.length} item lain yang sudah dicetak di nota terpisah:\n${daftar}\n\nOK = GABUNGKAN semua jadi 1 nota (${g.length + sama.length} item).\nBatal = cetak ${g.length} item ini saja.`)) g = g.concat(sama).sort((a, b) => a.id - b.id);
            }
        }
        const no = 'BST-' + hariKey(g[0].processed_at) + '-' + String(g[0].id).padStart(4, '0');
        /* tanggal KELUAR tiap item = tanggal dibutuhkan (jika lebih awal dari tanggal input), selain itu tanggal serah */
        const kunciKeluar = x => { const p = hariKey(x.processed_at), b = String(x.tanggal_dibutuhkan || '').slice(0, 10).replace(/-/g, ''); return (/^\d{8}$/.test(b) && b < p) ? b : p; };
        const tglPendek = k => k.slice(6, 8) + '/' + k.slice(4, 6) + '/' + k.slice(2, 4);
        g = g.slice().sort((a, b) => kunciKeluar(a).localeCompare(kunciKeluar(b)) || a.id - b.id);
        const hariUnik = [...new Set(g.map(kunciKeluar))];
        const waktuTxt = hariUnik.length > 1 ? tglPendek(hariUnik[0]) + ' s/d ' + tglPendek(hariUnik[hariUnik.length - 1]) : tglPendek(hariUnik[0]);
        const perTgl = hariUnik.map(k => ({ k, n: g.filter(x => kunciKeluar(x) === k).length, q: g.filter(x => kunciKeluar(x) === k).reduce((a, x) => a + (x.qty_diberikan || 0), 0) }));
        const kk = 'bst_ket_' + no; let ket = ''; try { ket = localStorage.getItem(kk) || ''; } catch (e) { }
        const jawab = prompt('Keterangan yang mau dicetak di nota (boleh dikosongkan):', ket); if (jawab === null) return;
        ket = jawab.trim(); try { localStorage.setItem(kk, ket); } catch (e) { }
        /* brand = nama di dalam kurung pada No. PI (tanpa "PO#..."), mis. "335.11.26.ZPD (HIGH PROFILE)" -> HIGH PROFILE; cadangan: brand item yang paling sering muncul */
        const dalamKurung = ((/\(([^)]+)\)/.exec(String(r.no_pi || '')) || [])[1] || '').replace(/\s*PO\s*#.*$/i, '').trim();
        const cnt = {}; g.forEach(x => { const b = String(x.brand || '').trim(); if (b) cnt[b] = (cnt[b] || 0) + 1; });
        const brands = dalamKurung || Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0] || '';
        const diterimaOleh = (g.find(x => x.diterima_oleh) || {}).diterima_oleh, diterimaAt = (g.find(x => x.diterima_at) || {}).diterima_at;
        /* nama penerima: kalau sama dengan penyerah (mis. permintaan dibuat/diterima dari akun Admin), tanyakan nama Leader Produksi yang sebenarnya */
        let namaTerima = namaPendek(diterimaOleh || r.requested_by);
        if (namaTerima === namaPendek(r.processed_by)) {
            let simpan = ''; try { simpan = localStorage.getItem('gp_leader_prod') || ''; } catch (e) { }
            const jwb = prompt(`Penerima tercatat "${namaTerima}" (sama dengan penyerah).\nKetik nama Leader Produksi yang menerima barang (mis. wismo).\nKosongkan = tetap "${namaTerima}".`, simpan);
            if (jwb && jwb.trim()) { namaTerima = jwb.trim(); try { localStorage.setItem('gp_leader_prod', namaTerima); } catch (e) { } }
        }
        const semuaTerima = g.every(x => x.diterima_at);
        const total = g.reduce((a, x) => a + (x.qty_diberikan || 0), 0);
        const baris = g.map((x, i) => {
            const sp = sisaPartial(x), rt = retMap[x.id] || {};
            const ket = [x.qty_diberikan !== x.qty_diminta ? (sp > 0 ? 'PARTIAL, sisa ' + fmt(sp) + ' menyusul' : 'berbeda dari permintaan') : 'sesuai', rt.NG ? 'NG ' + fmt(rt.NG) : '', rt.KURANG ? 'kurang ' + fmt(rt.KURANG) : ''].filter(Boolean).join(' · ');
            const cat = (x.qty_diberikan !== x.qty_diminta || rt.NG || rt.KURANG) ? `<div style="font-size:8px;color:#b91c1c">${esc(ket)}</div>` : '';
            return `<tr><td>${i + 1}</td><td style="text-align:left">${esc(x.jenis)}${cat}</td><td>${fmt(x.qty_diminta)}</td><td>${fmt(x.approved_qty)}</td><td><b>${fmt(x.qty_diberikan)}</b></td><td style="white-space:nowrap">${tglPendek(kunciKeluar(x))}</td><td class="isi"></td><td class="isi"></td><td class="isi" style="width:22%"></td></tr>`;
        }).join('');
        const padat = g.length > 8;   // nota panjang: tata letak dipadatkan (huruf & jarak kecil) supaya 2 salinan tetap muat 1 lembar A4 tanpa diperkecil
        const kecil = '';
        const hal = (label, warna) => `<div class="hal"><div class="fit"><div class="hd"><div><b class="firma">THE ROLLING PAPER COMPANY</b><br><span class="jdl">BUKTI SERAH TERIMA BARANG KE PRODUKSI</span></div><div class="lbl" style="color:${warna};border-color:${warna};">${label}</div></div>
            <div class="nomor">No. ${no} &nbsp;|&nbsp; ${esc(waktuTxt)}</div>
            <div class="info"><b>PI:</b> ${esc(r.no_pi)} &nbsp;&nbsp; <b>Brand:</b> ${esc(brands)}</div>${ket ? '<div class="info"><b>Keterangan:</b> ' + esc(ket) + '</div>' : ''}
            <table class="items"${kecil}><thead><tr><th>No</th><th>Barang / Jenis</th><th>Diminta</th><th>Disetujui</th><th>DISERAHKAN</th><th>Tgl Keluar</th><th>Diterima</th><th>NG/Kurang</th><th>Catatan Produksi</th></tr></thead><tbody>${baris}</tbody>
            <tfoot><tr><td colspan="4" style="text-align:right"><b>Total diserahkan</b></td><td><b>${fmt(total)}</b></td><td colspan="4"></td></tr></tfoot></table>
            ${perTgl.length > 1 ? '<div class="kond" style="margin-top:3px"><b>Rincian per tanggal keluar:</b> ' + perTgl.map(t => tglPendek(t.k) + ' = ' + fmt(t.q) + ' (' + t.n + ' item)').join(' &nbsp;|&nbsp; ') + '</div>' : ''}
            <div class="kond">Hitung &amp; cek kondisi saat serah terima, isi kolom <b>Diterima</b> dan <b>NG/Kurang</b>. Jika ada NG atau kekurangan, ajukan di aplikasi menu <b>Return Produksi</b> dengan menyebut <b>${no}</b>.</div>
            <div class="ttd"><div class="tb"><div>Diserahkan (Gudang)</div><div class="sp"></div><div class="tl"></div><b>${esc(namaPendek(r.processed_by))}</b></div>
            <div class="tb"><div>Diterima (Leader Produksi)</div><div class="sp"></div><div class="tl"></div><b>${esc(namaTerima)}</b>${semuaTerima && diterimaAt ? `<div style="font-size:9px">Konfirmasi di aplikasi ${esc(fmtWaktu(diterimaAt))}</div>` : ''}</div></div>
            <div class="ft">Dicetak ${new Date().toLocaleString('id-ID')}</div></div></div>`;
        const css = `@page{size:A4 portrait;margin:0}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#000}
            html,body{width:210mm;height:295mm;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}.lembar{width:210mm;height:294mm;display:block;overflow:hidden}.hal{display:block;width:210mm;height:147mm;padding:8mm 12mm 4mm;overflow:hidden;position:relative}.hal+.hal{border-top:1.5px dashed #888}.fit{width:100%}
            .hd{display:flex;justify-content:space-between;border-bottom:2px solid #1e3a8a;padding-bottom:3px}.firma{font-size:14px;color:#1e3a8a;letter-spacing:1px}.jdl{font-size:11px;font-weight:bold}
            .lbl{font-weight:bold;border:2px solid;padding:2px 8px;border-radius:5px;font-size:10px;height:fit-content}.nomor{background:#f1f5f9;text-align:center;font-weight:bold;padding:2px;margin:4px 0;font-size:10px}
            .info{border:1px solid #999;padding:3px 6px;margin-bottom:4px}table.items{width:100%;border-collapse:collapse}table.items th,table.items td{border:1px solid #999;padding:2px 4px;text-align:center}table.items th{background:#1e3a8a;color:#fff;font-size:9px}table.items td.isi{width:15%}table.items tfoot td{background:#fef9c3}
            .kond{border:1px dashed #666;padding:3px 6px;margin:5px 0;line-height:1.5;font-size:9.5px}.ttd{display:flex;justify-content:space-around;text-align:center;font-size:10px;margin-top:3px}.tb{width:44%}.tl{border-top:1px solid #000;margin-bottom:2px}.ft{margin-top:4px;text-align:center;font-size:8px;color:#555}.sp{height:42px}
            .padat table.items td{padding:1.5px 4px;font-size:10px;line-height:1.15}.padat table.items th{font-size:8px;padding:2px}.padat .kond{padding:1px 5px;margin:2px 0;line-height:1.25;font-size:8px}.padat .sp{height:20px}.padat .info{padding:1px 5px;margin-bottom:2px}.padat .nomor{margin:2px 0;padding:1px}.padat .hd{padding-bottom:1px}.padat .ft{margin-top:1px}`;
        const w = window.open('', '_blank'); if (!w) { alert('Pop-up diblokir browser. Izinkan pop-up lalu coba lagi.'); return; }
        w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${no}</title><style>${css}</style></head><body><div class="lembar${padat ? ' padat' : ''}">${hal('ASLI - arsip Gudang', '#1e3a8a')}${hal('SALINAN - Leader Produksi', '#166534')}</div></body></html>`);
        w.document.close(); setTimeout(() => { fitNota(w); w.print(); }, 300);
        addLog('CETAK BUKTI PRODUKSI', `${no} (${g.length} item) oleh ${currentUserEmail}`);
        if (isAdminUser) { await tandaiGrup(g, '🖨️ dicetak'); await loadDaftarPermintaan(); }
    }

    function hapusEditing() { return hapusPermintaan(editingId); }

    // ===== Barang yang sudah dikeluarkan manual (lewat menu Barang Keluar) tapi permintaannya masih terbuka =====
    const MANUAL_TAG = '[dikirim manual]';
    const bukanManual = k => { k = String(k || ''); return k.startsWith('Permintaan produksi #') || k.startsWith('NG '); };
    let manualTgl = {};
    async function manualBelumTerhubung(ids) {
        const out = {}; ids = [...new Set(ids)].filter(Boolean); if (!ids.length) return out;
        const [k, p] = await Promise.all([
            sb.from('barang_keluar').select('detail_id, qty, keterangan, tanggal').in('detail_id', ids),
            sb.from('permintaan_produksi').select('detail_id, qty_diberikan, catatan').in('detail_id', ids).eq('status', 'SELESAI')
        ]);
        ids.forEach(i => { out[i] = 0; });
        (k.data || []).filter(x => !bukanManual(x.keterangan)).forEach(x => { out[x.detail_id] += x.qty || 0; if (x.tanggal && (!manualTgl[x.detail_id] || x.tanggal > manualTgl[x.detail_id])) manualTgl[x.detail_id] = x.tanggal; });
        (p.data || []).filter(x => String(x.catatan || '').includes(MANUAL_TAG)).forEach(x => { out[x.detail_id] -= x.qty_diberikan || 0; });
        ids.forEach(i => { if (out[i] < 0) out[i] = 0; });
        return out;
    }
    function manualNote(r) {
        if (!isAdminUser || !['PENDING', 'DISETUJUI'].includes(r.status)) return '';
        const m = manualMap[r.detail_id] || 0;
        const warn = m > 0 ? `<div class="sub" style="color:#b45309;white-space:normal;margin-top:4px;max-width:260px">⚠️ ${fmt(m)} pcs sudah dikeluarkan manual lewat Barang Keluar. Kalau itu untuk permintaan ini, <b>jangan Proses</b> — klik "Sudah dikirim manual".</div>` : '';
        return `<div style="margin-top:4px;white-space:nowrap"><button class="btn-small ${m > 0 ? 'btn-proses' : 'btn-buka'}" onclick="GP.mods.perm.kirimManual(${r.id})" title="Tutup permintaan tanpa memotong stok lagi (barang sudah keluar lewat Barang Keluar)">✔ Sudah dikirim manual</button></div>${warn}`;
    }
    async function kirimManual(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        if (!['PENDING', 'DISETUJUI'].includes(r.status)) { alert('Permintaan ini sudah berstatus ' + r.status + '.'); await loadDaftarPermintaan(); return; }
        const target = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
        const man = (await manualBelumTerhubung([r.detail_id]))[r.detail_id] || 0;
        const s = prompt(`Tandai SUDAH DIKIRIM MANUAL (stok tidak dipotong lagi)\n\n${r.brand} - ${r.jenis} (PI ${r.no_pi})\nDiminta/disetujui: ${fmt(target)}\nBarang Keluar manual yang tercatat & belum terhubung: ${fmt(man)}\n\nTanggal serah terima otomatis diambil dari Barang Keluar${manualTgl[r.detail_id] ? ' (' + manualTgl[r.detail_id] + ')' : ''}.\n\nBerapa yang sudah diberikan ke Produksi?`, man > 0 ? Math.min(target, man) : target);
        if (s === null) return;
        const qty = parseInt(s);
        if (!qty || qty <= 0) { alert('Jumlah tidak valid!'); return; }
        if (qty > man && !confirm(`Barang Keluar manual hanya mencatat ${fmt(man)} pcs, kurang dari ${fmt(qty)}.\n\nSelisih ${fmt(qty - man)} pcs TIDAK tercatat memotong stok. Sebaiknya tambahkan lewat menu Barang Keluar.\n\nTetap lanjutkan?`)) return;
        let tglIn = manualTgl[r.detail_id] || '';   // tanggal diambil dari Barang Keluar yang sudah dicatat
        if (!tglIn) {
            tglIn = prompt('Tanggal barang diserahkan ke Produksi (YYYY-MM-DD):', new Date().toISOString().split('T')[0]);
            if (tglIn === null) return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(tglIn.trim())) { alert('Format tanggal salah'); return; }
        const sisaP = target - qty; let partial = false;
        if (sisaP > 0) {
            if (confirm(`Diberikan ${fmt(qty)} dari ${fmt(target)}.\n\nOK = sisa ${fmt(sisaP)} TETAP MENUNGGU (pengiriman berikutnya).\nBatal = tutup permintaan dengan ${fmt(qty)} saja.`)) partial = true;
            else if (!confirm(`Tutup dengan ${fmt(qty)} saja? Sisa ${fmt(sisaP)} dianggap tidak dikirim.`)) return;
        }
        const { data: { user } } = await sb.auth.getUser();
        const waktu = new Date(tglIn.trim() + 'T12:00:00').toISOString();
        const patch = { status: 'SELESAI', qty_diberikan: qty, processed_by: user.email, processed_at: waktu,
            catatan: ((r.catatan ? r.catatan + ' · ' : '') + MANUAL_TAG + ' dicatat Admin ' + tglIn.trim()) };
        if (r.status === 'PENDING') { patch.approved_qty = r.qty_diminta; patch.approved_by = user.email; patch.approved_at = new Date().toISOString(); }
        let upd = await sb.from('permintaan_produksi').update({ ...patch, diterima_at: waktu, diterima_oleh: user.email }).eq('id', id).in('status', ['PENDING', 'DISETUJUI']).select();
        if (upd.error && /diterima/.test(upd.error.message || '')) upd = await sb.from('permintaan_produksi').update(patch).eq('id', id).in('status', ['PENDING', 'DISETUJUI']).select();
        if (upd.error || !upd.data || !upd.data.length) { alert('Gagal memperbarui permintaan' + (upd.error ? ': ' + upd.error.message : ' (status sudah berubah)')); await loadDaftarPermintaan(); return; }
        if (partial) {
            const baru = { pi_id: r.pi_id, detail_id: r.detail_id, no_pi: r.no_pi, brand: r.brand, jenis: r.jenis, qty_diminta: sisaP, approved_qty: sisaP, tanggal_dibutuhkan: r.tanggal_dibutuhkan,
                catatan: (catBersih(r.catatan) ? catBersih(r.catatan) + ' · ' : '') + `Sisa pengiriman partial dari #${r.id}`, status: 'DISETUJUI', requested_by: r.requested_by, batch_id: r.batch_id, approved_by: r.approved_by || user.email, approved_at: r.approved_at || new Date().toISOString(), parent_id: r.id };
            let i2 = await sb.from('permintaan_produksi').insert([baru]);
            if (i2.error && /parent_id/.test(i2.error.message || '')) { delete baru.parent_id; i2 = await sb.from('permintaan_produksi').insert([baru]); }
            if (i2.error) alert('⚠️ Permintaan ditutup, tetapi sisa ' + fmt(sisaP) + ' gagal dibuat otomatis: ' + i2.error.message + '\nBuat permintaan sisa secara manual.');
        }
        addLog('KIRIM MANUAL', `${user.email} menandai permintaan #${id} (${r.brand} - ${r.jenis}, PI ${r.no_pi}) sudah dikirim manual ${qty}${partial ? ' (PARTIAL, sisa ' + sisaP + ')' : ''}`);
        await loadDaftarPermintaan();
    }

    // ===== Admin: ubah jumlah pada permintaan yang sudah SELESAI (salah input) =====
    async function editSelesai(id) {
        if (!isAdminUser) return;
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r || r.status !== 'SELESAI') { alert('Permintaan ini sudah tidak berstatus SELESAI.'); await loadDaftarPermintaan(); return; }
        const manual = String(r.catatan || '').includes(MANUAL_TAG);
        const bk = (await sb.from('barang_keluar').select('*').eq('detail_id', r.detail_id).like('keterangan', `Permintaan produksi #${id} (%`)).data || [];
        if (bk.length > 1) { alert('Ada lebih dari satu catatan Barang Keluar untuk permintaan ini. Ubah lewat menu Barang Keluar.'); return; }
        const row = bk[0] || null;
        if (!row && !manual && !confirm('Catatan Barang Keluar untuk permintaan ini tidak ditemukan (mungkin sudah dihapus). Perubahan hanya mengubah data permintaan dan TIDAK mengubah stok.\n\nLanjut?')) return;
        const sD = prompt(`EDIT JUMLAH — ${r.brand} - ${r.jenis} (PI ${r.no_pi})\n\nJumlah DIMINTA:`, r.qty_diminta); if (sD === null) return;
        const sG = prompt(`Jumlah DIBERIKAN ke Produksi${row ? ' (ikut mengubah Barang Keluar dan stok)' : manual ? ' (dikirim manual: stok tidak diubah dari sini, ubah di menu Barang Keluar bila perlu)' : ''}:`, r.qty_diberikan); if (sG === null) return;
        const qD = parseInt(sD), qG = parseInt(sG);
        if (!qD || qD <= 0 || !qG || qG <= 0) { alert('Jumlah tidak valid!'); return; }
        if (row && qG > row.qty) {
            const [m, k] = await Promise.all([sb.from('barang_masuk').select('qty,keterangan').eq('detail_id', r.detail_id), sb.from('barang_keluar').select('qty').eq('detail_id', r.detail_id)]);
            const stok = (m.data || []).filter(x => !String(x.keterangan || '').startsWith('[📄')).reduce((a, x) => a + (x.qty || 0), 0) - (k.data || []).reduce((a, x) => a + (x.qty || 0), 0);
            if (stok - (qG - row.qty) < 0 && !confirm(`Stok akan menjadi ${fmt(stok - (qG - row.qty))} (minus). Tetap simpan?`)) return;
        }
        const u = await sb.from('permintaan_produksi').update({ qty_diminta: qD, qty_diberikan: qG }).eq('id', id).eq('status', 'SELESAI').select();
        if (u.error || !u.data || !u.data.length) { alert('Gagal menyimpan' + (u.error ? ': ' + u.error.message : ' (status sudah berubah)')); await loadDaftarPermintaan(); return; }
        if (row && qG !== row.qty) {
            const b2 = await sb.from('barang_keluar').update({ qty: qG }).eq('id', row.id);
            if (b2.error) { alert('⚠️ Permintaan sudah diubah tetapi Barang Keluar gagal diperbarui: ' + b2.error.message + '\nUbah manual di menu Barang Keluar (#' + row.id + ').'); }
        }
        addLog('EDIT PERMINTAAN SELESAI', `#${id} (${r.brand} - ${r.jenis}, PI ${r.no_pi}) diminta ${r.qty_diminta}→${qD}, diberikan ${r.qty_diberikan}→${qG}${row ? ', Barang Keluar #' + row.id + ' ikut diubah' : ''}`);
        await loadDaftarPermintaan();
    }

/* ===== Catatan kejanggalan dari Leader Produksi (disimpan di kolom catatan sebagai [⚠️ Leader: ...]) ===== */
const CAT_RE = /\[⚠️ Leader: ([^\]]*)\]/;
function catLeaderOf(g) { for (const x of g) { const m = CAT_RE.exec(String(x.catatan || '')); if (m) return m[1]; } return ''; }
function catLeaderTxt(r) { const t = catLeaderOf(grupBukti(r)); return t ? `<div class="sub" style="color:#b91c1c;font-weight:600;white-space:normal;">⚠️ Catatan Leader: ${esc(t)}</div>` : ''; }
async function catatLeader(id) {
  const r = allRequests.find(x => x.id === id); if (!r) return;
  const g = grupBukti(r);
  const t = prompt('Catatan kejanggalan barang yang diterima (kosongkan untuk menghapus catatan):', catLeaderOf(g)); if (t === null) return;
  for (const x of g) {
    const { error } = await sb.rpc('catat_kejanggalan_produksi', { p_id: x.id, p_teks: t });
    if (error) { alert('❌ ' + error.message + '\n\nKalau pesannya "function ... not found", jalankan dulu tambahan SQL di supabase_gudang_serah_produksi.sql (Supabase Gudang Pro).'); return; }
  }
  addLog('CATATAN LEADER PRODUKSI', `${currentUserEmail} PI ${r.no_pi} (${bstNo(r)}): ${t || '(dihapus)'}`);
  showToast('Catatan tersimpan', 'success'); await loadDaftarPermintaan();
}
NS.catatLeader = catatLeader;

/* ===== Penanda cetak/arsip + tab + ringkasan per PI ===== */
const PRINT_RE = /\[(🖨️ dicetak|🗄️ arsip) ([^\]]*)\]/;
const catBersih = t => String(t || '').replace(/\s*\[(?:🖨️ dicetak|🗄️ arsip|⚠️ Leader:)[^\]]*\]/g, '').trim();
let tandaLog = {};   // cadangan: penanda cetak/arsip yang disimpan di Log bila database menolak update catatan
function tanda(r) { const m = PRINT_RE.exec(String(r.catatan || '')); if (m) return m; const t = tandaLog[r.id]; return t ? [null, t.j, t.s] : null; }
async function muatTandaLog() {
    tandaLog = {};
    try { const { data } = await GP.tsb.from('log_aktivitas_timbang').select('detail').eq('aksi', 'TANDA PERMINTAAN').order('id', { ascending: false }).limit(1500);
        (data || []).forEach(l => { try { const o = JSON.parse(l.detail); (o.ids || []).forEach(i => { if (!tandaLog[i]) tandaLog[i] = { j: o.j, s: o.s }; }); } catch (e) { } }); } catch (e) { }
}
const sudahCetak = r => !!tanda(r);
const manualTutup = r => String(r.catatan || '').includes('[dikirim manual]');
const arsipOtomatis = r => r.status === 'SELESAI' && (sudahCetak(r) || manualTutup(r));
function lolosK(r, k) {
    if (k === 'all') return true;
    if (k === 'aktif') return r.status === 'PENDING' || r.status === 'DISETUJUI' || (r.status === 'SELESAI' && !arsipOtomatis(r));
    if (k === 'cetak') return r.status === 'SELESAI' && !arsipOtomatis(r);
    if (k === 'arsip') return arsipOtomatis(r);
    return r.status === k;
}
const lolosTab = r => lolosK(r, activeStatus);
function cetakNote(r) {
    if (r.status !== 'SELESAI' || manualTutup(r)) return '';
    const m = tanda(r);
    if (m) return `<div class="sub" style="color:#15803d;">${m[1] === '🖨️ dicetak' ? '🖨️ Sudah dicetak' : '🗄️ Diarsipkan'} ${esc(m[2])}</div>`;
    return `<div style="margin-top:5px"><span style="display:inline-block;background:#fff7ed;border:1.5px solid #fb923c;color:#c2410c;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:700;white-space:nowrap">🖨️ BELUM DICETAK</span> <button type="button" class="btn-small" onclick="GP.mods.perm.arsipkan(${r.id})">🗄️ Arsipkan</button></div>`;
}
async function tandaiGrup(g, jenis) {
    const stamp = new Date().toLocaleString('id-ID', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const todo = g.filter(x => !tanda(x));
    if (!todo.length) return true;
    const tag = '[' + jenis + ' ' + stamp + ']';
    let ok = false, err = '';
    const r = await sb.rpc('tandai_permintaan_produksi', { p_ids: todo.map(x => x.id), p_tag: tag });
    if (!r.error) ok = true; else err = r.error.message;
    if (!ok) { // cadangan: update langsung (bisa ditolak oleh RLS)
        ok = true;
        for (const x of todo) { const baru = (String(x.catatan || '') + ' ' + tag).trim(); const u = await sb.from('permintaan_produksi').update({ catatan: baru }).eq('id', x.id).select(); if (u.error || !u.data || !u.data.length) { ok = false; err = err || (u.error ? u.error.message : 'ditolak database (RLS)'); break; } }
    }
    if (ok) { todo.forEach(x => { x.catatan = (String(x.catatan || '') + ' ' + tag).trim(); }); return true; }
    // cadangan terakhir: simpan penanda di Log (tidak bergantung pada izin tabel permintaan)
    try { await GP.log('TANDA PERMINTAAN', JSON.stringify({ ids: todo.map(x => x.id), j: jenis, s: stamp })); todo.forEach(x => { tandaLog[x.id] = { j: jenis, s: stamp }; }); return true; } catch (e) { }
    alert('❌ Penanda tidak bisa disimpan: ' + err);
    return false;
}
async function arsipkan(id) {
    const r = allRequests.find(x => x.id === id); if (!r) return;
    const g = grupBukti(r);
    if (!confirm(`Arsipkan PI ${r.no_pi} (${g.length} item) TANPA dicetak?\n\nBarisnya pindah ke tab 🗄️ Arsip. Anda masih bisa mencetak Bukti-nya dari sana.`)) return;
    if (await tandaiGrup(g, '🗄️ arsip')) addLog('ARSIP PERMINTAAN', `${r.no_pi} (${g.length} item)`); await loadDaftarPermintaan();
}
let piQty = {};
function filterPI(no) { const el = document.getElementById('searchReq'); if (el) el.value = no; activeStatus = 'all'; renderDaftar(); }
function ringkasanPI() {
    const per = {};
    allRequests.filter(r => r.status !== 'DITOLAK' && r.status !== 'DIBATALKAN').forEach(r => { (per[r.detail_id] = per[r.detail_id] || []).push(r); });
    const kartu = Object.values(per).filter(L => L.some(r => lolosK(r, 'aktif'))).map(L => {
        const r0 = L[0], qpi = Number(piQty[r0.detail_id] || 0);
        const serah = L.filter(r => r.status === 'SELESAI').reduce((a, r) => a + (r.qty_diberikan || 0), 0);
        const tunggu = L.filter(r => r.status === 'PENDING').reduce((a, r) => a + (r.qty_diminta || 0), 0) + L.filter(r => r.status === 'DISETUJUI').reduce((a, r) => a + (r.approved_qty || r.qty_diminta || 0), 0);
        const belumCetak = [...new Set(L.filter(r => r.status === 'SELESAI' && !arsipOtomatis(r)).map(r => bstNo(r)))].length;
        const dasar = Math.max(qpi, serah + tunggu, 1), sisa = Math.max(0, qpi - serah - tunggu);
        const p = v => Math.round(v / dasar * 1000) / 10;
        const penuh = qpi > 0 && serah >= qpi;
        if (penuh && tunggu === 0) return null;
        return { t: Math.max(...L.map(r => new Date(r.created_at).getTime())), h: `<div onclick="GP.mods.perm.filterPI('${esc(String(r0.no_pi)).replace(/'/g, '')}')" style="cursor:pointer;border:1px solid ${penuh ? '#86efac' : '#e2e8f0'};background:${penuh ? '#f0fdf4' : '#fff'};border-radius:10px;padding:10px;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>${esc(r0.no_pi)}</b> <span style="color:#475569">${esc(r0.brand)} | ${esc(r0.jenis)}</span></div><div>${qpi ? 'Qty PI <b>' + fmt(qpi) + '</b>' : ''}${penuh ? ' <span style="color:#15803d;font-weight:700">✅ TERPENUHI</span>' : ''}</div></div>
            <div style="display:flex;height:12px;border-radius:6px;overflow:hidden;background:#e2e8f0;margin:6px 0"><div style="width:${p(serah)}%;background:#16a34a" title="Diserahkan"></div><div style="width:${p(tunggu)}%;background:#f59e0b" title="Menunggu/diproses"></div></div>
            <div style="font-size:12.5px;line-height:1.6">✅ Sudah diserahkan <b>${fmt(serah)}</b>${qpi ? ' (' + Math.round(serah / qpi * 100) + '%)' : ''} &nbsp;·&nbsp; ⏳ Menunggu <b>${fmt(tunggu)}</b>${qpi ? ' &nbsp;·&nbsp; ◻️ Sisa belum diminta <b>' + fmt(sisa) + '</b>' : ''}${belumCetak ? ' &nbsp;·&nbsp; <span style="color:#c2410c;font-weight:700">🖨️ ' + belumCetak + ' nota belum dicetak</span>' : ''}</div></div>` };
    }).filter(Boolean).sort((a, b) => b.t - a.t);
    const nCetak = allRequests.filter(r => lolosK(r, 'cetak')).length;
    const banner = nCetak ? `<div style="background:#fff7ed;border:1.5px solid #fb923c;border-radius:10px;padding:10px;margin-bottom:10px;font-size:13px">🖨️ <b>${nCetak} permintaan selesai belum ditandai dicetak.</b> Kalau sudah Anda cetak (mis. sebelum fitur ini ada), tandai sekaligus supaya masuk Arsip.<br><button type="button" class="btn-small" style="margin-top:6px" onclick="GP.mods.perm.tandaiSemuaCetak()">☑️ Tandai semua sudah dicetak &amp; arsipkan</button></div>` : '';
    if (!kartu.length) return banner;
    return banner + `<details style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:700;margin-bottom:6px">📊 Progres PI yang belum terpenuhi (${kartu.length}) <span style="font-weight:400;color:#64748b;font-size:12px">— ketuk untuk membuka</span></summary><div style="max-height:340px;overflow-y:auto">${kartu.map(x => x.h).join('')}</div></details>`;
}
NS.arsipkan = arsipkan; NS.filterPI = filterPI;

async function tandaiSemuaCetak() {
    const L = allRequests.filter(r => lolosK(r, 'cetak')); if (!L.length) return;
    if (!confirm(`Tandai ${L.length} permintaan selesai sebagai SUDAH DICETAK dan pindahkan ke Arsip?\n\nPakai ini hanya kalau notanya memang sudah Anda cetak. Bukti masih bisa dicetak ulang dari tab Arsip.`)) return;
    if (await tandaiGrup(L, '🗄️ arsip')) addLog('ARSIP MASAL PERMINTAAN', L.length + ' permintaan'); await loadDaftarPermintaan();
}
NS.tandaiSemuaCetak = tandaiSemuaCetak;

/* ===== Otomatis segar: permintaan baru / perubahan status muncul tanpa refresh ===== */
let autoT = null, autoBusy = false;
function autoMulai() {
    if (autoT) return;
    autoT = setInterval(async () => {
        if (!document.getElementById('daftarPermintaanList')) { clearInterval(autoT); autoT = null; return; }
        if (document.hidden || autoBusy) return;
        autoBusy = true;
        try {
            const lama = {}; allRequests.forEach(r => lama[r.id] = r.status);
            await loadDaftarPermintaan();
            const baru = allRequests.filter(r => !(r.id in lama) && r.status === 'PENDING');
            const ubah = allRequests.filter(r => (r.id in lama) && lama[r.id] !== r.status);
            if (isAdminUser && baru.length) { showToast('🔔 ' + baru.length + ' permintaan baru masuk' + (baru[0] ? ' (' + baru[0].no_pi + ')' : ''), 'success'); }
            else if (ubah.length) { showToast('🔄 ' + ubah.length + ' permintaan berubah status', 'success'); }
        } catch (e) { } finally { autoBusy = false; }
    }, 12000);
}

async function init(){
  currentUserEmail = GP.me.email; isAdminUser = !!GP.me.admin;
  await loadHalaman();
}
NS.esc = esc;
NS.fmt = fmt;
NS.fmtTanggal = fmtTanggal;
NS.fmtWaktu = fmtWaktu;
NS.namaPendek = namaPendek;
NS.ambilSemua = ambilSemua;
NS.isiPiSelect = isiPiSelect;
NS.loadPiList = loadPiList;
NS.onReqPiChange = onReqPiChange;
NS.renderItemRows = renderItemRows;
NS.isiKurang = isiKurang;
NS.simpanPermintaan = simpanPermintaan;
NS.hitungBatas = hitungBatas;
NS.loadDaftarPermintaan = loadDaftarPermintaan;
NS.hitungStatus = hitungStatus;
NS.setStatusFilter = setStatusFilter;
NS.renderChips = renderChips;
NS.stokHtml = stokHtml;
NS.qtyDisetujuiHtml = qtyDisetujuiHtml;
NS.aksiHtml = aksiHtml;
NS.aksiAsli = aksiAsli;
NS.layarHP = layarHP;
NS.renderCards = renderCards;
NS.renderDaftar = renderDaftar;
NS.ubahStatus = ubahStatus;
NS.setujuiPermintaan = setujuiPermintaan;
NS.tolakPermintaan = tolakPermintaan;
NS.batalkanPermintaan = batalkanPermintaan;
NS.bukaKembali = bukaKembali;
NS.hapusPermintaan = hapusPermintaan;
NS.bukaEdit = bukaEdit;
NS.tutupEdit = tutupEdit;
NS.simpanEdit = simpanEdit;
NS.loadHalaman = loadHalaman;
NS.prosesPermintaan = prosesPermintaan;
NS.grupBukti = grupBukti;
NS.selesaiAksi = selesaiAksi;
NS.terimaPermintaan = terimaPermintaan;
NS.fitNota = fitNota;
NS.cetakBukti = cetakBukti;
NS.hapusEditing = hapusEditing;
NS.manualBelumTerhubung = manualBelumTerhubung;
NS.manualNote = manualNote;
NS.kirimManual = kirimManual;
NS.editSelesai = editSelesai;
NS.catLeaderOf = catLeaderOf;
NS.catLeaderTxt = catLeaderTxt;
NS.catatLeader = catatLeader;
NS.tanda = tanda;
NS.muatTandaLog = muatTandaLog;
NS.lolosK = lolosK;
NS.cetakNote = cetakNote;
NS.tandaiGrup = tandaiGrup;
NS.arsipkan = arsipkan;
NS.filterPI = filterPI;
NS.ringkasanPI = ringkasanPI;
NS.tandaiSemuaCetak = tandaiSemuaCetak;
NS.autoMulai = autoMulai;
NS.mount = async function(host){
  host.innerHTML = "<div class=\"gm-perm\"><div id=\"gpMain\">" + "" + "</div>\n<div id=\"editModal\" class=\"modal\">\n    <div class=\"modal-content\">\n        <h3>\u270f\ufe0f Edit Permintaan</h3>\n        <div id=\"editInfo\" class=\"info-text\"></div>\n        <div id=\"editMsg\" style=\"margin-top:8px;\"></div>\n\n        <label id=\"editQtyLabel\" style=\"font-size:13px;display:block;margin-top:8px;\">Jumlah diminta</label>\n        <input type=\"number\" id=\"editQty\" min=\"1\">\n        <div id=\"editBatas\" class=\"info-text\"></div>\n\n        <label style=\"font-size:13px;display:block;margin-top:8px;\">Tanggal dibutuhkan</label>\n        <input type=\"date\" id=\"editTanggal\">\n\n        <label style=\"font-size:13px;display:block;margin-top:8px;\">Catatan</label>\n        <textarea id=\"editCatatan\" placeholder=\"Catatan (opsional)\"></textarea>\n\n        <div class=\"modal-footer\">\n            <button type=\"button\" id=\"btnHapusEdit\" class=\"btn-hapus-modal\" onclick=\"GP.mods.perm.hapusEditing()\">\ud83d\uddd1\ufe0f Hapus</button>\n            <button type=\"button\" class=\"btn-batal-modal\" onclick=\"GP.mods.perm.tutupEdit()\">Batal</button>\n            <button type=\"button\" onclick=\"GP.mods.perm.simpanEdit()\">\ud83d\udcbe Simpan Perubahan</button>\n        </div>\n    </div>\n</div>\n\n</div>";
  
  await init();
};
})();/* Modul Gudang: perm */
(function(){
const sb = window.sbG, GP = window.GP;
function showToast(m,t){ GP.toast(m,t); }
function addLog(a,d){ return GP.log(a,d); }
const NS = GP.mods.perm = {};

    let isAdminUser = false;
    let currentUserEmail = '';
    let piItems = [];        // item PI yang masih kurang (belum selesai)
    let piSelesaiCount = 0;  // jumlah item PI yang sudah selesai (disembunyikan)
    let allRequests = [];    // daftar permintaan yang termuat
    let stokMap = {};        // detail_id -> stok gudang (khusus admin)
    let activeStatus = 'aktif';
    let editingId = null;
    let editMode = 'diminta';
    let editStatus = '';
    let editBatas = null;

    const STATUS_LABEL = {
        PENDING: '⏳ PENDING', DISETUJUI: '✅ DISETUJUI', DITOLAK: '❌ DITOLAK',
        SELESAI: '📦 SELESAI', DIBATALKAN: '🚫 DIBATALKAN'
    };

    // ---------- helper ----------
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function fmt(n) { return (n || 0).toLocaleString('id-ID'); }
    function fmtTanggal(s) {
        if (!s) return '-';
        const p = String(s).split('-');
        return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : s;
    }
    function fmtWaktu(iso) {
        if (!iso) return '-';
        return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: '2-digit' });
    }
    function namaPendek(email) { return (email || '-').split('@')[0]; }

    // ============================================================
    // FORM AJUKAN PERMINTAAN
    // ============================================================
    let piTerpenuhi = new Set(), piHeaders = [], modeTambahan = false;
    async function ambilSemua(tabel, kolom) { let out = [], dari = 0; for (;;) { const { data, error } = await sb.from(tabel).select(kolom).range(dari, dari + 999); if (error || !data) break; out = out.concat(data); if (data.length < 1000) break; dari += 1000; } return out; }
    function isiPiSelect() {
        const tampil = document.getElementById('req_pi_semua') && document.getElementById('req_pi_semua').checked;
        const sel = document.getElementById('req_pi_select'), cur = sel.value;
        let options = '<option value="">-- Pilih No PI --</option>';
        for (const h of piHeaders) { const done = piTerpenuhi.has(h.id); if (done && !tampil && String(h.id) !== cur) continue; options += `<option value="${h.id}">${done ? '✅ ' : ''}${esc(h.no_pi)} - ${esc(h.tanggal)}</option>`; }
        sel.innerHTML = options; sel.value = cur;
        const info = document.getElementById('req_pi_info'); if (info) info.textContent = piTerpenuhi.size && !tampil ? `${piTerpenuhi.size} PI yang sudah terpenuhi disembunyikan.` : '';
    }
    async function loadPiList() {
        const { data: headers } = await sb.from('pi_header').select('*').eq('is_archived', false).order('created_at', { ascending: false });
        piHeaders = headers || []; piTerpenuhi = new Set();
        try {
            const [det, kel] = await Promise.all([ambilSemua('pi_detail', 'id,pi_id,qty_pi'), ambilSemua('barang_keluar', 'detail_id,qty,keterangan')]);
            const kirim = {}; kel.filter(x => !/^(NG Diecut|Pindah ke stok pendukung)/i.test(String(x.keterangan || ''))).forEach(x => { kirim[x.detail_id] = (kirim[x.detail_id] || 0) + Number(x.qty || 0); });
            const per = {}; det.forEach(d => { const o = per[d.pi_id] || (per[d.pi_id] = { n: 0, ok: 0 }); o.n++; if (Number(d.qty_pi || 0) > 0 && (kirim[d.id] || 0) >= Number(d.qty_pi)) o.ok++; });
            Object.keys(per).forEach(k => { if (per[k].n > 0 && per[k].ok === per[k].n) piTerpenuhi.add(Number(k)); });
        } catch (e) { piTerpenuhi = new Set(); }
        const sel = document.getElementById('req_pi_select');
        if (sel && !document.getElementById('req_pi_semua')) { sel.insertAdjacentHTML('afterend', '<div style="font-size:12px;margin:4px 0 8px;color:#64748b"><label style="cursor:pointer"><input type="checkbox" id="req_pi_semua" onchange="GP.mods.perm.isiPiSelect()" style="width:auto;margin-right:4px">Tampilkan juga PI yang sudah terpenuhi</label> <span id="req_pi_info"></span></div>'); }
        if (sel && !document.getElementById('req_tambahan')) { const w = document.getElementById('req_pi_semua').parentElement.parentElement; w.insertAdjacentHTML('afterend', '<div style="margin:4px 0 10px;padding:8px 10px;border:1.5px dashed #fb923c;border-radius:10px;background:#fff7ed;font-size:13px"><label style="cursor:pointer"><input type="checkbox" id="req_tambahan" onchange="GP.mods.perm.setTambahan()" style="width:auto;margin-right:4px"><b>➕ Permintaan TAMBAHAN</b> (PI sudah terpenuhi tapi produksi butuh lagi, mis. NG banyak / barang tidak sesuai)</label><div id="req_tambahan_box" style="display:none;margin-top:6px"><select id="req_alasan_tambahan"><option value="">-- Pilih alasan --</option><option>NG banyak</option><option>Barang tidak sesuai yang dikirim</option><option>Kurang kirim</option><option>Rusak / hilang di produksi</option><option>Lainnya (jelaskan di catatan)</option></select></div></div>'); }
        isiPiSelect();
    }
    NS.isiPiSelect = isiPiSelect;
    NS.setTambahan = function () { modeTambahan = document.getElementById('req_tambahan').checked; document.getElementById('req_tambahan_box').style.display = modeTambahan ? '' : 'none'; if (modeTambahan) document.getElementById('req_pi_semua').checked = true; isiPiSelect(); if (document.getElementById('req_pi_select').value) onReqPiChange(); else renderItemRows(); };

    async function onReqPiChange() {
        const piId = document.getElementById('req_pi_select').value;
        piItems = [];
        piSelesaiCount = 0;
        if (!piId) { renderItemRows(); return; }

        document.getElementById('reqItemContainer').innerHTML = '<div class="info-text">⏳ Memuat item PI...</div>';

        const { data: details } = await sb.from('pi_detail').select('*').eq('pi_id', parseInt(piId)).order('id', { ascending: true });
        const ids = (details || []).map(d => d.id);

        const keluarMap = {};   // barang yang benar-benar sudah keluar ke produksi (NG otomatis tidak dihitung)
        const sedangMap = {};   // sudah diminta tapi belum selesai (PENDING / DISETUJUI)
        if (ids.length > 0) {
            const [keluarRes, reqRes] = await Promise.all([
                sb.from('barang_keluar').select('detail_id, qty, keterangan').in('detail_id', ids),
                sb.from('permintaan_produksi').select('detail_id, qty_diminta, approved_qty, status').in('detail_id', ids).in('status', ['PENDING', 'DISETUJUI'])
            ]);
            (keluarRes.data || []).forEach(k => {
                if (!(k.keterangan || '').startsWith('NG ')) {
                    keluarMap[k.detail_id] = (keluarMap[k.detail_id] || 0) + (k.qty || 0);
                }
            });
            (reqRes.data || []).forEach(r => {
                const q = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
                sedangMap[r.detail_id] = (sedangMap[r.detail_id] || 0) + q;
            });
        }

        for (const d of (details || [])) {
            const sudah = keluarMap[d.id] || 0;
            const kurang = (d.qty_pi || 0) - sudah;
            if (kurang <= 0 && !modeTambahan) { piSelesaiCount++; continue; }   // item selesai tidak ditampilkan
            const sedang = sedangMap[d.id] || 0;
            piItems.push({
                id: d.id, brand: d.brand, jenis: d.jenis, paper: d.paper, size: d.size,
                qtyPi: d.qty_pi || 0, sudah, kurang: Math.max(0, kurang), sedang,
                maxMinta: modeTambahan ? 9999999 : Math.max(0, kurang - sedang)
            });
        }
        renderItemRows();
    }

    function renderItemRows() {
        const container = document.getElementById('reqItemContainer');
        if (!container) return;
        const piId = document.getElementById('req_pi_select')?.value;

        if (!piId) {
            container.innerHTML = '<div class="info-text">Pilih No PI dulu. Semua item yang masih kurang akan muncul di sini.</div>';
            return;
        }
        if (piItems.length === 0) {
            container.innerHTML = '<div class="alert alert-success">✅ Semua item di PI ini sudah terpenuhi, tidak ada yang perlu diminta.</div>';
            return;
        }

        let html = modeTambahan ? '<div class="alert" style="background:#fff7ed;border:1.5px solid #fb923c;color:#9a3412;margin-bottom:8px;">➕ <b>MODE PERMINTAAN TAMBAHAN</b> — semua item PI tampil walau sudah terpenuhi. Jumlah di sini <b>di luar Qty PI</b> (mis. karena NG banyak atau barang tidak sesuai). Admin akan melihat tanda TAMBAHAN beserta alasannya.</div>' : '<div class="info-text" style="margin-bottom:8px;">Isi jumlah hanya untuk item yang mau diminta sekarang. Item yang dikosongkan akan dilewati.</div>';
        for (const it of piItems) {
            const habis = it.maxMinta <= 0;
            html += `
                <div class="req-card ${habis ? 'req-card-disabled' : ''}">
                    <div class="req-card-title">${esc(it.brand)} | ${esc(it.jenis)}</div>
                    <div class="req-card-sub">Paper: ${esc(it.paper || '-')} · Size: ${esc(it.size || '-')}</div>
                    <div class="req-stats">
                        <div class="req-stat"><span>Qty PI</span><b>${fmt(it.qtyPi)}</b></div>
                        <div class="req-stat"><span>Sudah Keluar</span><b>${fmt(it.sudah)}</b></div>
                        <div class="req-stat req-stat-kurang"><span>Kurang</span><b>${fmt(it.kurang)}</b></div>
                        ${it.sedang > 0 ? `<div class="req-stat req-stat-sedang"><span>Sedang Diminta</span><b>${fmt(it.sedang)}</b></div>` : ''}
                    </div>
                    ${habis
                        ? '<div class="info-text" style="color:#92400e;">⏳ Seluruh kekurangan sudah diminta dan menunggu diproses gudang.</div>'
                        : `<div class="req-input-row">
                               <input type="number" id="reqQty_${it.id}" min="1" max="${it.maxMinta}" placeholder="${modeTambahan ? 'Jumlah TAMBAHAN yang dibutuhkan' : 'Jumlah diminta (maks ' + fmt(it.maxMinta) + ')'}">
                               ${modeTambahan ? '' : `<button type="button" class="btn-isi" onclick="GP.mods.perm.isiKurang(${it.id})">Isi ${fmt(it.maxMinta)}</button>`}
                           </div>`}
                </div>
            `;
        }
        if (piSelesaiCount > 0) {
            html += `<div class="info-text">✅ ${piSelesaiCount} item lain di PI ini sudah selesai dan tidak ditampilkan.</div>`;
        }
        container.innerHTML = html;
    }

    function isiKurang(id) {
        const it = piItems.find(x => x.id === id);
        const el = document.getElementById('reqQty_' + id);
        if (it && el) el.value = it.maxMinta;
    }

    async function simpanPermintaan() {
        const piId = document.getElementById('req_pi_select').value;
        const tanggalButuh = document.getElementById('req_tanggal').value;
        const catatan = document.getElementById('req_catatan').value;
        const msg = document.getElementById('msgReq');

        if (!piId) { msg.innerHTML = '<div class="alert alert-error">Pilih No PI dulu!</div>'; return; }

        const dipilih = [];
        for (const it of piItems) {
            const el = document.getElementById('reqQty_' + it.id);
            if (!el || el.value === '') continue;
            const qty = parseInt(el.value);
            if (!qty || qty <= 0) { msg.innerHTML = `<div class="alert alert-error">Jumlah untuk ${esc(it.brand)} - ${esc(it.jenis)} tidak valid!</div>`; return; }
            if (qty > it.maxMinta) {
                msg.innerHTML = `<div class="alert alert-error">Jumlah ${esc(it.brand)} - ${esc(it.jenis)} (${fmt(qty)}) melebihi sisa yang boleh diminta (${fmt(it.maxMinta)})!</div>`;
                return;
            }
            dipilih.push({ it, qty });
        }
        if (dipilih.length === 0) {
            msg.innerHTML = '<div class="alert alert-error">Isi jumlah minimal untuk 1 item!</div>';
            return;
        }
        let tagTambahan = '';
        if (modeTambahan) {
            const al = (document.getElementById('req_alasan_tambahan') || {}).value || '';
            if (!al) { msg.innerHTML = '<div class="alert alert-error">Pilih ALASAN permintaan tambahan dulu (NG banyak / barang tidak sesuai / dll).</div>'; return; }
            tagTambahan = '[TAMBAHAN: ' + al + '] ';
            if (!confirm('Permintaan TAMBAHAN di luar Qty PI.\nAlasan: ' + al + '\n\n' + dipilih.map(d => '• ' + d.it.brand + ' ' + d.it.jenis + ': ' + fmt(d.qty)).join('\n') + '\n\nAjukan?')) return;
        }

        const { data: header } = await sb.from('pi_header').select('no_pi').eq('id', piId).single();
        const { data: { user } } = await sb.auth.getUser();
        const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

        const rows = dipilih.map(({ it, qty }) => ({
            pi_id: parseInt(piId),
            detail_id: it.id,
            no_pi: header?.no_pi || '-',
            brand: it.brand || '-',
            jenis: it.jenis || '-',
            qty_diminta: qty,
            tanggal_dibutuhkan: tanggalButuh || null,
            catatan: ((tagTambahan + (catatan || '')).trim()) || null,
            status: 'PENDING',
            requested_by: user.email,
            batch_id: batchId
        }));

        const { error } = await sb.from('permintaan_produksi').insert(rows);

        if (error) {
            msg.innerHTML = '<div class="alert alert-error">' + esc(error.message) + '</div>';
        } else {
            if (typeof addLog === 'function') {
                try { await addLog('PERMINTAAN PRODUKSI', `${user.email} mengajukan ${rows.length} jenis untuk PI ${header?.no_pi}`); } catch (e) {}
            }
            msg.innerHTML = `<div class="alert alert-success">✅ ${rows.length} permintaan berhasil diajukan! Menunggu persetujuan gudang.</div>`;
            document.getElementById('req_tanggal').value = '';
            document.getElementById('req_catatan').value = '';
            document.getElementById('req_pi_select').value = '';
            piItems = [];
            piSelesaiCount = 0;
            renderItemRows();
            await loadDaftarPermintaan();
        }
    }

    // ============================================================
    // BATAS PERMINTAAN (kurang PI - permintaan lain yang masih berjalan)
    // ============================================================
    async function hitungBatas(detailId, excludeId) {
        const [d, k, rq] = await Promise.all([
            sb.from('pi_detail').select('qty_pi').eq('id', detailId).single(),
            sb.from('barang_keluar').select('qty, keterangan').eq('detail_id', detailId),
            sb.from('permintaan_produksi').select('id, qty_diminta, approved_qty, status').eq('detail_id', detailId).in('status', ['PENDING', 'DISETUJUI'])
        ]);
        const qtyPi = d.data?.qty_pi || 0;
        let sudah = 0;
        (k.data || []).forEach(x => { if (!(x.keterangan || '').startsWith('NG ')) sudah += x.qty || 0; });
        let sedangLain = 0;
        (rq.data || []).forEach(x => {
            if (String(x.id) === String(excludeId)) return;
            sedangLain += x.status === 'DISETUJUI' ? (x.approved_qty || 0) : (x.qty_diminta || 0);
        });
        const kurang = qtyPi - sudah;
        return { qtyPi, sudah, kurang, sedangLain, maxMinta: Math.max(0, kurang - sedangLain) };
    }

    // ============================================================
    // DAFTAR PERMINTAAN
    // ============================================================
    async function loadDaftarPermintaan() {
        const container = document.getElementById('daftarPermintaanList');
        let q = sb.from('permintaan_produksi').select('*')
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .limit(300);
        if (!isAdminUser) q = q.eq('requested_by', currentUserEmail);
        const { data, error } = await q;

        if (error) {
            container.innerHTML = '<div class="info-text">❌ Error: ' + esc(error.message) + '</div>';
            return;
        }
        allRequests = data || [];
        retMap = {};
        try {
            const sid = allRequests.filter(r => r.status === 'SELESAI').map(r => r.id);
            if (sid.length) { const rr = await sb.from('return_produksi').select('permintaan_id,tipe,qty,status').in('permintaan_id', sid);
                (rr.data || []).filter(x => x.status !== 'DITOLAK').forEach(x => { const o = retMap[x.permintaan_id] || (retMap[x.permintaan_id] = {}); o[x.tipe] = (o[x.tipe] || 0) + (x.qty || 0); }); }
        } catch (e) { }

        // Admin: hitung stok gudang untuk item yang masih aktif
        stokMap = {};
        if (isAdminUser) {
            const ids = [...new Set(allRequests.filter(r => ['PENDING', 'DISETUJUI'].includes(r.status)).map(r => r.detail_id))];
            if (ids.length > 0) {
                const [m, k] = await Promise.all([
                    sb.from('barang_masuk').select('detail_id, qty, keterangan').in('detail_id', ids),
                    sb.from('barang_keluar').select('detail_id, qty').in('detail_id', ids)
                ]);
                ids.forEach(id => { stokMap[id] = 0; });
                (m.data || []).filter(x => !String(x.keterangan||'').startsWith('[📄')).forEach(x => { stokMap[x.detail_id] += x.qty || 0; });
                (k.data || []).forEach(x => { stokMap[x.detail_id] -= x.qty || 0; });
            }
        }

        try { manualMap = isAdminUser ? await manualBelumTerhubung(allRequests.filter(r => ['PENDING', 'DISETUJUI'].includes(r.status)).map(r => r.detail_id)) : {}; } catch (e) { manualMap = {}; }
        try { const ids = [...new Set(allRequests.map(r => r.detail_id).filter(Boolean))]; piQty = {}; if (ids.length) { const pr = await sb.from('pi_detail').select('id,qty_pi').in('id', ids); (pr.data || []).forEach(x => piQty[x.id] = x.qty_pi); } } catch (e) { }
        await muatTandaLog();
        renderDaftar(); autoMulai();
        
    }

    function hitungStatus() {
        const c = { all: allRequests.length, aktif: allRequests.filter(r => r.status === 'PENDING' || r.status === 'DISETUJUI').length, PENDING: 0, DISETUJUI: 0, DITOLAK: 0, SELESAI: 0, DIBATALKAN: 0 };
        allRequests.forEach(r => { if (c[r.status] !== undefined) c[r.status]++; });
        c.aktif = allRequests.filter(r => lolosK(r, 'aktif')).length; c.cetak = allRequests.filter(r => lolosK(r, 'cetak')).length; c.arsip = allRequests.filter(r => lolosK(r, 'arsip')).length;
        return c;
    }

    function setStatusFilter(k) {
        activeStatus = k;
        renderDaftar();
    }

    function renderChips() {
        const c = hitungStatus();
        const defs = [['aktif', '🟢 Aktif'], ['cetak', '🖨️ Belum dicetak'], ['arsip', '🗄️ Arsip'], ['all', 'Semua'], ['PENDING', '⏳ Pending'], ['DISETUJUI', '✅ Disetujui'], ['DITOLAK', '❌ Ditolak'], ['DIBATALKAN', '🚫 Dibatalkan']];
        document.getElementById('chipsBar').innerHTML = defs.map(([k, l]) =>
            `<button type="button" class="chip ${activeStatus === k ? 'active' : ''}" onclick="GP.mods.perm.setStatusFilter('${k}')">${l}<span class="n">${c[k]}</span></button>`
        ).join('');

        const info = document.getElementById('ringkasanAdmin');
        if (info) {
            info.innerHTML = (isAdminUser && (c.PENDING + c.DISETUJUI) > 0)
                ? `<div class="alert alert-strip">🔔 ${c.PENDING} menunggu persetujuan · ${c.DISETUJUI} siap diproses</div>`
                : '';
        }
    }

    function stokHtml(r) {
        if (!['PENDING', 'DISETUJUI'].includes(r.status)) return '<span class="sub">-</span>';
        const stok = stokMap[r.detail_id];
        if (stok === undefined) return '<span class="sub">-</span>';
        const butuh = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
        const kurang = stok < butuh;
        return `<b style="color:${kurang ? '#dc2626' : '#065f46'};">${fmt(stok)}</b>${kurang ? '<div class="sub" style="color:#dc2626;">⚠️ kurang</div>' : ''}`;
    }

    function qtyDisetujuiHtml(r) {
        if (r.status === 'DISETUJUI') {
            const beda = r.approved_qty !== r.qty_diminta;
            return `<b${beda ? ' style="color:#b45309;"' : ''}>${fmt(r.approved_qty)}</b>`;
        }
        if (r.status === 'SELESAI') {
            const beda = r.qty_diberikan !== r.qty_diminta;
            return `<b${beda ? ' style="color:#b45309;"' : ''}>${fmt(r.qty_diberikan)}</b><div class="sub">diberikan</div>`;
        }
        return '<span class="sub">-</span>';
    }

    function aksiHtml(r) { return aksiAsli(r) + manualNote(r) + cetakNote(r); }
    function aksiAsli(r) {
        const own = r.requested_by === currentUserEmail;
        if (isAdminUser) {
            if (r.status === 'PENDING') {
                return `<div style="white-space:nowrap;">
                    <input type="number" class="qty-approve-input" id="approveQty_${r.id}" value="${r.qty_diminta}" min="1">
                    <button class="btn-small btn-setujui" onclick="GP.mods.perm.setujuiPermintaan(${r.id})">✅ Setujui</button>
                    <button class="btn-small btn-tolak" onclick="GP.mods.perm.tolakPermintaan(${r.id})">❌ Tolak</button>
                    <button class="btn-small btn-edit" title="Edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️</button>
                    <button class="btn-small btn-batal" title="Batalkan" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫</button>
                </div>`;
            }
            if (r.status === 'DISETUJUI') {
                return `<div style="white-space:nowrap;">
                    <button class="btn-small btn-proses" onclick="GP.mods.perm.prosesPermintaan(${r.id})">🚚 Proses (${fmt(r.approved_qty)})</button>
                    <button class="btn-small btn-edit" title="Edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️</button>
                    <button class="btn-small btn-batal" title="Batalkan" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫</button>
                </div>`;
            }
            if (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') {
                return `<div style="white-space:nowrap;">
                    <button class="btn-small btn-buka" onclick="GP.mods.perm.bukaKembali(${r.id})">🔄 Buka Kembali</button>
                    <button class="btn-small btn-hapus" title="Hapus permanen" onclick="GP.mods.perm.hapusPermintaan(${r.id})">🗑️</button>
                </div>`;
            }
            return `<div style="white-space:nowrap;">
                ${selesaiAksi(r)}
                <button class="btn-small btn-hapus" title="Hapus permanen" onclick="GP.mods.perm.hapusPermintaan(${r.id})">🗑️</button>
            </div>`;
        }
        // leader
        if (r.status === 'PENDING' && own) {
            return `<div style="white-space:nowrap;">
                <button class="btn-small btn-edit" onclick="GP.mods.perm.bukaEdit(${r.id})">✏️ Edit</button>
                <button class="btn-small btn-batal" onclick="GP.mods.perm.batalkanPermintaan(${r.id})">🚫 Batalkan</button>
            </div>`;
        }
        if (r.status === 'PENDING') return '<span class="sub">Menunggu persetujuan gudang</span>';
        if (r.status === 'DISETUJUI') return '<span class="sub">Disetujui, menunggu diproses gudang</span>';
        if (r.status === 'SELESAI') return selesaiAksi(r);
        return '<span class="sub">-</span>';
    }

    function layarHP() {
        return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px)').matches;
    }

    function renderCards(rows) {
        let html = '';
        for (const r of rows) {
            let lbl = 'Disetujui', val = '-', beda = false;
            if (r.status === 'DISETUJUI') { val = fmt(r.approved_qty); beda = r.approved_qty !== r.qty_diminta; }
            else if (r.status === 'SELESAI') { lbl = 'Diberikan'; val = fmt(r.qty_diberikan); beda = r.qty_diberikan !== r.qty_diminta; }
            const alasan = (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') && r.alasan_tolak
                ? `<div class="req-list-note" style="color:#991b1b;">Alasan: ${esc(r.alasan_tolak)}</div>` : '';
            const catatan = catBersih(r.catatan) ? `<div class="req-list-note">📝 ${esc(catBersih(r.catatan))}</div>` : '';
            html += `<div class="req-list-card">
                <div class="req-list-head">
                    <div><div class="req-list-pi">${esc(r.no_pi)}</div><div class="req-list-barang">${esc(r.brand)} | ${esc(r.jenis)}</div></div>
                    <span class="status-badge status-${esc(String(r.status).toLowerCase())}">${STATUS_LABEL[r.status] || esc(r.status)}</span>
                </div>
                <div class="req-list-grid">
                    <div><span>Diminta</span><b>${fmt(r.qty_diminta)}</b></div>
                    <div><span>${lbl}</span><b${beda ? ' style="color:#b45309;"' : ''}>${val}</b></div>
                    ${isAdminUser ? `<div><span>Stok Gudang</span>${stokHtml(r)}</div>` : ''}
                    <div><span>Butuh Tgl</span><b>${fmtTanggal(r.tanggal_dibutuhkan)}</b></div>
                </div>
                <div class="req-list-meta">Diajukan ${fmtWaktu(r.created_at)}${isAdminUser ? ' oleh ' + esc(namaPendek(r.requested_by)) : ''}</div>
                ${catatan}${alasan}
                <div class="req-list-aksi">${aksiHtml(r)}</div>
            </div>`;
        }
        return html;
    }

    function renderDaftar() {
        renderChips();
        const container = document.getElementById('daftarPermintaanList');
        let rp = document.getElementById('ringkasanPI'); if (!rp) { rp = document.createElement('div'); rp.id = 'ringkasanPI'; container.parentNode.insertBefore(rp, container); }
        rp.innerHTML = activeStatus === 'arsip' ? '' : ringkasanPI();
        const cari = (document.getElementById('searchReq')?.value || '').toLowerCase().trim();

        const rows = allRequests.filter(r => {
            if (!lolosTab(r)) return false;
            if (!cari) return true;
            return [r.no_pi, r.brand, r.jenis, r.requested_by, r.catatan].join(' ').toLowerCase().includes(cari);
        });

        if (rows.length === 0) {
            container.innerHTML = '<div class="info-text" style="padding:15px;text-align:center;">' + (activeStatus === 'aktif' ? '✅ Tidak ada yang perlu dikerjakan atau dicetak. Permintaan yang sudah selesai dan dicetak ada di tab 🗄️ Arsip.' : 'Tidak ada permintaan') + '</div>';
            return;
        }

        if (layarHP()) {
            container.innerHTML = renderCards(rows);
            return;
        }

        let html = '<div class="table-wrapper"><table><thead><tr>' +
            '<th>Diajukan</th><th>PI / Barang</th><th>Diminta</th><th>Disetujui</th>' +
            (isAdminUser ? '<th>Stok Gudang</th>' : '') +
            '<th>Butuh Tgl</th><th>Catatan</th><th>Status</th><th>Aksi</th>' +
            '</tr></thead><tbody>';

        for (const r of rows) {
            const alasan = (r.status === 'DITOLAK' || r.status === 'DIBATALKAN') && r.alasan_tolak
                ? `<div class="sub" style="color:#991b1b;">Alasan: ${esc(r.alasan_tolak)}</div>` : '';
            html += `<tr>
                <td>${fmtWaktu(r.created_at)}${isAdminUser ? `<div class="sub">${esc(namaPendek(r.requested_by))}</div>` : ''}</td>
                <td><b>${esc(r.no_pi)}</b><div class="sub">${esc(r.brand)} | ${esc(r.jenis)}</div></td>
                <td>${fmt(r.qty_diminta)}</td>
                <td>${qtyDisetujuiHtml(r)}</td>
                ${isAdminUser ? `<td>${stokHtml(r)}</td>` : ''}
                <td>${fmtTanggal(r.tanggal_dibutuhkan)}</td>
                <td class="catatan">${esc(catBersih(r.catatan) || '-')}</td>
                <td><span class="status-badge status-${esc(String(r.status).toLowerCase())}">${STATUS_LABEL[r.status] || esc(r.status)}</span>${alasan}</td>
                <td>${aksiHtml(r)}</td>
            </tr>`;
        }
        html += '</tbody></table></div>';
        container.innerHTML = html;
    }

    // ============================================================
    // AKSI (dengan penjagaan status supaya tidak bentrok)
    // ============================================================
    async function ubahStatus(id, dariStatus, patch, logAksi, logDetail) {
        const { data, error } = await sb.from('permintaan_produksi').update(patch).eq('id', id).in('status', dariStatus).select();
        if (error) { alert('Gagal: ' + error.message); return false; }
        if (!data || data.length === 0) {
            alert('Status permintaan ini sudah berubah (mungkin sudah diproses atau dibatalkan). Daftar akan dimuat ulang.');
            await loadDaftarPermintaan();
            return false;
        }
        if (typeof addLog === 'function') {
            try { await addLog(logAksi, logDetail); } catch (e) {}
        }
        await loadDaftarPermintaan();
        return true;
    }

    async function setujuiPermintaan(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        const approvedQty = parseInt(document.getElementById('approveQty_' + id).value);
        if (!approvedQty || approvedQty <= 0) { alert('Qty disetujui tidak valid!'); return; }

        const batas = await hitungBatas(r.detail_id, id);
        let pesan = `Setujui "${r.brand} - ${r.jenis}" sebanyak ${fmt(approvedQty)}?`;
        if (approvedQty !== r.qty_diminta) pesan += `\n(Beda dari yang diminta: ${fmt(r.qty_diminta)})`;
        if (approvedQty > batas.maxMinta) pesan += `\n\n⚠️ Melebihi batas kekurangan PI (maks ${fmt(batas.maxMinta)}).`;
        const stok = stokMap[r.detail_id];
        if (stok !== undefined && approvedQty > stok) pesan += `\n⚠️ Stok gudang saat ini hanya ${fmt(stok)}.`;
        if (!confirm(pesan)) return;

        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['PENDING'], {
            status: 'DISETUJUI', approved_qty: approvedQty, approved_by: user.email, approved_at: new Date().toISOString()
        }, 'SETUJUI PERMINTAAN', `${user.email} menyetujui permintaan #${id} (${r.brand} - ${r.jenis}) sebanyak ${approvedQty}`);
    }

    async function tolakPermintaan(id) {
        const alasan = prompt('Alasan menolak permintaan ini?');
        if (alasan === null) return;
        if (!alasan.trim()) { alert('Alasan wajib diisi!'); return; }
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['PENDING'], {
            status: 'DITOLAK', alasan_tolak: alasan.trim(), approved_by: user.email, approved_at: new Date().toISOString()
        }, 'TOLAK PERMINTAAN', `${user.email} menolak permintaan #${id}: ${alasan.trim()}`);
    }

    async function batalkanPermintaan(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Batalkan permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)})?`)) return;

        let alasan = null;
        if (isAdminUser && r.requested_by !== currentUserEmail) {
            alasan = prompt('Alasan pembatalan (opsional, akan terlihat oleh pemohon):');
            if (alasan === null) return;
        }
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, isAdminUser ? ['PENDING', 'DISETUJUI'] : ['PENDING'], {
            status: 'DIBATALKAN', alasan_tolak: (alasan && alasan.trim()) ? alasan.trim() : null
        }, 'BATAL PERMINTAAN', `${user.email} membatalkan permintaan #${id} (${r.brand} - ${r.jenis})`);
    }

    async function bukaKembali(id) {
        const r = allRequests.find(x => x.id === id);
        if (!r) return;
        if (!confirm(`Buka kembali permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)}) menjadi PENDING?`)) return;
        const { data: { user } } = await sb.auth.getUser();
        await ubahStatus(id, ['DITOLAK', 'DIBATALKAN'], {
            status: 'PENDING', alasan_tolak: null, approved_qty: null, approved_by: null, approved_at: null
        }, 'BUKA KEMBALI PERMINTAAN', `${user.email} membuka kembali permintaan #${id} (${r.brand} - ${r.jenis})`);
    }



    // ============================================================
    // HAPUS PERMANEN (khusus admin)
    // ============================================================
    async function hapusPermintaan(id) {
        if (!isAdminUser || !id) return;
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) {
            alert('Permintaan tidak ditemukan (mungkin sudah dihapus). Daftar akan dimuat ulang.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        let pesan = `HAPUS PERMANEN permintaan "${r.brand} - ${r.jenis}" (${fmt(r.qty_diminta)}) dari ${namaPendek(r.requested_by)}?\n\nData tidak bisa dikembalikan.`;
        if (r.status === 'SELESAI') {
            pesan += '\n\n⚠️ Permintaan ini sudah SELESAI. Catatan Barang Keluar-nya TIDAK ikut terhapus. Kalau itu juga data uji coba, hapus juga di histori Barang Keluar.';
        }
        if (!confirm(pesan)) return;

        const { data: terhapus, error } = await sb.from('permintaan_produksi').delete().eq('id', id).select();
        if (error) { alert('Gagal menghapus: ' + error.message); return; }
        if (!terhapus || terhapus.length === 0) {
            alert('Tidak ada data yang terhapus (kemungkinan ditolak oleh aturan akses database). Pastikan akun ini admin.');
            return;
        }

        const { data: { user } } = await sb.auth.getUser();
        if (typeof addLog === 'function') {
            try { await addLog('HAPUS PERMINTAAN', `${user.email} menghapus permintaan #${id} (${r.brand} - ${r.jenis}, ${r.qty_diminta}, status ${r.status})`); } catch (e) {}
        }
        tutupEdit();
        await loadDaftarPermintaan();
    }

    // ============================================================
    // EDIT
    // ============================================================
    async function bukaEdit(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        const own = r.requested_by === currentUserEmail;
        const boleh = isAdminUser ? ['PENDING', 'DISETUJUI'].includes(r.status) : (own && r.status === 'PENDING');
        if (!boleh) {
            alert('Permintaan ini sudah tidak bisa diedit (status: ' + r.status + ').');
            await loadDaftarPermintaan();
            return;
        }

        editingId = id;
        editStatus = r.status;
        editMode = r.status === 'DISETUJUI' ? 'disetujui' : 'diminta';
        editBatas = null;

        document.getElementById('editInfo').innerHTML =
            `<b>${esc(r.no_pi)}</b> · ${esc(r.brand)} | ${esc(r.jenis)} · Diminta: ${fmt(r.qty_diminta)}` +
            (r.status === 'DISETUJUI' ? ` · Disetujui: ${fmt(r.approved_qty)}` : '');
        document.getElementById('editQtyLabel').textContent = editMode === 'disetujui' ? 'Jumlah disetujui' : 'Jumlah diminta';
        document.getElementById('editQty').value = editMode === 'disetujui' ? r.approved_qty : r.qty_diminta;
        document.getElementById('editTanggal').value = r.tanggal_dibutuhkan || '';
        document.getElementById('editCatatan').value = r.catatan || '';
        document.getElementById('editMsg').innerHTML = '';
        document.getElementById('editBatas').textContent = 'Menghitung batas...';
        document.getElementById('btnHapusEdit').style.display = isAdminUser ? 'inline-block' : 'none';
        document.getElementById('editModal').style.display = 'flex';

        editBatas = await hitungBatas(r.detail_id, r.id);
        document.getElementById('editBatas').innerHTML =
            `Qty PI: ${fmt(editBatas.qtyPi)} · Sudah keluar: ${fmt(editBatas.sudah)} · Kurang: <b>${fmt(editBatas.kurang)}</b> · ` +
            `Permintaan lain yang berjalan: ${fmt(editBatas.sedangLain)} · <b>Maks: ${fmt(editBatas.maxMinta)}</b>`;
    }

    function tutupEdit() {
        document.getElementById('editModal').style.display = 'none';
        editingId = null;
    }

    async function simpanEdit() {
        if (!editingId) return;
        const msg = document.getElementById('editMsg');
        const qty = parseInt(document.getElementById('editQty').value);
        const tanggal = document.getElementById('editTanggal').value || null;
        const catatan = document.getElementById('editCatatan').value.trim();

        if (!qty || qty <= 0) { msg.innerHTML = '<div class="alert alert-error">Jumlah harus lebih dari 0!</div>'; return; }

        const { data: cur } = await sb.from('permintaan_produksi').select('*').eq('id', editingId).single();
        if (!cur || cur.status !== editStatus) {
            alert('Status permintaan sudah berubah, edit dibatalkan. Daftar akan dimuat ulang.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        if (!editBatas) editBatas = await hitungBatas(cur.detail_id, cur.id);
        if (qty > editBatas.maxMinta) {
            if (!isAdminUser) {
                msg.innerHTML = `<div class="alert alert-error">Jumlah ${fmt(qty)} melebihi batas yang boleh diminta (${fmt(editBatas.maxMinta)}).</div>`;
                return;
            }
            if (!confirm(`Jumlah ${fmt(qty)} melebihi batas kekurangan PI (maks ${fmt(editBatas.maxMinta)}). Tetap simpan?`)) return;
        }

        const patch = { tanggal_dibutuhkan: tanggal, catatan: catatan || null };
        if (editMode === 'disetujui') patch.approved_qty = qty; else patch.qty_diminta = qty;

        const { data, error } = await sb.from('permintaan_produksi').update(patch).eq('id', editingId).eq('status', editStatus).select();
        if (error) { msg.innerHTML = '<div class="alert alert-error">' + esc(error.message) + '</div>'; return; }
        if (!data || data.length === 0) {
            alert('Status permintaan sudah berubah, edit tidak tersimpan.');
            tutupEdit();
            await loadDaftarPermintaan();
            return;
        }

        const { data: { user } } = await sb.auth.getUser();
        if (typeof addLog === 'function') {
            try { await addLog('EDIT PERMINTAAN', `${user.email} mengubah permintaan #${editingId} (${cur.brand} - ${cur.jenis}) jumlah ${editMode === 'disetujui' ? cur.approved_qty : cur.qty_diminta} → ${qty}`); } catch (e) {}
        }
        tutupEdit();
        await loadDaftarPermintaan();
    }

    // ============================================================
    // HALAMAN
    // ============================================================
    async function loadHalaman() {
        document.getElementById('gpMain').innerHTML = `
            <div class="card">
                <div class="card-title">🙋 Ajukan Permintaan Barang</div>
                <div id="msgReq"></div>

                <label>Pilih No PI</label>
                <select id="req_pi_select" onchange="GP.mods.perm.onReqPiChange()">
                    <option value="">Loading...</option>
                </select>

                <label>Item di PI ini</label>
                <div id="reqItemContainer"></div>

                <label>Tanggal Dibutuhkan (opsional)</label>
                <input type="date" id="req_tanggal">

                <label>Catatan (opsional, berlaku untuk semua item di atas)</label>
                <textarea id="req_catatan" placeholder="Contoh: untuk line A, urgent, dll."></textarea>

                <button onclick="GP.mods.perm.simpanPermintaan()">🙋 Ajukan Permintaan</button>
                <span class="info-text">📌 Semua item PI yang masih kurang muncul otomatis. "Sudah Keluar" hanya menghitung barang yang benar-benar sudah diserahkan ke produksi. Setiap item disetujui/ditolak terpisah oleh gudang.</span>
            </div>

            <div class="card">
                <div class="card-title">
                    <span>${isAdminUser ? '📋 Daftar Permintaan (semua pemohon)' : '📋 Permintaan Saya'}</span>
                    <button type="button" class="btn-refresh" onclick="GP.mods.perm.loadDaftarPermintaan()">🔄 Refresh</button>
                </div>
                <div id="ringkasanAdmin"></div>
                <div id="chipsBar" class="chips"></div>
                <input type="text" id="searchReq" class="search-input" placeholder="🔍 Cari No PI, brand, jenis${isAdminUser ? ', pemohon' : ''}..." oninput="GP.mods.perm.renderDaftar()">
                <div id="daftarPermintaanList">
                    <div class="info-text">⏳ Memuat...</div>
                </div>
            </div>
        `;
        renderItemRows();

        // Ganti tampilan tabel <-> kartu otomatis saat ukuran layar berubah (mis. HP diputar)
        if (typeof window.matchMedia === 'function') {
            const mq = window.matchMedia('(max-width: 700px)');
            const saatBerubah = () => { if (allRequests.length) renderDaftar(); };
            if (mq.addEventListener) mq.addEventListener('change', saatBerubah);
            else if (mq.addListener) mq.addListener(saatBerubah);
        }

        await loadPiList();
        await loadDaftarPermintaan();
    }

    async function prosesPermintaan(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        if (r.status !== 'DISETUJUI') {
            alert('Permintaan ini tidak lagi berstatus DISETUJUI (status sekarang: ' + r.status + ').');
            await loadDaftarPermintaan();
            return;
        }
        const [m, k] = await Promise.all([
            sb.from('barang_masuk').select('qty,keterangan').eq('detail_id', r.detail_id),
            sb.from('barang_keluar').select('qty').eq('detail_id', r.detail_id)
        ]);
        let stok = 0;
        (m.data || []).filter(x => !String(x.keterangan||'').startsWith('[📄')).forEach(x => stok += x.qty || 0);
        (k.data || []).forEach(x => stok -= x.qty || 0);
        { const mm = (await manualBelumTerhubung([r.detail_id]))[r.detail_id] || 0;
          if (mm > 0 && !confirm(`⚠️ PERHATIAN\n\nUntuk item ini sudah ada Barang Keluar MANUAL ${fmt(mm)} pcs yang belum terhubung ke permintaan.\n\nKalau barang itu memang pengiriman untuk permintaan ini, JANGAN diproses lagi (stok akan terpotong dobel). Pilih Batal, lalu klik "Sudah dikirim manual".\n\nOK = tetap Proses (mengeluarkan lagi).`)) return; }
        const def = Math.min(r.approved_qty || 0, Math.max(stok, 0));
        const s = prompt(`Serahkan berapa untuk "${r.brand} - ${r.jenis}" (PI ${r.no_pi})?\n\nDisetujui: ${fmt(r.approved_qty)}\nStok gudang saat ini: ${fmt(stok)}`, def > 0 ? def : r.approved_qty);
        if (s === null) return;
        const qty = parseInt(s);
        if (!qty || qty <= 0) { alert('Jumlah tidak valid!'); return; }
        if (qty > stok && !confirm(`Stok gudang hanya ${fmt(stok)}. Tetap serahkan ${fmt(qty)}? (stok akan minus)`)) return;
        const sisaP = (r.approved_qty || 0) - qty;
        let partial = false;
        if (sisaP > 0) {
            if (confirm(`Diserahkan ${fmt(qty)} dari ${fmt(r.approved_qty)} yang disetujui.\n\nOK = KIRIM SEBAGIAN (PARTIAL): sisa ${fmt(sisaP)} tetap menunggu dan dikirim di pengiriman berikutnya.\nBatal = pilihan lain.`)) partial = true;
            else if (!confirm(`Tutup permintaan dengan ${fmt(qty)} saja? Sisa ${fmt(sisaP)} dianggap tidak dikirim.`)) return;
        } else if (qty !== r.approved_qty && !confirm(`Jumlah (${fmt(qty)}) berbeda dari yang disetujui (${fmt(r.approved_qty)}). Lanjutkan?`)) return;
        const { data: { user } } = await sb.auth.getUser();
        const today = new Date().toISOString().split('T')[0];
        /* tanggal histori = tanggal DIBUTUHKAN (barang sudah keluar saat itu); tanggal input asli dicatat di keterangan */
        const tglButuh = /^\d{4}-\d{2}-\d{2}$/.test(String(r.tanggal_dibutuhkan || '').slice(0, 10)) ? String(r.tanggal_dibutuhkan).slice(0, 10) : '';
        const tglKeluar = (tglButuh && tglButuh < today) ? tglButuh : today;
        const infoInput = tglKeluar !== today ? ' · diinput ' + today.split('-').reverse().join('/') : '';
        const ins = await sb.from('barang_keluar').insert([{
            detail_id: r.detail_id, tanggal: tglKeluar, qty: qty,
            keterangan: `Permintaan produksi #${r.id} (${namaPendek(r.requested_by)})${infoInput}`, created_by: user.email
        }]).select();
        if (ins.error) { alert('Gagal mencatat barang keluar: ' + ins.error.message); return; }
        const upd = await sb.from('permintaan_produksi').update({
            status: 'SELESAI', qty_diberikan: qty, processed_by: user.email, processed_at: new Date().toISOString()
        }).eq('id', id).eq('status', 'DISETUJUI').select();
        if (upd.error || !upd.data || upd.data.length === 0) {
            const bid = ins.data && ins.data[0] && ins.data[0].id;
            if (bid) await sb.from('barang_keluar').delete().eq('id', bid);
            alert('Gagal memperbarui status permintaan' + (upd.error ? ': ' + upd.error.message : ' (status sudah berubah)') + '. Catatan barang keluar dibatalkan.');
            await loadDaftarPermintaan();
            return;
        }
        if (partial) {
            const baru = { pi_id: r.pi_id, detail_id: r.detail_id, no_pi: r.no_pi, brand: r.brand, jenis: r.jenis, qty_diminta: sisaP, approved_qty: sisaP, tanggal_dibutuhkan: r.tanggal_dibutuhkan,
                catatan: (catBersih(r.catatan) ? catBersih(r.catatan) + ' · ' : '') + `Sisa pengiriman partial dari #${r.id}`, status: 'DISETUJUI', requested_by: r.requested_by, batch_id: r.batch_id, approved_by: r.approved_by, approved_at: r.approved_at, parent_id: r.id };
            let i2 = await sb.from('permintaan_produksi').insert([baru]);
            if (i2.error && /parent_id/.test(i2.error.message || '')) { delete baru.parent_id; i2 = await sb.from('permintaan_produksi').insert([baru]); }
            if (i2.error) alert('⚠️ Pengiriman ' + fmt(qty) + ' tercatat, tetapi sisa ' + fmt(sisaP) + ' gagal dibuat otomatis: ' + i2.error.message + '\nBuat permintaan sisa secara manual.');
        }
        addLog('PROSES PERMINTAAN', `${user.email} menyerahkan ${qty}${partial ? ' (PARTIAL, sisa ' + sisaP + ')' : ''} untuk permintaan #${id} (${r.brand} - ${r.jenis})`);
        await loadDaftarPermintaan();
    }

    // ===== Bukti serah terima ke Produksi (1 bukti = 1 PI, banyak item) + konfirmasi Terima + pengiriman partial =====
    let retMap = {};
    let manualMap = {};
    const hariKey = iso => { const d = new Date(iso); return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'); };
    function grupBukti(r) {
        const k = hariKey(r.processed_at);
        /* satu nota = satu hari + satu "gelombang cetak": item yang sudah dicetak (stempel waktu sama) tidak bercampur dengan item yang belum dicetak */
        const stp = x => { const t = tanda(x); return t ? String(t[2] || t[1] || 'x') : ''; };
        const sr = stp(r);
        return allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && hariKey(x.processed_at) === k && stp(x) === sr).sort((a, b) => a.id - b.id);
    }
    const bstNo = r => { const g = grupBukti(r); return 'BST-' + hariKey(r.processed_at) + '-' + String(g.length ? g[0].id : r.id).padStart(4, '0'); };
    const anak = r => allRequests.filter(x => x.id !== r.id && x.status !== 'DIBATALKAN' && x.status !== 'DITOLAK' && (x.parent_id === r.id || (x.catatan || '').includes('partial dari #' + r.id + '')));
    const sisaPartial = r => anak(r).reduce((a, x) => a + (x.approved_qty || x.qty_diminta || 0), 0);
    function selesaiAksi(r) {
        const own = r.requested_by === currentUserEmail;
        const g = grupBukti(r);
        const ret = retMap[r.id];
        const retTxt = ret ? `<div class="sub" style="color:#b45309;">↩ Return: ${ret.NG ? 'NG ' + fmt(ret.NG) : ''}${ret.NG && ret.KURANG ? ' · ' : ''}${ret.KURANG ? 'Kurang ' + fmt(ret.KURANG) : ''}</div>` : '';
        const sp = sisaPartial(r);
        const partTxt = sp > 0 ? `<div class="sub" style="color:#1d4ed8;">📦 Partial — sisa ${fmt(sp)} menyusul</div>` : '';
        const trm = r.diterima_at
            ? `<div class="sub" style="color:#166534;">✅ Diterima ${esc(namaPendek(r.diterima_oleh))} · ${fmtWaktu(r.diterima_at)}</div>`
            : `<div class="sub" style="color:#b45309;">⏳ Belum dikonfirmasi penerima</div>`;
        const belum = g.filter(x => !x.diterima_at).length;
        const btnCat = (r.diterima_at && (own || isAdminUser)) ? ` <button class="btn-small btn-edit" onclick="GP.mods.perm.catatLeader(${r.id})">📝 Catatan</button>` : '';
        const btnTerima = (!r.diterima_at && (own || isAdminUser)) ? `<button class="btn-small btn-proses" onclick="GP.mods.perm.terimaPermintaan(${r.id})">✅ Terima${g.length > 1 ? ' semua (' + belum + ' item)' : ' barang'}</button>` : '';
        return `<div style="white-space:normal;">
            <div class="sub">${bstNo(r)}${g.length > 1 ? ' · ' + g.length + ' item' : ''} · diserahkan ${fmtWaktu(r.processed_at)}${r.processed_by ? ' oleh ' + esc(namaPendek(r.processed_by)) : ''}</div>
            ${trm}${catLeaderTxt(r)}${partTxt}${retTxt}${String(r.catatan || '').includes(MANUAL_TAG) ? '<div class="sub" style="color:#475569;">✋ Dikirim manual (tercatat lewat Barang Keluar)</div>' : ''}
            <div style="margin-top:4px;white-space:nowrap;">${btnTerima}${btnCat} <button class="btn-small btn-edit" onclick="GP.mods.perm.cetakBukti(${r.id})">🖨️ Bukti${g.length > 1 ? ' (' + g.length + ' item)' : ''}</button>${isAdminUser ? ' <button class="btn-small btn-edit" onclick="GP.mods.perm.editSelesai(' + r.id + ')" title="Ubah jumlah (salah input)">✏️ Edit jumlah</button>' : ''}</div></div>`;
    }
    async function terimaPermintaan(id) {
        const r = allRequests.find(x => x.id === id); if (!r) return;
        const g = grupBukti(r).filter(x => !x.diterima_at);
        const daftar = g.map(x => `• ${x.jenis}: ${fmt(x.qty_diberikan)}`).join('\n');
        if (!confirm(`Konfirmasi: kamu SUDAH MENERIMA barang berikut (PI ${r.no_pi})?\n\n${daftar}\n\nHitung dulu barangnya. Kalau ada yang NG atau kurang, ajukan di menu Return Produksi setelah ini.`)) return;
        const catLeader = prompt('Ada kejanggalan pada barang yang diterima?\n(mis. jumlah kurang, ada NG, salah jenis/ukuran)\n\nTulis di sini, atau kosongkan kalau semuanya sesuai:', ''); if (catLeader === null) return;
        let gagal = '';
        for (const x of g) {
            const { error } = await sb.rpc('terima_permintaan_produksi', { p_id: x.id });
            if (error) { gagal = error.message; break; }
        }
        if (gagal) { alert('❌ ' + gagal + '\n\nKalau pesannya "function ... not found", jalankan dulu file supabase_gudang_serah_produksi.sql di Supabase Gudang Pro.'); await loadDaftarPermintaan(); return; }
        if (String(catLeader || '').trim()) { for (const x of g) { const c = await sb.rpc('catat_kejanggalan_produksi', { p_id: x.id, p_teks: catLeader }); if (c.error) { alert('Barang tercatat DITERIMA, tapi catatan gagal disimpan: ' + c.error.message + '\n\nJalankan dulu tambahan SQL di supabase_gudang_serah_produksi.sql (Supabase Gudang Pro).'); break; } } }
        addLog('TERIMA BARANG PRODUKSI', `${currentUserEmail} menerima ${g.length} item PI ${r.no_pi} (${bstNo(r)})`);
        showToast('Penerimaan barang tercatat', 'success');
        await loadDaftarPermintaan();
    }
function fitNota(w){ try{ const d=w.document, hs=[...d.querySelectorAll('.hal')], fs=[...d.querySelectorAll('.fit')]; if(!hs.length) return;
        const cs=w.getComputedStyle(hs[0]); const avail=hs[0].clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom)-3;
        let sc=1; fs.forEach(f=>{ if(f.offsetHeight>avail) sc=Math.min(sc,avail/f.offsetHeight); });
        if(sc<1) fs.forEach(f=>{ f.style.transformOrigin='top left'; f.style.transform='scale('+sc+')'; f.style.width=(100/sc)+'%'; }); }catch(e){} }
    async function cetakBukti(id) {
        const r = allRequests.find(x => x.id === id); if (!r) return;
        let g = grupBukti(r);
        {   // item lain dari PI & peminta yang sama, hari lain, yang BELUM pernah dicetak -> tawarkan dicetak gabungan
            const idG = new Set(g.map(x => x.id));
            const lain = allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && !idG.has(x.id) && !sudahCetak(x)).sort((a, b) => a.id - b.id);
            if (lain.length) {
                const perHari = {}; lain.forEach(x => { const k = fmtWaktu(x.processed_at).split(',')[0]; perHari[k] = (perHari[k] || 0) + 1; });
                if (confirm(`PI ${r.no_pi} masih punya ${lain.length} item lain yang BELUM dicetak (tanggal berbeda):\n` + Object.keys(perHari).map(k => `• ${k}: ${perHari[k]} item`).join('\n') + `\n\nOK = cetak GABUNGAN (${g.length + lain.length} item) dalam satu nota.\nBatal = cetak hanya ${g.length} item tanggal ini.\n(Item yang sudah pernah dicetak tidak ikut.)`)) g = g.concat(lain).sort((a, b) => a.id - b.id);
            }
        }
        {   // item lain di hari yang sama yang SUDAH dicetak (nota terpisah) -> tawarkan digabung jadi satu nota (cetak ulang)
            const idG2 = new Set(g.map(x => x.id)), kHari = hariKey(r.processed_at);
            const sama = allRequests.filter(x => x.status === 'SELESAI' && x.no_pi === r.no_pi && x.requested_by === r.requested_by && x.processed_at && hariKey(x.processed_at) === kHari && !idG2.has(x.id)).sort((a, b) => a.id - b.id);
            if (sama.length) {
                const daftar = sama.map(x => '• ' + (x.jenis || '-') + ' (' + fmt(x.qty_diberikan) + ')').join('\n');
                if (confirm(`PI ${r.no_pi} hari ini punya ${sama.length} item lain yang sudah dicetak di nota terpisah:\n${daftar}\n\nOK = GABUNGKAN semua jadi 1 nota (${g.length + sama.length} item).\nBatal = cetak ${g.length} item ini saja.`)) g = g.concat(sama).sort((a, b) => a.id - b.id);
            }
        }
        const no = 'BST-' + hariKey(g[0].processed_at) + '-' + String(g[0].id).padStart(4, '0');
        /* tanggal KELUAR tiap item = tanggal dibutuhkan (jika lebih awal dari tanggal input), selain itu tanggal serah */
        const kunciKeluar = x => { const p = hariKey(x.processed_at), b = String(x.tanggal_dibutuhkan || '').slice(0, 10).replace(/-/g, ''); return (/^\d{8}$/.test(b) && b < p) ? b : p; };
        const tglPendek = k => k.slice(6, 8) + '/' + k.slice(4, 6) + '/' + k.slice(2, 4);
        g = g.slice().sort((a, b) => kunciKeluar(a).localeCompare(kunciKeluar(b)) || a.id - b.id);
        const hariUnik = [...new Set(g.map(kunciKeluar))];
        const waktuTxt = hariUnik.length > 1 ? tglPendek(hariUnik[0]) + ' s/d ' + tglPendek(hariUnik[hariUnik.length - 1]) : tglPendek(hariUnik[0]);
        const perTgl = hariUnik.map(k => ({ k, n: g.filter(x => kunciKeluar(x) === k).length, q: g.filter(x => kunciKeluar(x) === k).reduce((a, x) => a + (x.qty_diberikan || 0), 0) }));
        const kk = 'bst_ket_' + no; let ket = ''; try { ket = localStorage.getItem(kk) || ''; } catch (e) { }
        const jawab = prompt('Keterangan yang mau dicetak di nota (boleh dikosongkan):', ket); if (jawab === null) return;
        ket = jawab.trim(); try { localStorage.setItem(kk, ket); } catch (e) { }
        /* brand = nama di dalam kurung pada No. PI (tanpa "PO#..."), mis. "335.11.26.ZPD (HIGH PROFILE)" -> HIGH PROFILE; cadangan: brand item yang paling sering muncul */
        const dalamKurung = ((/\(([^)]+)\)/.exec(String(r.no_pi || '')) || [])[1] || '').replace(/\s*PO\s*#.*$/i, '').trim();
        const cnt = {}; g.forEach(x => { const b = String(x.brand || '').trim(); if (b) cnt[b] = (cnt[b] || 0) + 1; });
        const brands = dalamKurung || Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0] || '';
        const diterimaOleh = (g.find(x => x.diterima_oleh) || {}).diterima_oleh, diterimaAt = (g.find(x => x.diterima_at) || {}).diterima_at;
        /* nama penerima: kalau sama dengan penyerah (mis. permintaan dibuat/diterima dari akun Admin), tanyakan nama Leader Produksi yang sebenarnya */
        let namaTerima = namaPendek(diterimaOleh || r.requested_by);
        if (namaTerima === namaPendek(r.processed_by)) {
            let simpan = ''; try { simpan = localStorage.getItem('gp_leader_prod') || ''; } catch (e) { }
            const jwb = prompt(`Penerima tercatat "${namaTerima}" (sama dengan penyerah).\nKetik nama Leader Produksi yang menerima barang (mis. wismo).\nKosongkan = tetap "${namaTerima}".`, simpan);
            if (jwb && jwb.trim()) { namaTerima = jwb.trim(); try { localStorage.setItem('gp_leader_prod', namaTerima); } catch (e) { } }
        }
        const semuaTerima = g.every(x => x.diterima_at);
        const total = g.reduce((a, x) => a + (x.qty_diberikan || 0), 0);
        const baris = g.map((x, i) => {
            const sp = sisaPartial(x), rt = retMap[x.id] || {};
            const ket = [x.qty_diberikan !== x.qty_diminta ? (sp > 0 ? 'PARTIAL, sisa ' + fmt(sp) + ' menyusul' : 'berbeda dari permintaan') : 'sesuai', rt.NG ? 'NG ' + fmt(rt.NG) : '', rt.KURANG ? 'kurang ' + fmt(rt.KURANG) : ''].filter(Boolean).join(' · ');
            const cat = (x.qty_diberikan !== x.qty_diminta || rt.NG || rt.KURANG) ? `<div style="font-size:8px;color:#b91c1c">${esc(ket)}</div>` : '';
            return `<tr><td>${i + 1}</td><td style="text-align:left">${esc(x.jenis)}${cat}</td><td>${fmt(x.qty_diminta)}</td><td>${fmt(x.approved_qty)}</td><td><b>${fmt(x.qty_diberikan)}</b></td><td style="white-space:nowrap">${tglPendek(kunciKeluar(x))}</td><td class="isi"></td><td class="isi"></td><td class="isi" style="width:22%"></td></tr>`;
        }).join('');
        const padat = g.length > 8;   // nota panjang: tata letak dipadatkan (huruf & jarak kecil) supaya 2 salinan tetap muat 1 lembar A4 tanpa diperkecil
        const kecil = '';
        const hal = (label, warna) => `<div class="hal"><div class="fit"><div class="hd"><div><b class="firma">THE ROLLING PAPER COMPANY</b><br><span class="jdl">BUKTI SERAH TERIMA BARANG KE PRODUKSI</span></div><div class="lbl" style="color:${warna};border-color:${warna};">${label}</div></div>
            <div class="nomor">No. ${no} &nbsp;|&nbsp; ${esc(waktuTxt)}</div>
            <div class="info"><b>PI:</b> ${esc(r.no_pi)} &nbsp;&nbsp; <b>Brand:</b> ${esc(brands)}</div>${ket ? '<div class="info"><b>Keterangan:</b> ' + esc(ket) + '</div>' : ''}
            <table class="items"${kecil}><thead><tr><th>No</th><th>Barang / Jenis</th><th>Diminta</th><th>Disetujui</th><th>DISERAHKAN</th><th>Tgl Keluar</th><th>Diterima</th><th>NG/Kurang</th><th>Catatan Produksi</th></tr></thead><tbody>${baris}</tbody>
            <tfoot><tr><td colspan="4" style="text-align:right"><b>Total diserahkan</b></td><td><b>${fmt(total)}</b></td><td colspan="4"></td></tr></tfoot></table>
            ${perTgl.length > 1 ? '<div class="kond" style="margin-top:3px"><b>Rincian per tanggal keluar:</b> ' + perTgl.map(t => tglPendek(t.k) + ' = ' + fmt(t.q) + ' (' + t.n + ' item)').join(' &nbsp;|&nbsp; ') + '</div>' : ''}
            <div class="kond">Hitung &amp; cek kondisi saat serah terima, isi kolom <b>Diterima</b> dan <b>NG/Kurang</b>. Jika ada NG atau kekurangan, ajukan di aplikasi menu <b>Return Produksi</b> dengan menyebut <b>${no}</b>.</div>
            <div class="ttd"><div class="tb"><div>Diserahkan (Gudang)</div><div class="sp"></div><div class="tl"></div><b>${esc(namaPendek(r.processed_by))}</b></div>
            <div class="tb"><div>Diterima (Leader Produksi)</div><div class="sp"></div><div class="tl"></div><b>${esc(namaTerima)}</b>${semuaTerima && diterimaAt ? `<div style="font-size:9px">Konfirmasi di aplikasi ${esc(fmtWaktu(diterimaAt))}</div>` : ''}</div></div>
            <div class="ft">Dicetak ${new Date().toLocaleString('id-ID')}</div></div></div>`;
        const css = `@page{size:A4 portrait;margin:0}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;font-size:11px;color:#000}
            html,body{width:210mm;height:295mm;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}.lembar{width:210mm;height:294mm;display:block;overflow:hidden}.hal{display:block;width:210mm;height:147mm;padding:8mm 12mm 4mm;overflow:hidden;position:relative}.hal+.hal{border-top:1.5px dashed #888}.fit{width:100%}
            .hd{display:flex;justify-content:space-between;border-bottom:2px solid #1e3a8a;padding-bottom:3px}.firma{font-size:14px;color:#1e3a8a;letter-spacing:1px}.jdl{font-size:11px;font-weight:bold}
            .lbl{font-weight:bold;border:2px solid;padding:2px 8px;border-radius:5px;font-size:10px;height:fit-content}.nomor{background:#f1f5f9;text-align:center;font-weight:bold;padding:2px;margin:4px 0;font-size:10px}
            .info{border:1px solid #999;padding:3px 6px;margin-bottom:4px}table.items{width:100%;border-collapse:collapse}table.items th,table.items td{border:1px solid #999;padding:2px 4px;text-align:center}table.items th{background:#1e3a8a;color:#fff;font-size:9px}table.items td.isi{width:15%}table.items tfoot td{background:#fef9c3}
            .kond{border:1px dashed #666;padding:3px 6px;margin:5px 0;line-height:1.5;font-size:9.5px}.ttd{display:flex;justify-content:space-around;text-align:center;font-size:10px;margin-top:3px}.tb{width:44%}.tl{border-top:1px solid #000;margin-bottom:2px}.ft{margin-top:4px;text-align:center;font-size:8px;color:#555}.sp{height:42px}
            .padat table.items td{padding:1.5px 4px;font-size:10px;line-height:1.15}.padat table.items th{font-size:8px;padding:2px}.padat .kond{padding:1px 5px;margin:2px 0;line-height:1.25;font-size:8px}.padat .sp{height:20px}.padat .info{padding:1px 5px;margin-bottom:2px}.padat .nomor{margin:2px 0;padding:1px}.padat .hd{padding-bottom:1px}.padat .ft{margin-top:1px}`;
        const w = window.open('', '_blank'); if (!w) { alert('Pop-up diblokir browser. Izinkan pop-up lalu coba lagi.'); return; }
        w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${no}</title><style>${css}</style></head><body><div class="lembar${padat ? ' padat' : ''}">${hal('ASLI - arsip Gudang', '#1e3a8a')}${hal('SALINAN - Leader Produksi', '#166534')}</div></body></html>`);
        w.document.close(); setTimeout(() => { fitNota(w); w.print(); }, 300);
        addLog('CETAK BUKTI PRODUKSI', `${no} (${g.length} item) oleh ${currentUserEmail}`);
        if (isAdminUser) { await tandaiGrup(g, '🖨️ dicetak'); await loadDaftarPermintaan(); }
    }

    function hapusEditing() { return hapusPermintaan(editingId); }

    // ===== Barang yang sudah dikeluarkan manual (lewat menu Barang Keluar) tapi permintaannya masih terbuka =====
    const MANUAL_TAG = '[dikirim manual]';
    const bukanManual = k => { k = String(k || ''); return k.startsWith('Permintaan produksi #') || k.startsWith('NG '); };
    let manualTgl = {};
    async function manualBelumTerhubung(ids) {
        const out = {}; ids = [...new Set(ids)].filter(Boolean); if (!ids.length) return out;
        const [k, p] = await Promise.all([
            sb.from('barang_keluar').select('detail_id, qty, keterangan, tanggal').in('detail_id', ids),
            sb.from('permintaan_produksi').select('detail_id, qty_diberikan, catatan').in('detail_id', ids).eq('status', 'SELESAI')
        ]);
        ids.forEach(i => { out[i] = 0; });
        (k.data || []).filter(x => !bukanManual(x.keterangan)).forEach(x => { out[x.detail_id] += x.qty || 0; if (x.tanggal && (!manualTgl[x.detail_id] || x.tanggal > manualTgl[x.detail_id])) manualTgl[x.detail_id] = x.tanggal; });
        (p.data || []).filter(x => String(x.catatan || '').includes(MANUAL_TAG)).forEach(x => { out[x.detail_id] -= x.qty_diberikan || 0; });
        ids.forEach(i => { if (out[i] < 0) out[i] = 0; });
        return out;
    }
    function manualNote(r) {
        if (!isAdminUser || !['PENDING', 'DISETUJUI'].includes(r.status)) return '';
        const m = manualMap[r.detail_id] || 0;
        const warn = m > 0 ? `<div class="sub" style="color:#b45309;white-space:normal;margin-top:4px;max-width:260px">⚠️ ${fmt(m)} pcs sudah dikeluarkan manual lewat Barang Keluar. Kalau itu untuk permintaan ini, <b>jangan Proses</b> — klik "Sudah dikirim manual".</div>` : '';
        return `<div style="margin-top:4px;white-space:nowrap"><button class="btn-small ${m > 0 ? 'btn-proses' : 'btn-buka'}" onclick="GP.mods.perm.kirimManual(${r.id})" title="Tutup permintaan tanpa memotong stok lagi (barang sudah keluar lewat Barang Keluar)">✔ Sudah dikirim manual</button></div>${warn}`;
    }
    async function kirimManual(id) {
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r) { alert('Permintaan tidak ditemukan!'); return; }
        if (!['PENDING', 'DISETUJUI'].includes(r.status)) { alert('Permintaan ini sudah berstatus ' + r.status + '.'); await loadDaftarPermintaan(); return; }
        const target = r.status === 'DISETUJUI' ? (r.approved_qty || 0) : (r.qty_diminta || 0);
        const man = (await manualBelumTerhubung([r.detail_id]))[r.detail_id] || 0;
        const s = prompt(`Tandai SUDAH DIKIRIM MANUAL (stok tidak dipotong lagi)\n\n${r.brand} - ${r.jenis} (PI ${r.no_pi})\nDiminta/disetujui: ${fmt(target)}\nBarang Keluar manual yang tercatat & belum terhubung: ${fmt(man)}\n\nTanggal serah terima otomatis diambil dari Barang Keluar${manualTgl[r.detail_id] ? ' (' + manualTgl[r.detail_id] + ')' : ''}.\n\nBerapa yang sudah diberikan ke Produksi?`, man > 0 ? Math.min(target, man) : target);
        if (s === null) return;
        const qty = parseInt(s);
        if (!qty || qty <= 0) { alert('Jumlah tidak valid!'); return; }
        if (qty > man && !confirm(`Barang Keluar manual hanya mencatat ${fmt(man)} pcs, kurang dari ${fmt(qty)}.\n\nSelisih ${fmt(qty - man)} pcs TIDAK tercatat memotong stok. Sebaiknya tambahkan lewat menu Barang Keluar.\n\nTetap lanjutkan?`)) return;
        let tglIn = manualTgl[r.detail_id] || '';   // tanggal diambil dari Barang Keluar yang sudah dicatat
        if (!tglIn) {
            tglIn = prompt('Tanggal barang diserahkan ke Produksi (YYYY-MM-DD):', new Date().toISOString().split('T')[0]);
            if (tglIn === null) return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(tglIn.trim())) { alert('Format tanggal salah'); return; }
        const sisaP = target - qty; let partial = false;
        if (sisaP > 0) {
            if (confirm(`Diberikan ${fmt(qty)} dari ${fmt(target)}.\n\nOK = sisa ${fmt(sisaP)} TETAP MENUNGGU (pengiriman berikutnya).\nBatal = tutup permintaan dengan ${fmt(qty)} saja.`)) partial = true;
            else if (!confirm(`Tutup dengan ${fmt(qty)} saja? Sisa ${fmt(sisaP)} dianggap tidak dikirim.`)) return;
        }
        const { data: { user } } = await sb.auth.getUser();
        const waktu = new Date(tglIn.trim() + 'T12:00:00').toISOString();
        const patch = { status: 'SELESAI', qty_diberikan: qty, processed_by: user.email, processed_at: waktu,
            catatan: ((r.catatan ? r.catatan + ' · ' : '') + MANUAL_TAG + ' dicatat Admin ' + tglIn.trim()) };
        if (r.status === 'PENDING') { patch.approved_qty = r.qty_diminta; patch.approved_by = user.email; patch.approved_at = new Date().toISOString(); }
        let upd = await sb.from('permintaan_produksi').update({ ...patch, diterima_at: waktu, diterima_oleh: user.email }).eq('id', id).in('status', ['PENDING', 'DISETUJUI']).select();
        if (upd.error && /diterima/.test(upd.error.message || '')) upd = await sb.from('permintaan_produksi').update(patch).eq('id', id).in('status', ['PENDING', 'DISETUJUI']).select();
        if (upd.error || !upd.data || !upd.data.length) { alert('Gagal memperbarui permintaan' + (upd.error ? ': ' + upd.error.message : ' (status sudah berubah)')); await loadDaftarPermintaan(); return; }
        if (partial) {
            const baru = { pi_id: r.pi_id, detail_id: r.detail_id, no_pi: r.no_pi, brand: r.brand, jenis: r.jenis, qty_diminta: sisaP, approved_qty: sisaP, tanggal_dibutuhkan: r.tanggal_dibutuhkan,
                catatan: (catBersih(r.catatan) ? catBersih(r.catatan) + ' · ' : '') + `Sisa pengiriman partial dari #${r.id}`, status: 'DISETUJUI', requested_by: r.requested_by, batch_id: r.batch_id, approved_by: r.approved_by || user.email, approved_at: r.approved_at || new Date().toISOString(), parent_id: r.id };
            let i2 = await sb.from('permintaan_produksi').insert([baru]);
            if (i2.error && /parent_id/.test(i2.error.message || '')) { delete baru.parent_id; i2 = await sb.from('permintaan_produksi').insert([baru]); }
            if (i2.error) alert('⚠️ Permintaan ditutup, tetapi sisa ' + fmt(sisaP) + ' gagal dibuat otomatis: ' + i2.error.message + '\nBuat permintaan sisa secara manual.');
        }
        addLog('KIRIM MANUAL', `${user.email} menandai permintaan #${id} (${r.brand} - ${r.jenis}, PI ${r.no_pi}) sudah dikirim manual ${qty}${partial ? ' (PARTIAL, sisa ' + sisaP + ')' : ''}`);
        await loadDaftarPermintaan();
    }

    // ===== Admin: ubah jumlah pada permintaan yang sudah SELESAI (salah input) =====
    async function editSelesai(id) {
        if (!isAdminUser) return;
        const { data: r } = await sb.from('permintaan_produksi').select('*').eq('id', id).single();
        if (!r || r.status !== 'SELESAI') { alert('Permintaan ini sudah tidak berstatus SELESAI.'); await loadDaftarPermintaan(); return; }
        const manual = String(r.catatan || '').includes(MANUAL_TAG);
        const bk = (await sb.from('barang_keluar').select('*').eq('detail_id', r.detail_id).like('keterangan', `Permintaan produksi #${id} (%`)).data || [];
        if (bk.length > 1) { alert('Ada lebih dari satu catatan Barang Keluar untuk permintaan ini. Ubah lewat menu Barang Keluar.'); return; }
        const row = bk[0] || null;
        if (!row && !manual && !confirm('Catatan Barang Keluar untuk permintaan ini tidak ditemukan (mungkin sudah dihapus). Perubahan hanya mengubah data permintaan dan TIDAK mengubah stok.\n\nLanjut?')) return;
        const sD = prompt(`EDIT JUMLAH — ${r.brand} - ${r.jenis} (PI ${r.no_pi})\n\nJumlah DIMINTA:`, r.qty_diminta); if (sD === null) return;
        const sG = prompt(`Jumlah DIBERIKAN ke Produksi${row ? ' (ikut mengubah Barang Keluar dan stok)' : manual ? ' (dikirim manual: stok tidak diubah dari sini, ubah di menu Barang Keluar bila perlu)' : ''}:`, r.qty_diberikan); if (sG === null) return;
        const qD = parseInt(sD), qG = parseInt(sG);
        if (!qD || qD <= 0 || !qG || qG <= 0) { alert('Jumlah tidak valid!'); return; }
        if (row && qG > row.qty) {
            const [m, k] = await Promise.all([sb.from('barang_masuk').select('qty,keterangan').eq('detail_id', r.detail_id), sb.from('barang_keluar').select('qty').eq('detail_id', r.detail_id)]);
            const stok = (m.data || []).filter(x => !String(x.keterangan || '').startsWith('[📄')).reduce((a, x) => a + (x.qty || 0), 0) - (k.data || []).reduce((a, x) => a + (x.qty || 0), 0);
            if (stok - (qG - row.qty) < 0 && !confirm(`Stok akan menjadi ${fmt(stok - (qG - row.qty))} (minus). Tetap simpan?`)) return;
        }
        const u = await sb.from('permintaan_produksi').update({ qty_diminta: qD, qty_diberikan: qG }).eq('id', id).eq('status', 'SELESAI').select();
        if (u.error || !u.data || !u.data.length) { alert('Gagal menyimpan' + (u.error ? ': ' + u.error.message : ' (status sudah berubah)')); await loadDaftarPermintaan(); return; }
        if (row && qG !== row.qty) {
            const b2 = await sb.from('barang_keluar').update({ qty: qG }).eq('id', row.id);
            if (b2.error) { alert('⚠️ Permintaan sudah diubah tetapi Barang Keluar gagal diperbarui: ' + b2.error.message + '\nUbah manual di menu Barang Keluar (#' + row.id + ').'); }
        }
        addLog('EDIT PERMINTAAN SELESAI', `#${id} (${r.brand} - ${r.jenis}, PI ${r.no_pi}) diminta ${r.qty_diminta}→${qD}, diberikan ${r.qty_diberikan}→${qG}${row ? ', Barang Keluar #' + row.id + ' ikut diubah' : ''}`);
        await loadDaftarPermintaan();
    }

/* ===== Catatan kejanggalan dari Leader Produksi (disimpan di kolom catatan sebagai [⚠️ Leader: ...]) ===== */
const CAT_RE = /\[⚠️ Leader: ([^\]]*)\]/;
function catLeaderOf(g) { for (const x of g) { const m = CAT_RE.exec(String(x.catatan || '')); if (m) return m[1]; } return ''; }
function catLeaderTxt(r) { const t = catLeaderOf(grupBukti(r)); return t ? `<div class="sub" style="color:#b91c1c;font-weight:600;white-space:normal;">⚠️ Catatan Leader: ${esc(t)}</div>` : ''; }
async function catatLeader(id) {
  const r = allRequests.find(x => x.id === id); if (!r) return;
  const g = grupBukti(r);
  const t = prompt('Catatan kejanggalan barang yang diterima (kosongkan untuk menghapus catatan):', catLeaderOf(g)); if (t === null) return;
  for (const x of g) {
    const { error } = await sb.rpc('catat_kejanggalan_produksi', { p_id: x.id, p_teks: t });
    if (error) { alert('❌ ' + error.message + '\n\nKalau pesannya "function ... not found", jalankan dulu tambahan SQL di supabase_gudang_serah_produksi.sql (Supabase Gudang Pro).'); return; }
  }
  addLog('CATATAN LEADER PRODUKSI', `${currentUserEmail} PI ${r.no_pi} (${bstNo(r)}): ${t || '(dihapus)'}`);
  showToast('Catatan tersimpan', 'success'); await loadDaftarPermintaan();
}
NS.catatLeader = catatLeader;

/* ===== Penanda cetak/arsip + tab + ringkasan per PI ===== */
const PRINT_RE = /\[(🖨️ dicetak|🗄️ arsip) ([^\]]*)\]/;
const catBersih = t => String(t || '').replace(/\s*\[(?:🖨️ dicetak|🗄️ arsip|⚠️ Leader:)[^\]]*\]/g, '').trim();
let tandaLog = {};   // cadangan: penanda cetak/arsip yang disimpan di Log bila database menolak update catatan
function tanda(r) { const m = PRINT_RE.exec(String(r.catatan || '')); if (m) return m; const t = tandaLog[r.id]; return t ? [null, t.j, t.s] : null; }
async function muatTandaLog() {
    tandaLog = {};
    try { const { data } = await GP.tsb.from('log_aktivitas_timbang').select('detail').eq('aksi', 'TANDA PERMINTAAN').order('id', { ascending: false }).limit(1500);
        (data || []).forEach(l => { try { const o = JSON.parse(l.detail); (o.ids || []).forEach(i => { if (!tandaLog[i]) tandaLog[i] = { j: o.j, s: o.s }; }); } catch (e) { } }); } catch (e) { }
}
const sudahCetak = r => !!tanda(r);
const manualTutup = r => String(r.catatan || '').includes('[dikirim manual]');
const arsipOtomatis = r => r.status === 'SELESAI' && (sudahCetak(r) || manualTutup(r));
function lolosK(r, k) {
    if (k === 'all') return true;
    if (k === 'aktif') return r.status === 'PENDING' || r.status === 'DISETUJUI' || (r.status === 'SELESAI' && !arsipOtomatis(r));
    if (k === 'cetak') return r.status === 'SELESAI' && !arsipOtomatis(r);
    if (k === 'arsip') return arsipOtomatis(r);
    return r.status === k;
}
const lolosTab = r => lolosK(r, activeStatus);
function cetakNote(r) {
    if (r.status !== 'SELESAI' || manualTutup(r)) return '';
    const m = tanda(r);
    if (m) return `<div class="sub" style="color:#15803d;">${m[1] === '🖨️ dicetak' ? '🖨️ Sudah dicetak' : '🗄️ Diarsipkan'} ${esc(m[2])}</div>`;
    return `<div style="margin-top:5px"><span style="display:inline-block;background:#fff7ed;border:1.5px solid #fb923c;color:#c2410c;border-radius:8px;padding:2px 8px;font-size:12px;font-weight:700;white-space:nowrap">🖨️ BELUM DICETAK</span> <button type="button" class="btn-small" onclick="GP.mods.perm.arsipkan(${r.id})">🗄️ Arsipkan</button></div>`;
}
async function tandaiGrup(g, jenis) {
    const stamp = new Date().toLocaleString('id-ID', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const todo = g.filter(x => !tanda(x));
    if (!todo.length) return true;
    const tag = '[' + jenis + ' ' + stamp + ']';
    let ok = false, err = '';
    const r = await sb.rpc('tandai_permintaan_produksi', { p_ids: todo.map(x => x.id), p_tag: tag });
    if (!r.error) ok = true; else err = r.error.message;
    if (!ok) { // cadangan: update langsung (bisa ditolak oleh RLS)
        ok = true;
        for (const x of todo) { const baru = (String(x.catatan || '') + ' ' + tag).trim(); const u = await sb.from('permintaan_produksi').update({ catatan: baru }).eq('id', x.id).select(); if (u.error || !u.data || !u.data.length) { ok = false; err = err || (u.error ? u.error.message : 'ditolak database (RLS)'); break; } }
    }
    if (ok) { todo.forEach(x => { x.catatan = (String(x.catatan || '') + ' ' + tag).trim(); }); return true; }
    // cadangan terakhir: simpan penanda di Log (tidak bergantung pada izin tabel permintaan)
    try { await GP.log('TANDA PERMINTAAN', JSON.stringify({ ids: todo.map(x => x.id), j: jenis, s: stamp })); todo.forEach(x => { tandaLog[x.id] = { j: jenis, s: stamp }; }); return true; } catch (e) { }
    alert('❌ Penanda tidak bisa disimpan: ' + err);
    return false;
}
async function arsipkan(id) {
    const r = allRequests.find(x => x.id === id); if (!r) return;
    const g = grupBukti(r);
    if (!confirm(`Arsipkan PI ${r.no_pi} (${g.length} item) TANPA dicetak?\n\nBarisnya pindah ke tab 🗄️ Arsip. Anda masih bisa mencetak Bukti-nya dari sana.`)) return;
    if (await tandaiGrup(g, '🗄️ arsip')) addLog('ARSIP PERMINTAAN', `${r.no_pi} (${g.length} item)`); await loadDaftarPermintaan();
}
let piQty = {};
function filterPI(no) { const el = document.getElementById('searchReq'); if (el) el.value = no; activeStatus = 'all'; renderDaftar(); }
function ringkasanPI() {
    const per = {};
    allRequests.filter(r => r.status !== 'DITOLAK' && r.status !== 'DIBATALKAN').forEach(r => { (per[r.detail_id] = per[r.detail_id] || []).push(r); });
    const kartu = Object.values(per).filter(L => L.some(r => lolosK(r, 'aktif'))).map(L => {
        const r0 = L[0], qpi = Number(piQty[r0.detail_id] || 0);
        const serah = L.filter(r => r.status === 'SELESAI').reduce((a, r) => a + (r.qty_diberikan || 0), 0);
        const tunggu = L.filter(r => r.status === 'PENDING').reduce((a, r) => a + (r.qty_diminta || 0), 0) + L.filter(r => r.status === 'DISETUJUI').reduce((a, r) => a + (r.approved_qty || r.qty_diminta || 0), 0);
        const belumCetak = [...new Set(L.filter(r => r.status === 'SELESAI' && !arsipOtomatis(r)).map(r => bstNo(r)))].length;
        const dasar = Math.max(qpi, serah + tunggu, 1), sisa = Math.max(0, qpi - serah - tunggu);
        const p = v => Math.round(v / dasar * 1000) / 10;
        const penuh = qpi > 0 && serah >= qpi;
        if (penuh && tunggu === 0) return null;
        return { t: Math.max(...L.map(r => new Date(r.created_at).getTime())), h: `<div onclick="GP.mods.perm.filterPI('${esc(String(r0.no_pi)).replace(/'/g, '')}')" style="cursor:pointer;border:1px solid ${penuh ? '#86efac' : '#e2e8f0'};background:${penuh ? '#f0fdf4' : '#fff'};border-radius:10px;padding:10px;margin-bottom:8px">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><div><b>${esc(r0.no_pi)}</b> <span style="color:#475569">${esc(r0.brand)} | ${esc(r0.jenis)}</span></div><div>${qpi ? 'Qty PI <b>' + fmt(qpi) + '</b>' : ''}${penuh ? ' <span style="color:#15803d;font-weight:700">✅ TERPENUHI</span>' : ''}</div></div>
            <div style="display:flex;height:12px;border-radius:6px;overflow:hidden;background:#e2e8f0;margin:6px 0"><div style="width:${p(serah)}%;background:#16a34a" title="Diserahkan"></div><div style="width:${p(tunggu)}%;background:#f59e0b" title="Menunggu/diproses"></div></div>
            <div style="font-size:12.5px;line-height:1.6">✅ Sudah diserahkan <b>${fmt(serah)}</b>${qpi ? ' (' + Math.round(serah / qpi * 100) + '%)' : ''} &nbsp;·&nbsp; ⏳ Menunggu <b>${fmt(tunggu)}</b>${qpi ? ' &nbsp;·&nbsp; ◻️ Sisa belum diminta <b>' + fmt(sisa) + '</b>' : ''}${belumCetak ? ' &nbsp;·&nbsp; <span style="color:#c2410c;font-weight:700">🖨️ ' + belumCetak + ' nota belum dicetak</span>' : ''}</div></div>` };
    }).filter(Boolean).sort((a, b) => b.t - a.t);
    const nCetak = allRequests.filter(r => lolosK(r, 'cetak')).length;
    const banner = nCetak ? `<div style="background:#fff7ed;border:1.5px solid #fb923c;border-radius:10px;padding:10px;margin-bottom:10px;font-size:13px">🖨️ <b>${nCetak} permintaan selesai belum ditandai dicetak.</b> Kalau sudah Anda cetak (mis. sebelum fitur ini ada), tandai sekaligus supaya masuk Arsip.<br><button type="button" class="btn-small" style="margin-top:6px" onclick="GP.mods.perm.tandaiSemuaCetak()">☑️ Tandai semua sudah dicetak &amp; arsipkan</button></div>` : '';
    if (!kartu.length) return banner;
    return banner + `<details style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:700;margin-bottom:6px">📊 Progres PI yang belum terpenuhi (${kartu.length}) <span style="font-weight:400;color:#64748b;font-size:12px">— ketuk untuk membuka</span></summary><div style="max-height:340px;overflow-y:auto">${kartu.map(x => x.h).join('')}</div></details>`;
}
NS.arsipkan = arsipkan; NS.filterPI = filterPI;

async function tandaiSemuaCetak() {
    const L = allRequests.filter(r => lolosK(r, 'cetak')); if (!L.length) return;
    if (!confirm(`Tandai ${L.length} permintaan selesai sebagai SUDAH DICETAK dan pindahkan ke Arsip?\n\nPakai ini hanya kalau notanya memang sudah Anda cetak. Bukti masih bisa dicetak ulang dari tab Arsip.`)) return;
    if (await tandaiGrup(L, '🗄️ arsip')) addLog('ARSIP MASAL PERMINTAAN', L.length + ' permintaan'); await loadDaftarPermintaan();
}
NS.tandaiSemuaCetak = tandaiSemuaCetak;

/* ===== Otomatis segar: permintaan baru / perubahan status muncul tanpa refresh ===== */
let autoT = null, autoBusy = false;
function autoMulai() {
    if (autoT) return;
    autoT = setInterval(async () => {
        if (!document.getElementById('daftarPermintaanList')) { clearInterval(autoT); autoT = null; return; }
        if (document.hidden || autoBusy) return;
        autoBusy = true;
        try {
            const lama = {}; allRequests.forEach(r => lama[r.id] = r.status);
            await loadDaftarPermintaan();
            const baru = allRequests.filter(r => !(r.id in lama) && r.status === 'PENDING');
            const ubah = allRequests.filter(r => (r.id in lama) && lama[r.id] !== r.status);
            if (isAdminUser && baru.length) { showToast('🔔 ' + baru.length + ' permintaan baru masuk' + (baru[0] ? ' (' + baru[0].no_pi + ')' : ''), 'success'); }
            else if (ubah.length) { showToast('🔄 ' + ubah.length + ' permintaan berubah status', 'success'); }
        } catch (e) { } finally { autoBusy = false; }
    }, 12000);
}

async function init(){
  currentUserEmail = GP.me.email; isAdminUser = !!GP.me.admin;
  await loadHalaman();
}
NS.esc = esc;
NS.fmt = fmt;
NS.fmtTanggal = fmtTanggal;
NS.fmtWaktu = fmtWaktu;
NS.namaPendek = namaPendek;
NS.ambilSemua = ambilSemua;
NS.isiPiSelect = isiPiSelect;
NS.loadPiList = loadPiList;
NS.onReqPiChange = onReqPiChange;
NS.renderItemRows = renderItemRows;
NS.isiKurang = isiKurang;
NS.simpanPermintaan = simpanPermintaan;
NS.hitungBatas = hitungBatas;
NS.loadDaftarPermintaan = loadDaftarPermintaan;
NS.hitungStatus = hitungStatus;
NS.setStatusFilter = setStatusFilter;
NS.renderChips = renderChips;
NS.stokHtml = stokHtml;
NS.qtyDisetujuiHtml = qtyDisetujuiHtml;
NS.aksiHtml = aksiHtml;
NS.aksiAsli = aksiAsli;
NS.layarHP = layarHP;
NS.renderCards = renderCards;
NS.renderDaftar = renderDaftar;
NS.ubahStatus = ubahStatus;
NS.setujuiPermintaan = setujuiPermintaan;
NS.tolakPermintaan = tolakPermintaan;
NS.batalkanPermintaan = batalkanPermintaan;
NS.bukaKembali = bukaKembali;
NS.hapusPermintaan = hapusPermintaan;
NS.bukaEdit = bukaEdit;
NS.tutupEdit = tutupEdit;
NS.simpanEdit = simpanEdit;
NS.loadHalaman = loadHalaman;
NS.prosesPermintaan = prosesPermintaan;
NS.grupBukti = grupBukti;
NS.selesaiAksi = selesaiAksi;
NS.terimaPermintaan = terimaPermintaan;
NS.fitNota = fitNota;
NS.cetakBukti = cetakBukti;
NS.hapusEditing = hapusEditing;
NS.manualBelumTerhubung = manualBelumTerhubung;
NS.manualNote = manualNote;
NS.kirimManual = kirimManual;
NS.editSelesai = editSelesai;
NS.catLeaderOf = catLeaderOf;
NS.catLeaderTxt = catLeaderTxt;
NS.catatLeader = catatLeader;
NS.tanda = tanda;
NS.muatTandaLog = muatTandaLog;
NS.lolosK = lolosK;
NS.cetakNote = cetakNote;
NS.tandaiGrup = tandaiGrup;
NS.arsipkan = arsipkan;
NS.filterPI = filterPI;
NS.ringkasanPI = ringkasanPI;
NS.tandaiSemuaCetak = tandaiSemuaCetak;
NS.autoMulai = autoMulai;
NS.mount = async function(host){
  host.innerHTML = "<div class=\"gm-perm\"><div id=\"gpMain\">" + "" + "</div>\n<div id=\"editModal\" class=\"modal\">\n    <div class=\"modal-content\">\n        <h3>\u270f\ufe0f Edit Permintaan</h3>\n        <div id=\"editInfo\" class=\"info-text\"></div>\n        <div id=\"editMsg\" style=\"margin-top:8px;\"></div>\n\n        <label id=\"editQtyLabel\" style=\"font-size:13px;display:block;margin-top:8px;\">Jumlah diminta</label>\n        <input type=\"number\" id=\"editQty\" min=\"1\">\n        <div id=\"editBatas\" class=\"info-text\"></div>\n\n        <label style=\"font-size:13px;display:block;margin-top:8px;\">Tanggal dibutuhkan</label>\n        <input type=\"date\" id=\"editTanggal\">\n\n        <label style=\"font-size:13px;display:block;margin-top:8px;\">Catatan</label>\n        <textarea id=\"editCatatan\" placeholder=\"Catatan (opsional)\"></textarea>\n\n        <div class=\"modal-footer\">\n            <button type=\"button\" id=\"btnHapusEdit\" class=\"btn-hapus-modal\" onclick=\"GP.mods.perm.hapusEditing()\">\ud83d\uddd1\ufe0f Hapus</button>\n            <button type=\"button\" class=\"btn-batal-modal\" onclick=\"GP.mods.perm.tutupEdit()\">Batal</button>\n            <button type=\"button\" onclick=\"GP.mods.perm.simpanEdit()\">\ud83d\udcbe Simpan Perubahan</button>\n        </div>\n    </div>\n</div>\n\n</div>";
  
  await init();
};
})();
