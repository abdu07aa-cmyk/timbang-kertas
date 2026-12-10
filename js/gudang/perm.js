<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, user-scalable=yes">
    <title>The Rolling Paper - Supply Material</title>
    <meta name="theme-color" content="#1e3a8a">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="Timbang Kertas">
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <link rel="icon" type="image/png" sizes="32x32" href="assets/gambar-1.png">
    <link rel="apple-touch-icon" href="assets/gambar-2.png">
    <link rel="manifest" href="manifest.json">
    <link rel="stylesheet" href="css/app.css?v=9.37">
<link rel="stylesheet" href="css/layout.css?v=9.37">
<link rel="stylesheet" href="css/gudang/bersama.css?v=9.37">
<link rel="stylesheet" href="css/gudang/qc.css?v=9.37">
<link rel="stylesheet" href="css/gudang/diecut.css?v=9.37">
<link rel="stylesheet" href="css/gudang/dash.css?v=9.37">
<link rel="stylesheet" href="css/gudang/perm.css?v=9.37">
<link rel="stylesheet" href="css/gudang/pi.css?v=9.37">
<link rel="stylesheet" href="css/gudang/masuk.css?v=9.37">
<link rel="stylesheet" href="css/gudang/hasil.css?v=9.37">
<link rel="stylesheet" href="css/gudang/ret.css?v=9.37">
<link rel="stylesheet" href="css/gudang/usr.css?v=9.37">
</head>
<body>
<div id="loginOverlay">
    <div id="loginBox">
        <img src="assets/gambar-3.png" alt="Logo" width="88" height="88" style="display:block;margin:0 auto 10px;border-radius:20px;box-shadow:0 4px 12px rgba(30,58,138,.35);">
        <h1>THE ROLLING PAPER</h1>
        <p style="text-align:center;font-size:.8rem;color:#475569;margin:6px 0 10px;">Silakan masuk sesuai peran Anda</p>
        <div id="loginEmailBox">
            <label>📧 Email</label>
            <input type="email" id="loginEmail" autocomplete="username" placeholder="email@perusahaan.com">
            <label>🔑 Password</label>
            <input type="password" id="loginPass" autocomplete="current-password" placeholder="Password">
            <button id="loginEmailBtn">Masuk</button>
            <a class="loginlink" id="toPinLogin">Masuk dengan PIN (hanya menu Timbangan Kertas)</a>
        </div>
        <div id="loginPinBox" style="display:none">
        <label>👤 Pengguna</label>
        <select id="loginUser"></select>
        <label>🔑 PIN</label>
        <input type="password" id="loginPin" inputmode="numeric" autocomplete="off" placeholder="Masukkan PIN">
        <button id="loginBtn">Masuk</button>
        
            <a class="loginlink" id="toEmailLogin">← Kembali masuk dengan email</a>
        </div>
        <div id="loginMsg" class="status"></div>
    </div>
</div>

<div id="toastBox"></div>

<aside id="sidebar">
    <div class="sbHead"><b>THE ROLLING PAPER</b><small>Supply Material &amp; Timbangan</small></div>
    <input id="sbSearch" placeholder="🔍 Cari menu...">
    <div id="sbMenu"></div>
