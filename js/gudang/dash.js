/* Modul Gudang: dash */
(function(){
const sb = window.sbG, GP = window.GP;
function showToast(m,t){ GP.toast(m,t); }
function addLog(a,d){ return GP.log(a,d); }
const NS = GP.mods.dash = {};

        // ============================================================
        // KODE ASLI (TIDAK DIUBAH)
        // ============================================================
        let allData = [];
        let stokPendukung = [];



        async function loadData() {
            const container = document.getElementById('gpMain');
            container.innerHTML = '<div style="text-align:center;padding:20px">Loading...</div>';
            
            /* ambil SEMUA baris (Supabase membatasi 1000 baris per permintaan) */
            const ambilHalaman = async (mk) => { let out = [], dari = 0; for (;;) { const { data, error } = await mk().range(dari, dari + 999); if (error || !data) break; out = out.concat(data); if (data.length < 1000) break; dari += 1000; } return out; };
            const headers = await ambilHalaman(() => sb.from('pi_header').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }));
            const details = await ambilHalaman(() => sb.from('pi_detail').select('*').order('pi_id', { ascending: false }).order('id', { ascending: true }));
            const masuk0 = await ambilHalaman(() => sb.from('barang_masuk').select('*').order('id', { ascending: true })); const masuk = (masuk0 || []).filter(x => !String(x.keterangan||'').startsWith('[📄'));
            const keluar = await ambilHalaman(() => sb.from('barang_keluar').select('*').order('id', { ascending: true }));
            
            const { data: stok } = await sb.from('stok_pendukung').select('*');
            stokPendukung = stok || [];
            
            allData = [];
            for (const detail of details) {
                const header = headers?.find(h => h.id === detail.pi_id);
                let totalMasuk = 0, totalKeluar = 0;
                if (masuk) masuk.forEach(m => { if (m.detail_id === detail.id) totalMasuk += m.qty; });
                if (keluar) keluar.forEach(k => { if (k.detail_id === detail.id && !/^Pindah ke stok pendukung/i.test(k.keterangan || '')) totalKeluar += k.qty; });
                
                let status = '', statusClass = '';
                if (totalKeluar >= detail.qty_pi) {
                    status = '✅ SELESAI';
                    statusClass = 'status-selesai';
                } else if (totalKeluar > 0) {
                    status = '🔄 PROSES (Kurang ' + (detail.qty_pi - totalKeluar) + ')';
                    statusClass = 'status-proses';
                } else {
                    status = '❌ BELUM';
                    statusClass = 'status-belum';
                }
                
                allData.push({
                    no_pi: header?.no_pi || '-',
                    brand: detail.brand,
                    jenis: detail.jenis,
                    paper: detail.paper || '-',
                    size: detail.size || '-',
                    qty_pi: detail.qty_pi,
                    masuk: totalMasuk,
                    keluar: totalKeluar,
                    stok: totalMasuk - totalKeluar,
                    status: status,
                    statusClass: statusClass,
                    archived: header?.is_archived || false,
                    detailId: detail.id,
                    piId: detail.pi_id
                });
            }
            
            renderDashboard();
        }
        
        function renderDashboard() {
            const stokMenipis = stokPendukung.filter(item => {
                const min = item.stok_minimum || 0;
                return min > 0 && item.stok <= min;
            });
            
            let warningHtml = '';
            if (stokMenipis.length > 0) {
                warningHtml = '<div class="warning-card"><strong>⚠️ PERINGATAN STOK MENIPIS</strong><div style="margin-top:8px">';
                for (const item of stokMenipis) {
                    const namaTampil = (item.brand && item.brand !== 'GENERAL')
                        ? (item.brand + ' - ' + (item.jenis || '-'))
                        : ('🟡 GENERAL - ' + (item.jenis || '-'));
                    warningHtml += '<div class="warning-item">📦 <b>' + namaTampil + '</b><br>' +
                        'Size: ' + (item.size || '-') + ' | Papers: ' + (item.papers || '-') + (item.lokasi ? ' | Box: ' + item.lokasi : '') + '<br>' +
                        'Stok: <b>' + item.stok + '</b> | Minimum: ' + (item.stok_minimum || 0) + '</div>';
                }
                warningHtml += '</div></div>';
            }
            
            let html = warningHtml;
            
            html += `
                <div class="card">
                    <div class="card-title">
                        <span>📋 STOK GUDANG & STATUS PI</span>
                        <button class="btn-export" onclick="GP.mods.dash.exportExcel()">📎 Export Excel</button> <button class="btn-export" style="background:#1d4ed8" onclick="GP.mods.dash.exportLaporan()">📊 Laporan Supply (per tanggal)</button>
                    </div>
                    <div class="filter-bar">
                        <input type="text" id="searchInput" placeholder="🔍 Cari No PI, Brand, Jenis..." onkeyup="GP.mods.dash.filterData()">
                        <select id="filterStatus" onchange="GP.mods.dash.filterData()">
                            <option value="all">Semua Status</option>
                            <option value="selesai">✅ Selesai</option>
                            <option value="proses">🔄 Proses</option>
                            <option value="belum">❌ Belum</option>
                        </select>
                        <label style="display:flex;align-items:center;gap:6px;font-size:13px;color:#64748b;white-space:nowrap;background:#f8fafc;padding:8px 14px;border-radius:10px;border:1px solid #e2e8f0;cursor:pointer;">
                            <input type="checkbox" id="showArchived" onchange="GP.mods.dash.filterData()" style="width:auto;margin:0;cursor:pointer;">
                            📦 Tampilkan PI Arsip
                        </label>
                        <button onclick="GP.mods.dash.resetFilter()">Reset</button>
                    </div>
                    <div id="archiveInfo" style="font-size:12px;color:#94a3b8;margin-bottom:10px;"></div>
                    <div class="table-wrapper">
                        <table style="width:100%">
                            <thead>
                                <tr>
                                    <th>No PI</th><th>Brand</th><th>Jenis</th><th>Paper</th><th>Size</th>
                                    <th>Qty PI</th><th>Masuk</th><th>Keluar</th><th>Stok</th><th>Status</th><th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody id="tableBody"></tbody>
                        </table>
                    </div>
                </div>
            `;
            
            document.getElementById('gpMain').innerHTML = html;
            
            document.getElementById('searchInput').onkeyup = filterData;
            document.getElementById('filterStatus').onchange = filterData;
            
            filterData();
        }
        
        function filterData() {
            const search = document.getElementById('searchInput').value.toLowerCase();
            const statusFilter = document.getElementById('filterStatus').value;
            const showArchived = document.getElementById('showArchived').checked;
            
            let filtered = [...allData];
            
            const totalArsip = allData.filter(item => item.archived).length;
            
            if (!showArchived) {
                filtered = filtered.filter(item => !item.archived);
            }
            
            if (search) {
                filtered = filtered.filter(item => 
                    item.no_pi.toLowerCase().includes(search) ||
                    item.brand.toLowerCase().includes(search) ||
                    item.jenis.toLowerCase().includes(search)
                );
            }
            
            if (statusFilter !== 'all') {
                if (statusFilter === 'selesai') filtered = filtered.filter(item => item.keluar >= item.qty_pi);
                if (statusFilter === 'proses') filtered = filtered.filter(item => item.keluar > 0 && item.keluar < item.qty_pi);
                if (statusFilter === 'belum') filtered = filtered.filter(item => item.keluar === 0);
            }
            
            let rows = '';
            for (const item of filtered) {
                const arsipBadge = item.archived ? ' <span style="font-size:10px;background:#e2e8f0;color:#64748b;padding:2px 8px;border-radius:10px;margin-left:4px;">📦 ARSIP</span>' : '';
                const rowStyle = item.archived ? ' style="opacity:0.65;"' : '';
                const bisaTarik = item.keluar >= item.qty_pi && item.stok > 0;
                const aksiCell = bisaTarik
                    ? '<button onclick="GP.mods.dash.tarikDashboard(' + item.detailId + ')" style="background:#8b5cf6;padding:6px 10px;font-size:11px;width:auto;white-space:nowrap;">📦 Tarik</button>'
                    : '<span style="color:#cbd5e1;">-</span>';
                rows += '<tr' + rowStyle + '>' +
                    '<td><b>' + item.no_pi + '</b>' + arsipBadge + '</td>' +
                    '<td>' + item.brand + '</td>' +
                    '<td>' + item.jenis + '</td>' +
                    '<td>' + item.paper + '</td>' +
                    '<td>' + item.size + '</td>' +
                    '<td>' + item.qty_pi + '</td>' +
                    '<td>' + item.masuk + '</td>' +
                    '<td>' + item.keluar + '</td>' +
                    '<td><b>' + item.stok + '</b></td>' +
                    '<td><span class="' + item.statusClass + '">' + item.status + '</span></td>' +
                    '<td style="text-align:center;">' + aksiCell + '</td>' +
                    '</tr>';
            }
            
            if (filtered.length === 0) {
                rows = '<tr><td colspan="11">Tidak ada data yang cocok</td></tr>';
            }
            
            document.getElementById('tableBody').innerHTML = rows;
            
            const archiveInfoEl = document.getElementById('archiveInfo');
            if (archiveInfoEl) {
                if (totalArsip > 0) {
                    archiveInfoEl.textContent = showArchived
                        ? `📦 Menampilkan termasuk ${totalArsip} PI yang diarsipkan`
                        : `📦 ${totalArsip} PI sudah diarsipkan dan disembunyikan dari tampilan ini (centang "Tampilkan PI Arsip" untuk melihat)`;
                } else {
                    archiveInfoEl.textContent = '';
                }
            }
        }
        
        function resetFilter() {
            document.getElementById('searchInput').value = '';
            document.getElementById('filterStatus').value = 'all';
            document.getElementById('showArchived').checked = false;
            filterData();
        }
        

        /* ===== Laporan SUPPLY MATERIAL: per item, kolom tanggal request (keluar) & tanggal masuk, balance = stok ===== */
        /* Pembangun lembar "SUPPLY MATERIAL" (dipakai di aplikasi & diuji terpisah) */
        function laporanBuild(ExcelJS, items, judul) {
          const wb = new ExcelJS.Workbook(); wb.creator = 'Gudang Pro';
          const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
          const lbl = iso => { const p = String(iso).slice(0, 10).split('-'); return p[2] + '-' + BLN[Number(p[1]) - 1]; };
          const NDATE = 10, C_DATE0 = 7, C_BAL = C_DATE0 + NDATE, C_ST = C_BAL + 1;   // F..O tanggal, P balance, Q status
          const thin = { style: 'thin', color: { argb: 'FFD0D7E2' } }, tebal = { style: 'medium', color: { argb: 'FF9FB3CF' } };
          const box = { top: thin, left: thin, bottom: thin, right: thin };
          const BIRU = 'FF1F3A5F', BAND = 'FFE8EEF7', TEKS_BIRU = 'FF1F3A5F', ZEBRA = ['FFFFFFFF', 'FFF6F8FB'];
          const ST = { SELESAI: ['FFD1FAE5', 'FF065F46'], PROSES: ['FFFEF3C7', 'FF92400E'], BELUM: ['FFFEE2E2', 'FF991B1B'] };
          const buat = (nama, judulTgl, kunciTgl) => {
            /* satu blok item = 2 baris (tanggal + jumlah). Kolom teks (No, PI, Brand, Spesifikasi, Status) diisi di KEDUA baris
               (baris atas disamarkan dengan warna sama), supaya FILTER menampilkan/menyembunyikan kedua baris sekaligus. */
            const ws = wb.addWorksheet(nama, { views: [{ state: 'frozen', xSplit: 4, ySplit: 3 }] });
            const w = [5, 18, 18, 26, 12, 12]; for (let i = 0; i < NDATE; i++) w.push(11); w.push(13, 20);
            ws.columns = w.map(x => ({ width: x }));
            ws.mergeCells(1, 1, 1, C_ST); const t = ws.getCell(1, 1); t.value = judul; t.font = { bold: true, size: 20, color: { argb: 'FF1F3A5F' } }; t.alignment = { horizontal: 'center', vertical: 'middle' }; ws.getRow(1).height = 30;
            const h = ['NO', 'NO.PI', 'BRAND', 'SPESIFICATION MATERIAL', 'QTY PI', 'QTY IN'];
            for (let i = 1; i <= NDATE; i++) h.push(judulTgl + (i > 1 ? i : '') + (i === 1 ? ' DATE' : ''));
            h.push('BALANCE', 'STATUS');
            const hr = ws.getRow(3); h.forEach((x, i) => { const c = hr.getCell(i + 1); c.value = x; c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BIRU } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = box; });
            hr.height = 42;
            const isi = rgb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: rgb } });
            let r = 4;
            const band = (tgls) => {
              const row = ws.getRow(r);
              for (let c = C_DATE0; c < C_BAL; c++) { const x = row.getCell(c); x.fill = isi(BAND); x.border = box; }
              (tgls || []).forEach((iso, i) => { const x = row.getCell(C_DATE0 + i); x.value = lbl(iso); x.font = { bold: true, color: { argb: TEKS_BIRU }, size: 9 }; x.alignment = { horizontal: 'center', vertical: 'middle' }; });
              row.height = 16; r++;
            };
            items.forEach((it, idx) => {
              const z = ZEBRA[idx % 2];
              const tg = (it[kunciTgl] || []).slice().sort((a, b) => a[0].localeCompare(b[0]));
              const chunks = []; for (let i = 0; i < tg.length; i += NDATE) chunks.push(tg.slice(i, i + NDATE)); if (!chunks.length) chunks.push([]);
              const r0 = r;
              band(chunks[0].map(x => x[0]));
              const qtyRow = (k) => {
                const row = ws.getRow(r);
                for (let i = 0; i < NDATE; i++) { const q = chunks[k][i]; const x = row.getCell(C_DATE0 + i); x.value = q ? q[1] : null; x.border = box; x.fill = isi(z); x.alignment = { horizontal: 'center', vertical: 'middle' }; x.font = { size: 10 }; if (q) x.numFmt = '#,##0'; }
                row.height = 18; r++;
              };
              qtyRow(0);
              for (let k = 1; k < chunks.length; k++) { band(chunks[k].map(x => x[0])); qtyRow(k); }
              const r1 = r - 1;
              const w2 = ST[it.status], stTxt = it.statusTxt || it.status || '';
              const kunci = [[1, idx + 1, 'c'], [2, it.kode, 'c'], [3, it.brand || '', 'c'], [4, it.spec, 'c'], [C_ST, stTxt, 'c']];
              for (let rr = r0; rr <= r1; rr++) {
                const akhir = rr === r1;
                kunci.forEach(([c, v]) => {
                  const x = ws.getCell(rr, c); x.value = v;
                  const warna = c === C_ST && w2 ? w2[0] : z;
                  x.fill = isi(warna);
                  x.alignment = { horizontal: 'center', vertical: 'middle', shrinkToFit: true };   // tanpa wrap: baris tidak membesar walau kolom sempit setelah di-paste
                  const tampak = c === C_ST && w2 ? w2[1] : (c === 3 ? 'FF6B7280' : 'FF000000');
                  x.font = { bold: c !== 4, size: c === C_ST ? 9 : 10, color: { argb: akhir ? tampak : warna } };   // baris atas: tulisan disamarkan
                });
                if (akhir) {
                  const num = (c, v, neg) => { const x = ws.getCell(rr, c); x.value = v; x.numFmt = '#,##0'; x.fill = isi(z); x.alignment = { horizontal: 'center', vertical: 'middle' }; x.font = { bold: true, size: 10, color: (neg && v < 0) ? { argb: 'FFB91C1C' } : undefined }; };
                  num(5, it.qtyPi); num(6, it.qtyIn || null); num(C_BAL, it.balance, true);
                } else { [5, 6, C_BAL].forEach(c => { ws.getCell(rr, c).fill = isi(z); }); }
                for (let c = 1; c <= C_ST; c++) {
                  const x = ws.getCell(rr, c); const kolomKiri = c <= 6 || c >= C_BAL;
                  x.border = { left: thin, right: thin, top: rr === r0 ? tebal : (kolomKiri ? undefined : thin), bottom: rr === r1 ? tebal : (kolomKiri ? undefined : thin) };
                }
              }
            });
            ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: C_ST } };
            ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
          };
          const rinci = () => {   // lembar datar: 1 baris = 1 transaksi, mudah difilter / dijadikan pivot
            const ws = wb.addWorksheet('Data Rinci (Filter)', { views: [{ state: 'frozen', ySplit: 1 }] });
            ws.columns = [{ header: 'NO.PI', width: 18 }, { header: 'BRAND', width: 20 }, { header: 'SPESIFIKASI MATERIAL', width: 28 }, { header: 'JENIS', width: 12 }, { header: 'TANGGAL', width: 13 }, { header: 'QTY', width: 13 }, { header: 'QTY PI', width: 13 }, { header: 'QTY IN (TOTAL)', width: 14 }, { header: 'BALANCE', width: 13 }, { header: 'STATUS', width: 22 }];
            const hr = ws.getRow(1); hr.height = 28;
            hr.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BIRU } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = box; });
            let n = 0;
            items.forEach(it => {
              const baris = [];
              (it.keluarByDate || []).forEach(([t, q]) => baris.push(['KELUAR', t, q]));
              (it.masukByDate || []).forEach(([t, q]) => baris.push(['MASUK', t, q]));
              if (!baris.length) baris.push(['', null, null]);
              baris.sort((a, b) => String(a[1] || '').localeCompare(String(b[1] || '')) || a[0].localeCompare(b[0]));
              baris.forEach(([j, t, q]) => {
                const row = ws.addRow([it.kode, it.brand, it.spec, j, t ? new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1, +t.slice(8, 10))) : null, q, it.qtyPi, it.qtyIn || 0, it.balance, it.statusTxt || it.status || '']);
                row.eachCell({ includeEmpty: true }, (c, i) => { c.border = box; c.font = { size: 10 }; c.alignment = { vertical: 'middle', horizontal: i <= 3 ? 'left' : 'center' }; if (n % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA[1] } }; });
                row.getCell(5).numFmt = 'dd-mmm-yyyy'; [6, 7, 8, 9].forEach(i => row.getCell(i).numFmt = '#,##0');
                const w = ST[it.status]; if (w) { const c = row.getCell(10); c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: w[0] } }; c.font = { bold: true, size: 9, color: { argb: w[1] } }; }
                const jc = row.getCell(4); if (j === 'KELUAR') jc.font = { size: 10, bold: true, color: { argb: 'FFB45309' } }; if (j === 'MASUK') jc.font = { size: 10, bold: true, color: { argb: 'FF047857' } };
                n++;
              });
            });
            ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 10 } };
          };
          buat('Request (Keluar)', 'MATERIAL REQUEST', 'keluarByDate');
          buat('Barang Masuk', 'MATERIAL IN', 'masukByDate');
          rinci();
          return wb;
        }
        function muatExcelJS() {
            return new Promise((ok, gagal) => {
                if (window.ExcelJS) return ok(window.ExcelJS);
                const sc = document.createElement('script'); sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
                sc.onload = () => ok(window.ExcelJS); sc.onerror = () => gagal(new Error('Gagal memuat pustaka Excel (cek koneksi internet)'));
                document.head.appendChild(sc);
            });
        }
        async function exportLaporan() {
            const search = document.getElementById('searchInput').value.toLowerCase();
            const statusFilter = document.getElementById('filterStatus').value;
            const showArchived = document.getElementById('showArchived').checked;
            let f = [...allData];
            if (!showArchived) f = f.filter(i => !i.archived);
            if (search) f = f.filter(i => i.no_pi.toLowerCase().includes(search) || i.brand.toLowerCase().includes(search) || i.jenis.toLowerCase().includes(search));
            if (statusFilter === 'selesai') f = f.filter(i => i.keluar >= i.qty_pi);
            if (statusFilter === 'proses') f = f.filter(i => i.keluar > 0 && i.keluar < i.qty_pi);
            if (statusFilter === 'belum') f = f.filter(i => i.keluar === 0);
            if (!f.length) { alert('Tidak ada data'); return; }
            if (!confirm('Buat laporan SUPPLY MATERIAL (Excel) untuk ' + f.length + ' item yang sedang tampil di daftar?\n\nTips: pakai kotak cari / filter status / centang arsip dulu bila hanya ingin sebagian PI.')) return;
            GP.toast('⏳ Menyiapkan laporan...', 'success');
            try {
                const ExcelJS = await muatExcelJS();
                const ambil = async (mk) => { let out = [], dari = 0; for (;;) { const { data, error } = await mk().range(dari, dari + 999); if (error || !data) break; out = out.concat(data); if (data.length < 1000) break; dari += 1000; } return out; };
                const ids = new Set(f.map(i => i.detailId));
                const [kel, mas] = await Promise.all([ambil(() => sb.from('barang_keluar').select('detail_id,tanggal,qty,keterangan').order('id')), ambil(() => sb.from('barang_masuk').select('detail_id,tanggal,qty,keterangan').order('id'))]);
                /* tanggal request = tanggal DIBUTUHKAN (jika lebih awal dari tanggal input), sama seperti di Histori Barang Keluar */
                const pmIds = [...new Set(kel.filter(r => ids.has(r.detail_id)).map(r => (/^Permintaan produksi #(\d+)/.exec(String(r.keterangan || '')) || [])[1]).filter(Boolean).map(Number))];
                const butuh = {};
                for (let i = 0; i < pmIds.length; i += 150) { const pm = await sb.from('permintaan_produksi').select('id,tanggal_dibutuhkan').in('id', pmIds.slice(i, i + 150)); (pm.data || []).forEach(p => { if (p.tanggal_dibutuhkan) butuh[p.id] = String(p.tanggal_dibutuhkan).slice(0, 10); }); }
                const tglK = r => { const m = /^Permintaan produksi #(\d+)/.exec(String(r.keterangan || '')); const b = m && butuh[Number(m[1])]; return (b && b < String(r.tanggal)) ? b : String(r.tanggal).slice(0, 10); };
                const kMap = {}, mMap = {};
                kel.forEach(r => { if (!ids.has(r.detail_id) || /^Pindah ke stok pendukung/i.test(r.keterangan || '')) return; const t = tglK(r); const o = kMap[r.detail_id] = kMap[r.detail_id] || {}; o[t] = (o[t] || 0) + Number(r.qty || 0); });
                mas.forEach(r => { if (!ids.has(r.detail_id) || String(r.keterangan || '').startsWith('[📄')) return; const t = String(r.tanggal).slice(0, 10); const o = mMap[r.detail_id] = mMap[r.detail_id] || {}; o[t] = (o[t] || 0) + Number(r.qty || 0); });
                const urut = f.slice().sort((a, b) => (a.piId - b.piId) || (a.detailId - b.detailId));
                const items = urut.map(i => ({
                    kode: String(i.no_pi || '').trim().split(/[\s(]/)[0], brand: String(i.brand || '').toUpperCase(),
                    spec: String(i.jenis || '') + (i.size && i.size !== '-' && !String(i.jenis || '').toUpperCase().includes(String(i.size).toUpperCase()) ? ' ' + i.size : ''),
                    qtyPi: Number(i.qty_pi || 0), qtyIn: Number(i.masuk || 0), balance: Number(i.stok || 0),
                    status: i.keluar >= i.qty_pi ? 'SELESAI' : (i.keluar > 0 ? 'PROSES' : 'BELUM'),
                    statusTxt: i.keluar >= i.qty_pi ? 'SELESAI' : (i.keluar > 0 ? 'PROSES · kurang ' + (i.qty_pi - i.keluar).toLocaleString('id-ID') : 'BELUM'),
                    keluarByDate: Object.entries(kMap[i.detailId] || {}), masukByDate: Object.entries(mMap[i.detailId] || {})
                }));
                const wb = laporanBuild(ExcelJS, items, 'SUPPLY MATERIAL ' + new Date().getFullYear());
                const buf = await wb.xlsx.writeBuffer();
                const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
                a.download = 'Laporan_Supply_Material_' + new Date().toISOString().slice(0, 10) + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
                GP.toast('✅ Laporan dibuat', 'success');
            } catch (e) { alert('❌ Gagal membuat laporan: ' + (e.message || e)); }
        }

        function exportExcel() {
            const search = document.getElementById('searchInput').value.toLowerCase();
            const statusFilter = document.getElementById('filterStatus').value;
            const showArchived = document.getElementById('showArchived').checked;
            
            let filtered = [...allData];
            if (!showArchived) {
                filtered = filtered.filter(item => !item.archived);
            }
            if (search) {
                filtered = filtered.filter(item => 
                    item.no_pi.toLowerCase().includes(search) ||
                    item.brand.toLowerCase().includes(search) ||
                    item.jenis.toLowerCase().includes(search)
                );
            }
            if (statusFilter !== 'all') {
                if (statusFilter === 'selesai') filtered = filtered.filter(item => item.keluar >= item.qty_pi);
                if (statusFilter === 'proses') filtered = filtered.filter(item => item.keluar > 0 && item.keluar < item.qty_pi);
                if (statusFilter === 'belum') filtered = filtered.filter(item => item.keluar === 0);
            }
            
            if (filtered.length === 0) { alert('Tidak ada data'); return; }
            const wsData = [['No PI', 'Brand', 'Jenis', 'Paper', 'Size', 'Qty PI', 'Masuk', 'Keluar', 'Stok', 'Status']];
            for (const item of filtered) {
                wsData.push([item.no_pi, item.brand, item.jenis, item.paper, item.size, item.qty_pi, item.masuk, item.keluar, item.stok, item.status]);
            }
            const ws = XLSX.utils.aoa_to_sheet(wsData);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Stok Gudang');
            XLSX.writeFile(wb, 'Stok_Gudang_' + new Date().toISOString().slice(0,10) + '.xlsx');
            alert('✅ Export berhasil!');
        }
        
        // ============================================================
        // TARIK KELEBIHAN BARANG MASUK KE STOK PENDUKUNG
        // ============================================================
        function normEq(a, b) {
            const n = v => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toUpperCase(); return n(a) === n(b);
        }
        
        async function doTarikKeStokPendukung(detailId, jumlahTarik, kategoriBrand, onSuccess) {
            const { data: detailItem } = await sb.from('pi_detail').select('*, pi_header(no_pi)').eq('id', detailId).single();
            if (!detailItem) { alert('❌ Item tidak ditemukan!'); return; }
            
            const { data: masukData0 } = await sb.from('barang_masuk').select('qty,keterangan').eq('detail_id', detailId); const masukData = (masukData0 || []).filter(x => !String(x.keterangan||'').startsWith('[📄'));
            const { data: keluarData } = await sb.from('barang_keluar').select('qty').eq('detail_id', detailId);
            let totalMasuk = 0, totalKeluar = 0;
            if (masukData) masukData.forEach(m => totalMasuk += m.qty);
            if (keluarData) keluarData.forEach(k => totalKeluar += k.qty);
            const sisa = totalMasuk - totalKeluar;
            
            if (totalKeluar < detailItem.qty_pi) {
                alert('❌ PI ini belum SELESAI (barang keluar belum mencapai Qty PI), tidak bisa ditarik ke Stok Pendukung!');
                return;
            }
            if (!jumlahTarik || jumlahTarik <= 0 || jumlahTarik > sisa) {
                alert(`❌ Jumlah tidak valid! Sisa saat ini: ${sisa}`);
                return;
            }
            
            const targetBrand = kategoriBrand === 'general' ? 'GENERAL' : (detailItem.brand || 'GENERAL');
            const noPi = detailItem.pi_header?.no_pi || '-';
            
            const confirmMsg = `Tarik ${jumlahTarik} dari PI "${noPi}" (${detailItem.brand} - ${detailItem.jenis}) ke Stok Pendukung sebagai "${targetBrand}"?\n\nBarang ini akan tercatat KELUAR dari PI, dan MASUK ke Stok Pendukung.`;
            if (!confirm(confirmMsg)) return;
            
            const { data: { user } } = await sb.auth.getUser();
            const today = new Date().toISOString().split('T')[0];
            
            try {
                const { data: candidates } = await sb.from('stok_pendukung')
                    .select('*')
                    .ilike('brand', String(targetBrand).replace(/[\\%_]/g, '\\$&'))
                    .ilike('jenis', String(detailItem.jenis || '').replace(/[\\%_]/g, '\\$&'));
                const existingStok = (candidates || []).find(c => normEq(c.size, detailItem.size) && normEq(c.papers, detailItem.paper));
                
                let stokPendukungId;
                if (existingStok) {
                    const newStok = existingStok.stok + jumlahTarik;
                    const { error: updateErr } = await sb.from('stok_pendukung').update({ stok: newStok }).eq('id', existingStok.id);
                    if (updateErr) throw new Error('Gagal update stok pendukung: ' + updateErr.message);
                    stokPendukungId = existingStok.id;
                } else {
                    const { data: newRow, error: insertErr } = await sb.from('stok_pendukung').insert([{
                        brand: targetBrand,
                        jenis: detailItem.jenis,
                        size: detailItem.size || null,
                        papers: detailItem.paper || null,
                        stok: jumlahTarik,
                        stok_minimum: 0
                    }]).select();
                    if (insertErr) throw new Error('Gagal membuat stok pendukung baru: ' + insertErr.message);
                    stokPendukungId = newRow[0].id;
                }
                
                await sb.from('histori_stok_pendukung').insert([{
                    stok_pendukung_id: stokPendukungId,
                    jenis: 'MASUK',
                    qty: jumlahTarik,
                    keterangan: `Sisa dari PI ${noPi} - ${detailItem.brand} ${detailItem.jenis} (sudah SELESAI)`,
                    created_by: user.email
                }]);
                
                const { error: keluarErr } = await sb.from('barang_keluar').insert([{
                    detail_id: detailId,
                    tanggal: today,
                    qty: jumlahTarik,
                    keterangan: `Ditarik ke Stok Pendukung (${targetBrand})`,
                    created_by: user.email
                }]);
                if (keluarErr) throw new Error('Gagal mencatat barang keluar: ' + keluarErr.message);
                
                if (typeof addLog === 'function') {
                    await addLog('TARIK KE STOK PENDUKUNG', `${user.email} menarik ${jumlahTarik} dari PI ${noPi} - ${detailItem.brand} ${detailItem.jenis} ke Stok Pendukung (${targetBrand})`);
                }
                
                alert(`✅ Berhasil menarik ${jumlahTarik} ke Stok Pendukung sebagai "${targetBrand}"!`);
                
                if (onSuccess) await onSuccess();
                
            } catch (error) {
                alert('❌ Gagal: ' + error.message);
            }
        }
        
        async function tarikDashboard(detailId) {
            const item = allData.find(d => d.detailId === detailId);
            if (!item) { alert('❌ Data tidak ditemukan!'); return; }
            
            const jumlahStr = prompt(`Tarik berapa banyak dari sisa PI "${item.no_pi}" (${item.brand} - ${item.jenis})?\n\nSisa saat ini: ${item.stok}`, item.stok);
            if (jumlahStr === null) return;
            const jumlah = parseInt(jumlahStr);
            if (!jumlah || jumlah <= 0 || jumlah > item.stok) {
                alert(`❌ Jumlah tidak valid! Harus antara 1 - ${item.stok}`);
                return;
            }
            
            const pakaiGeneral = confirm(`Simpan sebagai stok GENERAL (bisa dipakai brand apapun)?\n\nOK = GENERAL\nBatal = Simpan sebagai brand khusus "${item.brand}"`);
            const kategori = pakaiGeneral ? 'general' : 'brand';
            
            await doTarikKeStokPendukung(detailId, jumlah, kategori, async () => {
                await loadData();
            });
        }
        


        // ============================================================
        // FUNGSI SIDEBAR MODERN (BARU)
        // ============================================================






        // ============================================================
        // SETUP EVENT LISTENERS (MENGGABUNGKAN LAMA & BARU)
        // ============================================================


        



        // ============================================================
        // INIT
        // ============================================================

        // Expose functions ke global

async function init(){ await loadData(); }
NS.loadData = loadData;
NS.renderDashboard = renderDashboard;
NS.filterData = filterData;
NS.resetFilter = resetFilter;
NS.exportExcel = exportExcel;
NS.exportLaporan = exportLaporan;
NS.normEq = normEq;
NS.doTarikKeStokPendukung = doTarikKeStokPendukung;
NS.tarikDashboard = tarikDashboard;
NS.mount = async function(host){
  host.innerHTML = "<div class=\"gm-dash\"><div id=\"gpMain\">" + "" + "</div></div>";
  
  await init();
};
})();
