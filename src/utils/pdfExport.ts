import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { KabupatenRekon, Komoditas, Provinsi } from '../types/rekonda';
import { formatPercent, formatRupiahNumber } from './formatters';

function savePdfBlob(doc: jsPDF, filename: string): void {
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}

function addPageFooters(doc: jsPDF, leftLabel: string): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(leftLabel, 14, pageHeight - 8);
    doc.text(`Halaman ${i} dari ${pageCount}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

interface LoadedPdfImage {
  dataUrl: string;
  width: number;
  height: number;
}

async function loadImageAsDataUrl(src: string): Promise<LoadedPdfImage | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed converting image blob'));
      };
      reader.onerror = () => reject(reader.error || new Error('FileReader error'));
      reader.readAsDataURL(blob);
    });
    const dims = await new Promise<{ width: number; height: number }>((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({
          width: img.naturalWidth || 1366,
          height: img.naturalHeight || 860
        });
      img.onerror = () => resolve({ width: 1366, height: 860 });
      img.src = dataUrl;
    });
    return { dataUrl, ...dims };
  } catch {
    return null;
  }
}

export async function downloadBukuPedomanPdf(params: {
  kabLabel?: string;
  periodeText?: string;
}): Promise<void> {
  const {
    kabLabel = 'Admin Kab/Kota (Kalimantan Barat)',
    periodeText = 'TW III/IV 2026 s/d TW I/II 2027'
  } = params;

  const imagePaths = [
    '/assets/pedoman/01_login_portal.png',
    '/assets/pedoman/02_kelola_akun.png',
    '/assets/pedoman/03_tabel_anomali.png',
    '/assets/pedoman/04_detail_rekonda.png',
    '/assets/pedoman/04b_perbaikan_catatan_rekon.png',
    '/assets/pedoman/05_rekon_daerah_basis_hitung.png',
    '/assets/pedoman/05b_basis_hitung_analisis.png',
    '/assets/pedoman/05c_grafik_rekon.png',
    '/assets/pedoman/06_sewa_alat_konfirmasi.png',
    '/assets/pedoman/07_sesuaikan_tampilan.png'
  ];

  const loadedEntries = await Promise.all(
    imagePaths.map(async (src) => [src, await loadImageAsDataUrl(src)] as const)
  );
  const imageCache: Record<string, LoadedPdfImage | null> = Object.fromEntries(loadedEntries);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  const addSectionHeader = (bab: string, title: string) => {
    ensureSpace(16);
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(marginX, y, contentWidth, 9, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${bab} - ${title}`, marginX + 3, y + 6);
    y += 12;
  };

  const addSubHeading = (text: string) => {
    ensureSpace(8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text(text, marginX, y);
    y += 5;
  };

  const addParagraph = (text: string, indentMm: number = 0) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(text, contentWidth - indentMm);
    ensureSpace(lines.length * 4.2 + 2);
    doc.text(lines, marginX + indentMm, y);
    y += lines.length * 4.2 + 2;
  };

  const addBullet = (label: string, detail: string) => {
    const fullText = label ? `${label}: ${detail}` : detail;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    const lines = doc.splitTextToSize(`- ${fullText}`, contentWidth - 4);
    ensureSpace(lines.length * 4.1 + 1.5);
    doc.text(lines, marginX + 3, y);
    y += lines.length * 4.1 + 1.5;
  };

  const addScreenshotFigure = (
    figureLabel: string,
    src: string,
    callouts: string[],
    maxHeightMm: number = 94
  ) => {
    const img = imageCache[src];
    if (!img) return;

    const ratio = img.width / img.height;
    let drawW = contentWidth - 4;
    let drawH = drawW / ratio;
    if (drawH > maxHeightMm) {
      drawH = maxHeightMm;
      drawW = drawH * ratio;
    }

    const calloutLinesList = callouts.map((c) =>
      doc.splitTextToSize(c, contentWidth - 6)
    );
    const calloutsHeight =
      calloutLinesList.reduce((sum, lines) => sum + lines.length * 3.8 + 1, 0) + 2;

    const totalNeeded = 6 + drawH + 5 + calloutsHeight + 4;
    ensureSpace(Math.min(totalNeeded, pageHeight - 28));

    const imgX = marginX + (contentWidth - drawW) / 2;
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(imgX - 1, y - 1, drawW + 2, drawH + 2, 1, 1, 'FD');
    doc.addImage(img.dataUrl, 'PNG', imgX, y, drawW, drawH);
    y += drawH + 4.5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    const capLines = doc.splitTextToSize(figureLabel, contentWidth);
    doc.text(capLines, marginX, y);
    y += capLines.length * 3.8 + 1;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    for (const lines of calloutLinesList) {
      ensureSpace(lines.length * 3.8 + 1);
      doc.text(lines, marginX + 2, y);
      y += lines.length * 3.8 + 0.8;
    }
    y += 3;
  };

  // Cover / Header Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, y, contentWidth, 24, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('BUKU PEDOMAN PENGGUNAAN REKONDA', marginX + 5, y + 8.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(203, 213, 225);
  doc.text(`Panduan Bergambar & Langkah Perbaikan Admin Kab/Kota | ${kabLabel}`, marginX + 5, y + 14.5);
  doc.text(`Periode IKK: ${periodeText} | BPS Provinsi Kalimantan Barat`, marginX + 5, y + 19.5);
  y += 28;

  // Ringkasan Alur Kerja 4 Langkah
  addSubHeading('Ringkasan Alur Kerja Harian Admin Kab/Kota');
  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Langkah', 'Kegiatan Utama', 'Lokasi Menu']],
    body: [
      ['1. Login Wilayah', 'Masuk dengan Kode Kab/Kota dan Kata Sandi resmi.', 'Portal Login'],
      ['2. Cek Anomali', 'Saring Jenis Kuesioner & baris CV > 20% atau Rasio < 80% / > 120%.', 'Tabel Anomali Rekon'],
      ['3. Periksa & Perbaiki', 'Cek Detail responden, isi Catatan Lapangan, atau konfirmasi Sewa Alat.', 'Detail Rekonda'],
      ['4. Rekon Selesai', 'Tandai status menjadi Rekon Selesai (tersinkron otomatis ke cloud).', 'Tabel Anomali / Detail']
    ],
    styles: { fontSize: 8.3, cellPadding: 2.3, textColor: [30, 41, 59] },
    headStyles: { fillColor: [185, 28, 71], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] }
  });
  y = (doc as any).lastAutoTable.finalY + 7;

  // Bab 1
  addSectionHeader('Bab 1', 'Masuk Akun, Hak Akses & Pengaturan Kata Sandi');
  addBullet('Login Admin Kab/Kota', 'Pada Portal Login pilih tab Admin Kab/Kota, pilih wilayah (6101 s.d. 6172), masukkan Kata Sandi, lalu klik Buka Aplikasi.');
  addBullet('Ubah Kata Sandi Mandiri', 'Buka Manajemen Pengguna -> Kelola Akun di sidebar untuk mengubah kata sandi wilayah Anda sendiri. Perubahan otomatis tersinkron ke cloud.');
  addBullet('Batas Hak Akses Wilayah', 'Admin Kab/Kota dapat melihat perbandingan provinsi di Rekon Daerah, namun perubahan status, catatan, dan konfirmasi sewa hanya berlaku di wilayahnya.');
  addScreenshotFigure(
    'Gambar 1.1 — Portal Login Admin Kab/Kota REKONDA',
    '/assets/pedoman/01_login_portal.png',
    [
      '[1] Tab Admin Kab/Kota: Pastikan tab sebelah kiri aktif sebelum memilih wilayah.',
      '[2] Pilihan Kabupaten/Kota & Kata Sandi: Pilih kode wilayah (mis. [6106] KETAPANG) lalu ketik sandi resmi dan klik Buka Aplikasi.'
    ]
  );
  addScreenshotFigure(
    'Gambar 1.2 — Kelola Akun & Pengaturan Kata Sandi Wilayah',
    '/assets/pedoman/02_kelola_akun.png',
    [
      '[1] Info Username Resmi: Menampilkan username wilayah (mis. admin6106) dan status Akun Aktif.',
      '[2] Tombol Ubah / Ikon Pensil: Klik ikon pensil kuning di kolom Aksi untuk memperbarui kata sandi wilayah Anda.'
    ]
  );

  // Bab 2
  addSectionHeader('Bab 2', 'Langkah-Langkah Perbaikan Anomali Rekon (Fokus Utama)');
  addParagraph('Komoditas muncul di Tabel Anomali apabila memiliki Koefisien Variasi (CV) > 20%, Rasio Harga 2027 terhadap Harga 2026 < 80% atau > 120%, atau keduanya (Ganda). Ikuti 4 langkah perbaikan berikut:');
  addBullet('Langkah 1 - Saring Anomali', 'Buka Tabel Anomali Rekon. Kolom Kab/Kota terkunci ke wilayah Anda. Gunakan filter Jenis Kuesioner, Kriteria Anomali, dan Status Rekon (Belum Rekon).');
  addScreenshotFigure(
    'Gambar 2.1 — Langkah 1: Menyaring Daftar di Tabel Anomali Rekon',
    '/assets/pedoman/03_tabel_anomali.png',
    [
      '[1] Filter Jenis Kuesioner & Kriteria: Saring kategori Material Natural, Pabrikan, atau Sewa Alat & Upah serta status Belum Rekon.',
      '[2] Tombol Aksi (Ikon Mata): Klik tombol biru bergambar mata di kanan baris untuk membuka Detail Rekonda komoditas tersebut.'
    ]
  );
  addBullet('Langkah 2 - Periksa Rincian Harga per Responden', 'Bandingkan Harga 2027, Harga 2026, Rasio, dan CV antar responden dari TW III 2026 hingga TW II 2027.');
  addScreenshotFigure(
    'Gambar 2.2 — Langkah 2: Memeriksa Rincian Harga per Responden di Detail Rekonda',
    '/assets/pedoman/04_detail_rekonda.png',
    [
      '[1] Ringkasan Atas: Menampilkan Harga 2027 (Berjalan), Harga 2026 (Thn Lalu), Rasio ke 2026, dan CV.',
      '[2] Tabel Responden: Gunakan Filter Merek, Status 26, atau kolom Cari untuk mengecek sumber lonjakan/penurunan harga tiap toko.'
    ]
  );
  addBullet('Langkah 3 & 4 - Isi Catatan Perbaikan & Tandai Rekon Selesai', 'Jika harga memang wajar (atau ada koreksi harga/responden yang perlu diteruskan ke Admin Provinsi), klik ikon pensil kuning pada Catatan Lapangan & Rekon, ketik justifikasi/usulan perbaikan, klik Simpan Catatan, lalu klik Tandai Rekon Selesai.');
  addScreenshotFigure(
    'Gambar 2.3 — Langkah 3 & 4: Mengisi Catatan Justifikasi & Menandai Rekon Selesai',
    '/assets/pedoman/04b_perbaikan_catatan_rekon.png',
    [
      '[1] Ikon Pensil Kuning & Kotak Catatan: Klik ikon pensil lalu tulis alasan teknis pasar atau angka koreksi responden yang benar.',
      '[2] Simpan Catatan & Tandai Rekon Selesai: Klik Simpan Catatan (biru), kemudian klik tombol kuning Tandai Rekon Selesai di kiri bawah.'
    ]
  );

  // Bab 3
  addSectionHeader('Bab 3', "Memahami Basis '26 vs '27, Final '26 & Merek Acuan");
  addParagraph("Harga 2026 di tabel utama berasal dari hasil finalisasi IKK Rekonda 2026, sedangkan Harga 2027 sementara mengagregasi seluruh responden survei berjalan.");
  addBullet("Penanda Final '26 vs Webentry (Non-Final)", "Di bawah angka Harga '26 tiap responden di Detail Rekonda tertera status Final '26 (ikut final 2026), Webentry (Non-Final), Non-Acuan '26, atau Baru '27.");
  addScreenshotFigure(
    'Gambar 3.1 — Strip Basis 26 vs 27 & Penanda Status Responden di Detail Rekonda',
    '/assets/pedoman/05b_basis_hitung_analisis.png',
    [
      '[1] Strip Basis 26 vs 27: Menampilkan Merek Acuan 26 serta rekap jumlah responden Final 26 vs Webentry.',
      '[2] Label Bawah Harga 26: Penanda Webentry (Non-Final) menjelaskan responden yang tidak dihitung pada final 2026 namun tetap dicatat di 2027.'
    ]
  );
  addBullet('Mode Basis Hitung di Rekon Daerah', 'Pada toolbar tabel utama tersedia pemilih Basis Hitung (Semua Responden 27 / Filter Merek Acuan 26 / Apple-to-Apple Final 26) serta keterangan halus +N non-final 26 di bawah Harga 2027.');
  addScreenshotFigure(
    'Gambar 3.2 — Pemilih Basis Hitung & Penanda +N Non-Final 26 di Tabel Utama',
    '/assets/pedoman/05_rekon_daerah_basis_hitung.png',
    [
      '[1] Dropdown Basis Hitung: Ubah mode perbandingan ke Filter Merek Acuan 26 atau Apple-to-Apple (Final 26) tanpa mengubah data.',
      '[2] Indikator +N non-final 26: Memberi informasi bahwa rata-rata 2027 menyertakan entri non-final tahun lalu.'
    ]
  );

  // Bab 4
  addSectionHeader('Bab 4', 'Konfirmasi Sewa Alat Berat & Genset (Kode 5101 - 5803)');
  addParagraph('Pada komoditas sewa alat berat & genset (kode 5101-5803), dalam satu kab/kota dapat terdapat campuran responden Sewa Murni dan paket All-In (termasuk BBM, operator, atau mobilisasi).');
  addBullet('Pilih Jenis Sewa Per Responden', 'Buka Detail Rekonda pada kode 5101-5803, lalu pilih kolom Jenis Sewa: Sewa Murni atau All-In. Tersedia tombol cepat Semua Sewa Murni / Semua All-In jika seragam.');
  addBullet('Lanjutan Perhitungan LK', 'Responden All-In akan berstatus Menunggu LK hingga Admin Provinsi menerapkan pemisahan komponen pada LK Sewa Alat menjadi nilai LK Murni.');
  addScreenshotFigure(
    'Gambar 4.1 — Konfirmasi Jenis Sewa (Sewa Murni vs All-In) di Detail Rekonda 5101-5803',
    '/assets/pedoman/06_sewa_alat_konfirmasi.png',
    [
      '[1] Panel Kuning Konfirmasi Sewa Alat: Menampilkan progres siap murni serta tombol cepat Semua Sewa Murni / Semua All-In.',
      '[2] Dropdown Kolom Jenis Sewa: Wajib dipilih untuk tiap responden pada kode 5101 s.d. 5803 agar tabel utama terhitung penuh.'
    ]
  );

  // Bab 5
  addSectionHeader('Bab 5', 'Grafik Rekon Daerah, Ekspor Excel/PDF & Penyesuaian Layar');
  addBullet('Grafik Perbandingan 14 Kab/Kota & Ekspor', 'Gunakan Grafik Perbandingan Harga Rekonda untuk melihat posisi harga wilayah terhadap Rata-rata Provinsi, serta menu Sidebar Ekspor Data Seluruh untuk mengunduh Excel seluruh kualitas/responden.');
  addScreenshotFigure(
    'Gambar 5.1 — Grafik Perbandingan Harga 14 Kab/Kota & Menu Ekspor Sidebar',
    '/assets/pedoman/05c_grafik_rekon.png',
    [
      '[1] Grafik Batang & Garis Rata-rata Provinsi: Klik batang wilayah untuk membuka Detail Rekonda secara langsung.',
      '[2] Sidebar Ekspor Data Seluruh: Pintasan unduh Excel 89 kualitas maupun rincian seluruh responden.'
    ]
  );
  addBullet('Penyesuaian Tampilan (Laptop & HP)', 'Buka menu Sesuaikan Tampilan di sidebar untuk memilih preset Smartphone/Tablet/Laptop, kerapatan tabel (Ringkas/Standar/Lapang), skala teks, dan lebar kontainer.');
  addScreenshotFigure(
    'Gambar 5.2 — Dialog Penyesuaian Tampilan (Display Adjuster)',
    '/assets/pedoman/07_sesuaikan_tampilan.png',
    [
      '[1] Pilihan Cepat Berdasarkan Perangkat: Pilih Smartphone atau Laptop untuk menyesuaikan tata letak otomatis.',
      '[2] Kerapatan & Skala Teks: Atur Ringkas / Standar / Lapang dan klik Terapkan.'
    ]
  );

  // Bab 6
  addSectionHeader('Bab 6', 'Tanya Jawab Singkat (FAQ)');
  addBullet('Apakah perubahan langsung tersimpan?', 'Ya. Perubahan Status Rekon dan Jenis Sewa langsung tersinkron otomatis ke Supabase. Untuk Catatan Lapangan di Detail Rekonda, pastikan menekan tombol Simpan Catatan.');
  addBullet('Mengapa TW I 27 & TW II 27 masih bertanda strip (-)?', 'Kolom triwulan menyesuaikan periode data survei yang sudah diunggah ke sistem; tanda strip menandakan triwulan tersebut belum memiliki data.');
  addBullet('Bagaimana jika butuh koreksi angka harga atau tambah/hapus responden?', 'Pengeditan angka harga mentah, penghapusan responden, dan upload ulang Excel dikelola oleh Admin Provinsi. Catat rincian koreksinya pada Catatan Lapangan lalu koordinasikan dengan Admin Provinsi.');

  addPageFooters(doc, 'Buku Pedoman Bergambar Admin Kab/Kota - REKONDA 2026/2027 (BPS Prov. Kalbar)');
  savePdfBlob(doc, `Buku_Pedoman_Admin_KabKota_REKONDA_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadRekonDaerahPdf(params: {
  provinsi: Provinsi;
  komoditas: Komoditas;
  data: KabupatenRekon[];
  periodeText?: string;
}): void {
  const { provinsi, komoditas, data, periodeText = 'TW III/IV 2026 s/d TW I/II 2027' } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const marginX = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('REKONSILIASI DATA HARGA KONSUMEN KONSTRUKSI (REKONDA 2026/2027)', marginX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Provinsi: [${provinsi.kode}] ${provinsi.nama}   |   Periode: ${periodeText}`, marginX, 18.5);
  doc.text(`Komoditas: [${komoditas.kode}] ${komoditas.nama} (${komoditas.satuan})`, marginX, 23.5);

  const body = data.map((r) => [
    `[${r.kode}] ${r.nama}`,
    r.harga2027 > 0 ? formatRupiahNumber(r.harga2027) : '-',
    r.hargaTw3_2026 > 0 ? formatRupiahNumber(r.hargaTw3_2026) : '-',
    r.hargaTw4_2026 > 0 ? formatRupiahNumber(r.hargaTw4_2026) : '-',
    r.hargaTw1_2027 > 0 ? formatRupiahNumber(r.hargaTw1_2027) : '-',
    r.hargaTw2_2027 > 0 ? formatRupiahNumber(r.hargaTw2_2027) : '-',
    r.harga2027 > 0 ? `${formatPercent(r.koefisienVariasi)}%` : '-',
    r.harga2027 > 0 && r.namaKualitas && r.namaKualitas !== '-' ? r.namaKualitas : '-',
    r.harga2026 > 0 ? formatRupiahNumber(r.harga2026) : '-',
    r.harga2027 > 0 && r.harga2026 > 0 ? `${formatPercent(r.rasio)}%` : '-',
    r.statusRekon === 'rekon_selesai' || r.isVerified ? 'Selesai' : 'Belum'
  ]);

  autoTable(doc, {
    startY: 27,
    margin: { left: marginX, right: marginX },
    head: [[
      'Kabupaten/Kota',
      'Harga 2027',
      "TW III '26",
      "TW IV '26",
      "TW I '27",
      "TW II '27",
      'CV (%)',
      'Merek Terbanyak',
      'Harga 2026',
      'Rasio',
      'Status'
    ]],
    body,
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right', fontStyle: 'bold' },
      10: { halign: 'center' }
    }
  });

  addPageFooters(doc, `REKONDA - [${provinsi.kode}] ${provinsi.nama} | [${komoditas.kode}]`);
  savePdfBlob(doc, `Rekon_Daerah_${provinsi.kode}_${komoditas.kode}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function downloadAnomaliRekonPdf(params: {
  title: string;
  subtitle: string;
  rows: Array<{
    no: number;
    komoditasKode: string;
    komoditasNama: string;
    merek?: string;
    sumber2026?: string;
    kabKode: string;
    kabNama: string;
    harga2027: number;
    harga2026: number;
    rasio: number;
    cv: number;
    status: string;
    catatan: string;
  }>;
}): void {
  const { title, subtitle, rows } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const marginX = 12;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(title, marginX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`${subtitle}   |   Total Anomali: ${rows.length} baris`, marginX, 18.5);

  const hasBrandCol = rows.some((r) => Boolean(r.merek));

  const body = rows.map((r) => [
    String(r.no),
    hasBrandCol && r.merek
      ? `[${r.komoditasKode}] ${r.komoditasNama}\nMerek: ${r.merek}`
      : `[${r.komoditasKode}] ${r.komoditasNama}`,
    `[${r.kabKode}] ${r.kabNama}`,
    r.harga2027 > 0 ? formatRupiahNumber(r.harga2027) : '-',
    r.harga2026 > 0
      ? r.sumber2026
        ? `${formatRupiahNumber(r.harga2026)}\n(${r.sumber2026})`
        : formatRupiahNumber(r.harga2026)
      : '-',
    r.harga2027 > 0 && r.harga2026 > 0 ? `${formatPercent(r.rasio)}%` : '-',
    r.harga2027 > 0 ? `${formatPercent(r.cv)}%` : '-',
    r.status === 'rekon_selesai' ? 'Rekon Selesai' : 'Belum Rekon',
    r.catatan || '-'
  ]);

  autoTable(doc, {
    startY: 22,
    margin: { left: marginX, right: marginX },
    head: [[
      'No',
      hasBrandCol ? 'Komoditas / Merek Rekon' : 'Komoditas / Kualitas Rekon',
      'Kabupaten / Kota',
      'Harga 2027',
      'Harga 2026',
      'Rasio',
      'CV (%)',
      'Status Rekon',
      'Catatan & Justifikasi'
    ]],
    body,
    styles: { fontSize: 7.5, cellPadding: 2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [180, 83, 9], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 55 },
      2: { cellWidth: 36 },
      3: { halign: 'right', cellWidth: 24 },
      4: { halign: 'right', cellWidth: 24 },
      5: { halign: 'right', cellWidth: 18 },
      6: { halign: 'right', cellWidth: 18 },
      7: { halign: 'center', cellWidth: 25 },
      8: { cellWidth: 'auto' }
    }
  });

  addPageFooters(doc, 'Daftar Anomali Rekon - REKONDA 2026/2027');
  savePdfBlob(doc, `Daftar_Anomali_REKONDA_${new Date().toISOString().slice(0, 10)}.pdf`);
}