</aside>
<div id="sbOverlay"></div>
<div class="container" id="mainContainer">
    <div class="userbar" id="userBar">
        <span><button class="mini" id="menuBtn" style="margin-right:6px;">☰</button><span class="who" id="userInfo"></span><span class="rolebadge" id="roleBadge"></span></span>
        <span style="display:flex;gap:6px;">
            <button class="mini" id="bellBtn" style="background:#f59e0b;position:relative;">🔔<span class="badge-n" id="bellBadge" style="display:none">0</span></button>
            <button class="mini" id="pinBtn" style="background:#64748b;">🔑 PIN</button>
            <button class="mini" id="logoutBtn" style="background:#ef4444;">🚪 Keluar</button>
        </span>
    </div>
    <div class="tab-bar" id="tabBar" style="display:none"></div>
    <div id="gpHost"></div>

    <!-- ===== PAGE 1: TIMBANG (Admin) ===== -->
    <div id="page1" class="page">
        <div class="card">
            <h1>⚖️ TIMBANG BOX</h1>
            <div class="note">Pilih permintaan yang sudah disiapkan Leader. Setelah tiap box disimpan, progres menuju target permintaan tampil di bawah. Bundles dibulatkan KE ATAS.</div>

            <label>📋 Permintaan yang siap ditimbang</label>
            <select id="permintaanTerkait"><option value="">— pilih permintaan —</option></select>
            <div id="pmEmpty" class="hint"></div>
            <div id="specRingkas" class="hint ok" style="display:none;font-size:.82rem;margin-top:10px;line-height:1.5;"></div>
            <div id="pmInfo" class="hint"></div>

            <div id="quickBox" style="display:none">
                <div class="hint warn" style="line-height:1.5;margin-top:10px;">⚡ Mode cepat: tanpa PI/permintaan, tidak memengaruhi stok & nota. Hasil tetap masuk Riwayat.</div>
                <label>📄 No. PI (opsional)</label><select id="qPi"></select>
                <label>🏷️ Brand (opsional)</label><input type="text" id="qBrand" list="brandList" autocomplete="off" placeholder="Kosongkan jika tidak ada">
                <label>🧻 Jenis Kertas</label><select id="qJenis"></select>
                <label>💧 Watermark</label><select id="qWm"></select>
                <label>📏 Size Kertas</label><select id="qSize"></select>
                <div class="row-2">
                    <div><label>📄 GSM</label><select id="qGsm"></select></div>
                    <div><label>📑 Leaves/Bundle</label><select id="qLeaves"></select></div>
                </div>
            </div>

            <div id="boxForm" style="display:none">
                <label>📅 Tanggal</label>
                <input type="date" id="tanggal">
                <div class="row-2">
                    <div><label>📦 Jenis Box</label><select id="box">
                        <option value="White">White (0.90 kg)</option>
                        <option value="White New">White New (0.80 kg)</option>
                        <option value="Grey">Grey (1.25 kg)</option>
                        <option value="Green Jumbo">Green Jumbo (3.80 kg)</option>
                    </select></div>
                    <div><label>📚 Jumlah Layer</label><input type="number" id="layer" step="1" value="0"></div>
                </div>
                <label>⚖️ Berat TIMBANG 1 BOX (kg)</label>
                <input type="number" id="berat" step="0.01" placeholder="Contoh: 7.50" inputmode="decimal">
                <button id="hitungBtn">✅ HITUNG & SIMPAN BOX</button>
                <button id="kalibBtn" type="button" style="background:#0ea5e9">🎯 Kalibrasi berat bundle (cocokkan dengan hitung manual)</button>
                <button id="goNotaBtn" style="display:none;background:#166534">🧾 Selesai menimbang → Buat nota</button>
            </div>
            <div id="statusMsg" class="status"></div>
        </div>

        <div class="card" id="progCard" style="display:none">
            <h2>📈 PROGRES PERMINTAAN</h2>
            <div class="prog" id="progBox"></div>
            <div id="progBanner"></div>
            <div style="overflow-x:auto;margin-top:10px;"><table><thead><tr><th>Box</th><th>Jenis box</th><th>Layer</th><th>Timbang (kg)</th><th>Bundles</th></tr></thead><tbody id="progRows"></tbody></table></div>
        </div>

        <div class="card" id="hasilCard" style="display:none">
            <h2>📊 HASIL PERHITUNGAN</h2>
            <div style="padding:12px; background:#f1f5f9; border-radius:12px">
                <div><strong>⚖️ Berat Bersih Kertas:</strong> <span id="beratBersih" class="berat-bersih">0</span> kg</div>
                <div style="margin-top:10px"><strong>📦 JUMLAH BUNDLES:</strong> <span id="jumlahBundles" style="font-size:1.8rem; color:#1e3a8a; font-weight:bold">0</span> bundle</div>
            </div>
        </div>
    </div>

    <!-- ===== PAGE 2: RIWAYAT (Admin) ===== -->
    <div id="page2" class="page">
        <div class="card">
            <h2>📜 RIWAYAT (CLOUD SUPABASE)</h2>
            <div class="search-row">
                <input type="text" id="searchInput" placeholder="Cari No. PI atau Brand...">
                <button id="cariBtn">🔍 Cari</button>
            </div>
            <div class="search-row" style="margin-top:4px;">
                <button id="exportExcelBtn" class="btn-export" style="background:#10b981; flex:1;">📎 Excel</button>
                <button id="cetakBtn" class="btn-cetak" style="flex:1;">🖨️ Serah Terima</button>
                <button id="cetakTimbanganBtn" class="btn-cetak" style="background:#06b6d4; flex:1;">📄 Timbangan</button>
                <button id="cetakBarcodeBtn" class="btn-cetak" style="background:#f59e0b; flex:1;">📱 Barcode</button>
            </div>
            <div class="row-2" style="margin-top:8px;">
                <button id="urutPOBtn" class="btn-urut" style="background:#06b6d4;">🔼 Urutkan PI (A-Z)</button>
                <button id="urutPOTerbalikBtn" class="btn-urut" style="background:#0891b2;">🔽 Urutkan PI (Z-A)</button>
            </div>
            <button id="resetCariBtn" style="background:#64748b; margin-top:8px;">↺ Reset</button>

            <div style="overflow-x:auto; margin-top:12px">
                <table id="riwayatTable">
                    <thead>
                        <tr><th><input type="checkbox" id="selectAllCheckbox"></th><th>No</th><th>Tgl</th><th>PI</th><th>Brand</th><th>Jenis</th><th>Size</th><th>GSM</th><th>Leaves</th><th>Bundles</th><th>Aksi</th></tr>
                    </thead>
                    <tbody id="riwayatBody"></tbody>
                </table>
            </div>
            <div class="pagination" id="pagination"></div>
            <button id="hapusSemuaBtn" class="btn-hapus">🗑️ Hapus Semua Data</button>
        </div>
    </div>

    <!-- ===== PAGE 3: PERMINTAAN (Admin) ===== -->
    <div id="page3" class="page">
        <div class="card">
            <h2>📝 BUAT PERMINTAAN KE LEADER MESIN</h2>
            <div class="note">Pilih PI &amp; item kertas (ketik untuk mencari), tinggal isi qty. PI yang sudah selesai diminta otomatis hilang dari daftar. Salah input? Batalkan permintaannya (atau Ubah qty selama Leader belum memproses).</div>
            <label>📄 Pilih No. PI</label>
            <select id="pmPi"><option value="">— pilih PI —</option></select>
            <div id="pmPiHint" class="hint"></div>
            <label>📋 Item kertas</label>
            <select id="pmItem"><option value="">— pilih PI dulu —</option></select>
            <div id="pmItemInfo" class="hint"></div>
            <div id="pmDupWarn" class="warnbox" style="display:none"></div>
            <div id="pmTambahWrap" style="display:none;margin-top:10px;padding:10px;border:1.5px dashed #f59e0b;border-radius:10px;background:#fffbeb;">
                <label style="display:flex;gap:8px;align-items:center;margin:0;"><input type="checkbox" id="pmTambah" style="width:auto;margin:0;"> ➕ <b>Permintaan TAMBAHAN</b> — ganti NG / kekurangan (boleh melebihi kuota PI)</label>
                <div id="pmTambahBox" style="display:none;margin-top:8px;">
                    <label>Alasan tambahan</label>
                    <select id="pmTambahAlasan"><option value="NG / rejek">NG / rejek</option><option value="Kekurangan jumlah">Kekurangan jumlah</option><option value="Lainnya">Lainnya</option></select>
                    <label>Terkait pengajuan Return Produksi (opsional)</label>
                    <select id="pmTambahRet"><option value="">— tidak terkait —</option></select>
                    <div class="hint">Kuota PI di Timbangan otomatis dinaikkan sebesar tambahan. Qty di menu Input PI tidak berubah.</div>
                </div>
            </div>
            <label>📦 Qty diminta (bundles)</label>
            <input type="number" id="pmQty" step="1" min="1" placeholder="Contoh: 500">
            <label>📝 Catatan (opsional)</label>
            <input type="text" id="pmCatatan" placeholder="Contoh: Dibutuhkan sebelum jam 14.00">
            <button id="pmKirimBtn">📤 KIRIM PERMINTAAN</button>
        </div>
        <div class="card">
            <h2>📋 DAFTAR PERMINTAAN</h2>
            <div class="search-row">
                <input type="text" id="pmSearch" placeholder="Cari PI / Brand / Jenis...">
                <select id="pmFilter"></select>
            </div>
            <div id="pmPills" class="pills"></div>
            <div id="pmList"></div>
        </div>
    </div>

    <!-- ===== PAGE 4: ANTRIAN (Leader) ===== -->
    <div id="page4" class="page">
        <div class="card">
            <h2>🏭 ANTRIAN PERMINTAAN KERTAS</h2>
            <div class="note">Siapkan box dari stok atau produksi, isi jumlah box dan estimasi bundle per box (dari mesin guillotine), lalu tekan "Box siap ditimbang". Setelah ditimbang bersama Admin, setujui nota di tab Serah Terima.</div>
            <div class="search-row">
                <input type="text" id="qSearch" placeholder="Cari PI / Brand / Jenis...">
                <select id="qFilter"></select>
            </div>
            <div id="qPills" class="pills"></div>
            <div id="qList"></div>
        </div>
    </div>

    <!-- ===== PAGE 5: STOK (Leader) ===== -->
    <div id="page5" class="page">
        <div class="card">
            <h2>📊 STOK KERTAS SIAP PAKAI</h2>
            <input type="text" id="stSearch" placeholder="Cari size / jenis..." style="margin-bottom:10px;">
            <div style="overflow-x:auto;">
                <table><thead><tr><th>Jenis</th><th>WM</th><th>Size</th><th>GSM</th><th>Leaves</th><th>Stok (bundle)</th></tr></thead>
                <tbody id="stokBody"></tbody></table>
            </div>
        </div>
        <div class="card">
            <h2>➕ CATAT STOK</h2>
            <label>Jenis Mutasi</label>
            <select id="stTipe">
                <option value="MASUK_PRODUKSI">Masuk - hasil produksi (stok)</option>
                <option value="MASUK_AWAL">Masuk - stok awal / hitung fisik pertama</option>
                <option value="KOREKSI_TAMBAH">Koreksi tambah (wajib alasan)</option>
                <option value="KOREKSI_KURANG">Koreksi kurang (wajib alasan)</option>
            </select>
            <label>🔗 Isi otomatis dari PI (opsional)</label><select id="stPiItem"></select>
            <label>🧻 Jenis Kertas</label><select id="stJenis"></select>
            <label>💧 Watermark</label><select id="stWm"></select>
            <label>📏 Size Kertas</label><select id="stSize"></select>
            <div class="row-2">
                <div><label>📄 GSM</label><select id="stGsm"></select></div>
                <div><label>📑 Leaves/Bundle</label><select id="stLeaves"></select></div>
            </div>
            <label>Qty (bundles)</label><input type="number" id="stQty" step="1" min="1">
            <label>Catatan / alasan</label><input type="text" id="stCatatan" placeholder="Wajib untuk koreksi">
            <button id="stSimpanBtn">💾 Simpan Mutasi Stok</button>
        </div>
        <div class="card">
            <h2>🧾 RIWAYAT MUTASI STOK (200 terakhir)</h2>
            <div style="overflow-x:auto;">
                <table><thead><tr><th>Waktu</th><th>Tipe</th><th>Spesifikasi</th><th>Qty</th><th>PI</th><th>Oleh</th><th>Catatan</th><th></th></tr></thead>
                <tbody id="mutasiBody"></tbody></table>
            </div>
        </div>
    </div>

    <!-- ===== PAGE 6: MASTER (Admin & Leader) ===== -->
    <div id="page6" class="page">
        <div class="card">
            <h2>📄 MASTER NO. PI</h2>
            <div id="mpGpNote" class="note" style="display:none">✅ Data PI kini diambil dari menu <b>Input PI</b>. Master PI otomatis terbentuk saat Permintaan Kertas dibuat. Di sini Anda hanya mengelola/menutup PI yang sudah berjalan.</div>
            <div id="mpForm">
            <div class="note">Pilih PI dari dropdown (hindari salah ketik). Untuk PI baru pilih "➕ PI baru". Salah input? Pakai tombol ✏️ Edit di daftar bawah.</div>
            <label>📄 PI</label>
            <select id="mpPilih"></select>
            <div id="mpNoWrap">
                <label>No. PI baru</label>
                <input type="text" id="mpNo" placeholder="PI-001" autocomplete="off">
                <div id="mpHint" class="hint"></div>
            </div>
            <div class="row-2">
                <div><label>📅 Tgl PI turun</label><input type="date" id="mpTgl"></div>
                <div><label>🏷️ Brand</label><input type="text" id="mpBrand" list="brandList" placeholder="RONSON" autocomplete="off"></div>
            </div>
            <datalist id="brandList"></datalist>
            <label>🧻 Jenis Kertas</label><select id="mpJenis"></select>
            <label>💧 Watermark</label><select id="mpWm"></select>
            <label>📏 Size Kertas</label><select id="mpSize"></select>
            <div class="row-2">
                <div><label>📄 GSM</label><select id="mpGsm"></select></div>
                <div><label>📑 Leaves/Bundle</label><select id="mpLeaves"></select></div>
            </div>
            <label>📦 Qty PI (bundles)</label><input type="number" id="mpQty" step="1" min="1" placeholder="Contoh: 5000">
            <button id="mpSimpanBtn">➕ Simpan item PI</button>
            <button id="mpImporBtn" class="btn-reset" style="display:none;">📥 Impor PI dari riwayat timbang lama</button>
            </div>
            <h3 class="sec" style="margin-top:18px;">Daftar PI</h3>
            <div class="search-row">
                <input type="text" id="mpSearch" placeholder="Cari PI / Brand...">
                <select id="mpFilter"><option value="AKTIF">PI berjalan</option><option value="SELESAI">PI selesai</option><option value="SEMUA">Semua</option></select>
            </div>
            <div id="mpList"></div>
        </div>
        <div class="card">
            <h2>🧻 JENIS KERTAS</h2>
            <div class="row-2">
                <div><input type="text" id="mjNama" placeholder="Contoh: Hemp"></div>
                <div style="flex:0 0 120px;"><button id="mjSimpanBtn" style="margin-top:0;">➕ Tambah</button></div>
            </div>
            <div id="mjList" style="margin-top:8px;"></div>
        </div>
        <div class="card">
            <h2>💧 WATERMARK</h2>
            <div class="note">Contoh: No WM, WM TRPC, SQUADAFUM. Watermark ikut menentukan spesifikasi kertas di PI, permintaan, stok, dan timbang.</div>
            <div class="row-2">
                <div><input type="text" id="mwNama" placeholder="Contoh: WM ABC"></div>
                <div style="flex:0 0 120px;"><button id="mwSimpanBtn" style="margin-top:0;">➕ Tambah</button></div>
            </div>
            <div id="mwList" style="margin-top:8px;"></div>
        </div>
        <div class="card">
            <h2>⚖️ SPESIFIKASI / BERAT BUNDLE TAMBAHAN</h2>
            <div class="note">Untuk size/GSM/leaves atau jenis kertas yang belum ada di daftar bawaan. Isi berat 1 bundle dalam gram.</div>
            <label>Size</label>
            <input type="text" id="cbSize" list="sizeList" placeholder="Contoh: KS 54X97" autocomplete="off">
            <datalist id="sizeList"></datalist>
            <div class="row-2">
                <div><label>GSM</label><input type="number" id="cbGsm" step="1"></div>
                <div><label>Leaves/Bundle</label><input type="number" id="cbLeaves" step="1"></div>
            </div>
            <label>Berlaku untuk jenis</label><select id="cbJenis"></select>
            <label>Berat 1 bundle (gram)</label><input type="number" id="cbGram" step="0.01">
            <button id="cbSimpanBtn">💾 Simpan Spesifikasi</button>
            <div style="overflow-x:auto;margin-top:12px;">
                <table><thead><tr><th>Size</th><th>GSM</th><th>Leaves</th><th>Jenis</th><th>Gram</th><th></th></tr></thead>
                <tbody id="cbBody"></tbody></table>
            </div>
        </div>
    </div>

    <!-- ===== PAGE 8: SERAH TERIMA ===== -->
    <div id="page8" class="page">
        <div class="card">
            <h2>🧾 SERAH TERIMA (NOTA)</h2>
            <div class="note">Semua nota tersimpan permanen di sini (jangan hilang): filter <b>Selesai / Disepakati</b> untuk riwayat serah terima. Alur: Leader menyiapkan box → timbang bersama (Admin input) → Admin membuat nota → kedua pihak setuju dengan PIN → cetak 2 rangkap (asli untuk Admin, copy untuk Leader).</div>
            <div class="search-row">
                <input type="text" id="ntSearch" placeholder="Cari No. dokumen / PI / Brand...">
                <select id="ntFilter"><option value="SEMUA">Semua nota</option><option value="Menunggu">Menunggu persetujuan</option><option value="Disepakati">Selesai / Disepakati (riwayat)</option><option value="Dibatalkan">Dibatalkan</option></select>
                <select id="ntPeriode"><option value="">Semua waktu</option><option value="0">Hari ini</option><option value="7">7 hari</option><option value="30">30 hari</option><option value="90">90 hari</option></select>
                <select id="ntCetak"><option value="">Cetak: semua</option><option value="belum">🖨️ Belum dicetak</option><option value="sudah">✅ Sudah dicetak</option></select>
            </div>
            <div id="ntPills" class="pills"></div>
            <div id="ntRingkas" class="hint"></div>
            <div id="ntList"></div><div id="ntMore" style="text-align:center;margin:10px 0;"></div>
        </div>
    </div>

    <!-- ===== PAGE 9: HITUNG ESTIMASI (Leader) ===== -->
    <div id="page9" class="page">
        <div class="card">
            <h2>🧮 HITUNG ESTIMASI BOX</h2>
            <div class="note">Alat bantu Leader: timbang beberapa box contoh, aplikasi menghitung bundle per box dan perkiraan jumlah box yang dibutuhkan. <b>Bukan data timbang resmi</b> (tidak disimpan sebagai riwayat), hanya untuk estimasi yang lebih akurat dibanding angka mesin guillotine.</div>
            <label>📋 Untuk permintaan (opsional)</label>
            <select id="lcPm"><option value="">— isi spesifikasi manual —</option></select>
            <label>🧻 Jenis Kertas</label><select id="lcJenis"></select>
            <label>💧 Watermark</label><select id="lcWm"></select>
            <label>📏 Size Kertas</label><select id="lcSize"></select>
            <div class="row-2">
                <div><label>📄 GSM</label><select id="lcGsm"></select></div>
                <div><label>📑 Leaves/Bundle</label><select id="lcLeaves"></select></div>
            </div>
            <label>🎯 Target (bundles)</label><input type="number" id="lcTarget" step="1" min="1" placeholder="Qty yang diminta">
            <div class="row-2">
                <div><label>📦 Jenis Box</label><select id="lcBox"><option value="White">White (0.90 kg)</option><option value="White New">White New (0.80 kg)</option><option value="Grey">Grey (1.25 kg)</option><option value="Green Jumbo">Green Jumbo (3.80 kg)</option></select></div>
                <div><label>📚 Layer</label><input type="number" id="lcLayer" step="1" min="0" value="0"></div>
            </div>
            <label>⚖️ Berat 1 box contoh (kg)</label>
            <input type="number" id="lcBerat" step="0.01" inputmode="decimal" placeholder="Contoh: 7.50">
            <button id="lcTambahBtn">➕ Tambah box contoh</button>
            <div id="lcHasil" class="prog" style="display:none"></div>
            <div style="overflow-x:auto;margin-top:8px;"><table><thead><tr><th>#</th><th>Timbang (kg)</th><th>Bundles</th></tr></thead><tbody id="lcRows"></tbody></table></div>
            <div class="acts" style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
                <button class="mini" id="lcPakaiBtn" style="background:#166534">✅ Pakai untuk estimasi permintaan ini</button>
                <button class="mini" id="lcUndoBtn" style="background:#64748b">↩ Hapus terakhir</button>
                <button class="mini" id="lcResetBtn" style="background:#ef4444">🗑️ Kosongkan</button>
            </div>
        </div>
    </div>

    <!-- ===== PAGE 7: LOG ===== -->
    <div id="page7" class="page">
        <div class="card">
            <h2>📋 LOG AKTIVITAS (200 terakhir)</h2>
            <input type="text" id="logSearch" placeholder="Cari pengguna / aksi / detail..." style="margin-bottom:10px;">
            <div style="overflow-x:auto;">
                <table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Detail</th></tr></thead>
                <tbody id="logBody"></tbody></table>
            </div>
        </div>
    </div>
