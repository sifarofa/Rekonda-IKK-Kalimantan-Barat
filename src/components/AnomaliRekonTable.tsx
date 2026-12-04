import React, { useState, useMemo, useEffect } from 'react';
import {
  FileSpreadsheet,
  Printer,
  AlertTriangle,
  Save,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Eye,
  Check,
  ShieldCheck,
  Building2,
  Lock,
  BarChart3,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  Filter,
  Calculator,
  Layers,
  Pencil,
  X
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  ComparisonMode,
  KabupatenRekon,
  StatusRekon,
  TipeSewaAlat,
  UserAuth,
  Komoditas,
  Provinsi,
  DisplayDensity
} from '../types/rekonda';
import { formatRupiahNumber, formatRupiahCurrency, formatPercent } from '../utils/formatters';
import { isSewaAlatKomoditas, getSewaAlatKabStatus } from '../utils/sewaAlatCalculator';
import {
  ProjectedKabupatenRekon,
  projectKabupatenByComparisonMode,
  projectKabupatenBrandsForAnomali,
  Harga2026Source,
  cleanAutoCatatan
} from '../utils/rekonComparison';
import { downloadAnomaliRekonPdf } from '../utils/pdfExport';
import { KABUPATEN_KALBAR_LIST } from '../data/kabupatenList';

export type AnomaliGranularityMode = 'merek' | 'kabupaten';

interface AnomaliItem {
  id: string;
  dbKey: string;
  komoditas: Komoditas;
  kabupaten: ProjectedKabupatenRekon;
  rawKabupaten: KabupatenRekon;
  brandKey: string;
  brandLabel: string;
  isSingleBrandKab: boolean;
  isPreservedSummaryRow?: boolean;
  matchesMerekAcuan: boolean;
  sumber2026: Harga2026Source;
  respondentCount: number;
  statusOrigin: 'brand' | 'inherited_kab' | 'default';
  isCVAnomaly: boolean;
  isRasioAnomaly: boolean;
  anomalyType:
    | 'Ganda (CV & Rasio)'
    | 'CV Tinggi (> 20%)'
    | 'Rasio Ekstrem (< 80% / > 120%)'
    | 'Terkonfirmasi (Gabungan)';
}

interface AnomaliRekonTableProps {
  database: Record<string, KabupatenRekon[]>;
  komoditasList: Komoditas[];
  provinsi: Provinsi;
  selectedKomoditas: Komoditas;
  currentUser: UserAuth;
  onOpenAuth: () => void;
  onUpdateAnomali: (
    key: string,
    kabupatenId: string,
    status: StatusRekon,
    catatan: string,
    merkKey?: string
  ) => void;
  onOpenDetail: (kab: KabupatenRekon, komoditas: Komoditas, initialMerk?: string) => void;
  onOpenLkSewaAlat?: (komKode: string, kabKode: string) => void;
  onChangeTipeSewa?: (dbKey: string, kabKode: string, nextTipe: TipeSewaAlat) => void;
  comparisonMode?: ComparisonMode;
  onChangeComparisonMode?: (mode: ComparisonMode) => void;
  density?: DisplayDensity;
}

type SortField =
  | 'komoditasKode'
  | 'komoditasNama'
  | 'kabupatenKode'
  | 'kabupatenNama'
  | 'harga2027'
  | 'harga2026'
  | 'rasio'
  | 'koefisienVariasi'
  | 'statusRekon';

