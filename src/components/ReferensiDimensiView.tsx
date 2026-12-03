import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Ruler,
  Search,
  Filter,
  Download,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Calculator,
  AlertCircle,
  CheckCircle2,
  Layers,
  Building2,
  RotateCcw,
  Eye,
  EyeOff,
  SlidersHorizontal
} from 'lucide-react';
import { UserAuth } from '../types/rekonda';
import { formatRupiahNumber } from '../utils/formatters';

interface ReferensiCommodity {
  kd: string;
  kelompok: 'natural' | 'pabrikan';
  namaKomoditas: string;
  namaKualitas: string;
  satuanBaku: string;
  dimAxisLabel: string;
}

interface ReferensiRecord {
  g: 'n' | 'p';
  k: string;
  ck: string;
  kab: string;
  resp: string;
  merk: string;
  sat: string;
  p: number;
  l: number;
  t: number;
  v: number;
  pj: number;
  po: number;
  pbj: number;
  pba: number;
  ket: string;
  out?: string;
}

interface ReferensiDataset {
  commodities: ReferensiCommodity[];
  records: ReferensiRecord[];
}

interface ReferensiDimensiViewProps {
  currentUser: UserAuth;
}

type GroupFilter = 'semua' | 'natural' | 'pabrikan';
type PriceBasis = 'terbaru' | 'okt_2026' | 'jul_2026';

interface DimVariantSummary {
  key: string;
  p: number;
  l: number;
  t: number;
  konv: number;
  satSetempat: string;
  dimLabel: string;
  count: number;
  minHarga: number;
  medianHarga: number;
  maxHarga: number;
  minBaku: number;
  medianBaku: number;
  maxBaku: number;
  kabList: string[];
  topMerks: string[];
  hasOutlier: boolean;
}

interface PriceBracketTier {
  id: string;
  tierIndex: number;
  minHarga: number;
  maxHarga: number;
  medianHarga: number;
  minBaku: number;
  medianBaku: number;
  maxBaku: number;
  count: number;
  pMin: number;
  pMax: number;
  lMin: number;
  lMax: number;
  tMin: number;
  tMax: number;
  konvMin: number;
  konvMax: number;
  satDominan: string;
  topDimensions: {
    dimLabel: string;
    satSetempat: string;
    konv: number;
    count: number;
    pct: number;
  }[];
  kabSamples: string[];
}

interface CommodityCatalogRow {
  commodity: ReferensiCommodity;
  totalCount: number;
  cleanCount: number;
  outlierCount: number;
  variantCount: number;
  minHarga: number;
  medianHarga: number;
  maxHarga: number;
  minBaku: number;
  medianBaku: number;
  maxBaku: number;
  dominantDimLabel: string;
  dominantKonv: number;
  dominantSat: string;
  konvMin: number;
  konvMax: number;
}

const POPULAR_VARIABLE_CODES = [
  '0201', // Pasir Pasang
  '0501', // Batako Berlubang
  '0701', // Batu Split 1-2 cm
  '1601', // Kayu Balok Kelas II
  '1701', // Kayu Papan Kelas II
  '1901', // Cat Tembok Eksterior
  '1001', // Semen Portland
  '2601', // Gypsum Plafon 9 mm
  '2401', // Kaca Polos Bening 3 mm
  '2701', // Kabel NYA 1 x 1,5 mm2
  '1501'  // Pipa PVC AW 1/2"
];

function fmtDimNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 10000) / 10000;
  return rounded.toLocaleString('id-ID', { maximumFractionDigits: 4 });
}

function fmtDimTriplet(p: number, l: number, t: number): string {
  return `${fmtDimNum(p)} × ${fmtDimNum(l)} × ${fmtDimNum(t)}`;
}