</div>

<!-- Dialog umum -->
<div id="dlgModal" class="modal">
    <div class="modal-content">
        <h3 id="dlgTitle"></h3>
        <div id="dlgInfo" style="font-size:.8rem;margin-bottom:8px;line-height:1.5;"></div>
        <div id="dlgQtyWrap"><label id="dlgQtyLabel"></label><input type="number" id="dlgQty" step="1"></div>
        <div id="dlgQty2Wrap"><label id="dlgQty2Label"></label><input type="number" id="dlgQty2" step="1"></div>
        <div id="dlgNoteWrap"><label id="dlgNoteLabel"></label><input type="text" id="dlgNote"></div>
        <button id="dlgOk">OK</button>
        <button id="dlgCancel" class="close-modal">Batal</button>
    </div>
</div>

<!-- Persetujuan serah terima -->
<div id="apvModal" class="modal">
    <div class="modal-content">
        <h3>✍️ Persetujuan Serah Terima</h3>
        <div id="apvInfo" style="font-size:.8rem;line-height:1.5;margin-bottom:8px;"></div>
        <label>Yang menyetujui</label><select id="apvUser"></select>
        <label>PIN</label><input type="password" id="apvPin" inputmode="numeric" autocomplete="off">
        <button id="apvOkBtn">✅ Setujui</button>
        <button id="apvBatalBtn" class="close-modal">Batal</button>
    </div>
