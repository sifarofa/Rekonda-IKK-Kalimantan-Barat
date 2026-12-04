export interface RespondenData {
  id: string;
  tahun: number;      // 2026, 2027 (atau 2025 untuk data tahun lalu)
  triwulan: number;   // 1, 2, 3, 4
  nama: string;       // Nama toko / distributor
  merk: string;       // Merek / kualitas spesifik
  harga: number;      // Harga riil transaksi (otomatis terupdate ke Sewa Murni jika dihitung via LK)
  tipeSewa?: TipeSewaAlat;
  lkSewaAlat?: LkSewaAlatData;
}

export type StatusRekon =
  | 'belum_rekon'
  | 'konfirmasi_lapangan'
  | 'anomali_terjustifikasi'
  | 'rekon_selesai';

export type TipeSewaAlat = 'belum_konfirmasi' | 'sewa_murni' | 'all_in';

export interface LkSewaAlatData {
  mode: 'alat_berat' | 'genset_bulanan' | 'genset_harian';
  hpLapangan: number;
  biayaAllInBulan: number;
  adjustPajakProfitPct: number;
  biayaMobilisasi: number;
  hargaSolar: number;
  hargaPelumas: number;
  biayaOperatorHari: number;
  includeWorkshop: boolean;
  kapasitasKva?: number;
  tarifAllInGenset?: number;
  jamPerHari?: number;
  hariPerBulan?: number;
  pembantuOperatorHari?: number;
  hargaAwalSebelumLk?: number;
  hasilSewaMurniJam: number;
  hasilSewaMurniBulan: number;
  updatedAt?: string;
}

export interface MerekRekonStatusEntry {
  statusRekon: StatusRekon;
  catatan: string;
  isVerified?: boolean;
  updatedAt?: string;
}

export interface KabupatenRekon {
  id: string;
  kode: string;
  nama: string;
  
  // Data Tahun Berjalan (IKK 2027: TW III 2026 s/d TW II 2027)
  harga2027: number;        // Rata-rata tahun berjalan (dari TW yang tersedia)
  hargaTw3_2026: number;
  hargaTw4_2026: number;
  hargaTw1_2027: number;
  hargaTw2_2027: number;
  
  // Variasi & Merek
  koefisienVariasi: number; // CV variasi harga antar responden di kab/kota (tahun berjalan)
  namaKualitas: string;    // Merek yang paling banyak muncul (mode)
  
  // Data Tahun Lalu (Base: TW III 2025, TW IV 2025, TW I 2026, TW II 2026 dari rekonda26)
  harga2026: number;        // Rata-rata tahun lalu (sheet rekonda26)
  hargaTw3_2025: number;
  hargaTw4_2025: number;
  hargaTw1_2026: number;
  hargaTw2_2026: number;
  
  // Rasio & Catatan
  rasio: number;            // (Harga 2027 / Harga 2026) * 100
  catatan: string;          // Catatan lapangan / justifikasi
  
  // Anomali & Rekon
  statusRekon: StatusRekon;
  aksiRekon?: string;       // Tindak lanjut / konfirmasi yang dilakukan
  isVerified?: boolean;
  merekRekonStatus?: Record<string, MerekRekonStatusEntry>;
  
  // Konfirmasi & Lembar Kerja Penghitungan Sewa Alat (Kode 5101 - 5803)
  tipeSewa?: TipeSewaAlat;
  lkSewaAlat?: LkSewaAlatData;

  // Merek acuan & daftar responden yang ikut finalisasi IKK Rekonda 2026 (opsional)
  merekAcuan2026?: string[];
  finalRespondents2026?: string[];

  // Responden mikro
  respondents: RespondenData[];
}

export interface Komoditas {
  kode: string;
  nama: string;
  satuan: string;
  kategori: string;
}

export interface CommodityMetaOverride {
  kode: string;
  nama: string;
  satuan?: string;
  kategori?: string;
}

export interface Provinsi {
  kode: string;
  nama: string;
  kabupatenList: string[];
}

export type UserRole = 'pemilik' | 'kabupaten' | 'tamu';

export interface UserAuth {
  isLoggedIn: boolean;
  email: string | null;
  name: string | null;
  isOwner: boolean; // true if role === 'pemilik' or email === 'harga6100@gmail.com'
  role: UserRole;
  kabupatenKode?: string | null; // e.g. '6101', '6106'
  kabupatenNama?: string | null; // e.g. 'SAMBAS', 'KETAPANG'
}


export type DisplayDensity = 'compact' | 'normal' | 'comfortable';
export type DisplayScale = 'small' | 'normal' | 'large';
export type DisplayWidth = 'contained' | 'full';

export interface DisplaySettings {
  density: DisplayDensity;
  scale: DisplayScale;
  width: DisplayWidth;
}

export type ActiveTriwulanKey = 'III-2026' | 'IV-2026' | 'I-2027' | 'II-2027';

export interface RekondaGlobalSettings {
  defaultTriwulanAktif: ActiveTriwulanKey;
  periodeBannerText: string;
  isRekonLocked: boolean;
  allowKabKotaEditAnomali: boolean;
  allowKabKotaKonfSewa: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export type ActiveViewType =
  | 'rekon_daerah'
  | 'anomali_rekon'
  | 'simulasi_ranking'
  | 'dokumen_arsip'
  | 'buku_pedoman'
  | 'referensi_dimensi';

export type ComparisonMode = 'all' | 'merek_acuan' | 'apple_to_apple';

export const DEFAULT_GLOBAL_SETTINGS: RekondaGlobalSettings = {
  defaultTriwulanAktif: 'IV-2026',
  periodeBannerText: 'TW III/IV 2026 s/d TW I/II 2027',
  isRekonLocked: false,
  allowKabKotaEditAnomali: true,
  allowKabKotaKonfSewa: true
};
