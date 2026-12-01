import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  CheckCircle2,
  AlertTriangle,
  Building2,
  Eye,
  MessageSquare,
  Layers,
  Wrench,
  FileSpreadsheet,
  KeyRound,
  ArrowRight,
  HelpCircle,
  Lock,
  LayoutDashboard,
  SlidersHorizontal,
  FileDown,
  ZoomIn,
  X,
  Image as ImageIcon,
  Loader2
} from 'lucide-react';
import { ActiveViewType, RekondaGlobalSettings, UserAuth } from '../types/rekonda';
import { downloadBukuPedomanPdf } from '../utils/pdfExport';

interface BukuPedomanViewProps {
  currentUser: UserAuth;
  globalSettings?: RekondaGlobalSettings;
  onNavigateView: (view: ActiveViewType) => void;
  onOpenUserManagement: () => void;
}

interface PreviewImageItem {
  figure: string;
  title: string;
  src: string;
  callouts: { num: number; label: string; desc: string }[];
}

interface GuideSection {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  badge?: string;
  keywords: string[];
  renderContent: () => React.ReactNode;
}

export const BukuPedomanView: React.FC<BukuPedomanViewProps> = ({
  currentUser,
  globalSettings,
  onNavigateView,
  onOpenUserManagement
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSectionId, setActiveSectionId] = useState<string>('all');
  const [selectedPreview, setSelectedPreview] = useState<PreviewImageItem | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const isKabupaten = currentUser.role === 'kabupaten';
  const kabLabel =
    isKabupaten && currentUser.kabupatenKode
      ? `[${currentUser.kabupatenKode}] ${currentUser.kabupatenNama || ''}`
      : 'Kabupaten / Kota (Kalimantan Barat)';

  useEffect(() => {
    if (!selectedPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedPreview]);

  const handleDownloadPdf = async () => {
    if (isGeneratingPdf) return;
    setPdfError(null);
    setIsGeneratingPdf(true);
    try {
      await downloadBukuPedomanPdf({
        kabLabel,
        periodeText: globalSettings?.periodeBannerText
      });
    } catch {
      setPdfError('Gagal membuat file PDF. Silakan coba kembali.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const renderScreenshotCard = (item: PreviewImageItem) => (
    <div className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden shadow-2xs flex flex-col">
      <div className="px-3 py-2 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10.5px] font-mono font-bold bg-slate-800 text-white px-2 py-0.5 rounded shrink-0">
            {item.figure}
          </span>
          <span className="text-xs font-bold text-slate-800 truncate">{item.title}</span>
        </div>
        <button
          type="button"
          onClick={() => setSelectedPreview(item)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white hover:bg-sky-50 text-sky-700 border border-slate-300 hover:border-sky-300 text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
        >
          <ZoomIn className="w-3 h-3" />
          <span>Perbesar</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => setSelectedPreview(item)}
        title="Klik untuk memperbesar screenshot"
        className="group relative bg-slate-900/5 border-b border-slate-200 overflow-hidden cursor-zoom-in text-left"
      >
        <img
          src={item.src}
          alt={item.title}
          loading="lazy"
          className="w-full h-auto max-h-[340px] object-contain mx-auto bg-white transition-transform duration-200 group-hover:scale-[1.01]"
        />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-900/80 text-white text-[10.5px] font-medium opacity-90 group-hover:opacity-100">
          <ImageIcon className="w-3 h-3 text-sky-300" />
          <span>Klik gambar untuk zoom</span>
        </span>
      </button>

      <div className="p-3 bg-white space-y-1.5">
        {item.callouts.map((c) => (
          <div key={c.num} className="flex items-start gap-2 text-xs text-slate-700">
            <span className="w-4.5 h-4.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
              {c.num}
            </span>
            <div>
              <strong className="text-slate-900">{c.label}:</strong>{' '}
              <span className="text-slate-600">{c.desc}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const sections: GuideSection[] = useMemo(
    () => [
      {
        id: 'login_akses',
        number: 'Bab 1',
        title: 'Masuk Akun, Hak Akses & Pengaturan Kata Sandi',
        subtitle:
          'Contoh tampilan Portal Login Admin Kab/Kota, batas hak akses wilayah, serta cara ganti kata sandi mandiri.',
        badge: 'Persiapan',
        keywords: [
          'login',
          'sandi',
          'password',
          'akun',
          'kabupaten',
          'hak akses',
          'kunci',
          'ganti akun',
          'portal'
        ],
        renderContent: () => (
          <div className="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-sky-600" />
                  <span>Langkah Login Admin Kab/Kota</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-700">
                  <li>
                    Pada halaman Portal Login, pastikan tab <strong>Admin Kab/Kota</strong> aktif.
                  </li>
                  <li>
                    Pilih wilayah Anda (misal:{' '}
                    <span className="font-mono font-semibold">[6101] SAMBAS</span> s.d.{' '}
                    <span className="font-mono font-semibold">[6172] KOTA SINGKAWANG</span>).
                  </li>
                  <li>
                    Isi kolom <strong>Kata Sandi</strong> sesuai kredensial resmi, lalu klik{' '}
                    <strong>Buka Aplikasi</strong>.
                  </li>
                </ol>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  <span>Ganti Kata Sandi &amp; Batasan Akses</span>
                </div>
                <ul className="space-y-1.5 text-slate-700">
                  <li className="flex items-start gap-1.5">
                    <span className="text-sky-600 font-bold mt-0.5">•</span>
                    <span>
                      <strong>Ubah Kata Sandi:</strong> Buka{' '}
                      <strong>Manajemen Pengguna &rarr; Kelola Akun</strong> di sidebar lalu klik
                      ikon pensil kuning untuk mengganti kata sandi wilayah Anda.
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-sky-600 font-bold mt-0.5">•</span>
                    <span>
                      <strong>Isolasi Wilayah:</strong> Admin Kab/Kota dapat melihat data provinsi
                      di <em>Rekon Daerah</em>, namun pengeditan status, catatan, dan konfirmasi
                      sewa alat hanya berlaku untuk wilayah miliknya sendiri.
                    </span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="text-slate-400 font-bold mt-0.5">•</span>
                    <span>
                      <strong>Khusus Admin Provinsi:</strong> Upload Excel/Template, Simulasi
                      Ranking, LK Sewa Alat, Dokumen &amp; Arsip, serta Pengaturan Global hanya
                      ditampilkan untuk Admin Provinsi.
                    </span>
                  </li>
                </ul>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {renderScreenshotCard({
                figure: 'Gambar 1.1',
                title: 'Portal Login — Pilihan Wilayah & Kata Sandi Admin Kab/Kota',
                src: '/assets/pedoman/01_login_portal.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Tab Admin Kab/Kota',
                    desc: 'Pilih tab kiri untuk masuk sebagai petugas BPS Kabupaten/Kota.'
                  },
                  {
                    num: 2,
                    label: 'Dropdown Wilayah & Kata Sandi',
                    desc: 'Pilih kode wilayah Anda (contoh [6106] KETAPANG), ketik sandi, lalu klik tombol biru Buka Aplikasi.'
                  }
                ]
              })}

              {renderScreenshotCard({
                figure: 'Gambar 1.2',
                title: 'Menu Kelola Akun — Cek Username & Ubah Kata Sandi Wilayah',
                src: '/assets/pedoman/02_kelola_akun.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Username & Status Akun',
                    desc: 'Menampilkan akun aktif wilayah Anda (contoh admin6106) dengan kata sandi terenkripsi.'
                  },
                  {
                    num: 2,
                    label: 'Ikon Pensil Kuning (Aksi)',
                    desc: 'Klik ikon pensil kuning atau tombol Ubah / Daftarkan Akun untuk mengganti kata sandi secara mandiri.'
                  }
                ]
              })}
            </div>

            {globalSettings?.isRekonLocked && (
              <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 flex items-start gap-2.5 text-amber-950 text-xs">
                <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong>Status Saat Ini Terkunci:</strong> Admin Provinsi sedang mengaktifkan
                  mode <em>Input Terkunci</em>. Perubahan catatan, status rekon, atau konfirmasi
                  sewa sementara dinonaktifkan sampai kunci dibuka kembali.
                </div>
              </div>
            )}
          </div>
        )
      },
      {
        id: 'tabel_anomali',
        number: 'Bab 2',
        title: 'Langkah-Langkah Perbaikan Anomali Rekon (Panduan Bergambar)',
        subtitle:
          'Alur lengkap menyaring Tabel Anomali, memeriksa rincian harga responden, menulis justifikasi/perbaikan, hingga menandai Rekon Selesai.',
        badge: 'Tugas Utama',
        keywords: [
          'anomali',
          'cv',
          'rasio',
          'justifikasi',
          'catatan',
          'perbaikan',
          'status rekon',
          'rekon selesai',
          'belum rekon',
          'jenis kuesioner'
        ],
        renderContent: () => (
          <div className="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
            <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3.5">
              <div className="font-bold text-amber-950 mb-1.5 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Kriteria Otomatis Komoditas Masuk ke Tabel Anomali</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="bg-white rounded border border-amber-200/80 p-2.5">
                  <div className="font-bold text-amber-900">1. Anomali CV (&gt; 20%)</div>
                  <p className="text-slate-600 mt-0.5">
                    Koefisien Variasi harga antar responden survei di kab/kota melebihi 20%.
                  </p>
                </div>
                <div className="bg-white rounded border border-amber-200/80 p-2.5">
                  <div className="font-bold text-rose-800">2. Anomali Rasio (&lt; 80% / &gt; 120%)</div>
                  <p className="text-slate-600 mt-0.5">
                    Rata-rata Harga 2027 naik lebih dari 20% atau turun lebih dari 20% terhadap Harga
                    2026.
                  </p>
                </div>
                <div className="bg-white rounded border border-amber-200/80 p-2.5">
                  <div className="font-bold text-slate-900">3. Anomali Ganda (CV &amp; Rasio)</div>
                  <p className="text-slate-600 mt-0.5">
                    Kedua batas toleransi CV dan Rasio terpicu sekaligus pada komoditas tersebut.
                  </p>
                </div>
              </div>
            </div>

            {/* Step 1 + Screenshot */}
            <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-extrabold text-[11px]">
                  Langkah 1
                </span>
                <h3 className="font-bold text-slate-900 text-sm">
                  Buka &amp; Saring Daftar di Tabel Anomali Rekon
                </h3>
              </div>
              <p className="text-slate-600">
                Klik menu <strong>Tabel Anomali Rekon</strong> pada sidebar kiri. Kolom{' '}
                <strong>Kabupaten / Kota</strong> otomatis terkunci ke wilayah login Anda. Gunakan
                filter <strong>Jenis Kuesioner</strong> (<em>Material Natural</em>,{' '}
                <em>Material Pabrikan</em>, atau <em>Sewa Alat Berat &amp; Upah</em>),{' '}
                <strong>Kriteria Anomali</strong>, dan <strong>Status Rekon: Belum Rekon</strong>,
                lalu klik tombol biru ikon mata (<Eye className="w-3.5 h-3.5 inline text-sky-600" />)
                di kolom Aksi untuk memeriksa detailnya.
              </p>
              {renderScreenshotCard({
                figure: 'Gambar 2.1',
                title: 'Tabel Anomali Rekon — Filter Jenis Kuesioner & Tombol Detail',
                src: '/assets/pedoman/03_tabel_anomali.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Filter Jenis Kuesioner & Wilayah Terkunci',
                    desc: 'Pilih kategori kuesioner untuk memfokuskan komoditas, sementara kolom Kab/Kota terkunci otomatis sesuai akun Anda.'
                  },
                  {
                    num: 2,
                    label: 'Dropdown Status Rekon & Kolom Aksi (Ikon Mata)',
                    desc: 'Klik ikon mata biru untuk membuka rincian responden sebelum mengubah status menjadi Rekon Selesai.'
                  }
                ]
              })}
            </div>

            {/* Step 2 + Screenshot */}
            <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-sky-600 text-white font-extrabold text-[11px]">
                  Langkah 2
                </span>
                <h3 className="font-bold text-slate-900 text-sm">
                  Periksa Rincian Harga Tiap Responden di Detail Rekonda
                </h3>
              </div>
              <p className="text-slate-600">
                Di jendela <strong>Detail Rekonda</strong>, cek toko atau responden mana yang memicu
                lonjakan/penurunan harga dari <strong>TW III &rsquo;26</strong> hingga{' '}
                <strong>TW II &rsquo;27</strong>, bandingkan dengan <strong>Harga &rsquo;26</strong>,
                dan manfaatkan filter <strong>Merek</strong> serta <strong>Status &rsquo;26</strong>.
              </p>
              {renderScreenshotCard({
                figure: 'Gambar 2.2',
                title: 'Detail Rekonda — Perbandingan Harga Responden per Triwulan',
                src: '/assets/pedoman/04_detail_rekonda.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Ringkasan Komoditas Atas',
                    desc: 'Menampilkan Harga 2027, Harga 2026, Rasio, CV, serta Merek Terbanyak pada wilayah tersebut.'
                  },
                  {
                    num: 2,
                    label: 'Filter Merek, Status 26 & Daftar Responden',
                    desc: 'Periksa baris tiap toko/responden dan label status di bawah Harga 26 (Final 26 vs Webentry Non-Final).'
                  }
                ]
              })}
            </div>

            {/* Step 3 & 4 + Screenshot */}
            <div className="border border-slate-200 rounded-xl p-3.5 sm:p-4 space-y-3 bg-white">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-extrabold text-[11px]">
                  Langkah 3 &amp; 4
                </span>
                <h3 className="font-bold text-slate-900 text-sm">
                  Isi Catatan Perbaikan / Justifikasi &amp; Tandai Rekon Selesai
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3">
                  <div className="font-bold text-emerald-900 mb-1">
                    A. Jika Harga Valid Sesuai Kondisi Pasar
                  </div>
                  <p className="text-slate-700">
                    Klik ikon <strong>pensil kuning</strong> pada kotak{' '}
                    <strong>Catatan Lapangan &amp; Rekon</strong>, tuliskan alasan teknis lapangan
                    (misal kenaikan angkutan, ganti stok merek, atau perbedaan tahun lalu), klik{' '}
                    <strong>Simpan Catatan</strong>, lalu tekan tombol kuning{' '}
                    <strong>Tandai Rekon Selesai</strong>.
                  </p>
                </div>
                <div className="bg-rose-50/70 border border-rose-200 rounded-lg p-3">
                  <div className="font-bold text-rose-900 mb-1">
                    B. Jika Ditemukan Kesalahan Input Harga / Responden
                  </div>
                  <p className="text-slate-700">
                    Tuliskan nilai koreksi yang benar pada kotak{' '}
                    <strong>Catatan Lapangan &amp; Rekon</strong> (misal:{' '}
                    <em>&ldquo;Mohon koreksi harga TW IV responden X menjadi Rp 65.000&rdquo;</em>)
                    lalu klik <strong>Simpan Catatan</strong> dan laporkan ke{' '}
                    <strong>Admin Provinsi</strong> agar data master diperbarui.
                  </p>
                </div>
              </div>
              {renderScreenshotCard({
                figure: 'Gambar 2.3',
                title: 'Mode Edit Catatan Lapangan & Tombol Tandai Rekon Selesai',
                src: '/assets/pedoman/04b_perbaikan_catatan_rekon.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Ikon Pensil Kuning & Kotak Catatan',
                    desc: 'Klik pensil kuning untuk membuka kolom teks justifikasi atau catatan usulan perbaikan harga.'
                  },
                  {
                    num: 2,
                    label: 'Tombol Simpan Catatan (Biru)',
                    desc: 'Wajib diklik agar isi catatan lapangan tersimpan permanen ke server.'
                  },
                  {
                    num: 3,
                    label: 'Tombol Tandai Rekon Selesai (Kuning)',
                    desc: 'Klik setelah pengecekan tuntas untuk mengubah status komoditas ini menjadi Rekon Selesai.'
                  }
                ]
              })}
            </div>
          </div>
        )
      },
      {
        id: 'final_merek_acuan',
        number: 'Bab 3',
        title: "Memahami Basis '26 vs '27, Final '26 & Merek Acuan",
        subtitle:
          "Cara membaca penanda Final '26, Webentry (Non-Final), +N non-final '26, dan dropdown Basis Hitung agar perbandingan akurat.",
        badge: 'Analisis',
        keywords: [
          'final',
          'webentry',
          'merek acuan',
          'apple to apple',
          'basis hitung',
          'rasio',
          '2026',
          'non-final'
        ],
        renderContent: () => (
          <div className="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
            <p>
              Kadang rasio komoditas di tabel utama tampak turun atau naik walaupun harga
              responden terlihat stabil. Penyebabnya adalah perbedaan cakupan responden antara data{' '}
              <strong>final IKK 2026</strong> dan seluruh responden pengumpulan{' '}
              <strong>2027</strong>:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <div className="text-[11px] font-semibold text-emerald-700">Final &rsquo;26</div>
                <p className="text-[11.5px] text-slate-600 mt-1">
                  Responden dan mereknya ikut dihitung pada hasil final IKK Rekonda 2026.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <div className="text-[11px] font-semibold text-amber-700">
                  Webentry (Non-Final)
                </div>
                <p className="text-[11.5px] text-slate-600 mt-1">
                  Tahun lalu hanya tercatat di Webentry dan tidak ikut hitungan final 2026, namun
                  tetap masuk pengumpulan 2027.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <div className="text-[11px] font-semibold text-amber-700">Non-Acuan &rsquo;26</div>
                <p className="text-[11.5px] text-slate-600 mt-1">
                  Merek responden berbeda dengan <em>Merek Acuan</em> pada finalisasi tahun lalu.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-white">
                <div className="text-[11px] font-semibold text-slate-500">Baru &rsquo;27</div>
                <p className="text-[11.5px] text-slate-600 mt-1">
                  Responden baru pada pengumpulan berjalan yang belum ada di database 2026.
                </p>
              </div>
            </div>

            <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg p-3.5 space-y-1.5">
              <div className="font-bold text-indigo-950 flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-indigo-600" />
                <span>Menggunakan Dropdown &ldquo;Basis Hitung&rdquo; (Tanpa Menghapus Data)</span>
              </div>
              <ul className="list-disc list-inside text-xs text-indigo-950/90 space-y-1">
                <li>
                  <strong>Semua Responden &rsquo;27:</strong> mode default seluruh responden survei
                  dengan penanda halus <span className="text-amber-700 font-medium">+N non-final &rsquo;26</span>.
                </li>
                <li>
                  <strong>Filter Merek Acuan &rsquo;26:</strong> menghitung rata-rata sementara khusus
                  responden dengan merek yang sama seperti Merek Acuan final 2026.
                </li>
                <li>
                  <strong>Apple-to-Apple (Final &rsquo;26):</strong> menghitung rata-rata sementara
                  khusus responden yang ikut finalisasi 2026 agar perbandingan setara.
                </li>
              </ul>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {renderScreenshotCard({
                figure: 'Gambar 3.1',
                title: "Strip Basis '26 vs '27 & Penanda Webentry di Detail Rekonda",
                src: '/assets/pedoman/05b_basis_hitung_analisis.png',
                callouts: [
                  {
                    num: 1,
                    label: "Strip Basis '26 vs '27",
                    desc: 'Merangkum jumlah responden Final 26, Webentry, serta merek acuan 2026 dengan tombol filter cepat di kanan.'
                  },
                  {
                    num: 2,
                    label: "Label di Bawah Harga '26",
                    desc: 'Menandai secara bersih apakah baris tersebut Final 26 atau Webentry (Non-Final).'
                  }
                ]
              })}

              {renderScreenshotCard({
                figure: 'Gambar 3.2',
                title: 'Toolbar Basis Hitung & Penanda +N non-final 26 di Rekon Daerah',
                src: '/assets/pedoman/05_rekon_daerah_basis_hitung.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Dropdown Basis Hitung',
                    desc: 'Ganti mode perbandingan (Semua Responden / Filter Merek Acuan / Apple-to-Apple) secara instan tanpa mengubah data asli.'
                  },
                  {
                    num: 2,
                    label: "Keterangan +N non-final '26",
                    desc: 'Menginformasikan jumlah entri yang tahun lalu berstatus non-final namun dihitung pada survei 2027.'
                  }
                ]
              })}
            </div>
          </div>
        )
      },
      {
        id: 'sewa_alat',
        number: 'Bab 4',
        title: 'Konfirmasi Sewa Alat Berat & Genset (Kode 5101 – 5803)',
        subtitle:
          'Contoh layar konfirmasi Sewa Murni vs All-In per responden di komoditas sewa alat berat dan generator set.',
        badge: 'Khusus 5101–5803',
        keywords: [
          'sewa alat',
          'excavator',
          'buldozer',
          'genset',
          'sewa murni',
          'all-in',
          'all in',
          'lk',
          '5101',
          '5803'
        ],
        renderContent: () => (
          <div className="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
            <p>
              Untuk kelompok komoditas <strong>Sewa Alat Berat &amp; Genset (kode 5101 s.d. 5803)</strong>,
              dalam satu kab/kota bisa terdapat campuran responden <strong>Sewa Murni</strong> dan
              paket <strong>All-In</strong> (termasuk BBM/solar, pelumas, operator, atau mobilisasi).
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="border border-slate-200 rounded-lg p-3.5 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Wrench className="w-4 h-4 text-amber-600" />
                  <span>Langkah Konfirmasi Admin Kab/Kota:</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-700">
                  <li>
                    Buka komoditas kode <strong>5101–5803</strong> di <em>Rekon Daerah</em> atau
                    klik ikon mata di <em>Tabel Anomali</em>.
                  </li>
                  <li>
                    Pada kolom <strong>Jenis Sewa</strong> di tiap baris responden, pilih{' '}
                    <strong className="text-emerald-700">&#10003; Sewa Murni</strong> atau{' '}
                    <strong className="text-amber-800">&#9881; All-In</strong>.
                  </li>
                  <li>
                    Bila seluruh responden wilayah Anda seragam, gunakan tombol cepat{' '}
                    <strong>Semua Sewa Murni</strong> atau <strong>Semua All-In</strong> di panel
                    kuning atas.
                  </li>
                </ol>
              </div>

              <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70 space-y-2">
                <div className="font-bold text-slate-900">Proses Lanjutan &amp; Perhitungan LK:</div>
                <ul className="space-y-1.5 text-slate-700">
                  <li>
                    • Responden berstatus <strong>All-In</strong> menampilkan tanda{' '}
                    <em>Menunggu LK</em> hingga <strong>Admin Provinsi</strong> memisahkan
                    komponen biaya pada <em>LK Sewa Alat</em>.
                  </li>
                  <li>
                    • Setelah diterapkan Admin Provinsi, harga otomatis berubah menjadi nilai{' '}
                    <strong>LK Murni</strong> (setara 200 jam).
                  </li>
                  <li>
                    • Nilai <strong>Harga 2027, CV, dan Rasio</strong> pada tabel utama otomatis
                    dihitung penuh begitu <strong>seluruh responden</strong> berstatus siap murni.
                  </li>
                </ul>
              </div>
            </div>

            {renderScreenshotCard({
              figure: 'Gambar 4.1',
              title: 'Panel Konfirmasi Sewa Alat per Responden (Kode 5101 – 5803)',
              src: '/assets/pedoman/06_sewa_alat_konfirmasi.png',
              callouts: [
                {
                  num: 1,
                  label: 'Panel Kuning Status Kesiapan & Tombol Cepat',
                  desc: 'Menampilkan progres Siap Murni (mis. 0/2) serta tombol cepat Semua Sewa Murni / Semua All-In.'
                },
                {
                  num: 2,
                  label: 'Dropdown Kolom Jenis Sewa',
                  desc: 'Pilih Sewa Murni atau All-In di tiap baris responden agar Admin Provinsi dapat memproses LK dengan tepat.'
                }
              ]
            })}
          </div>
        )
      },
      {
        id: 'rekon_ekspor',
        number: 'Bab 5',
        title: 'Menu Rekon Daerah, Grafik, Ekspor Excel/PDF & Penyesuaian Layar',
        subtitle:
          'Menelusuri 89 komoditas, membaca Grafik Provinsi, mengunduh Excel/PDF, dan mengatur tampilan untuk laptop maupun HP.',
        keywords: [
          'rekon daerah',
          'grafik',
          'excel',
          'unduh',
          'cetak',
          'pdf',
          'tampilan',
          'hp',
          'layar',
          'mobile'
        ],
        renderContent: () => (
          <div className="space-y-4 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <LayoutDashboard className="w-4 h-4 text-rose-600" />
                  <span>Navigasi Komoditas &amp; Grafik</span>
                </div>
                <p className="text-slate-600">
                  Pilih komoditas dari 89 item menggunakan dropdown atau tombol{' '}
                  <strong>Sebelumnya / Selanjutnya</strong>. Klik batang grafik untuk langsung
                  membuka <em>Detail Rekonda</em> wilayah tersebut.
                </p>
              </div>

              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>Unduh Excel &amp; Cetak PDF</span>
                </div>
                <p className="text-slate-600">
                  Gunakan tombol <strong>Excel / Cetak</strong> pada tabel untuk unduh per
                  komoditas, atau menu <strong>Ekspor Data Seluruh</strong> di sidebar untuk
                  mengunduh rekap 89 kualitas dan seluruh responden (<code>.xlsx</code>).
                </p>
              </div>

              <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-4 h-4 text-sky-600" />
                  <span>Sesuaikan Tampilan (HP / Laptop)</span>
                </div>
                <p className="text-slate-600">
                  Klik <strong>Sesuaikan Tampilan</strong> di sidebar untuk memilih preset
                  perangkat, kerapatan baris (<em>Ringkas / Standar / Lapang</em>), dan ukuran teks.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {renderScreenshotCard({
                figure: 'Gambar 5.1',
                title: 'Grafik Perbandingan 14 Kab/Kota & Menu Ekspor Sidebar',
                src: '/assets/pedoman/05c_grafik_rekon.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Grafik Batang & Garis Rata-Rata Provinsi',
                    desc: 'Membandingkan harga seluruh 14 kab/kota; klik batang manapun untuk membuka rincian responden.'
                  },
                  {
                    num: 2,
                    label: 'Sidebar Ekspor Data Seluruh',
                    desc: 'Unduh Excel Seluruh Kualitas (89 item) atau Seluruh Responden dalam satu klik.'
                  }
                ]
              })}

              {renderScreenshotCard({
                figure: 'Gambar 5.2',
                title: 'Dialog Penyesuaian Tampilan (Display Adjuster)',
                src: '/assets/pedoman/07_sesuaikan_tampilan.png',
                callouts: [
                  {
                    num: 1,
                    label: 'Pilihan Cepat Perangkat',
                    desc: 'Pilih Smartphone, Tablet, Laptop, atau Layar Lebar sesuai perangkat yang dipakai.'
                  },
                  {
                    num: 2,
                    label: 'Kerapatan, Skala Teks & Lebar Layar',
                    desc: 'Atur Ringkas/Standar/Lapang dan skala zoom, lalu klik Terapkan.'
                  }
                ]
              })}
            </div>
          </div>
        )
      },
      {
        id: 'faq',
        number: 'Bab 6',
        title: 'Tanya Jawab Singkat (FAQ)',
        subtitle: 'Jawaban cepat kendala umum yang sering ditemui Admin Kab/Kota saat rekonsiliasi.',
        keywords: [
          'faq',
          'tanya',
          'bantuan',
          'salah input',
          'hapus',
          'tambah responden',
          'simpan',
          'otomatis',
          'sync'
        ],
        renderContent: () => (
          <div className="space-y-2.5 text-xs sm:text-[13px] text-slate-700">
            <div className="border border-slate-200 rounded-lg p-3">
              <div className="font-bold text-slate-900">
                1. Apakah saya perlu menekan tombol simpan global setelah mengubah Status Rekon atau
                Catatan?
              </div>
              <p className="text-slate-600 mt-1">
                Untuk catatan di <em>Detail Rekonda</em>, klik <strong>Simpan Catatan</strong>.
                Untuk <em>Status Rekon</em> dan pilihan <em>Jenis Sewa</em>, perubahan langsung
                tersimpan otomatis ke cloud Supabase dan tampil real-time di perangkat Admin
                Provinsi maupun Kab/Kota lain.
              </p>
            </div>

            <div className="border border-slate-200 rounded-lg p-3">
              <div className="font-bold text-slate-900">
                2. Mengapa kolom TW I &rsquo;27 dan TW II &rsquo;27 masih bertanda strip (-)?
              </div>
              <p className="text-slate-600 mt-1">
                Kolom triwulan menyesuaikan data aktual yang sudah diunggah. Tanda strip (
                <code>-</code>) berarti periode triwulan tersebut belum memiliki entri data.
              </p>
            </div>

            <div className="border border-slate-200 rounded-lg p-3">
              <div className="font-bold text-slate-900">
                3. Bagaimana jika ditemukan kesalahan input harga atau perlu menambah/menghapus
                responden?
              </div>
              <p className="text-slate-600 mt-1">
                Penambahan, pengeditan angka harga mentah, penghapusan responden, serta unggah ulang
                Excel master dikelola oleh <strong>Admin Provinsi</strong>. Tuliskan usulan
                koreksi secara jelas pada kolom <strong>Catatan Lapangan &amp; Rekon</strong> lalu
                koordinasikan dengan Admin Provinsi.
              </p>
            </div>
          </div>
        )
      }
    ],
    [globalSettings?.isRekonLocked]
  );

  const visibleSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sections.filter((sec) => {
      if (activeSectionId !== 'all' && sec.id !== activeSectionId) return false;
      if (!q) return true;
      return (
        sec.number.toLowerCase().includes(q) ||
        sec.title.toLowerCase().includes(q) ||
        sec.subtitle.toLowerCase().includes(q) ||
        sec.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [sections, searchQuery, activeSectionId]);

  return (
    <div className="w-full space-y-4">
      {/* Top Banner */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-sky-900 px-4 sm:px-6 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-sky-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  Buku Pedoman Penggunaan REKONDA
                </h1>
                <span className="text-[10.5px] font-bold bg-sky-500/25 text-sky-200 border border-sky-400/30 px-2 py-0.5 rounded-full">
                  Panduan Bergambar Admin Kab/Kota
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Panduan visual beserta contoh screenshot fitur &amp; langkah perbaikan untuk{' '}
                <strong>{kabLabel}</strong> — periode{' '}
                {globalSettings?.periodeBannerText || 'TW III/IV 2026 s/d TW I/II 2027'}.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
            <button
              type="button"
              onClick={() => onNavigateView('anomali_rekon')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors cursor-pointer shadow-xs"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Buka Tabel Anomali</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isGeneratingPdf}
              title="Unduh Buku Pedoman lengkap dengan screenshot dalam format PDF"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-60 text-white text-xs font-semibold border border-slate-600 transition-colors cursor-pointer"
            >
              {isGeneratingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>{isGeneratingPdf ? 'Menyiapkan PDF...' : 'Unduh PDF'}</span>
            </button>
          </div>
        </div>

        {pdfError && (
          <div className="px-4 sm:px-6 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
            {pdfError}
          </div>
        )}

        {/* Quick Ringkas Checklist Kerja Admin Kab/Kota */}
        <div className="p-4 sm:px-6 bg-slate-50/70 border-b border-slate-200">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Ringkasan Alur Kerja Harian Admin Kab/Kota (Klik gambar pada tiap bab untuk zoom)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-sky-100 text-sky-800 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <div className="font-bold text-slate-800">Login Kode Wilayah</div>
                <div className="text-[11px] text-slate-500">Masuk sesuai kode kab/kota Anda.</div>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                2
              </span>
              <div>
                <div className="font-bold text-slate-800">Cek Tabel Anomali</div>
                <div className="text-[11px] text-slate-500">
                  Saring Jenis Kuesioner &amp; status Belum Rekon.
                </div>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                3
              </span>
              <div>
                <div className="font-bold text-slate-800">Periksa &amp; Isi Catatan</div>
                <div className="text-[11px] text-slate-500">
                  Konfirmasi Sewa (5101–5803) &amp; simpan justifikasi.
                </div>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[11px] flex items-center justify-center shrink-0">
                4
              </span>
              <div>
                <div className="font-bold text-slate-800">Tandai Rekon Selesai</div>
                <div className="text-[11px] text-slate-500">
                  Status otomatis tersinkron ke Provinsi.
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Search & Quick Chapter Filter */}
        <div className="p-3 sm:px-6 bg-white flex flex-col md:flex-row md:items-center justify-between gap-2.5 print:hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveSectionId('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                activeSectionId === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Semua Bab
            </button>
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSectionId(s.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeSectionId === s.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {s.number}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari topik (mis. sewa alat, rasio)..."
              className="w-full bg-slate-50 border border-slate-300 rounded-lg pl-3 pr-8 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Sections List */}
      {visibleSections.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
          <HelpCircle className="w-6 h-6 text-slate-400 mx-auto mb-2" />
          Tidak ada topik pedoman yang cocok dengan pencarian &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleSections.map((sec) => (
            <section
              key={sec.id}
              className="bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden break-inside-avoid"
            >
              <div className="px-4 sm:px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-mono font-bold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded">
                      {sec.number}
                    </span>
                    <h2 className="text-sm sm:text-base font-bold text-slate-900">{sec.title}</h2>
                    {sec.badge && (
                      <span className="text-[10px] font-bold bg-slate-200/80 text-slate-700 px-2 py-0.5 rounded-full">
                        {sec.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-slate-500 mt-0.5">{sec.subtitle}</p>
                </div>
              </div>
              <div className="p-4 sm:px-6 sm:py-4">{sec.renderContent()}</div>
            </section>
          ))}
        </div>
      )}

      {/* Quick Action Footer */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2.5 text-xs text-slate-600">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            Siap melanjutkan rekonsiliasi wilayah? Pilih tindakan cepat di sebelah kanan.
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenUserManagement}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold border border-slate-300 transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-600" />
            <span>Ganti Sandi Akun</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('rekon_daerah')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold border border-slate-300 transition-colors cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5 text-sky-600" />
            <span>Ke Rekon Daerah</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('anomali_rekon')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            <span>Mulai Cek Anomali</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Screenshot Lightbox Modal */}
      {selectedPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
          onClick={() => setSelectedPreview(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-mono font-bold bg-sky-500/30 border border-sky-400/40 text-sky-200 px-2 py-0.5 rounded shrink-0">
                  {selectedPreview.figure}
                </span>
                <span className="text-xs sm:text-sm font-bold truncate">
                  {selectedPreview.title}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPreview(null)}
                title="Tutup pratinjau (Esc)"
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 sm:p-4 overflow-y-auto bg-slate-100 space-y-3">
              <img
                src={selectedPreview.src}
                alt={selectedPreview.title}
                className="w-full h-auto rounded-lg border border-slate-300 shadow-sm bg-white"
              />
              <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                {selectedPreview.callouts.map((c) => (
                  <div key={c.num} className="flex items-start gap-2 text-xs text-slate-700">
                    <span className="w-5 h-5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[10.5px] flex items-center justify-center shrink-0">
                      {c.num}
                    </span>
                    <div>
                      <strong className="text-slate-900">{c.label}:</strong>{' '}
                      <span className="text-slate-600">{c.desc}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