</div>

<!-- Edit PI -->
<div id="epModal" class="modal">
    <div class="modal-content">
        <h3>✏️ Edit PI</h3>
        <div id="epInfo" class="hint" style="margin-bottom:6px;"></div>
        <label>No. PI</label><input type="text" id="epNo" autocomplete="off">
        <label>Brand</label><input type="text" id="epBrand" list="brandList" autocomplete="off">
        <label>Tgl PI turun</label><input type="date" id="epTgl">
        <button id="epSimpanBtn">💾 Simpan</button>
        <button id="epBatalBtn" class="close-modal">Batal</button>
    </div>
</div>

<!-- Edit item PI -->
<div id="eiModal" class="modal">
    <div class="modal-content">
        <h3>✏️ Edit item kertas PI</h3>
        <div id="eiInfo" class="hint" style="margin-bottom:6px;"></div>
        <label>🧻 Jenis</label><select id="eiJenis"></select>
        <label>💧 Watermark</label><select id="eiWm"></select>
        <label>📏 Size</label><select id="eiSize"></select>
        <div class="row-2">
            <div><label>📄 GSM</label><select id="eiGsm"></select></div>
            <div><label>📑 Leaves</label><select id="eiLeaves"></select></div>
        </div>
        <label>📦 Qty PI (bundles)</label><input type="number" id="eiQty" step="1" min="1">
        <button id="eiSimpanBtn">💾 Simpan</button>
        <button id="eiBatalBtn" class="close-modal">Batal</button>
    </div>