function calcMedian(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function getRecordPrice(r: ReferensiRecord, basis: PriceBasis): number {
  if (basis === 'okt_2026') return r.po > 0 ? r.po : 0;
  if (basis === 'jul_2026') return r.pj > 0 ? r.pj : 0;
  return r.po > 0 ? r.po : r.pj;
}

function getRecordBakuPrice(r: ReferensiRecord, basis: PriceBasis): number {
  const h = getRecordPrice(r, basis);
  if (h > 0 && r.v > 0) {
    return h / r.v;
  }
  return 0;
}

function buildPriceBrackets(
  records: ReferensiRecord[],
  basis: PriceBasis
): PriceBracketTier[] {
  const priced = records
    .map((r) => ({ rec: r, harga: getRecordPrice(r, basis) }))
    .filter((x) => x.harga > 0)
    .sort((a, b) => a.harga - b.harga);

  if (priced.length === 0) return [];

  const minGlobal = priced[0].harga;
  const maxGlobal = priced[priced.length - 1].harga;

  // Determine target number of brackets cleanly
  let targetBuckets = 4;
  if (priced.length < 8 || (minGlobal > 0 && maxGlobal / minGlobal <= 1.15)) {
    targetBuckets = 1;
  } else if (priced.length < 18 || (minGlobal > 0 && maxGlobal / minGlobal <= 1.35)) {
    targetBuckets = 2;
  } else if (priced.length < 36) {
    targetBuckets = 3;
  }

  // Partition with boundary snapping on price changes so equal prices stay together
  const groups: { rec: ReferensiRecord; harga: number }[][] = [];
  if (targetBuckets === 1) {
    groups.push(priced);
  } else {
    let startIdx = 0;
    for (let b = 0; b < targetBuckets; b++) {
      if (startIdx >= priced.length) break;
      if (b === targetBuckets - 1) {
        groups.push(priced.slice(startIdx));
        break;
      }
      const idealEnd = Math.floor(((b + 1) * priced.length) / targetBuckets);
      let splitIdx = Math.max(startIdx + 1, idealEnd);
      // Advance splitIdx past equal prices if possible
      while (splitIdx < priced.length && priced[splitIdx].harga === priced[splitIdx - 1].harga) {
        splitIdx++;
      }
      // If advancing took everything, try stepping backward to a boundary
      if (splitIdx >= priced.length) {
        let backIdx = Math.max(startIdx + 1, idealEnd);
        while (backIdx > startIdx + 1 && priced[backIdx].harga === priced[backIdx - 1].harga) {
          backIdx--;
        }
        splitIdx = priced[backIdx].harga !== priced[backIdx - 1].harga ? backIdx : priced.length;
      }
      groups.push(priced.slice(startIdx, splitIdx));
      startIdx = splitIdx;
    }
  }

  return groups
    .filter((g) => g.length > 0)
    .map((slice, idx) => {
      const prices = slice.map((x) => x.harga);
      const bakus = slice
        .map((x) => (x.rec.v > 0 ? x.harga / x.rec.v : 0))
        .filter((b) => b > 0);
      const ps = slice.map((x) => x.rec.p);
      const ls = slice.map((x) => x.rec.l);
      const ts = slice.map((x) => x.rec.t);
      const konvs = slice.map((x) => x.rec.v);

      const satCount = new Map<string, number>();
      const dimMap = new Map<
        string,
        { dimLabel: string; satSetempat: string; konv: number; count: number }
      >();
      const kabSet = new Set<string>();

      for (const item of slice) {
        const r = item.rec;
        const sat = r.sat || '-';
        satCount.set(sat, (satCount.get(sat) || 0) + 1);
        kabSet.add(r.kab);
        const dLabel = fmtDimTriplet(r.p, r.l, r.t);
        const dk = `${dLabel}|${r.v}|${sat}`;
        const cur = dimMap.get(dk);
        if (cur) {
          cur.count += 1;
        } else {
          dimMap.set(dk, { dimLabel: dLabel, satSetempat: sat, konv: r.v, count: 1 });
        }
      }

      const satDominan =
        [...satCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '-';
      const topDimensions = [...dimMap.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 4)
        .map((d) => ({
          ...d,
          pct: Math.round((d.count / slice.length) * 100)
        }));

      return {
        id: `tier-${idx}-${slice[0].harga}-${slice[slice.length - 1].harga}`,
        tierIndex: idx + 1,
        minHarga: Math.min(...prices),
        maxHarga: Math.max(...prices),
        medianHarga: Math.round(calcMedian(prices)),
        minBaku: bakus.length ? Math.round(Math.min(...bakus)) : 0,
        medianBaku: bakus.length ? Math.round(calcMedian(bakus)) : 0,
        maxBaku: bakus.length ? Math.round(Math.max(...bakus)) : 0,
        count: slice.length,
        pMin: Math.min(...ps),
        pMax: Math.max(...ps),
        lMin: Math.min(...ls),
        lMax: Math.max(...ls),
        tMin: Math.min(...ts),
        tMax: Math.max(...ts),
        konvMin: Math.min(...konvs),
        konvMax: Math.max(...konvs),
        satDominan,
        topDimensions,
        kabSamples: [...kabSet].sort()
      };
    });
}

export const ReferensiDimensiView: React.FC<ReferensiDimensiViewProps> = ({
  currentUser
}) => {
  const [dataset, setDataset] = useState<ReferensiDataset | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('semua');
  const [selectedKd, setSelectedKd] = useState<string>('ALL');
  const [selectedKab, setSelectedKab] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [priceBasis, setPriceBasis] = useState<PriceBasis>('terbaru');
  const [includeOutliers, setIncludeOutliers] = useState<boolean>(false);

  // Quick Price Lookup ("Harga sekian -> Dimensi berapa")
  const [priceLookupInput, setPriceLookupInput] = useState<string>('');

  // Drill-down filter inside selected commodity
  const [selectedBracketId, setSelectedBracketId] = useState<string | null>(null);
  const [selectedVariantKey, setSelectedVariantKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'variants' | 'respondents'>('variants');
  const [respPage, setRespPage] = useState<number>(1);
  const RESP_PAGE_SIZE = 25;

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    import('../data/referensiDimensiData.json')
      .then((mod) => {
        if (!active) return;
        const data = (mod.default || mod) as ReferensiDataset;
        setDataset(data);
        setLoadError(null);
      })
      .catch((err) => {
        if (!active) return;
        console.error('Gagal memuat data referensi dimensi:', err);
        setLoadError('Gagal memuat dataset referensi dimensi komoditas.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Reset sub-filters when commodity changes
  useEffect(() => {
    setSelectedBracketId(null);
    setSelectedVariantKey(null);
    setRespPage(1);
  }, [selectedKd, groupFilter, selectedKab, includeOutliers]);

  const parsedLookupPrice = useMemo(() => {
    const digits = priceLookupInput.replace(/[^\d]/g, '');
    if (!digits) return 0;
    const val = parseInt(digits, 10);
    return Number.isFinite(val) && val > 0 ? val : 0;
  }, [priceLookupInput]);

  const kabOptions = useMemo(() => {
    if (!dataset) return [];
    const map = new Map<string, string>();
    for (const r of dataset.records) {
      if (r.kab && !map.has(r.kab)) {
        map.set(r.kab, r.ck);
      }
    }
    return [...map.entries()]
      .map(([nama, kode]) => ({ nama, kode }))
      .sort((a, b) => a.kode.localeCompare(b.kode));
  }, [dataset]);

  const visibleCommodities = useMemo(() => {
    if (!dataset) return [];
    return dataset.commodities.filter((c) => {
      if (groupFilter !== 'semua' && c.kelompok !== groupFilter) return false;
      return true;
    });
  }, [dataset, groupFilter]);

  const selectedCommodityObj = useMemo(() => {
    if (!dataset || selectedKd === 'ALL') return null;
    return dataset.commodities.find((c) => c.kd === selectedKd) || null;
  }, [dataset, selectedKd]);

  // Base filtered records matching Group, Kab, Search, Outlier
  const baseFilteredRecords = useMemo(() => {
    if (!dataset) return [];
    const q = searchQuery.trim().toLowerCase();
    return dataset.records.filter((r) => {
      if (groupFilter === 'natural' && r.g !== 'n') return false;
      if (groupFilter === 'pabrikan' && r.g !== 'p') return false;
      if (selectedKab !== 'ALL' && r.kab !== selectedKab) return false;
      if (!includeOutliers && r.out) return false;
      if (q) {
        const hay = `${r.k} ${r.kab} ${r.resp} ${r.merk} ${r.sat} ${r.ket} ${r.p}x${r.l}x${r.t}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset, groupFilter, selectedKab, includeOutliers, searchQuery]);

  const totalOutlierCountInScope = useMemo(() => {
    if (!dataset) return 0;
    return dataset.records.filter((r) => {
      if (groupFilter === 'natural' && r.g !== 'n') return false;
      if (groupFilter === 'pabrikan' && r.g !== 'p') return false;
      if (selectedKab !== 'ALL' && r.kab !== selectedKab) return false;
      if (selectedKd !== 'ALL' && r.k !== selectedKd) return false;
      return Boolean(r.out);
    }).length;
  }, [dataset, groupFilter, selectedKab, selectedKd]);

  // Mode A: Summary Catalog for all visible commodities
  const catalogRows: CommodityCatalogRow[] = useMemo(() => {
    if (!dataset) return [];
    const q = searchQuery.trim().toLowerCase();
    const byKd = new Map<string, ReferensiRecord[]>();
    const allByKd = new Map<string, ReferensiRecord[]>();

    for (const r of dataset.records) {
      if (selectedKab !== 'ALL' && r.kab !== selectedKab) continue;
      if (!allByKd.has(r.k)) allByKd.set(r.k, []);
      allByKd.get(r.k)!.push(r);
    }

    for (const r of baseFilteredRecords) {
      if (!byKd.has(r.k)) byKd.set(r.k, []);
      byKd.get(r.k)!.push(r);
    }

    const rows: CommodityCatalogRow[] = [];
    for (const com of visibleCommodities) {
      if (q) {
        const comMatch = `${com.kd} ${com.namaKomoditas} ${com.namaKualitas} ${com.satuanBaku}`
          .toLowerCase()
          .includes(q);
        const recMatch = (byKd.get(com.kd) || []).length > 0;
        if (!comMatch && !recMatch) continue;
      }

      const recs = byKd.get(com.kd) || [];
      const allRecs = allByKd.get(com.kd) || [];
      const outlierCount = allRecs.filter((r) => Boolean(r.out)).length;
      const cleanCount = allRecs.length - outlierCount;

      const prices = recs.map((r) => getRecordPrice(r, priceBasis)).filter((p) => p > 0);
      const bakus = recs.map((r) => getRecordBakuPrice(r, priceBasis)).filter((b) => b > 0);
      const konvs = recs.map((r) => r.v).filter((v) => v > 0);

      // Find dominant dimension
      const dimCounts = new Map<string, { label: string; konv: number; sat: string; count: number }>();
      for (const r of recs) {
        const lbl = fmtDimTriplet(r.p, r.l, r.t);
        const dk = `${lbl}|${r.v}|${r.sat}`;
        const cur = dimCounts.get(dk);
        if (cur) cur.count += 1;
        else dimCounts.set(dk, { label: lbl, konv: r.v, sat: r.sat || com.satuanBaku, count: 1 });
      }
      const dom = [...dimCounts.values()].sort((a, b) => b.count - a.count)[0];

      // If priceLookupInput is set in catalog mode, filter commodities whose range spans parsedLookupPrice (within 20% tolerance or exact)
      const minHarga = prices.length ? Math.min(...prices) : 0;
      const maxHarga = prices.length ? Math.max(...prices) : 0;
      if (parsedLookupPrice > 0) {
        if (prices.length === 0 || parsedLookupPrice < minHarga * 0.85 || parsedLookupPrice > maxHarga * 1.15) {
          continue;
        }
      }

      rows.push({
        commodity: com,
        totalCount: recs.length,
        cleanCount,
        outlierCount,
        variantCount: dimCounts.size,
        minHarga,
        medianHarga: Math.round(calcMedian(prices)),
        maxHarga,
        minBaku: bakus.length ? Math.round(Math.min(...bakus)) : 0,
        medianBaku: bakus.length ? Math.round(calcMedian(bakus)) : 0,
        maxBaku: bakus.length ? Math.round(Math.max(...bakus)) : 0,
        dominantDimLabel: dom ? dom.label : '-',
        dominantKonv: dom ? dom.konv : 0,
        dominantSat: dom ? dom.sat : com.satuanBaku,
        konvMin: konvs.length ? Math.min(...konvs) : 0,
        konvMax: konvs.length ? Math.max(...konvs) : 0
      });
    }
    return rows;
  }, [dataset, visibleCommodities, baseFilteredRecords, selectedKab, searchQuery, priceBasis, parsedLookupPrice]);

  // Mode B: Records for selected commodity
  const commodityRecords = useMemo(() => {
    if (selectedKd === 'ALL') return [];
    return baseFilteredRecords.filter((r) => r.k === selectedKd);
  }, [baseFilteredRecords, selectedKd]);

  // Mode B: Price Brackets ("Range harga sekian -> dimensinya berapa")
  const priceBrackets = useMemo(() => {
    if (selectedKd === 'ALL') return [];
    return buildPriceBrackets(commodityRecords, priceBasis);
  }, [commodityRecords, priceBasis, selectedKd]);

  // Mode B: Dimension Variants grouped by (p, l, t, konv, sat)
  const dimensionVariants: DimVariantSummary[] = useMemo(() => {
    if (selectedKd === 'ALL') return [];
    const map = new Map<
      string,
      {
        p: number;
        l: number;
        t: number;
        konv: number;
        satSetempat: string;
        dimLabel: string;
        prices: number[];
        bakus: number[];
        kabSet: Set<string>;
        merkCounts: Map<string, number>;
        count: number;
        hasOutlier: boolean;
      }
    >();

    for (const r of commodityRecords) {
      const dLabel = fmtDimTriplet(r.p, r.l, r.t);
      const sat = r.sat || '-';
      const key = `${dLabel}|${r.v}|${sat}`;
      let cur = map.get(key);
      if (!cur) {
        cur = {
          p: r.p,
          l: r.l,
          t: r.t,
          konv: r.v,
          satSetempat: sat,
          dimLabel: dLabel,
          prices: [],
          bakus: [],
          kabSet: new Set<string>(),
          merkCounts: new Map<string, number>(),
          count: 0,
          hasOutlier: false
        };
        map.set(key, cur);
      }
      cur.count += 1;
      if (r.out) cur.hasOutlier = true;
      cur.kabSet.add(r.kab);
      if (r.merk) {
        cur.merkCounts.set(r.merk, (cur.merkCounts.get(r.merk) || 0) + 1);
      }
      const hp = getRecordPrice(r, priceBasis);
      if (hp > 0) cur.prices.push(hp);
      const bp = getRecordBakuPrice(r, priceBasis);
      if (bp > 0) cur.bakus.push(bp);
    }

    return [...map.entries()]
      .map(([key, v]) => ({
        key,
        p: v.p,
        l: v.l,
        t: v.t,
        konv: v.konv,
        satSetempat: v.satSetempat,
        dimLabel: v.dimLabel,
        count: v.count,
        minHarga: v.prices.length ? Math.min(...v.prices) : 0,
        medianHarga: Math.round(calcMedian(v.prices)),
        maxHarga: v.prices.length ? Math.max(...v.prices) : 0,
        minBaku: v.bakus.length ? Math.round(Math.min(...v.bakus)) : 0,
        medianBaku: v.bakus.length ? Math.round(calcMedian(v.bakus)) : 0,
        maxBaku: v.bakus.length ? Math.round(Math.max(...v.bakus)) : 0,
        kabList: [...v.kabSet].sort(),
        topMerks: [...v.merkCounts.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([m]) => m),
        hasOutlier: v.hasOutlier
      }))
      .sort((a, b) => b.count - a.count || a.medianHarga - b.medianHarga);
  }, [commodityRecords, priceBasis, selectedKd]);

  // Quick Price Match results inside selected commodity
  const lookupMatchedBracketsAndVariants = useMemo(() => {
    if (!parsedLookupPrice || selectedKd === 'ALL') return null;

    const matchingBrackets = priceBrackets.filter(
      (b) => parsedLookupPrice >= b.minHarga && parsedLookupPrice <= b.maxHarga
    );

    const exactVariants = dimensionVariants
      .filter(
        (v) =>
          v.minHarga > 0 &&
          parsedLookupPrice >= v.minHarga &&
          parsedLookupPrice <= v.maxHarga
      )
      .sort(
        (a, b) =>
          Math.abs(a.medianHarga - parsedLookupPrice) -
            Math.abs(b.medianHarga - parsedLookupPrice) || b.count - a.count
      );

    // If no exact overlap, find nearest variants by median price
    const nearestVariants =
      exactVariants.length > 0
        ? exactVariants.slice(0, 5)
        : [...dimensionVariants]
            .filter((v) => v.medianHarga > 0)
            .sort(
              (a, b) =>
                Math.abs(a.medianHarga - parsedLookupPrice) -
                Math.abs(b.medianHarga - parsedLookupPrice)
            )
            .slice(0, 4);

    return {
      isExact: exactVariants.length > 0 || matchingBrackets.length > 0,
      matchingBrackets,
      variants: nearestVariants
    };
  }, [parsedLookupPrice, selectedKd, priceBrackets, dimensionVariants]);

  // Filtered respondent rows for Mode B drill-down
  const filteredRespondentRows = useMemo(() => {
    let list = commodityRecords;
    if (selectedBracketId) {
      const br = priceBrackets.find((b) => b.id === selectedBracketId);
      if (br) {
        list = list.filter((r) => {
          const h = getRecordPrice(r, priceBasis);
          return h >= br.minHarga && h <= br.maxHarga;
        });
      }
    }
    if (selectedVariantKey) {
      list = list.filter((r) => {
        const key = `${fmtDimTriplet(r.p, r.l, r.t)}|${r.v}|${r.sat || '-'}`;
        return key === selectedVariantKey;
      });
    }
    return [...list].sort((a, b) => getRecordPrice(a, priceBasis) - getRecordPrice(b, priceBasis));
  }, [commodityRecords, selectedBracketId, selectedVariantKey, priceBrackets, priceBasis]);

  const totalRespPages = Math.max(1, Math.ceil(filteredRespondentRows.length / RESP_PAGE_SIZE));
  const paginatedRespondents = useMemo(() => {
    const start = (respPage - 1) * RESP_PAGE_SIZE;
    return filteredRespondentRows.slice(start, start + RESP_PAGE_SIZE);
  }, [filteredRespondentRows, respPage]);

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    if (selectedCommodityObj) {
      const bracketSheet = priceBrackets.map((b) => ({
        'Tingkat Range': `Range ${b.tierIndex}`,
        'Harga Min Setempat (Rp)': b.minHarga,
        'Harga Median Setempat (Rp)': b.medianHarga,
        'Harga Max Setempat (Rp)': b.maxHarga,
        'Harga Baku Min (Harga÷Konv)': b.minBaku,
        'Harga Baku Median (Harga÷Konv)': b.medianBaku,
        'Harga Baku Max (Harga÷Konv)': b.maxBaku,
        'Satuan Setempat Dominan': b.satDominan,
        'Rentang Panjang (m)':
          b.pMin === b.pMax ? b.pMin : `${b.pMin} - ${b.pMax}`,
        'Rentang Lebar (m)':
          b.lMin === b.lMax ? b.lMin : `${b.lMin} - ${b.lMax}`,
        [selectedCommodityObj.kelompok === 'natural'
          ? 'Rentang Tinggi (m)'
          : 'Rentang Berat']:
          b.tMin === b.tMax ? b.tMin : `${b.tMin} - ${b.tMax}`,
        'Rentang Konversi':
          b.konvMin === b.konvMax ? b.konvMin : `${b.konvMin} - ${b.konvMax}`,
        'Dimensi Paling Umum': b.topDimensions
          .map((d) => `${d.dimLabel} [${d.satSetempat}, ${d.pct}%]`)
          .join(' | '),
        'Jumlah Responden': b.count
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(bracketSheet),
        'Range Harga vs Dimensi'
      );

      const varSheet = dimensionVariants.map((v) => ({
        'Dimensi (P x L x T/Berat)': v.dimLabel,
        Panjang: v.p,
        Lebar: v.l,
        [selectedCommodityObj.kelompok === 'natural' ? 'Tinggi' : 'Berat']: v.t,
        Konversi: v.konv,
        'Satuan Setempat': v.satSetempat,
        'Harga Min Setempat (Rp)': v.minHarga,
        'Harga Median Setempat (Rp)': v.medianHarga,
        'Harga Max Setempat (Rp)': v.maxHarga,
        'Harga Baku Min (Harga÷Konv)': v.minBaku,
        'Harga Baku Median (Harga÷Konv)': v.medianBaku,
        'Harga Baku Max (Harga÷Konv)': v.maxBaku,
        'Jumlah Responden': v.count,
        'Sebaran Kab/Kota': v.kabList.join(', ')
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(varSheet),
        'Varian Dimensi'
      );

      const respSheet = filteredRespondentRows.map((r) => ({
        Kode: r.k,
        'Kab/Kota': r.kab,
        Responden: r.resp,
        Merek: r.merk || '-',
        'Satuan Setempat': r.sat || '-',
        Panjang: r.p,
        Lebar: r.l,
        [selectedCommodityObj.kelompok === 'natural' ? 'Tinggi' : 'Berat']: r.t,
        Konversi: r.v,
        'Harga Jul 2026': r.pj || '-',
        'Harga Okt 2026': r.po || '-',
        'Harga Baku (Harga÷Konv)': getRecordBakuPrice(r, priceBasis)
          ? Math.round(getRecordBakuPrice(r, priceBasis))
          : '-',
        Keterangan: r.ket || '-',
        'Catatan Outlier': r.out || 'Bersih'
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(respSheet),
        'Rincian Responden'
      );

      XLSX.writeFile(
        wb,
        `Referensi_Dimensi_${selectedCommodityObj.kd}_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } else {
      const catSheet = catalogRows.map((row) => ({
        Kode: row.commodity.kd,
        Kelompok: row.commodity.kelompok === 'natural' ? 'Natural' : 'Pabrikan',
        Komoditas: row.commodity.namaKomoditas,
        Kualitas: row.commodity.namaKualitas,
        'Satuan Baku': row.commodity.satuanBaku,
        'Dimensi Dominan': row.dominantDimLabel,
        'Satuan Setempat Dominan': row.dominantSat,
        'Konversi Dominan': row.dominantKonv,
        'Harga Min Setempat (Rp)': row.minHarga || '-',
        'Harga Median Setempat (Rp)': row.medianHarga || '-',
        'Harga Max Setempat (Rp)': row.maxHarga || '-',
        'Harga Baku Min (Harga÷Konv)': row.minBaku || '-',
        'Harga Baku Median (Harga÷Konv)': row.medianBaku || '-',
        'Harga Baku Max (Harga÷Konv)': row.maxBaku || '-',
        'Varian Dimensi': row.variantCount,
        'Total Catatan': row.totalCount
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(catSheet),
        'Ringkasan 63 Komoditas'
      );
      XLSX.writeFile(
        wb,
        `Referensi_Dimensi_Semua_Komoditas_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-6 animate-pulse space-y-3">
          <div className="h-6 w-64 bg-slate-200 rounded" />
          <div className="h-4 w-96 bg-slate-100 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-24 bg-slate-100 rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !dataset) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 text-sm text-rose-700 flex items-center gap-3">
        <AlertCircle className="w-5 h-5 shrink-0" />
        <span>{loadError || 'Data referensi dimensi tidak tersedia.'}</span>
      </div>
    );
  }

  const axisTLabel =
    selectedCommodityObj?.kelompok === 'pabrikan' ? 'Berat / Tebal' : 'Tinggi (m)';

  return (
    <div className="space-y-4">
      {/* Header Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-700">
              <Ruler className="w-4 h-4 shrink-0" />
              <span>Referensi Dimensi Lapangan · Material Natural &amp; Pabrikan</span>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-1">
              Referensi Dimensi (P × L × T / Berat) &amp; Range Harga Setempat
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              {dataset.commodities.length} Komoditas ({dataset.commodities.filter((c) => c.kelompok === 'natural').length} Natural ·{' '}
              {dataset.commodities.filter((c) => c.kelompok === 'pabrikan').length} Pabrikan) ·{' '}
              <span className="tabular-nums font-semibold text-slate-800">
                {formatRupiahNumber(dataset.records.length)}
              </span>{' '}
              catatan lapangan 14 Kab/Kota Kalbar
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIncludeOutliers((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                includeOutliers
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
              title="Data dengan indikasi salah input cm/meter atau kelebihan angka nol otomatis disaring agar range harga tetap akurat"
            >
              {includeOutliers ? (
                <Eye className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>
                {includeOutliers ? 'Outlier Ditampilkan' : 'Outlier Disaring'} (
                <span className="tabular-nums">{totalOutlierCountInScope}</span>)
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* Segmented Kelompok Filter */}
          <div className="lg:col-span-4 flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-600">
              Kelompok Material
            </label>
            <div className="grid grid-cols-3 p-1 bg-slate-100 rounded-lg border border-slate-200">
              {(
                [
                  { id: 'semua', label: 'Semua (63)' },
                  { id: 'natural', label: 'Natural (17)' },
                  { id: 'pabrikan', label: 'Pabrikan (46)' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setGroupFilter(tab.id);
                    if (
                      selectedKd !== 'ALL' &&
                      tab.id !== 'semua' &&
                      dataset.commodities.find((c) => c.kd === selectedKd)?.kelompok !== tab.id
                    ) {
                      setSelectedKd('ALL');
                    }
                  }}
                  className={`px-2 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    groupFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Commodity Selector */}
          <div className="lg:col-span-4 flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-600">
              Pilih Komoditas / Kualitas
            </label>
            <select
              value={selectedKd}
              onChange={(e) => setSelectedKd(e.target.value)}
              className="w-full px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
            >
              <option value="ALL">
                Semua Komoditas ({visibleCommodities.length} Kualitas — Ringkasan)
              </option>
              {visibleCommodities.map((c) => (
                <option key={c.kd} value={c.kd}>
                  [{c.kd}] {c.namaKomoditas} — {c.namaKualitas} ({c.kelompok === 'natural' ? 'Natural' : 'Pabrikan'})
                </option>
              ))}
            </select>
          </div>

          {/* Kab/Kota Filter */}
          <div className="lg:col-span-2 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-600">Kabupaten/Kota</label>
              {currentUser.kabupatenNama && selectedKab !== currentUser.kabupatenNama && (
                <button
                  type="button"
                  onClick={() => setSelectedKab(currentUser.kabupatenNama!)}
                  className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Wilayah Saya
                </button>
              )}
            </div>
            <select
              value={selectedKab}
              onChange={(e) => setSelectedKab(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
            >
              <option value="ALL">Semua 14 Kab/Kota</option>
              {kabOptions.map((k) => (
                <option key={k.kode} value={k.nama}>
                  [{k.kode}] {k.nama}
                </option>
              ))}
            </select>
          </div>

          {/* Search */}
          <div className="lg:col-span-2 flex flex-col gap-1">
            <label className="text-[11px] font-bold text-slate-600">
              Cari Merek / Toko / Ukuran
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari kayu, resak, pickup..."
                className="w-full pl-8 pr-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>
        </div>

        {/* Second Row: Quick Commodity Shortcuts + Cek Harga -> Dimensi */}
        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Quick Commodity Picks */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold text-slate-500 mr-1 whitespace-nowrap">
              Cepat Pilih:
            </span>
            {POPULAR_VARIABLE_CODES.map((code) => {
              const com = dataset.commodities.find((c) => c.kd === code);
              if (!com) return null;
              if (groupFilter !== 'semua' && com.kelompok !== groupFilter) return null;
              const isActive = selectedKd === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSelectedKd(isActive ? 'ALL' : code)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {com.namaKualitas.length > 22
                    ? `${com.namaKomoditas}`
                    : com.namaKualitas}
                </button>
              );
            })}
          </div>

          {/* Cek Harga -> Dimensi + Basis Periode */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5">
              <Calculator className="w-3.5 h-3.5 text-sky-700 shrink-0" />
              <label className="text-[11px] font-bold text-sky-900 whitespace-nowrap">
                Cek Harga (Rp):
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={priceLookupInput}
                onChange={(e) => setPriceLookupInput(e.target.value)}
                placeholder="mis. 120000"
                className="w-28 px-2 py-1 text-xs font-mono tabular-nums bg-white border border-sky-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              {priceLookupInput && (
                <button
                  type="button"
                  onClick={() => setPriceLookupInput('')}
                  className="text-[11px] font-bold text-sky-700 hover:text-sky-900 cursor-pointer px-1"
                  title="Hapus nominal cek harga"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={priceBasis}
                onChange={(e) => setPriceBasis(e.target.value as PriceBasis)}
                className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500"
                title="Basis harga satuan setempat yang digunakan untuk range harga"
              >
                <option value="terbaru">Harga Terbaru (Okt / Jul 2026)</option>
                <option value="okt_2026">Khusus Oktober 2026</option>
                <option value="jul_2026">Khusus Juli 2026</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* MODE A: OVERVIEW CATALOG OF ALL COMMODITIES */}
      {selectedKd === 'ALL' ? (
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Ringkasan Dimensi &amp; Range Harga Seluruh Komoditas ({catalogRows.length})
              </h2>
              <p className="text-xs text-slate-600">
                {parsedLookupPrice > 0
                  ? `Menampilkan komoditas dengan rentang harga setempat sekitar Rp ${formatRupiahNumber(parsedLookupPrice)}. Klik "Lihat Range" untuk rincian dimensi per tingkat harga.`
                  : 'Klik baris atau tombol "Lihat Range" untuk melihat pembagian range harga sekian dan ukuran dimensinya.'}
              </p>
            </div>
            {(groupFilter !== 'semua' ||
              selectedKab !== 'ALL' ||
              searchQuery ||
              priceLookupInput) && (
              <button
                type="button"
                onClick={() => {
                  setGroupFilter('semua');
                  setSelectedKab('ALL');
                  setSearchQuery('');
                  setPriceLookupInput('');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer self-start sm:self-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>

          {catalogRows.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Tidak ada komoditas yang sesuai filter atau nominal harga tersebut. Coba ubah kata kunci atau reset filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                    <th className="py-2.5 px-3 whitespace-nowrap">Kode</th>
                    <th className="py-2.5 px-3">Komoditas &amp; Kualitas</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Kelompok</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Dimensi Dominan (P × L × T/Berat)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Satuan &amp; Konversi</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Range Harga Setempat (Rp)</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Range Harga Baku (÷ Konv)</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Varian / Data</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {catalogRows.map((row) => (
                    <tr
                      key={row.commodity.kd}
                      onClick={() => setSelectedKd(row.commodity.kd)}
                      className="hover:bg-rose-50/40 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-3 font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                        {row.commodity.kd}
                      </td>
                      <td className="py-2.5 px-3 min-w-[220px]">
                        <div className="font-bold text-slate-900">
                          {row.commodity.namaKomoditas}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {row.commodity.namaKualitas} · Satuan baku: {row.commodity.satuanBaku}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-bold ${
                            row.commodity.kelompok === 'natural'
                              ? 'text-emerald-700'
                              : 'text-sky-700'
                          }`}
                        >
                          {row.commodity.kelompok === 'natural' ? 'Natural' : 'Pabrikan'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {row.dominantDimLabel}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        <span className="font-semibold">{row.dominantSat}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="font-mono tabular-nums">
                          konv {fmtDimNum(row.dominantKonv)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-slate-900">
                          {row.minHarga > 0
                            ? row.minHarga === row.maxHarga
                              ? formatRupiahNumber(row.minHarga)
                              : `${formatRupiahNumber(row.minHarga)} – ${formatRupiahNumber(row.maxHarga)}`
                            : '-'}
                        </div>
                        {row.medianHarga > 0 && (
                          <div className="text-[11px] text-slate-500">
                            Med: {formatRupiahNumber(row.medianHarga)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-bold text-emerald-800">
                          {row.minBaku > 0
                            ? row.minBaku === row.maxBaku
                              ? formatRupiahNumber(row.minBaku)
                              : `${formatRupiahNumber(row.minBaku)} – ${formatRupiahNumber(row.maxBaku)}`
                            : '-'}
                        </div>
                        {row.medianBaku > 0 && (
                          <div className="text-[11px] text-emerald-700/80">
                            Med: {formatRupiahNumber(row.medianBaku)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-slate-700 whitespace-nowrap">
                        <span className="font-bold text-slate-900">{row.variantCount}</span>
                        <span className="text-slate-400"> / </span>
                        <span>{row.totalCount}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedKd(row.commodity.kd);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-rose-600 text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          <span>Lihat Range</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* MODE B: SPECIFIC COMMODITY VIEW (RANGE HARGA -> DIMENSI + VARIAN + RESPONDEN) */
        selectedCommodityObj && (
          <div className="space-y-4">
            {/* Commodity Header & KPI Strip */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedKd('ALL')}
                    className="mt-0.5 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Semua</span>
                  </button>
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      Kode {selectedCommodityObj.kd} ·{' '}
                      {selectedCommodityObj.kelompok === 'natural'
                        ? 'Material Natural'
                        : 'Material Pabrikan'}{' '}
                      · Satuan Baku: <span className="text-slate-900 font-bold">{selectedCommodityObj.satuanBaku}</span>
                    </div>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                      {selectedCommodityObj.namaKomoditas} — {selectedCommodityObj.namaKualitas}
                    </h2>
                  </div>
                </div>
              </div>

              {/* 5 KPI Figures */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-3">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Catatan Valid
                  </div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatRupiahNumber(commodityRecords.length)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {selectedKab === 'ALL' ? '14 Kab/Kota Kalbar' : selectedKab}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Varian Dimensi Unik
                  </div>
                  <div className="text-lg font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                    {dimensionVariants.length}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Format {selectedCommodityObj.dimAxisLabel}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Rentang Harga Setempat
                  </div>
                  <div className="text-sm font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                    {priceBrackets.length > 0
                      ? `${formatRupiahNumber(priceBrackets[0].minHarga)} – ${formatRupiahNumber(
                          priceBrackets[priceBrackets.length - 1].maxHarga
                        )}`
                      : '-'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Harga per satuan setempat
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80">
                  <div className="text-[11px] font-semibold text-emerald-800">
                    Rentang Harga Baku (÷ Konv)
                  </div>
                  <div className="text-sm font-extrabold font-mono tabular-nums text-emerald-950 mt-0.5">
                    {(() => {
                      const bakus = commodityRecords
                        .map((r) => getRecordBakuPrice(r, priceBasis))
                        .filter((b) => b > 0);
                      if (bakus.length === 0) return '-';
                      const bMin = Math.round(Math.min(...bakus));
                      const bMax = Math.round(Math.max(...bakus));
                      return bMin === bMax
                        ? formatRupiahNumber(bMin)
                        : `${formatRupiahNumber(bMin)} – ${formatRupiahNumber(bMax)}`;
                    })()}
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-0.5 font-mono tabular-nums">
                    Med:{' '}
                    {(() => {
                      const bakus = commodityRecords
                        .map((r) => getRecordBakuPrice(r, priceBasis))
                        .filter((b) => b > 0);
                      return bakus.length > 0
                        ? `Rp ${formatRupiahNumber(Math.round(calcMedian(bakus)))}`
                        : '-';
                    })()}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Rentang Konversi
                  </div>
                  <div className="text-sm font-extrabold font-mono tabular-nums text-slate-900 mt-0.5">
                    {priceBrackets.length > 0
                      ? (() => {
                          const kMin = Math.min(...priceBrackets.map((b) => b.konvMin));
                          const kMax = Math.max(...priceBrackets.map((b) => b.konvMax));
                          return kMin === kMax
                            ? `${fmtDimNum(kMin)}`
                            : `${fmtDimNum(kMin)} – ${fmtDimNum(kMax)}`;
                        })()
                      : '-'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Pembagi harga setempat → baku
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Price Match Result Banner */}
            {lookupMatchedBracketsAndVariants && (
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-4">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-sky-700 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-extrabold text-sky-950">
                      Hasil Cek Harga Rp {formatRupiahNumber(parsedLookupPrice)} pada{' '}
                      {selectedCommodityObj.namaKualitas}
                    </div>
                    <p className="text-xs text-sky-800 mt-0.5">
                      {lookupMatchedBracketsAndVariants.isExact
                        ? 'Ditemukan kecocokan langsung pada rentang harga lapangan berikut:'
                        : 'Nominal di luar rentang persis; berikut varian dimensi dengan harga terdekat:'}
                    </p>
                    <div className="mt-2.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                      {lookupMatchedBracketsAndVariants.variants.map((v) => (
                        <button
                          key={v.key}
                          type="button"
                          onClick={() => {
                            setSelectedVariantKey(v.key);
                            setSelectedBracketId(null);
                            setDetailTab('respondents');
                            setRespPage(1);
                          }}
                          className="text-left p-2.5 rounded-lg bg-white border border-sky-200 hover:border-sky-400 transition-colors cursor-pointer"
                        >
                          <div className="font-mono tabular-nums text-xs font-extrabold text-slate-900">
                            {v.dimLabel} · {v.satSetempat}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                            Konv <span className="font-semibold">{fmtDimNum(v.konv)}</span> ·{' '}
                            Setempat {formatRupiahNumber(v.minHarga)}–{formatRupiahNumber(v.maxHarga)} ({v.count} resp)
                          </div>
                          <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 tabular-nums">
                            Harga Baku (÷ Konv):{' '}
                            {v.minBaku > 0
                              ? v.minBaku === v.maxBaku
                                ? `Rp ${formatRupiahNumber(v.minBaku)}`
                                : `Rp ${formatRupiahNumber(v.minBaku)}–${formatRupiahNumber(v.maxBaku)}`
                              : '-'}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SECTION 1: PANDUAN RANGE HARGA -> DIMENSI (THE CORE FEATURE) */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <Layers className="w-4 h-4 text-rose-600" />
                    <span>Panduan Range Harga Setempat → Dimensi (P × L × {axisTLabel})</span>
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pilih salah satu tingkat range harga di bawah untuk memfilter rincian responden dengan rentang harga tersebut.
                  </p>
                </div>
                {selectedBracketId && (
                  <button
                    type="button"
                    onClick={() => setSelectedBracketId(null)}
                    className="text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer whitespace-nowrap"
                  >
                    Tampilkan Semua Range
                  </button>
                )}
              </div>

              {priceBrackets.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Belum ada data harga satuan setempat pada filter ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                        <th className="py-2.5 px-3 whitespace-nowrap">Kelompok Harga</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Range Harga Setempat (Rp)</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Range Harga Baku (÷ Konv)</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Satuan Setempat</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Rentang Ukuran P × L × {axisTLabel}</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Rentang Konversi</th>
                        <th className="py-2.5 px-3">Dimensi Paling Umum di Range Ini</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Responden</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {priceBrackets.map((b) => {
                        const isPriceHit =
                          parsedLookupPrice > 0 &&
                          parsedLookupPrice >= b.minHarga &&
                          parsedLookupPrice <= b.maxHarga;
                        const isSelected = selectedBracketId === b.id;

                        return (
                          <tr
                            key={b.id}
                            onClick={() => {
                              setSelectedBracketId(isSelected ? null : b.id);
                              setSelectedVariantKey(null);
                              setDetailTab('respondents');
                              setRespPage(1);
                            }}
                            className={`transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-rose-50'
                                : isPriceHit
                                ? 'bg-sky-50/80 hover:bg-sky-100/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="font-bold text-slate-900">
                                Range {b.tierIndex}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                Med: Rp {formatRupiahNumber(b.medianHarga)}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums font-extrabold text-slate-900 whitespace-nowrap">
                              {b.minHarga === b.maxHarga
                                ? `Rp ${formatRupiahNumber(b.minHarga)}`
                                : `Rp ${formatRupiahNumber(b.minHarga)} – ${formatRupiahNumber(b.maxHarga)}`}
                              {isPriceHit && (
                                <div className="text-[10px] font-sans font-bold text-sky-700 mt-0.5">
                                  Cocok dengan harga input
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums whitespace-nowrap">
                              <div className="font-bold text-emerald-800">
                                {b.minBaku > 0
                                  ? b.minBaku === b.maxBaku
                                    ? `Rp ${formatRupiahNumber(b.minBaku)}`
                                    : `Rp ${formatRupiahNumber(b.minBaku)} – ${formatRupiahNumber(b.maxBaku)}`
                                  : '-'}
                              </div>
                              {b.medianBaku > 0 && (
                                <div className="text-[11px] text-emerald-700/80">
                                  Med: Rp {formatRupiahNumber(b.medianBaku)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 font-semibold text-slate-800 whitespace-nowrap">
                              {b.satDominan}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                              <div>
                                P: {b.pMin === b.pMax ? fmtDimNum(b.pMin) : `${fmtDimNum(b.pMin)}–${fmtDimNum(b.pMax)}`}
                              </div>
                              <div>
                                L: {b.lMin === b.lMax ? fmtDimNum(b.lMin) : `${fmtDimNum(b.lMin)}–${fmtDimNum(b.lMax)}`}
                              </div>
                              <div>
                                {selectedCommodityObj.kelompok === 'natural' ? 'T' : 'B'}:{' '}
                                {b.tMin === b.tMax ? fmtDimNum(b.tMin) : `${fmtDimNum(b.tMin)}–${fmtDimNum(b.tMax)}`}
                              </div>
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                              {b.konvMin === b.konvMax
                                ? fmtDimNum(b.konvMin)
                                : `${fmtDimNum(b.konvMin)} – ${fmtDimNum(b.konvMax)}`}
                            </td>
                            <td className="py-3 px-3 min-w-[260px]">
                              <div className="space-y-1">
                                {b.topDimensions.map((td, idx) => (
                                  <div
                                    key={`${td.dimLabel}-${td.satSetempat}-${idx}`}
                                    className="flex items-center justify-between gap-2 text-[11px]"
                                  >
                                    <span className="font-mono tabular-nums font-bold text-slate-800">
                                      {td.dimLabel}
                                    </span>
                                    <span className="text-slate-600 truncate">
                                      {td.satSetempat} · konv {fmtDimNum(td.konv)}
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-rose-700 shrink-0">
                                      {td.pct}% ({td.count})
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                              {b.count}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* SECTION 2: TABBED VARIAN DIMENSI & RINCIAN RESPONDEN */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
                  <button
                    type="button"
                    onClick={() => setDetailTab('variants')}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      detailTab === 'variants'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Daftar Varian Dimensi ({dimensionVariants.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('respondents')}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      detailTab === 'respondents'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Rincian Responden ({filteredRespondentRows.length})
                  </button>
                </div>

                {(selectedBracketId || selectedVariantKey) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBracketId(null);
                      setSelectedVariantKey(null);
                      setRespPage(1);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span>Hapus Filter Baris Aktif</span>
                  </button>
                )}
              </div>

              {detailTab === 'variants' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                        <th className="py-2.5 px-3 whitespace-nowrap">Dimensi (P × L × {axisTLabel})</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Satuan Setempat</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Konversi</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Range Harga Setempat (Rp)</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">Median (Rp)</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          Harga Baku (Harga ÷ Konv)
                        </th>
                        <th className="py-2.5 px-3 text-center whitespace-nowrap">Responden</th>
                        <th className="py-2.5 px-3">Kab/Kota &amp; Merek Umum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {dimensionVariants.map((v) => {
                        const isMatched =
                          parsedLookupPrice > 0 &&
                          v.minHarga > 0 &&
                          parsedLookupPrice >= v.minHarga &&
                          parsedLookupPrice <= v.maxHarga;
                        return (
                          <tr
                            key={v.key}
                            onClick={() => {
                              setSelectedVariantKey(v.key);
                              setSelectedBracketId(null);
                              setDetailTab('respondents');
                              setRespPage(1);
                            }}
                            className={`transition-colors cursor-pointer ${
                              isMatched
                                ? 'bg-sky-50/70 hover:bg-sky-100/70'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 px-3 font-mono tabular-nums font-extrabold text-slate-900 whitespace-nowrap">
                              {v.dimLabel}
                              {v.hasOutlier && (
                                <span className="ml-1.5 text-[10px] font-sans font-bold text-amber-700">
                                  (Outlier)
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                              {v.satSetempat}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                              {fmtDimNum(v.konv)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                              {v.minHarga > 0
                                ? v.minHarga === v.maxHarga
                                  ? formatRupiahNumber(v.minHarga)
                                  : `${formatRupiahNumber(v.minHarga)} – ${formatRupiahNumber(v.maxHarga)}`
                                : '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {v.medianHarga > 0 ? formatRupiahNumber(v.medianHarga) : '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-bold text-emerald-800">
                                {v.minBaku > 0
                                  ? v.minBaku === v.maxBaku
                                    ? formatRupiahNumber(v.minBaku)
                                    : `${formatRupiahNumber(v.minBaku)} – ${formatRupiahNumber(v.maxBaku)}`
                                  : '-'}
                              </div>
                              {v.medianBaku > 0 && (
                                <div className="text-[11px] text-emerald-700/80">
                                  Med: {formatRupiahNumber(v.medianBaku)}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-rose-700 whitespace-nowrap">
                              {v.count}
                            </td>
                            <td className="py-2.5 px-3 text-[11px] text-slate-600 min-w-[220px]">
                              <div className="truncate max-w-xs" title={v.kabList.join(', ')}>
                                <Building2 className="w-3 h-3 inline mr-1 text-slate-400" />
                                {v.kabList.length > 3
                                  ? `${v.kabList.slice(0, 3).join(', ')} +${v.kabList.length - 3} kab`
                                  : v.kabList.join(', ')}
                              </div>
                              {v.topMerks.length > 0 && (
                                <div className="text-slate-500 truncate max-w-xs">
                                  Merek: {v.topMerks.join(', ')}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                          <th className="py-2.5 px-3 whitespace-nowrap">Kab/Kota</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Responden &amp; Merek</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Satuan Setempat</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">P × L × {axisTLabel}</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Konv</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Jul 2026 (Rp)</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">Okt 2026 (Rp)</th>
                          <th className="py-2.5 px-3 text-right whitespace-nowrap">
                            Harga Baku (÷ Konv)
                          </th>
                          <th className="py-2.5 px-3">Keterangan / Catatan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {paginatedRespondents.map((r, i) => (
                          <tr
                            key={`${r.ck}-${r.resp}-${i}`}
                            className={r.out ? 'bg-amber-50/60' : 'hover:bg-slate-50'}
                          >
                            <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                              {r.kab}
                            </td>
                            <td className="py-2 px-3 min-w-[190px]">
                              <div className="font-bold text-slate-900">{r.resp}</div>
                              {r.merk && (
                                <div className="text-[11px] text-slate-500">{r.merk}</div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                              {r.sat || '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                              {fmtDimTriplet(r.p, r.l, r.t)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {fmtDimNum(r.v)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                              {r.pj > 0 ? formatRupiahNumber(r.pj) : '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                              {r.po > 0 ? formatRupiahNumber(r.po) : '-'}
                            </td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {getRecordBakuPrice(r, priceBasis) > 0
                                ? formatRupiahNumber(Math.round(getRecordBakuPrice(r, priceBasis)))
                                : '-'}
                            </td>
                            <td className="py-2 px-3 text-[11px] text-slate-600 min-w-[180px]">
                              <div>{r.ket || '-'}</div>
                              {r.out && (
                                <div className="text-amber-700 font-semibold mt-0.5">
                                  Outlier: {r.out}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {totalRespPages > 1 && (
                    <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-xs text-slate-600">
                      <span className="tabular-nums">
                        Halaman {respPage} dari {totalRespPages} ({filteredRespondentRows.length} baris)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={respPage <= 1}
                          onClick={() => setRespPage((p) => Math.max(1, p - 1))}
                          className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={respPage >= totalRespPages}
                          onClick={() => setRespPage((p) => Math.min(totalRespPages, p + 1))}
                          className="p-1.5 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
};