export const AnomaliRekonTable: React.FC<AnomaliRekonTableProps> = ({
  database,
  komoditasList,
  provinsi,
  selectedKomoditas,
  currentUser,
  onOpenAuth,
  onUpdateAnomali,
  onOpenDetail,
  onOpenLkSewaAlat,
  onChangeTipeSewa,
  comparisonMode = 'all',
  onChangeComparisonMode,
  density = 'normal'
}) => {
  // Determine role isolation
  const isKabupatenRole = currentUser.role === 'kabupaten' && !!currentUser.kabupatenKode;
  const isPemilik = currentUser.role === 'pemilik' || currentUser.isOwner;

  // Filters
  const [jenisKuesionerFilter, setJenisKuesionerFilter] = useState<string>('all');
  const [selectedKomoditasFilter, setSelectedKomoditasFilter] = useState<string>('all');
  const [selectedKabupatenFilter, setSelectedKabupatenFilter] = useState<string>(
    isKabupatenRole && currentUser.kabupatenKode ? currentUser.kabupatenKode : 'all'
  );
  const [anomalyTypeFilter, setAnomalyTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Available Jenis Kuesioner categories in canonical order
  const availableJenisKuesioner = useMemo(() => {
    const canonicalOrder = [
      'Material Natural dan Produk Lanjutannya',
      'Material Pabrikan',
      'Sewa Alat Berat dan Upah Jasa Konstruksi'
    ];
    const unique = Array.from(
      new Set(komoditasList.map((k) => (k.kategori || '').trim()).filter(Boolean))
    );
    return unique.sort((a, b) => {
      const ia = canonicalOrder.indexOf(a);
      const ib = canonicalOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [komoditasList]);

  // Cascading komoditas options based on active Jenis Kuesioner
  const filteredKomoditasOptions = useMemo(() => {
    if (jenisKuesionerFilter === 'all') return komoditasList;
    return komoditasList.filter((k) => (k.kategori || '').trim() === jenisKuesionerFilter);
  }, [komoditasList, jenisKuesionerFilter]);

  // Reset commodity selection if it does not belong to newly chosen Jenis Kuesioner
  useEffect(() => {
    if (jenisKuesionerFilter !== 'all' && selectedKomoditasFilter !== 'all') {
      const stillValid = komoditasList.some(
        (k) => k.kode === selectedKomoditasFilter && (k.kategori || '').trim() === jenisKuesionerFilter
      );
      if (!stillValid) {
        setSelectedKomoditasFilter('all');
      }
    }
  }, [jenisKuesionerFilter, selectedKomoditasFilter, komoditasList]);

  // Monitoring panel state for Pemilik
  const [showMonitoringPanel, setShowMonitoringPanel] = useState<boolean>(false);

  // Sync kabupaten filter if role is kabupaten
  useEffect(() => {
    if (isKabupatenRole && currentUser.kabupatenKode) {
      setSelectedKabupatenFilter(currentUser.kabupatenKode);
    }
  }, [isKabupatenRole, currentUser.kabupatenKode]);

  // Granularity mode: 'merek' (brand-level CV + IKK Rekonda/Webentry 2026 lookup) vs 'kabupaten' (combined)
  const [granularityMode, setGranularityMode] = useState<AnomaliGranularityMode>('merek');

  // Pagination & Sorting
  const [entriesPerPage, setEntriesPerPage] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [sortField, setSortField] = useState<SortField>('komoditasKode');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Inline editing state for catatan
  const [editingNoteRowId, setEditingNoteRowId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState<string>('');
  const [savedRowId, setSavedRowId] = useState<string | null>(null);

  // Gather ALL anomalies across ALL commodities in the database
  const allAnomalies = useMemo(() => {
    const list: AnomaliItem[] = [];

    komoditasList.forEach((kom) => {
      const dbKey = `${provinsi.kode}_${kom.kode}`;
      const kabList = database[dbKey] || [];

      kabList.forEach((rawKab) => {
        if (granularityMode === 'merek') {
          const brandProjections = projectKabupatenBrandsForAnomali(
            rawKab,
            kom.kode,
            comparisonMode
          );

          brandProjections.forEach((bp) => {
            let anomalyType: AnomaliItem['anomalyType'] = 'CV Tinggi (> 20%)';
            if (bp.isPreservedSummaryRow) {
              anomalyType = 'Terkonfirmasi (Gabungan)';
            } else if (bp.isCVAnomaly && bp.isRasioAnomaly) {
              anomalyType = 'Ganda (CV & Rasio)';
            } else if (bp.isRasioAnomaly) {
              anomalyType = 'Rasio Ekstrem (< 80% / > 120%)';
            } else if (!bp.isCVAnomaly && !bp.isRasioAnomaly) {
              anomalyType = 'Terkonfirmasi (Gabungan)';
            }

            list.push({
              id: `${kom.kode}_${rawKab.kode}__${bp.brandKey}`,
              dbKey,
              komoditas: kom,
              kabupaten: bp.kabupaten,
              rawKabupaten: rawKab,
              brandKey: bp.brandKey,
              brandLabel: bp.brandLabel,
              isSingleBrandKab: bp.isSingleBrandKab,
              isPreservedSummaryRow: bp.isPreservedSummaryRow,
              matchesMerekAcuan: bp.matchesMerekAcuan,
              sumber2026: bp.sumber2026,
              respondentCount: bp.respondentCount,
              statusOrigin: bp.statusOrigin,
              isCVAnomaly: bp.isCVAnomaly,
              isRasioAnomaly: bp.isRasioAnomaly,
              anomalyType
            });
          });
        } else {
          const kab = projectKabupatenByComparisonMode(rawKab, kom.kode, comparisonMode);
          const isCV = kab.harga2027 > 0 && kab.koefisienVariasi > 20;
          const isRasio =
            kab.harga2027 > 0 && kab.harga2026 > 0 && (kab.rasio > 120 || kab.rasio < 80);
          const hasExplicitStatus = kab.statusRekon === 'rekon_selesai';

          if (isCV || isRasio || hasExplicitStatus) {
            let anomalyType: AnomaliItem['anomalyType'] = 'CV Tinggi (> 20%)';
            if (isCV && isRasio) {
              anomalyType = 'Ganda (CV & Rasio)';
            } else if (isRasio) {
              anomalyType = 'Rasio Ekstrem (< 80% / > 120%)';
            }

            const cleanedCatatan = cleanAutoCatatan(kab.catatan);

            list.push({
              id: `${kom.kode}_${kab.kode}`,
              dbKey,
              komoditas: kom,
              kabupaten: {
                ...kab,
                catatan: cleanedCatatan
              },
              rawKabupaten: rawKab,
              brandKey: '__ALL__',
              brandLabel: kab.namaKualitas && kab.namaKualitas !== '-' ? kab.namaKualitas : 'Gabungan',
              isSingleBrandKab: true,
              matchesMerekAcuan: true,
              sumber2026: kab.harga2026 > 0 ? 'IKK Rekonda' : 'Tidak Ada',
              respondentCount: rawKab.respondents?.length || 0,
              statusOrigin:
                kab.statusRekon === 'rekon_selesai' || cleanedCatatan !== '' ? 'inherited_kab' : 'default',
              isCVAnomaly: isCV,
              isRasioAnomaly: isRasio,
              anomalyType
            });
          }
        }
      });
    });

    return list;
  }, [database, komoditasList, provinsi.kode, comparisonMode, granularityMode]);

  // Total anomalies across Kalbar
  const totalAnomaliesCount = allAnomalies.length;

  // Anomalies for current kabupaten role (if locked)
  const userKabupatenAnomaliesCount = useMemo(() => {
    if (!isKabupatenRole || !currentUser.kabupatenKode) return 0;
    return allAnomalies.filter((item) => item.kabupaten.kode === currentUser.kabupatenKode).length;
  }, [allAnomalies, isKabupatenRole, currentUser.kabupatenKode]);

  // Monitoring status per kabupaten for Pemilik (14 Kab/Kota) - 2 states only
  const kabStatusSummary = useMemo(() => {
    return KABUPATEN_KALBAR_LIST.map((k) => {
      const items = allAnomalies.filter((a) => a.kabupaten.kode === k.kode);
      const total = items.length;
      const selesai = items.filter((a) => a.kabupaten.statusRekon === 'rekon_selesai' || Boolean(a.kabupaten.isVerified)).length;
      const belum = total - selesai;
      const progressPct = total > 0 ? Math.round((selesai / total) * 100) : 100;

      return {
        ...k,
        total,
        selesai,
        belum,
        progressPct
      };
    });
  }, [allAnomalies]);

  // Overall completed count across Kalbar (Rekon Selesai)
  const totalSelesaiKalbar = useMemo(() => {
    return allAnomalies.filter(
      (a) => a.kabupaten.statusRekon === 'rekon_selesai' || Boolean(a.kabupaten.isVerified)
    ).length;
  }, [allAnomalies]);

  // Filtered and Sorted Anomalies
  const filteredAndSortedData = useMemo(() => {
    let result = [...allAnomalies];

    // Role-based Kabupaten isolation
    if (isKabupatenRole && currentUser.kabupatenKode) {
      result = result.filter((item) => item.kabupaten.kode === currentUser.kabupatenKode);
    } else if (selectedKabupatenFilter !== 'all') {
      result = result.filter((item) => item.kabupaten.kode === selectedKabupatenFilter);
    }

    // Filter Jenis Kuesioner
    if (jenisKuesionerFilter !== 'all') {
      result = result.filter((item) => (item.komoditas.kategori || '').trim() === jenisKuesionerFilter);
    }

    // Filter Komoditas
    if (selectedKomoditasFilter !== 'all') {
      result = result.filter((item) => item.komoditas.kode === selectedKomoditasFilter);
    }

    // Filter Anomaly Type
    if (anomalyTypeFilter === 'cv_only') {
      result = result.filter((item) => item.isCVAnomaly && !item.isRasioAnomaly);
    } else if (anomalyTypeFilter === 'rasio_only') {
      result = result.filter((item) => item.isRasioAnomaly && !item.isCVAnomaly);
    } else if (anomalyTypeFilter === 'both') {
      result = result.filter((item) => item.isCVAnomaly && item.isRasioAnomaly);
    } else if (anomalyTypeFilter === 'any_cv') {
      result = result.filter((item) => item.isCVAnomaly);
    } else if (anomalyTypeFilter === 'any_rasio') {
      result = result.filter((item) => item.isRasioAnomaly);
    }

    // Filter Status
    if (statusFilter !== 'all') {
      result = result.filter((item) => item.kabupaten.statusRekon === statusFilter);
    }

    // Search query
    if (searchTerm.trim() !== '') {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(
        (item) =>
          item.komoditas.nama.toLowerCase().includes(q) ||
          item.komoditas.kode.includes(q) ||
          item.brandLabel.toLowerCase().includes(q) ||
          item.sumber2026.toLowerCase().includes(q) ||
          (item.komoditas.kategori || '').toLowerCase().includes(q) ||
          item.kabupaten.nama.toLowerCase().includes(q) ||
          item.kabupaten.kode.includes(q) ||
          (item.kabupaten.catatan && item.kabupaten.catatan.toLowerCase().includes(q))
      );
    }

    // Sorting
    result.sort((a, b) => {
      let aVal: any = 0;
      let bVal: any = 0;

      switch (sortField) {
        case 'komoditasKode': {
          const numA = parseInt(a.komoditas.kode, 10);
          const numB = parseInt(b.komoditas.kode, 10);
          if (!isNaN(numA) && !isNaN(numB)) {
            aVal = numA;
            bVal = numB;
          } else {
            aVal = a.komoditas.kode;
            bVal = b.komoditas.kode;
          }
          break;
        }
        case 'komoditasNama':
          aVal = a.komoditas.nama;
          bVal = b.komoditas.nama;
          break;
        case 'kabupatenKode':
          aVal = Number(a.kabupaten.kode) || 0;
          bVal = Number(b.kabupaten.kode) || 0;
          break;
        case 'kabupatenNama':
          aVal = a.kabupaten.nama;
          bVal = b.kabupaten.nama;
          break;
        case 'harga2027':
          aVal = a.kabupaten.harga2027;
          bVal = b.kabupaten.harga2027;
          break;
        case 'harga2026':
          aVal = a.kabupaten.harga2026;
          bVal = b.kabupaten.harga2026;
          break;
        case 'rasio':
          aVal = a.kabupaten.rasio;
          bVal = b.kabupaten.rasio;
          break;
        case 'koefisienVariasi':
          aVal = a.kabupaten.koefisienVariasi;
          bVal = b.kabupaten.koefisienVariasi;
          break;
        case 'statusRekon':
          aVal = a.kabupaten.statusRekon || 'belum_rekon';
          bVal = b.kabupaten.statusRekon || 'belum_rekon';
          break;
        default:
          aVal = a.komoditas.kode;
          bVal = b.komoditas.kode;
      }

      let primary = 0;
      if (typeof aVal === 'string') {
        primary = sortDir === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      } else {
        primary = sortDir === 'asc' ? aVal - bVal : bVal - aVal;
      }

      if (primary !== 0) return primary;
      const kabDiff = (Number(a.kabupaten.kode) || 0) - (Number(b.kabupaten.kode) || 0);
      if (kabDiff !== 0) return kabDiff;
      return a.brandLabel.localeCompare(b.brandLabel);
    });

    return result;
  }, [
    allAnomalies,
    isKabupatenRole,
    currentUser.kabupatenKode,
    jenisKuesionerFilter,
    selectedKomoditasFilter,
    selectedKabupatenFilter,
    anomalyTypeFilter,
    statusFilter,
    searchTerm,
    sortField,
    sortDir
  ]);

  // Pagination calculations
  const totalEntries = filteredAndSortedData.length;
  const totalPages = Math.ceil(totalEntries / entriesPerPage) || 1;
  const startIndex = (currentPage - 1) * entriesPerPage;
  const endIndex = Math.min(startIndex + entriesPerPage, totalEntries);
  const currentRows = filteredAndSortedData.slice(startIndex, endIndex);

  // Sorting handler
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-2.5 h-2.5 text-slate-400 group-hover:text-slate-600 inline ml-0.5" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-rose-600 inline ml-0.5" />
    ) : (
      <ArrowDown className="w-3 h-3 text-rose-600 inline ml-0.5" />
    );
  };

  // Check if a row can be edited by current user
  const canEditRow = (kabKode: string) => {
    if (!currentUser.isLoggedIn) return false;
    if (isPemilik) return true;
    if (isKabupatenRole && currentUser.kabupatenKode === kabKode) return true;
    return false;
  };

  const getItemMerkArg = (item: AnomaliItem): string | undefined =>
    granularityMode === 'merek' &&
    !item.isPreservedSummaryRow &&
    item.brandKey !== '__ALL__' &&
    item.brandKey !== '__PRESERVED__'
      ? item.brandKey
      : undefined;

  const handleSaveInlineNote = (item: AnomaliItem) => {
    if (!currentUser.isLoggedIn) {
      onOpenAuth();
      return;
    }
    if (!canEditRow(item.kabupaten.kode)) {
      return;
    }
    const statusToKeep: StatusRekon =
      item.kabupaten.statusRekon === 'rekon_selesai' || item.kabupaten.isVerified
        ? 'rekon_selesai'
        : 'belum_rekon';
    onUpdateAnomali(
      item.dbKey,
      item.kabupaten.id || item.kabupaten.kode,
      statusToKeep,
      editingNoteText.trim(),
      getItemMerkArg(item)
    );
    setEditingNoteRowId(null);
    setSavedRowId(item.id);
    setTimeout(() => setSavedRowId(null), 2000);
  };

  // Export filtered anomalies to Excel
  const handleExportExcel = () => {
    const rows = filteredAndSortedData.map((item, idx) => ({
      'No': idx + 1,
      'Jenis Kuesioner': item.komoditas.kategori || '-',
      'Kode Komoditas': item.komoditas.kode,
      'Nama Komoditas / Kualitas': item.komoditas.nama,
      'Merek / Kualitas Spesifik': item.brandLabel,
      'Satuan': item.komoditas.satuan,
      'Kode Kab': item.kabupaten.kode,
      'Kabupaten / Kota': item.kabupaten.nama,
      'Jml Entri': item.respondentCount,
      'Harga 2027 (Rp)': item.kabupaten.harga2027,
      'Harga 2026 (Rp)': item.kabupaten.harga2026,
      'Sumber Harga 2026': item.sumber2026,
      'Rasio (%)': item.kabupaten.rasio,
      'CV (%)': item.kabupaten.koefisienVariasi,
      'Merek Acuan 2026': (item.kabupaten.activeMerekAcuan || []).join(', '),
      'Jml Non-Final 2026': item.kabupaten.nonFinalRespCount || 0,
      'Tipe Anomali': item.anomalyType,
      'Status Rekon': item.kabupaten.statusRekon,
      'Catatan Lapangan': item.kabupaten.catatan || '',
      'Aksi Rekon': item.kabupaten.aksiRekon || ''
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Anomali');

    const filePrefix = isKabupatenRole
      ? `Rekap_Anomali_BPS_${currentUser.kabupatenKode}_${currentUser.kabupatenNama || 'Kab'}`
      : `Rekap_Anomali_Rekon_Seluruh_Kalbar`;

    XLSX.writeFile(
      wb,
      `${filePrefix}_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  const handlePrint = () => {
    downloadAnomaliRekonPdf({
      title: isKabupatenRole
        ? `Daftar Anomali Harga (${granularityMode === 'merek' ? 'Level Merek' : 'Gabungan'}): [${currentUser.kabupatenKode}] ${currentUser.kabupatenNama || ''}`
        : `Daftar Anomali CV & Rasio (${granularityMode === 'merek' ? 'Level Merek' : 'Gabungan'}) REKONDA 2026/2027`,
      subtitle: `[${provinsi.kode}] ${provinsi.nama}`,
      rows: filteredAndSortedData.map((item, idx) => ({
        no: idx + 1,
        komoditasKode: item.komoditas.kode,
        komoditasNama: item.komoditas.nama,
        merek: granularityMode === 'merek' ? item.brandLabel : undefined,
        sumber2026: granularityMode === 'merek' ? item.sumber2026 : undefined,
        kabKode: item.kabupaten.kode,
        kabNama: item.kabupaten.nama,
        harga2027: item.kabupaten.harga2027,
        harga2026: item.kabupaten.harga2026,
        rasio: item.kabupaten.rasio,
        cv: item.kabupaten.koefisienVariasi,
        status: item.kabupaten.statusRekon,
        catatan: item.kabupaten.catatan || ''
      }))
    });
  };

  return (
    <div className="w-full space-y-4">
      {/* Role-Specific Banner */}
      {isKabupatenRole ? (
        <div className="bg-sky-50 border border-sky-300 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] bg-sky-200 text-sky-800 font-extrabold px-1.5 py-0.2 rounded border border-sky-300">
                  SESI ADMIN KAB/KOTA
                </span>
                <strong className="text-xs sm:text-sm font-bold text-sky-950">
                  [{currentUser.kabupatenKode}] {currentUser.kabupatenNama}
                </strong>
              </div>
              <p className="text-[11px] text-sky-800 mt-0.5">
                Tabel terkunci khusus anomali harga wilayah Anda ({userKabupatenAnomaliesCount} komoditas terdeteksi). Silakan isi catatan justifikasi dan perbarui status rekon.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-bold text-sky-900 bg-white px-2.5 py-1 rounded-md border border-sky-200 font-mono">
              {userKabupatenAnomaliesCount} Anomali Terfilter
            </span>
          </div>
        </div>
      ) : isPemilik ? (
        <div className="bg-rose-50 border border-rose-300 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] bg-rose-200 text-rose-900 font-extrabold px-1.5 py-0.2 rounded border border-rose-300">
                  HAK AKSES ADMIN PROVINSI
                </span>
                <strong className="text-xs sm:text-sm font-bold text-rose-950">
                  BPS Provinsi Kalimantan Barat
                </strong>
              </div>
              <p className="text-[11px] text-rose-800 mt-0.5">
                Memantau anomali di seluruh 14 kabupaten/kota se-Kalbar. Terselesaikan: {totalSelesaiKalbar} dari {totalAnomaliesCount} kasus.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMonitoringPanel(!showMonitoringPanel)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>{showMonitoringPanel ? 'Tutup Monitoring' : 'Lihat Status 14 Kab/Kota'}</span>
              {showMonitoringPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Mode Tamu: Anda dapat melihat seluruh anomali 14 kab/kota. Untuk mengisi justifikasi atau mengunggah data, silakan masuk dengan akun resmi.</span>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-2.5 py-1 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-md shrink-0 cursor-pointer"
          >
            Masuk / Login
          </button>
        </div>
      )}

      {/* Monitoring Panel for Pemilik (14 Kab/Kota Status Matrix) */}
      {isPemilik && showMonitoringPanel && (
        <div className="bg-slate-900 text-white rounded-xl border border-slate-800 p-4 space-y-3 animate-in fade-in duration-150">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-rose-400" />
              <h3 className="text-xs sm:text-sm font-bold text-white">
                Status Rekonsiliasi & Penyelesaian Anomali Seluruh 14 Kab/Kota
              </h3>
            </div>
            <span className="text-[11px] text-slate-400 font-mono">
              Total Kalbar: {totalAnomaliesCount} Anomali
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2">
            {kabStatusSummary.map((k) => {
              const isSelected = selectedKabupatenFilter === k.kode;
              return (
                <div
                  key={k.kode}
                  onClick={() => {
                    setSelectedKabupatenFilter(isSelected ? 'all' : k.kode);
                    setCurrentPage(1);
                  }}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-rose-950/80 border-rose-500 ring-2 ring-rose-500/30'
                      : 'bg-slate-800/80 border-slate-700 hover:border-slate-600'
                  }`}
                  title="Klik untuk memfilter tabel ke wilayah ini"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-[10px] text-slate-400">[{k.kode}]</span>
                    <span
                      className={`text-[9px] font-extrabold px-1 rounded ${
                        k.progressPct === 100 && k.total > 0
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : k.progressPct > 50
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {k.progressPct}%
                    </span>
                  </div>
                  <h4 className="text-[11px] font-bold text-white truncate">{k.nama}</h4>
                  <div className="mt-1 text-[10px] text-slate-300 space-y-0.5">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Anomali:</span>
                      <strong className="font-mono text-rose-300">{k.total}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Rekon Selesai:</span>
                      <strong className="font-mono text-emerald-300">{k.selesai}</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Table Container */}
      <div className="bg-white rounded-xl shadow-xs border border-slate-200 p-4 w-full overflow-hidden">
        {/* Header & Controls Toolbar */}
        <div className="border-b border-slate-200 pb-3 mb-3">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>
                  {isKabupatenRole
                    ? `Daftar Anomali Harga: [${currentUser.kabupatenKode}] ${currentUser.kabupatenNama}`
                    : 'Daftar Anomali CV & Rasio per Jenis Kualitas / Komoditas Rekon'}
                </span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {granularityMode === 'merek'
                  ? 'Evaluasi s/d Level Merek: CV dihitung khusus sesama merek · Harga 2026 mengambil IKK Responden 2026 (jika merek sesuai) atau IKK Webentry (fallback) · Konfirmasi Kab/Kota tetap terjaga.'
                  : isKabupatenRole
                  ? 'Menampilkan anomali Koefisien Variasi (> 20%) dan Rasio harga (< 80% / > 120%) gabungan wilayah Anda.'
                  : 'Menampilkan seluruh kabupaten/kota yang mengalami anomali Koefisien Variasi (> 20%) dan Rasio perbandingan harga (< 80% / > 120%) lintas 89 komoditas.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-md px-2 py-1 text-xs"
                title="Pilih rincian evaluasi anomali: Per Merek (menghindari lonjakan CV akibat beda merek pabrikan) atau Gabungan Kab/Kota."
              >
                <Filter className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <select
                  value={granularityMode}
                  onChange={(e) => {
                    setGranularityMode(e.target.value as AnomaliGranularityMode);
                    setEditingNoteRowId(null);
                    setCurrentPage(1);
                  }}
                  className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="merek">Level: Per Merek (CV Spesifik)</option>
                  <option value="kabupaten">Level: Per Kab/Kota (Gabungan)</option>
                </select>
              </div>

              {onChangeComparisonMode && (
                <div
                  className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-md px-2 py-1 text-xs"
                  title="Ubah basis penghitungan Harga 2027 (Semua Responden vs Filter Merek Acuan '26 vs Apple-to-Apple Final '26) untuk melihat anomali sesungguhnya."
                >
                  <Layers className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <select
                    value={comparisonMode}
                    onChange={(e) => {
                      onChangeComparisonMode(e.target.value as ComparisonMode);
                      setCurrentPage(1);
                    }}
                    className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
                  >
                    <option value="all">Basis: Semua Responden '27</option>
                    <option value="merek_acuan">Basis: Filter Merek Acuan '26</option>
                    <option value="apple_to_apple">Basis: Apple-to-Apple (Final '26)</option>
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md shadow-2xs transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Unduh Excel</span>
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md shadow-2xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-sky-600" />
                <span>Cetak</span>
              </button>
            </div>
          </div>

          {/* Filter Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 text-xs">
            {/* Filter Jenis Kuesioner */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                Jenis Kuesioner:
              </label>
              <select
                value={jenisKuesionerFilter}
                onChange={(e) => {
                  setJenisKuesionerFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer truncate"
              >
                <option value="all">Semua Kuesioner ({availableJenisKuesioner.length})</option>
                {availableJenisKuesioner.map((kat) => (
                  <option key={kat} value={kat}>
                    {kat}
                  </option>
                ))}
              </select>
            </div>

            {/* Filter Komoditas */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                Kualitas / Komoditas:
              </label>
              <select
                value={selectedKomoditasFilter}
                onChange={(e) => {
                  setSelectedKomoditasFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer truncate"
              >
                <option value="all">Semua Kualitas ({filteredKomoditasOptions.length})</option>
                {filteredKomoditasOptions.map((k) => (
                  <option key={k.kode} value={k.kode}>
                    [{k.kode}] {k.nama} {k.satuan ? `(${k.satuan})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Filter Kabupaten */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                Kabupaten / Kota:
              </label>
              {isKabupatenRole ? (
                <div className="w-full bg-sky-100/70 border border-sky-300 rounded px-2 py-1 text-xs font-bold text-sky-900 flex items-center justify-between">
                  <span className="truncate">[{currentUser.kabupatenKode}] {currentUser.kabupatenNama}</span>
                  <Lock className="w-3 h-3 text-sky-700 shrink-0 ml-1" />
                </div>
              ) : (
                <select
                  value={selectedKabupatenFilter}
                  onChange={(e) => {
                    setSelectedKabupatenFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
                >
                  <option value="all">Semua Kabupaten (14 Wilayah)</option>
                  {KABUPATEN_KALBAR_LIST.map((k) => (
                    <option key={k.kode} value={k.kode}>
                      [{k.kode}] {k.nama}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Filter Tipe Anomali */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                Kriteria Anomali:
              </label>
              <select
                value={anomalyTypeFilter}
                onChange={(e) => {
                  setAnomalyTypeFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
              >
                <option value="all">Semua Kriteria</option>
                <option value="any_cv">Anomali CV (&gt; 20%)</option>
                <option value="any_rasio">Anomali Rasio (&lt; 80% / &gt; 120%)</option>
                <option value="both">Ganda (CV &amp; Rasio)</option>
                <option value="cv_only">Hanya CV</option>
                <option value="rasio_only">Hanya Rasio</option>
              </select>
            </div>

            {/* Filter Status Rekon */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                Status Rekon:
              </label>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border border-slate-300 rounded px-2 py-1 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
              >
                <option value="all">Semua Status (2 Status)</option>
                <option value="belum_rekon">Belum Rekon</option>
                <option value="rekon_selesai">Rekon Selesai</option>
              </select>
            </div>

            {/* Search Box */}
            <div className="lg:col-span-2">
              <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                Pencarian:
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Cari komoditas / kab..."
                  className="w-full bg-white border border-slate-300 rounded pl-2.5 pr-7 py-1 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-rose-500"
                />
                <Search className="w-3 h-3 text-slate-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Horizontal Scroll Indicator */}
        <div className="sm:hidden text-[10px] text-slate-500 flex items-center justify-between pb-1 px-1">
          <span>* Tabel anomali</span>
          <span className="font-medium text-sky-700">Geser ke kanan &rarr;</span>
        </div>

        {/* Table Viewport */}
        <div className="w-full overflow-x-auto border border-slate-200 rounded-lg shadow-2xs">
          <table className={`w-full min-w-[960px] lg:min-w-full table-fixed ${density === 'compact' ? 'text-[10.5px]' : density === 'comfortable' ? 'text-xs' : 'text-[11px]'} leading-tight border-collapse`}>
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 select-none text-center">
                <th className={`${density === 'compact' ? 'py-1.5' : density === 'comfortable' ? 'py-3' : 'py-2.5'} px-1.5 w-[4%] text-center`}>No</th>
                
                {/* Komoditas / Kualitas Rekon */}
                <th
                  onClick={() => handleSort('komoditasKode')}
                  className="py-2.5 px-2 text-left cursor-pointer hover:bg-slate-200 transition-colors w-[21%] group"
                  title="Klik untuk sortir Kualitas Rekon"
                >
                  <div className="flex items-center gap-0.5 truncate">
                    <span>Kualitas / Komoditas Rekon</span>
                    {renderSortIcon('komoditasKode')}
                  </div>
                </th>

                {/* Kabupaten */}
                <th
                  onClick={() => handleSort('kabupatenKode')}
                  className="py-2.5 px-2 text-left cursor-pointer hover:bg-slate-200 transition-colors w-[12%] group"
                  title="Klik untuk sortir Kode Kabupaten"
                >
                  <div className="flex items-center gap-0.5 truncate">
                    <span>Kabupaten / Kota</span>
                    {renderSortIcon('kabupatenKode')}
                  </div>
                </th>

                {/* Harga 2027 */}
                <th
                  onClick={() => handleSort('harga2027')}
                  className="py-2.5 px-2 text-right cursor-pointer hover:bg-slate-200 transition-colors w-[10%] group"
                >
                  <div className="flex items-center justify-end gap-0.5 truncate">
                    <span>Harga 2027</span>
                    {renderSortIcon('harga2027')}
                  </div>
                </th>

                {/* Harga 2026 */}
                <th
                  onClick={() => handleSort('harga2026')}
                  className="py-2.5 px-2 text-right cursor-pointer hover:bg-slate-200 transition-colors w-[10%] group"
                >
                  <div className="flex items-center justify-end gap-0.5 truncate">
                    <span>Harga 2026</span>
                    {renderSortIcon('harga2026')}
                  </div>
                </th>

                {/* Rasio */}
                <th
                  onClick={() => handleSort('rasio')}
                  className="py-2.5 px-1 text-right cursor-pointer hover:bg-slate-200 transition-colors w-[7%] group"
                >
                  <div className="flex items-center justify-end gap-0.5 truncate">
                    <span>Rasio</span>
                    {renderSortIcon('rasio')}
                  </div>
                </th>

                {/* Koefisien Variasi */}
                <th
                  onClick={() => handleSort('koefisienVariasi')}
                  className="py-2.5 px-1 text-right cursor-pointer hover:bg-slate-200 transition-colors w-[7%] group"
                >
                  <div className="flex items-center justify-end gap-0.5 truncate">
                    <span>CV (%)</span>
                    {renderSortIcon('koefisienVariasi')}
                  </div>
                </th>

                {/* Status Rekon */}
                <th
                  onClick={() => handleSort('statusRekon')}
                  className="py-2.5 px-1 text-center cursor-pointer hover:bg-slate-200 transition-colors w-[12%] group"
                >
                  <div className="flex items-center justify-center gap-0.5 truncate">
                    <span>Status Rekon</span>
                    {renderSortIcon('statusRekon')}
                  </div>
                </th>

                {/* Catatan & Justifikasi */}
                <th className="py-2.5 px-2 text-left w-[14%]">
                  Catatan &amp; Justifikasi
                </th>

                {/* Aksi */}
                <th className="py-2.5 px-1 text-center w-[7%]">
                  Aksi
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 bg-white">
              {currentRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    Tidak ada anomali yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                currentRows.map((item, idx) => {
                  const globalIdx = startIndex + idx + 1;
                  const displayCatatan = cleanAutoCatatan(item.kabupaten.catatan);

                  const isSaved = savedRowId === item.id;
                  const isEditingThisNote = editingNoteRowId === item.id;
                  const isHighCV = item.kabupaten.harga2027 > 0 && item.kabupaten.koefisienVariasi > 20;
                  const isExtremeRasio = item.kabupaten.harga2027 > 0 && item.kabupaten.harga2026 > 0 && (item.kabupaten.rasio > 120 || item.kabupaten.rasio < 80);
                  const userCanEdit = canEditRow(item.kabupaten.kode);
                  const isSewaAlatItem = isSewaAlatKomoditas(item.komoditas.kode);
                  const sewaSt = isSewaAlatItem ? getSewaAlatKabStatus(item.kabupaten) : null;
                  const merkArg = getItemMerkArg(item);
                  const detailMerkParam =
                    granularityMode === 'merek' &&
                    !item.isSingleBrandKab &&
                    !item.isPreservedSummaryRow &&
                    item.brandKey !== '__ALL__' &&
                    item.brandKey !== 'TANPA MEREK'
                      ? item.brandLabel
                      : undefined;

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'
                      }`}
                    >
                      {/* No */}
                      <td className="py-2 px-1 text-center font-mono text-slate-400">
                        {globalIdx}
                      </td>

                      {/* Komoditas / Kualitas + Brand */}
                      <td className="py-2 px-2">
                        <div className="truncate" title={`[${item.komoditas.kode}] ${item.komoditas.nama}`}>
                          <span className="font-mono text-slate-400 text-[10px]">[{item.komoditas.kode}]</span>{' '}
                          <span className="font-bold text-slate-900">{item.komoditas.nama}</span>
                        </div>
                        {granularityMode === 'merek' && (!item.isSingleBrandKab || item.isPreservedSummaryRow) && (
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10.5px]">
                            <span
                              className="font-bold text-indigo-800 truncate max-w-[205px]"
                              title={`Merek: ${item.brandLabel} (${item.respondentCount} entri)`}
                            >
                              Merek: {item.brandLabel}
                            </span>
                            {item.matchesMerekAcuan &&
                              (item.kabupaten.activeMerekAcuan?.length || 0) > 0 &&
                              !item.isPreservedSummaryRow && (
                                <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1">
                                  Acuan &apos;26
                                </span>
                              )}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] text-slate-500 font-mono">
                            {item.komoditas.satuan ? `${item.komoditas.satuan}` : 'Satuan'}
                            {granularityMode === 'merek' && item.respondentCount > 0 ? ` · ${item.respondentCount} entri` : ''}
                          </span>
                          {item.komoditas.kategori && (
                            <span className="text-[9.5px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 rounded px-1 py-0.2 truncate max-w-[140px]">
                              {item.komoditas.kategori}
                            </span>
                          )}
                          {isSewaAlatItem && onChangeTipeSewa && sewaSt && (
                            <div className="inline-flex items-center gap-1">
                              <select
                                disabled={!userCanEdit}
                                value={item.kabupaten.tipeSewa || 'belum_konfirmasi'}
                                onChange={(e) =>
                                  onChangeTipeSewa(
                                    item.dbKey,
                                    item.kabupaten.kode,
                                    e.target.value as TipeSewaAlat
                                  )
                                }
                                title="Konfirmasi cepat sewa satu wilayah (atau klik tombol Resp di sebelah untuk konfirmasi per responden)"
                                className={`text-[9.5px] font-bold rounded px-1 py-0.2 border transition-colors ${
                                  sewaSt.allPure
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                                    : sewaSt.waitingLkCount > 0 || item.kabupaten.tipeSewa === 'all_in'
                                    ? 'bg-amber-100 text-amber-950 border-amber-400'
                                    : 'bg-slate-100 text-slate-600 border-slate-300'
                                } ${!userCanEdit ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'}`}
                              >
                                <option value="belum_konfirmasi">? Belum Konf.</option>
                                <option value="sewa_murni">✓ Semua Murni</option>
                                <option value="all_in">{isPemilik ? '⚙ Semua All-In (LK)' : '⚙ Semua All-In'}</option>
                              </select>
                              {sewaSt.total > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onOpenDetail(item.rawKabupaten, item.komoditas, detailMerkParam)}
                                  title={`Konfirmasi per responden (${sewaSt.pureCount}/${sewaSt.total} responden sudah murni)`}
                                  className={`text-[9px] font-mono font-bold px-1 py-0.2 rounded border cursor-pointer transition-colors ${
                                    sewaSt.allPure
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                                      : sewaSt.waitingLkCount > 0
                                      ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                                      : 'bg-sky-50 text-sky-800 border-sky-300 hover:bg-sky-100'
                                  }`}
                                >
                                  Resp {sewaSt.pureCount}/{sewaSt.total}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Kabupaten */}
                      <td className="py-2 px-2 font-medium text-slate-900">
                        <div className="flex items-center gap-1 truncate" title={`[${item.kabupaten.kode}] ${item.kabupaten.nama}`}>
                          <span className="font-mono text-slate-500 text-[10px]">[{item.kabupaten.kode}]</span>
                          <span className="font-bold text-slate-800">{item.kabupaten.nama}</span>
                        </div>
                      </td>

                      {/* Harga 2027 */}
                      <td
                        className="py-2 px-1.5 text-right font-mono font-bold text-slate-900 bg-rose-50/30 tabular-nums"
                        title={
                          sewaSt && sewaSt.total > 0
                            ? sewaSt.allPure
                              ? sewaSt.hasAnyLk
                                ? `Seluruh ${sewaSt.total} responden sudah sewa murni (${sewaSt.allInComputedCount} via LK, ${sewaSt.murniCount} murni)`
                                : `Seluruh ${sewaSt.total} responden berstatus Sewa Murni`
                              : `Menunggu seluruh responden siap murni (${sewaSt.pureCount}/${sewaSt.total} siap; ${sewaSt.waitingLkCount} menunggu LK, ${sewaSt.belumKonfCount} belum konf.)`
                            : isSewaAlatItem &&
                              item.kabupaten.tipeSewa === 'all_in' &&
                              item.kabupaten.lkSewaAlat?.hargaAwalSebelumLk
                            ? `Hasil Sewa Murni LK dari harga All-In Rp ${formatRupiahNumber(
                                item.kabupaten.lkSewaAlat.hargaAwalSebelumLk
                              )}`
                            : item.kabupaten.projectionNote
                            ? item.kabupaten.projectionNote
                            : item.kabupaten.nonFinalRespCount > 0
                            ? `Ada ${item.kabupaten.nonFinalRespCount} entri responden yang tahun lalu tidak ikut perhitungan final IKK Rekonda 2026.`
                            : undefined
                        }
                      >
                        <div>{item.kabupaten.harga2027 > 0 ? formatRupiahNumber(item.kabupaten.harga2027) : '-'}</div>
                        {!isSewaAlatItem && granularityMode === 'kabupaten' && item.kabupaten.isFilteredProjection && (
                          <div className="text-[10px] font-sans font-medium text-indigo-700 mt-0.5">
                            Terfilter
                          </div>
                        )}
                        {!isSewaAlatItem &&
                          ((granularityMode === 'kabupaten' && !item.kabupaten.isFilteredProjection && comparisonMode === 'all') ||
                            (granularityMode === 'merek' && item.isSingleBrandKab)) &&
                          item.kabupaten.nonFinalRespCount > 0 && (
                            <button
                              type="button"
                              onClick={() => onOpenDetail(item.rawKabupaten, item.komoditas, detailMerkParam)}
                              title={`Ada ${item.kabupaten.nonFinalRespCount} entri non-final 2026 (Webentry / bukan Merek Acuan). Klik untuk melihat detail.`}
                              className="text-[10px] font-sans font-medium text-amber-700 hover:text-amber-900 hover:underline mt-0.5 cursor-pointer block ml-auto"
                            >
                              +{item.kabupaten.nonFinalRespCount} non-final &apos;26
                            </button>
                          )}
                        {sewaSt && (
                          sewaSt.total > 0 ? (
                            sewaSt.allPure ? (
                              sewaSt.hasAnyLk ? (
                                <span className="text-[9px] font-sans font-extrabold text-amber-800 bg-amber-100 border border-amber-300 rounded px-1 inline-block mt-0.5">
                                  LK Murni ({sewaSt.allInComputedCount}/{sewaSt.total})
                                </span>
                              ) : (
                                <span className="text-[9px] font-sans font-extrabold text-emerald-800 bg-emerald-100 border border-emerald-300 rounded px-1 inline-block mt-0.5">
                                  Semua Murni
                                </span>
                              )
                            ) : sewaSt.waitingLkCount > 0 ? (
                              <span className="text-[9px] font-sans font-bold text-rose-800 bg-rose-100 border border-rose-300 rounded px-1 inline-block mt-0.5">
                                Menunggu LK ({sewaSt.waitingLkCount})
                              </span>
                            ) : (
                              <span className="text-[9px] font-sans font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded px-1 inline-block mt-0.5">
                                Konf. {sewaSt.pureCount}/{sewaSt.total}
                              </span>
                            )
                          ) : (
                            item.kabupaten.tipeSewa === 'all_in' && (
                              item.kabupaten.lkSewaAlat && item.kabupaten.lkSewaAlat.hasilSewaMurniBulan > 0 ? (
                                <span className="text-[9px] font-sans font-extrabold text-amber-800 bg-amber-100 border border-amber-300 rounded px-1 inline-block mt-0.5">
                                  LK Murni
                                </span>
                              ) : (
                                <span className="text-[9px] font-sans font-bold text-rose-800 bg-rose-100 border border-rose-300 rounded px-1 inline-block mt-0.5">
                                  Menunggu LK
                                </span>
                              )
                            )
                          )
                        )}
                      </td>

                      {/* Harga 2026 + Sumber Database ('IKK Rekonda' vs 'IKK Webentry') */}
                      <td className="py-2 px-1 text-right font-mono text-slate-600 tabular-nums">
                        <div>{item.kabupaten.harga2026 > 0 ? formatRupiahNumber(item.kabupaten.harga2026) : '-'}</div>
                        {granularityMode === 'merek' && (
                          <div
                            className={`text-[9.5px] font-sans font-semibold mt-0.5 ${
                              item.sumber2026 === 'IKK Rekonda'
                                ? 'text-emerald-700'
                                : item.sumber2026 === 'IKK Webentry'
                                ? 'text-sky-700'
                                : 'text-slate-400'
                            }`}
                            title={
                              item.sumber2026 === 'IKK Rekonda'
                                ? 'Harga 2026 bersumber dari database responden IKK 2026 (Final/Acuan).'
                                : item.sumber2026 === 'IKK Webentry'
                                ? 'Merek tidak masuk acuan final 2026 -> Harga 2026 diambil otomatis dari database IKK Webentry.'
                                : 'Belum ada data pembanding 2026 untuk merek ini.'
                            }
                          >
                            {item.sumber2026 === 'Tidak Ada' ? "Tanpa '26" : item.sumber2026}
                          </div>
                        )}
                      </td>

                      {/* Rasio */}
                      <td className="py-2 px-1 text-right font-mono tabular-nums">
                        {item.kabupaten.harga2027 > 0 && item.kabupaten.harga2026 > 0 ? (
                          <span
                            className={`inline-block font-bold px-1.5 py-0.5 rounded text-[10px] ${
                              item.kabupaten.rasio > 120
                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                : item.kabupaten.rasio < 80
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'text-slate-700'
                            }`}
                          >
                            {formatPercent(item.kabupaten.rasio)}%
                          </span>
                        ) : (
                          <span className="text-slate-400 font-mono" title="Data tidak tersedia">-</span>
                        )}
                      </td>

                      {/* Koefisien Variasi */}
                      <td className="py-2 px-1 text-right font-mono tabular-nums">
                        {item.kabupaten.harga2027 > 0 ? (
                          <span
                            className={`inline-block font-bold px-1.5 py-0.5 rounded text-[10px] ${
                              isHighCV
                                ? 'bg-amber-100 text-amber-900 border border-amber-200'
                                : 'text-slate-600'
                            }`}
                          >
                            {formatPercent(item.kabupaten.koefisienVariasi)}%
                          </span>
                        ) : (
                          <span className="text-slate-400 font-mono">-</span>
                        )}
                      </td>

                      {/* Status Rekon (Hanya 2 Status: belum_rekon & rekon_selesai) */}
                      <td className="py-1 px-1 text-center">
                        <select
                          disabled={!userCanEdit}
                          value={item.kabupaten.statusRekon === 'rekon_selesai' || item.kabupaten.isVerified ? 'rekon_selesai' : 'belum_rekon'}
                          onChange={(e) => {
                            const newStatus = e.target.value as StatusRekon;
                            onUpdateAnomali(
                              item.dbKey,
                              item.kabupaten.id || item.kabupaten.kode,
                              newStatus,
                              displayCatatan,
                              merkArg
                            );
                            setSavedRowId(item.id);
                            setTimeout(() => setSavedRowId(null), 1800);
                          }}
                          className={`w-full text-[10px] font-bold rounded px-1.5 py-1 border transition-colors ${
                            !userCanEdit
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                              : 'cursor-pointer'
                          } ${
                            item.kabupaten.statusRekon === 'rekon_selesai' || item.kabupaten.isVerified
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-slate-50 text-slate-700 border-slate-300'
                          }`}
                        >
                          <option value="belum_rekon">Belum Rekon</option>
                          <option value="rekon_selesai">Rekon Selesai</option>
                        </select>
                        {item.isPreservedSummaryRow ? (
                          <div className="text-[9px] text-emerald-700 font-medium mt-0.5">
                            Terkonf. (Gabungan)
                          </div>
                        ) : item.statusOrigin === 'inherited_kab' &&
                          (item.kabupaten.statusRekon === 'rekon_selesai' || item.kabupaten.isVerified) ? (
                          <div className="text-[9px] text-emerald-700 font-medium mt-0.5">
                            Konf. Kab/Kota
                          </div>
                        ) : isSaved ? (
                          <div className="text-[9px] text-sky-700 font-bold mt-0.5">
                            Tersimpan
                          </div>
                        ) : null}
                      </td>

                      {/* Catatan & Justifikasi (Inline Editable per Merek / Kab) */}
                      <td className="py-1 px-2 text-left">
                        {isEditingThisNote ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={editingNoteText}
                              onChange={(e) => setEditingNoteText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveInlineNote(item);
                                } else if (e.key === 'Escape') {
                                  setEditingNoteRowId(null);
                                }
                              }}
                              placeholder="Tulis catatan merek..."
                              autoFocus
                              className="w-full min-w-[95px] bg-white border border-sky-400 rounded px-1.5 py-0.5 text-[10px] text-slate-800 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveInlineNote(item)}
                              title="Simpan catatan"
                              className="p-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNoteRowId(null)}
                              title="Batal"
                              className="p-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-700 shrink-0 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-1 group">
                            <span
                              className="text-[10px] text-slate-700 truncate max-w-[130px] sm:max-w-[165px] block"
                              title={displayCatatan ? displayCatatan : 'Belum ada catatan'}
                            >
                              {displayCatatan ? (
                                displayCatatan
                              ) : (
                                <span className="text-slate-400 italic">-</span>
                              )}
                            </span>
                            {userCanEdit && !item.isPreservedSummaryRow && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNoteRowId(item.id);
                                  setEditingNoteText(displayCatatan);
                                }}
                                title="Edit catatan baris ini"
                                className="p-1 rounded text-slate-400 hover:text-amber-700 hover:bg-amber-50 shrink-0 cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Aksi / View Detail + LK Sewa Alat (Khusus Admin Provinsi) */}
                      <td className="py-2 px-1 text-center">
                        <div className="inline-flex items-center justify-center gap-1">
                          {isPemilik && isSewaAlatKomoditas(item.komoditas.kode) && onOpenLkSewaAlat && (
                            <button
                              type="button"
                              onClick={() => onOpenLkSewaAlat(item.komoditas.kode, item.kabupaten.kode)}
                              title="Buka LK Penghitungan Sewa Alat Murni (Admin Provinsi)"
                              className="p-1.5 rounded-md text-slate-950 bg-amber-400 hover:bg-amber-500 border border-amber-500 transition-colors cursor-pointer inline-flex items-center justify-center shadow-2xs"
                            >
                              <Calculator className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenDetail(item.rawKabupaten, item.komoditas, detailMerkParam)}
                            title={
                              detailMerkParam
                                ? `Lihat Detail Responden (Filter Merek: ${detailMerkParam})`
                                : 'Lihat Detail Responden & Rekon'
                            }
                            className="p-1.5 rounded-md text-sky-700 hover:text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 transition-colors cursor-pointer inline-flex items-center justify-center shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Pagination */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 text-xs text-slate-600 select-none border-t border-slate-100 mt-2">
          <div>
            Menampilkan <strong className="font-mono text-slate-900">{totalEntries === 0 ? 0 : startIndex + 1}</strong> s/d{' '}
            <strong className="font-mono text-slate-900">{endIndex}</strong> dari{' '}
            <strong className="font-mono text-slate-900">{totalEntries}</strong> anomali
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span>Baris per halaman:</span>
              <select
                value={entriesPerPage}
                onChange={(e) => {
                  setEntriesPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-white border border-slate-300 rounded px-2 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
              >
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={currentPage === 1}
                className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 hover:bg-slate-100 text-xs font-semibold"
              >
                «
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 hover:bg-slate-100 text-xs font-semibold"
              >
                ‹
              </button>
              <span className="px-2 font-mono text-slate-800 text-xs">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 hover:bg-slate-100 text-xs font-semibold"
              >
                ›
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(totalPages)}
                disabled={currentPage === totalPages}
                className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 hover:bg-slate-100 text-xs font-semibold"
              >
                »
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