</div>

<!-- Notifikasi -->
<div id="notifModal" class="modal">
    <div class="modal-content">
        <h3>🔔 Notifikasi</h3>
        <div id="notifIzin" class="hint" style="margin-bottom:6px;line-height:1.5;"></div>
        <div id="notifList"></div>
        <button id="notifIzinBtn" style="background:#f59e0b">🔔 Aktifkan notifikasi di HP ini</button>
        <button id="notifTutupBtn" class="close-modal">Tutup</button>
    </div>
</div>

<!-- Ganti PIN -->
<div id="pinModal" class="modal">
    <div class="modal-content">
        <h3>🔑 Ganti PIN</h3>
        <label>PIN lama</label><input type="password" id="pinLama" inputmode="numeric">
        <label>PIN baru (min. 4 karakter)</label><input type="password" id="pinBaru" inputmode="numeric">
        <label>Ulangi PIN baru</label><input type="password" id="pinBaru2" inputmode="numeric">
        <button id="pinSimpanBtn">💾 Simpan PIN</button>
        <button id="pinBatalBtn" class="close-modal">Batal</button>
    </div>
</div>

<script src="https://cdn.sheetjs.com/xlsx-0.20.2/package/dist/xlsx.full.min.js"></script>

<div id="cetakModal" class="modal">
    <div class="modal-content">
        <h3>🖨️ CETAK SERAH TERIMA PRODUKSI</h3>
        <div class="serah-terima-form">
            <h4>✍️ DATA SERAH TERIMA</h4>
            <div class="row-2">
                <div><label>👤 PENGIRIM (Gudang)</label><input type="text" id="pengirimNama" placeholder="Nama lengkap" value="Admin Gudang"></div>
                <div><label>👤 PENERIMA (Produksi)</label><input type="text" id="penerimaNama" placeholder="Nama lengkap" value="Admin Produksi"></div>
            </div>
            <div class="row-2">
                <div><label>📅 Tgl Serah Terima</label><input type="date" id="tglSerahTerima"></div>
                <div><label>⏰ Jam Serah Terima</label><input type="time" id="jamSerahTerima"></div>
            </div>
            <div class="row-2">
                <div><label>📍 Lokasi / Line Produksi</label><input type="text" id="lokasiProduksi" placeholder="Contoh: Line A, Gudang 1"></div>
                <div><label>✅ KONDISI BARANG</label><select id="kondisiBarang">
                    <option value="Baik">✓ Baik</option>
                    <option value="Rusak Ringan">⚠️ Rusak Ringan</option>
                    <option value="Rusak Berat">❌ Rusak Berat</option>
                </select></div>
            </div>
            <div><label>📝 CATATAN TAMBAHAN</label><input type="text" id="catatanTambahan" placeholder="Contoh: Hati-hati saat handling, dll"></div>
        </div>
        <div class="cetak-option">
            <label>Pilih Data yang Dicetak:</label>
            <select id="cetakMetode">
                <option value="pi">📦 Cetak per No. PI</option>
                <option value="brand">🏷️ Cetak per Brand</option>
                <option value="tanggal">📅 Cetak per Rentang Tanggal</option>
                <option value="checklist">✅ Cetak yang di-checklist</option>
                <option value="semua">📄 Cetak Semua Data</option>
            </select>
        </div>
        <div id="cetakPoInput" class="cetak-option"><label>Masukkan No. PI:</label><input type="text" id="cetakPoValue" placeholder="Contoh: PI-001"></div>
        <div id="cetakBrandInput" class="cetak-option" style="display:none;"><label>Masukkan Brand:</label><input type="text" id="cetakBrandValue" placeholder="Contoh: RONSON"></div>
        <div id="cetakTanggalInput" class="cetak-option" style="display:none;"><label>Rentang Tanggal:</label><input type="date" id="cetakTglAwal"> s/d <input type="date" id="cetakTglAkhir"></div>
        <button id="prosesCetakBtn">✅ Proses Cetak Serah Terima</button>
        <button id="closeCetakModalBtn" class="close-modal">❌ Batal</button>
    </div>
</div>

<div id="editModal" class="modal">
    <div class="modal-content" style="max-height:92vh;overflow-y:auto;">
        <h3>✏️ Edit Data Timbang</h3>
        <div id="editInfo" class="hint" style="margin-bottom:6px;line-height:1.5;"></div>
        <label>Tanggal</label><input type="date" id="editTanggal">
        <label>No. PI</label><select id="editNoPo"></select>
        <label>Brand</label><input type="text" id="editBrand" list="brandList" autocomplete="off">
        <label>Jenis Kertas</label><select id="editJenis"></select>
        <label>Watermark</label><select id="editWm"></select>
        <label>Size Kertas</label><select id="editSize"></select>
        <div class="row-2">
            <div><label>GSM</label><select id="editGsm"></select></div>
            <div><label>Leaves/Bundle</label><select id="editLeaves"></select></div>
        </div>
        <label>Jenis Box</label>
        <select id="editBox">
            <option value="White">White (0.90 kg)</option>
            <option value="White New">White New (0.80 kg)</option>
            <option value="Grey">Grey (1.25 kg)</option>
            <option value="Green Jumbo">Green Jumbo (3.80 kg)</option>
        </select>
        <div class="row-2">
            <div><label>Jumlah Layer</label><input type="number" id="editLayer" step="1" min="0"></div>
            <div><label>Berat TIMBANG (kg)</label><input type="number" id="editBerat" step="0.01" inputmode="decimal"></div>
        </div>
        <div id="editHasil" class="hint ok" style="font-size:.85rem;margin-top:8px;line-height:1.5;"></div>
        <button id="saveEditBtn">💾 Simpan Perubahan</button>
        <button id="closeModalBtn" class="close-modal">❌ Batal</button>
    </div>
</div>

<div id="cetakBarcodeModal" class="modal">
    <div class="modal-content">
        <h3>📱 CETAK BARCODE</h3>
        <div class="cetak-option">
            <label>Pilih Data yang Dicetak:</label>
            <select id="cetakBarcodeMetode">
                <option value="pi">📦 Cetak per No. PI</option>
                <option value="brand">🏷️ Cetak per Brand</option>
                <option value="tanggal">📅 Cetak per Rentang Tanggal</option>
                <option value="checklist">✅ Cetak yang di-checklist</option>
                <option value="semua">📄 Cetak Semua Data</option>
            </select>
        </div>
        <div id="cetakBarcodePoInput" class="cetak-option"><label>Masukkan No. PI:</label><input type="text" id="cetakBarcodePoValue" placeholder="Contoh: PI-001"></div>
        <div id="cetakBarcodeBrandInput" class="cetak-option" style="display:none;"><label>Masukkan Brand:</label><input type="text" id="cetakBarcodeBrandValue" placeholder="Contoh: RONSON"></div>
        <div id="cetakBarcodeTanggalInput" class="cetak-option" style="display:none;"><label>Rentang Tanggal:</label><input type="date" id="cetakBarcodeTglAwal"> s/d <input type="date" id="cetakBarcodeTglAkhir"></div>
        <div class="cetak-option">
            <label>Ukuran QR Code:</label>
            <select id="barcodeUkuran">
                <option value="small">Kecil</option>
                <option value="medium" selected>Sedang</option>
                <option value="large">Besar</option>
            </select>
        </div>
        <div class="cetak-option">
            <label>Informasi yang Ditampilkan:</label>
            <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:5px;">
                <label style="font-weight:normal; margin:0;"><input type="checkbox" id="barcodeTampilPI" checked> No. PI</label>
                <label style="font-weight:normal; margin:0;"><input type="checkbox" id="barcodeTampilBrand" checked> Brand</label>
                <label style="font-weight:normal; margin:0;"><input type="checkbox" id="barcodeTampilSize" checked> Size</label>
                <label style="font-weight:normal; margin:0;"><input type="checkbox" id="barcodeTampilBundles" checked> Bundles</label>
                <label style="font-weight:normal; margin:0;"><input type="checkbox" id="barcodeTampilTanggal"> Tanggal</label>
            </div>
        </div>
        <button id="prosesCetakBarcodeBtn">✅ Cetak Barcode</button>
        <button id="closeCetakBarcodeModalBtn" class="close-modal">❌ Batal</button>
    </div>
</div>

<script src="config.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
<script src="js/koneksi-gudang.js?v=9.37"></script>
<script src="js/gudang/qc.js?v=9.37"></script>
<script src="js/gudang/diecut.js?v=9.37"></script>
<script src="js/gudang/dash.js?v=9.37"></script>
<script src="js/gudang/perm.js?v=9.37"></script>
<script src="js/gudang/pi.js?v=9.37"></script>
<script src="js/gudang/masuk.js?v=9.37"></script>
<script src="js/gudang/ret.js?v=9.37"></script>
<script src="js/gudang/users.js?v=9.37"></script>
<script src="js/gudang/keluar.js?v=9.37"></script>
<script src="js/gudang/hasil.js?v=9.37"></script>
<script src="js/gudang/track.js?v=9.37"></script>
<script src="js/gudang/sp.js?v=9.37"></script>
<script src="js/cari-dropdown.js?v=9.37"></script>
<script src="js/timbangan.js?v=9.37"></script>
<script>
/* Pemeriksa file: muncul peringatan bila css/js tidak ikut terbaca */
window.addEventListener('load', function () {
  var ov = document.getElementById('loginOverlay');
  var cssOk = ov && getComputedStyle(ov).position === 'fixed';
  var jsOk = !!(window.GP && window.GP.mods && window.GP.mods.qc && window.GP.mods.keluar);
  if (cssOk && jsOk) return;
  var d = document.createElement('div');
  d.setAttribute('style', 'position:fixed;left:0;right:0;top:0;z-index:99999;background:#fee2e2;color:#7f1d1d;border-bottom:3px solid #dc2626;padding:12px 16px;font:14px Arial,sans-serif');
  d.innerHTML = '<b>File aplikasi tidak lengkap.</b> ' + (cssOk ? '' : 'Folder <b>css</b> tidak terbaca. ') + (jsOk ? '' : 'Folder <b>js</b> tidak terbaca. ') +
    'Penyebab umum: (1) folder css/js/assets belum ikut diunggah ke GitHub, atau (2) index.html dibuka langsung dari dalam file zip. Ekstrak zip dulu, lalu unggah SELURUH isinya. Cek nama folder di GitHub harus persis: <b>css</b>, <b>js</b>, <b>assets</b> (huruf kecil).';
  document.body.appendChild(d);
});
</script>
</body>
</html>
