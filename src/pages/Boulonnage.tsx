import React, { useState, useEffect, useMemo } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useSite } from '../contexts/SiteContext';
import {
  Hammer,
  Layers,
  HardHat,
  Calendar,
  Building,
  Users,
  FileText,
  Search,
  X,
  AlertTriangle,
  ChevronLeft, ChevronRight,
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { PhotoBannerBg } from '../components/PhotoBanner';
import { getMonthPeriod, previousMonthKey, monthKeyForDate, ClosuresMap } from '../lib/closurePeriods';
import { RED_BELOW_PCT } from '../lib/operationalAlerts';
import { getReportSiteName } from '../lib/reportBranding';
import { fmtNum } from '../lib/formatNumber';
import { ANNEX_TYPES, readAnnexType } from '../lib/operationTypes';
import { addAnnexRow, emptyAnnexTotals } from '../lib/annexReport';
import { serverTodayStr } from '../lib/serverClock';
import { isSealedRegister } from '../lib/registerStatus';
import { fmtDateFr, BoulonnageLine, ChantierInfoMap, PostLabel } from '../lib/boulonnageReport';
import { BoulonnageExcelButton } from '../components/BoulonnageExcelButton';
import { KpiCard } from '../components/KpiCard';
import { subscribeShared } from '../lib/sharedData';

interface ExcelBoulonnage {
  sectorGroup?: string;
  chantierId: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  type: string;
  plannedBolts: number;
  realBolts: number;
  hasGrillage: boolean;
  grillageQuantity: number;
  remarks?: string;
}

interface RowWrapper {
  rowId: string;
  plan: ExcelBoulonnage;
  reel: ExcelBoulonnage;
}

interface ProductionDay {
  id: string;
  date: string;
  siteId: string;
  postes: {
    poste1?: {
      boulonnage?: RowWrapper[];
    };
    poste2?: {
      boulonnage?: RowWrapper[];
    };
    poste3?: {
      boulonnage?: RowWrapper[];
    };
  };
}

// ── Aides de période ─────────────────────────────────────────────────────────────────────────
const pad2 = (n: number) => String(n).padStart(2, '0');
const lastDayOfMonth = (monthKey: string): string => {
  const [y, m] = monthKey.split('-').map(Number);
  return `${monthKey}-${pad2(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
};
const monthLabelFr = (monthKey: string): string => {
  const [y, m] = monthKey.split('-').map(Number);
  const s = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const NO_CHANTIER = '__sans_chantier__';
const normMatricule = (m?: string): string => String(m ?? '').trim().toUpperCase();
// Boulons : nombres ENTIERS ≥ 0. Grillage : m² au DIXIÈME ≥ 0 (le fichier SMI a des surfaces comme 1,3 m²).
const whole = (v: unknown): number => Math.max(0, Math.round(Number(v) || 0));
const m2 = (v: unknown): number => Math.max(0, Math.round((Number(v) || 0) * 10) / 10);
const r1 = (n: number): number => Math.round(n * 10) / 10; // somme de m² sans décimale parasite
// Type exécuté : le réalisé prime, puis le prévu (même règle dans la synthèse et dans le registre)
const typeOf = (row: any): string => readAnnexType({ type: row?.reel?.type || row?.plan?.type }, [...ANNEX_TYPES, String(row?.reel?.type || row?.plan?.type || '')]);
const isBoltRow = (row: any): boolean => { const t = typeOf(row); return t === 'Boulonnage' || t === 'Soutènement'; };
// Règle de couleur des taux de la plateforme : ≥ 100 % vert, ≥ 80 % ambre, sinon rouge
const rateBadge = (pct: number | null) =>
  pct === null ? 'bg-slate-100 text-slate-500' : pct >= 100 ? 'bg-emerald-100 text-emerald-800' : pct >= RED_BELOW_PCT ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800';
/**
 * Personne d'une fiche : celle inscrite au RÉALISÉ. Le prévu ne sert que si le réalisé n'indique personne ET que du
 * travail a bien été posé (boulons ou grillage) : une fiche vide n'est jamais attribuée à la personne prévue.
 */
const personOf = (row: any, role: 'miner' | 'assistant'): { matricule: string; name: string } => {
  const k = role === 'miner' ? 'miner' : 'assistant';
  const realMat = normMatricule(row?.reel?.[`${k}Matricule`]);
  if (realMat) return { matricule: realMat, name: row?.reel?.[`${k}Name`] || '' };
  const worked = whole(row?.reel?.realBolts) > 0 || m2(row?.reel?.grillageQuantity) > 0;
  if (worked && row?.plan?.[`${k}Matricule`]) return { matricule: normMatricule(row.plan[`${k}Matricule`]), name: row?.plan?.[`${k}Name`] || '' };
  return { matricule: '', name: '' };
};

export const Boulonnage: React.FC = () => {
  const { activeSiteId } = useSite();

  // Période : un mois (période de CLÔTURE par défaut, ou mois calendaire). Les dates restent modifiables à la main.
  const [monthKey, setMonthKey] = useState<string>(() => serverTodayStr().slice(0, 7));
  // Le mois d'ouverture suit la période de CLÔTURE (après la date de clôture, on est déjà dans le mois suivant)
  const monthAligned = React.useRef(false);
  const [periodMode, setPeriodMode] = useState<'closure' | 'calendar'>('closure');
  const [customRange, setCustomRange] = useState<{ start: string; end: string } | null>(null);
  const [closures, setClosures] = useState<ClosuresMap>({});
  const [activeSubTab, setActiveSubTab] = useState<'chantier' | 'miner' | 'assistant' | 'history'>('chantier');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEmployeeReport, setSelectedEmployeeReport] = useState<{
    matricule: string;
    name: string;
    role: 'miner' | 'assistant';
  } | null>(null);

  // Échap ferme la fiche individuelle
  useEffect(() => {
    if (!selectedEmployeeReport) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedEmployeeReport(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedEmployeeReport]);

  // Loaded data
  const [productionDays, setProductionDays] = useState<ProductionDay[]>([]);
  const [unsealedCandidates, setUnsealedCandidates] = useState<string[]>([]);
  const [chantierInfo, setChantierInfo] = useState<ChantierInfoMap>({});
  const [employeesMap, setEmployeesMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Dates de clôture des mois (Règle B), comme Analytics / Chantiers / Analyse
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      const map = snap.exists() ? (snap.data() as ClosuresMap) : {};
      setClosures(map);
      if (!monthAligned.current) { monthAligned.current = true; setMonthKey(monthKeyForDate(serverTodayStr(), map)); }
    }, () => setClosures({}));
    return () => unsub();
  }, []);

  // Load chantiers to resolve names (and sectors, for the Excel report)
  useEffect(() => {
    const unsub = subscribeShared('chantiers', {}, (docs) => {
      const mapping: ChantierInfoMap = {};
      docs.forEach(data => {
        mapping[data.id] = { name: String(data.name ?? data.id), sector: data.sector };
      });
      setChantierInfo(mapping);
    });
    return () => unsub();
  }, []);

  const chantiersMap = useMemo(() => {
    const m: Record<string, string> = {};
    Object.keys(chantierInfo).forEach(id => { const info = chantierInfo[id]; if (info) m[id] = info.name; });
    return m;
  }, [chantierInfo]);

  // Nom lisible d'un chantier — jamais l'identifiant technique brut (un chantier supprimé n'existe plus)
  const chantierLabel = (id?: string): string => {
    if (!id) return 'Sans chantier';
    if (id.startsWith('stock_')) return id.replace('stock_', 'STOCK : ');
    return chantiersMap[id] || `Chantier supprimé (réf. ${id.slice(0, 6)})`;
  };

  // Load employees/personnel to resolve names from matricules
  useEffect(() => {
    const unsub = subscribeShared('personnel', {}, (docs) => {
      const mapping: Record<string, string> = {};
      docs.forEach(data => {
        const mat = normMatricule(data.matricule || data.id);
        const fullName = `${data.prenom || data.firstName || ''} ${data.nom || data.lastName || ''}`.trim() || data.name;
        if (mat && fullName) {
          mapping[mat] = fullName;
        }
      });
      setEmployeesMap(mapping);
    });
    return () => unsub();
  }, []);

  // ── Période affichée ──
  const todayStr = serverTodayStr();
  const monthPeriod = useMemo(() => (
    periodMode === 'closure'
      ? getMonthPeriod(monthKey, closures)
      : { start: `${monthKey}-01`, end: lastDayOfMonth(monthKey), startIsClosure: false, endIsClosure: false }
  ), [periodMode, monthKey, closures]);
  const startDate = customRange ? customRange.start : monthPeriod.start;
  const endDate = customRange ? customRange.end : monthPeriod.end;
  const isClosed = !!closures[monthKey]?.closureDate;

  const monthOptions = useMemo(() => {
    const list: string[] = [];
    // mois métier en cours (après une clôture, c'est déjà le mois suivant) : jamais plus ancien que le mois calendaire
    const calMonth = serverTodayStr().slice(0, 7);
    const bizMonth = monthKeyForDate(serverTodayStr(), closures);
    let k = bizMonth > calMonth ? bizMonth : calMonth;
    for (let i = 0; i < 24; i++) { list.push(k); k = previousMonthKey(k); }
    if (!list.includes(monthKey)) list.push(monthKey);
    return list;
  }, [monthKey, closures]);

  // Journées avec boulonnage dont le registre n'est pas scellé, dans la période (leurs boulons ne sont pas comptés)
  const unsealedDates = useMemo(
    () => Array.from(new Set(unsealedCandidates)).filter(d => d >= startDate && d <= endDate && d <= todayStr).sort(),
    [unsealedCandidates, startDate, endDate, todayStr]
  );

  const periodMeta = useMemo(() => {
    const periodShort = `${fmtDateFr(startDate)} → ${fmtDateFr(endDate)}`;
    if (customRange) {
      return {
        periodShort,
        periodLine: `Période : du ${fmtDateFr(startDate)} au ${fmtDateFr(endDate)} (période personnalisée)`,
        statusLine: 'Période personnalisée',
        provisional: endDate >= todayStr,
        fileLabel: `${startDate.split('-').reverse().join(' ')} au ${endDate.split('-').reverse().join(' ')}`,
      };
    }
    const label = monthLabelFr(monthKey);
    const kindText = periodMode === 'calendar'
      ? 'mois calendaire'
      : (monthPeriod.startIsClosure || monthPeriod.endIsClosure ? 'période de clôture' : 'dates de clôture non saisies : mois calendaire');
    return {
      periodShort,
      periodLine: `Période : du ${fmtDateFr(startDate)} au ${fmtDateFr(endDate)} — ${label} (${kindText})`,
      statusLine: isClosed ? 'Mois clôturé' : endDate >= todayStr ? 'Mois en cours — rapport provisoire' : 'Mois non clôturé — rapport provisoire',
      provisional: !isClosed,
      fileLabel: periodMode === 'calendar' ? `${label} (mois calendaire)` : label,
    };
  }, [customRange, startDate, endDate, monthKey, periodMode, monthPeriod, isClosed, todayStr]);

  // Registres du site, limités à la période affichée (lib/sharedData.ts : abonnement partagé et fenêtré).
  useEffect(() => {
    if (!activeSiteId) return;
    setLoading(true);
    const unsub = subscribeShared('production', { from: startDate, to: endDate, siteId: activeSiteId }, (docs) => {
      const days: ProductionDay[] = [];
      const pending: string[] = [];
      docs.forEach((d) => {
        const data = d as unknown as Omit<ProductionDay, 'id'> & { status?: string };
        if (!data.date) return;
        // Ne compter que le travail validé/scellé (on ignore les brouillons)…
        if (!isSealedRegister(data)) {
          // …mais on repère les journées avec du boulonnage dont le registre n'est pas scellé, pour avertir.
          const postes: any = data.postes || {};
          const hasBoulonnage = ['poste1', 'poste2', 'poste3'].some(k =>
            (postes[k]?.boulonnage || []).some((r: any) => whole(r?.reel?.realBolts) > 0 || m2(r?.reel?.grillageQuantity) > 0)
          );
          if (hasBoulonnage) pending.push(data.date);
          return;
        }
        days.push({
          ...data,
          id: d.id,
        });
      });
      // Sort descending by date
      days.sort((a, b) => b.date.localeCompare(a.date));
      setProductionDays(days);
      setUnsealedCandidates(pending);
      setLoading(false);
    }, (error) => {
      console.error("Error loading production for boulonnage tracking:", error);
      setLoading(false);
    });

    return () => unsub();
  }, [activeSiteId, startDate, endDate]);

  // Filter days based on the period
  const filteredDays = useMemo(
    () => productionDays.filter(day => day.date >= startDate && day.date <= endDate),
    [productionDays, startDate, endDate]
  );

  // Toutes les lignes de travaux annexes (date, poste) ; les analyses de boulons ne gardent que Boulonnage et Soutènement
  const allAnnexRows = useMemo(() => filteredDays.flatMap(day => {
    const rows: { date: string; poste: string; row: RowWrapper }[] = [];
    const postes = day.postes || {};

    if (postes.poste1?.boulonnage) {
      postes.poste1.boulonnage.forEach(r => rows.push({ date: day.date, poste: 'Poste 1', row: r }));
    }
    if (postes.poste2?.boulonnage) {
      postes.poste2.boulonnage.forEach(r => rows.push({ date: day.date, poste: 'Poste 2', row: r }));
    }
    if (postes.poste3?.boulonnage) {
      postes.poste3.boulonnage.forEach(r => rows.push({ date: day.date, poste: 'Poste 3', row: r }));
    }
    return rows;
  }), [filteredDays]);
  const allBoulonnageRows = useMemo(() => allAnnexRows.filter(({ row }) => !!row && isBoltRow(row)), [allAnnexRows]);
  // Autres travaux annexes (sondages, ancrages, mises à disposition, relevage, types ajoutés) : un bloc par type
  const otherAnnexTotals = useMemo(() => {
    const t = emptyAnnexTotals();
    allAnnexRows.forEach(({ row }) => { if (row && !isBoltRow(row)) addAnnexRow(t, row, [...ANNEX_TYPES, String(row?.reel?.type || row?.plan?.type || '')]); });
    return t;
  }, [allAnnexRows]);

  // Fiches réduites à l'essentiel pour l'Excel (dates, chantiers, boulons posés, grillage m²) — sans aucun nom
  const reportLines = useMemo<BoulonnageLine[]>(() => allBoulonnageRows
    .filter(({ row }) => !!row)
    .map(({ date, poste, row }) => ({
      date,
      poste: poste as PostLabel,
      chantierId: row.reel?.chantierId || row.plan?.chantierId || '',
      sectorGroup: row.reel?.sectorGroup || row.plan?.sectorGroup,
      bolts: whole(row.reel?.realBolts),
      grillage: m2(row.reel?.grillageQuantity),
    })), [allBoulonnageRows]);

  // Compute performance report data for the selected employee
  const employeeReportData = useMemo(() => {
    if (!selectedEmployeeReport) return null;
    const { matricule, role } = selectedEmployeeReport;
    const wanted = normMatricule(matricule);

    // Filter rows where the selected employee was involved in either actual (reel) or planned (plan) as fallback
    const list = allBoulonnageRows.filter(({ row }) => !!row && personOf(row, role).matricule === wanted);

    const totalRealBolts = list.reduce((acc, { row }) => acc + whole(row.reel?.realBolts), 0);
    const totalRealGrillage = r1(list.reduce((acc, { row }) => acc + (m2(row.reel?.grillageQuantity)), 0));

    return {
      list,
      totalRealBolts,
      totalRealGrillage
    };
  }, [selectedEmployeeReport, allBoulonnageRows]);

  // Aggregations
  // 1. By Chantier (les fiches sans chantier forment une ligne « Sans chantier » : le total du tableau = le total des compteurs)
  const chantierStats = useMemo(() => {
    const stats: Record<string, {
      chantierId: string;
      chantierName: string;
      plannedBolts: number;
      realBolts: number;
      plannedGrillage: number;
      realGrillage: number;
      boulonnageCount: number;
      soutenementCount: number;
    }> = {};

    allBoulonnageRows.forEach(({ row }) => {
      if (!row) return;
      const chantierId = row.reel?.chantierId || row.plan?.chantierId || '';
      const key = chantierId || NO_CHANTIER;

      if (!stats[key]) {
        stats[key] = {
          chantierId: key,
          chantierName: chantierLabel(chantierId),
          plannedBolts: 0,
          realBolts: 0,
          plannedGrillage: 0,
          realGrillage: 0,
          boulonnageCount: 0,
          soutenementCount: 0
        };
      }

      const item = stats[key];
      item.plannedBolts += whole(row.plan?.plannedBolts);
      item.realBolts += whole(row.reel?.realBolts);
      item.plannedGrillage = r1(item.plannedGrillage + m2(row.plan?.grillageQuantity));
      item.realGrillage = r1(item.realGrillage + m2(row.reel?.grillageQuantity));

      // Type réellement exécuté (le réalisé prime sur le prévu), comme dans le registre
      if (typeOf(row) === 'Soutènement') {
        item.soutenementCount += 1;
      } else {
        item.boulonnageCount += 1;
      }
    });

    return Object.values(stats).sort((a, b) => b.realBolts - a.realBolts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allBoulonnageRows, chantiersMap]);

  // 2 & 3. By Mineur / Aide-Mineur (matricule normalisé : « m123 » et « M123 » = même personne)
  const buildPersonStats = (role: 'miner' | 'assistant') => {
    const stats: Record<string, {
      matricule: string;
      name: string;
      plannedBolts: number;
      realBolts: number;
      realGrillage: number;
      sessionsCount: number;
    }> = {};

    allBoulonnageRows.forEach(({ row }) => {
      if (!row) return;
      const who = personOf(row, role);
      const matricule = who.matricule;
      if (!matricule) return;
      // Nom : registre du personnel, puis nom saisi sur la fiche, sinon le matricule seul
      const name = employeesMap[matricule] || who.name || matricule;

      if (!stats[matricule]) {
        stats[matricule] = { matricule, name, plannedBolts: 0, realBolts: 0, realGrillage: 0, sessionsCount: 0 };
      }

      const item = stats[matricule];
      item.plannedBolts += whole(row.plan?.plannedBolts);
      item.realBolts += whole(row.reel?.realBolts);
      item.realGrillage = r1(item.realGrillage + m2(row.reel?.grillageQuantity));
      item.sessionsCount += 1;
    });

    return Object.values(stats).sort((a, b) => b.realBolts - a.realBolts);
  };
  const minerStats = useMemo(() => buildPersonStats('miner'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allBoulonnageRows, employeesMap]);
  const assistantStats = useMemo(() => buildPersonStats('assistant'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allBoulonnageRows, employeesMap]);

  // Registre : recherche sur le nom, le matricule et le chantier (réalisé, sinon prévu)
  const historyRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allBoulonnageRows;
    return allBoulonnageRows.filter(({ row }) => {
      if (!row) return false;
      const mi = personOf(row, 'miner');
      const as = personOf(row, 'assistant');
      const haystack = [
        mi.name, employeesMap[mi.matricule], mi.matricule,
        as.name, employeesMap[as.matricule], as.matricule,
        chantierLabel(row.reel?.chantierId || row.plan?.chantierId),
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allBoulonnageRows, searchQuery, chantiersMap, employeesMap]);

  // Format Date to French label
  const formatFrenchDate = (dateStr: string) => {
    try {
      const parts = dateStr.split('-');
      const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
      return format(d, 'EEEE d MMMM yyyy', { locale: fr });
    } catch {
      return dateStr;
    }
  };

  // Overall sums
  const totalPlannedBolts = allBoulonnageRows.reduce((acc, r) => acc + whole(r.row?.plan?.plannedBolts), 0);
  const totalRealBolts = allBoulonnageRows.reduce((acc, r) => acc + whole(r.row?.reel?.realBolts), 0);
  const totalPlannedGrillage = r1(allBoulonnageRows.reduce((acc, r) => acc + m2(r.row?.plan?.grillageQuantity), 0));
  const totalRealGrillage = r1(allBoulonnageRows.reduce((acc, r) => acc + m2(r.row?.reel?.grillageQuantity), 0));
  // Équipes réellement à l'œuvre : fiches avec des boulons ou du grillage posés (les fiches prévues mais à 0 ne comptent pas)
  const workedRows = allBoulonnageRows.filter(r => whole(r.row?.reel?.realBolts) > 0 || m2(r.row?.reel?.grillageQuantity) > 0);
  const workedRowsCount = workedRows.length;
  // Équipes = binômes DIFFÉRENTS (mineur + aide-mineur) ayant posé des boulons ou du grillage — pas des fiches
  const distinctTeams = new Set(workedRows.map(r => `${personOf(r.row, 'miner').matricule || '?'}|${personOf(r.row, 'assistant').matricule || '?'}`)).size;

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6 font-sans">
      
      {/* Header Banner with Banner excellence image */}
      <div 
        id="boulonnage-header-banner" 
        className="photo-banner p-6 sm:p-8 md:pt-11 md:pb-7 md:pl-14 md:pr-10 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden flex flex-col justify-between gap-6"
      >
        {/* Photo de la bannière (travaux annexes : boulonnage) + voile sombre */}
        <PhotoBannerBg name="boulonnage" pos="80% 32%" />

        <div className="relative z-10 w-full flex flex-col md:flex-row items-center justify-between gap-6 md:items-start">
          <div className="flex items-center gap-5 text-center flex-col md:flex-row mx-auto md:mx-0 md:items-start md:text-left">
            <Hammer className="w-12 h-12 text-[#ffd700] shrink-0 md:hidden" />
            <div className="text-center md:text-left md:max-w-[560px]">
              <div className="subtle-glow-line w-24 mb-1 mx-auto opacity-80 md:mx-0 md:w-[230px] md:mb-3" />
              <h1 className="gold-title text-xl sm:text-2xl md:text-[30px] font-black tracking-wider leading-none uppercase">
                TRAVAUX ANNEXES
              </h1>
              <div className="subtle-glow-line w-full mt-1.5 mb-2 mx-auto opacity-80 md:mx-0 md:w-[230px] md:mt-3 md:mb-4" />
              <p className="text-[10px] sm:text-xs font-black uppercase text-slate-700 tracking-widest md:leading-relaxed">
                Boulonnage, soutènement, sondages T28, ancrages, mises à disposition, relevage
              </p>
            </div>
          </div>
        </div>

        {/* Bannière de pilotage : onglets en bas à gauche ; à droite, Excel, période et mois */}
        <div className="relative z-10 w-full flex flex-col xl:flex-row xl:items-end justify-between gap-4 mt-auto">
          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 shadow-xs justify-center mx-auto xl:mx-0 xl:shrink-0">
            {([
              ['chantier', 'Synthèse par chantier', Building],
              ['miner', 'Mineurs', HardHat],
              ['assistant', 'Aide-mineurs', Users],
              ['history', 'Registre des fiches', FileText],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveSubTab(id)}
                className={`px-3 py-2 rounded-lg font-black text-[10px] uppercase tracking-wider whitespace-nowrap transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                  activeSubTab === id
                    ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          <div className="flex flex-col items-center xl:items-end gap-2.5">
            <BoulonnageExcelButton
              lines={reportLines}
              chantierInfo={chantierInfo}
              periodLine={periodMeta.periodLine}
              periodShort={periodMeta.periodShort}
              statusLine={periodMeta.statusLine}
              provisional={periodMeta.provisional}
              unsealedDates={unsealedDates}
              fileLabel={periodMeta.fileLabel}
              disabled={loading}
            />
            <p className="text-[10px] font-bold text-slate-400 text-center xl:text-right">
              {customRange ? 'Période personnalisée' : monthLabelFr(monthKey)} : du {fmtDateFr(startDate)} au {fmtDateFr(endDate)}
            </p>
            <div className="flex flex-wrap items-center justify-center xl:justify-end gap-2">
              {(() => {
                const i = monthOptions.indexOf(monthKey);
                const goTo = (mk: string) => { monthAligned.current = true; setMonthKey(mk); setCustomRange(null); };
                return (
                  <>
                    <button type="button" onClick={() => i < monthOptions.length - 1 && goTo(monthOptions[i + 1])} disabled={i >= monthOptions.length - 1}
                      className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center shadow-2xs"
                      title="Mois précédent" aria-label="Mois précédent">
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div className="pb-keep flex items-center bg-white border border-[#E4D5A8] rounded-xl px-3 py-1.5 shadow-2xs">
                      <select value={monthKey} onChange={e => goTo(e.target.value)} aria-label="Mois"
                        className="text-xs font-black text-[#1B2A44] bg-transparent outline-none cursor-pointer pr-1">
                        {monthOptions.map(mk => <option key={mk} value={mk}>{monthLabelFr(mk)}</option>)}
                      </select>
                    </div>
                    <button type="button" onClick={() => i > 0 && goTo(monthOptions[i - 1])} disabled={i <= 0}
                      className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center shadow-2xs"
                      title="Mois suivant" aria-label="Mois suivant">
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* FILTERS CARD */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Période de clôture / mois calendaire */}
            <div className="flex p-0.5 bg-gray-100 rounded-xl">
              {([
                { id: 'closure', label: 'Période de clôture' },
                { id: 'calendar', label: 'Mois calendaire' },
              ] as const).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => { setPeriodMode(opt.id); setCustomRange(null); }}
                  className={`px-3 py-1.5 rounded-lg font-extrabold text-[10px] uppercase tracking-wider transition-all cursor-pointer ${
                    !customRange && periodMode === opt.id
                      ? 'bg-white text-slate-950 shadow-sm border border-gray-200/50'
                      : 'text-gray-600 hover:text-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Dates (modifiables : elles passent alors en période personnalisée) */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <span className="text-[10px] font-black uppercase text-slate-600 tracking-wider">Du :</span>
              <input
                type="date"
                value={startDate}
                onChange={e => e.target.value && setCustomRange({ start: e.target.value, end: endDate })}
                className="bg-transparent text-slate-800 font-extrabold text-xs uppercase cursor-pointer outline-none"
              />
            </div>

            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <span className="text-[10px] font-black uppercase text-slate-600 tracking-wider">Au :</span>
              <input
                type="date"
                value={endDate}
                onChange={e => e.target.value && setCustomRange({ start: startDate, end: e.target.value })}
                className="bg-transparent text-slate-800 font-extrabold text-xs uppercase cursor-pointer outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            {/* Search input */}
            <div className="relative w-full sm:w-64">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-slate-400" />
              </span>
              <input
                type="text"
                placeholder="Rechercher nom, matricule, chantier..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-slate-800 placeholder-slate-500 border border-slate-200 focus:border-amber-500 rounded-xl w-full text-xs font-bold transition-all outline-none"
              />
            </div>


          </div>
        </div>

        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">
          {customRange ? 'Période personnalisée' : monthLabelFr(monthKey)} : du {fmtDateFr(startDate)} au {fmtDateFr(endDate)}
          {!customRange && periodMode === 'closure' && !monthPeriod.startIsClosure && !monthPeriod.endIsClosure && ' — aucune date de clôture saisie pour ce mois : mois calendaire utilisé'}
          {' · '}{periodMeta.statusLine}
        </p>

        {unsealedDates.length > 0 && (
          <div className="flex items-start gap-3 bg-amber-50 border border-amber-300 rounded-xl p-3">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-[11px] font-bold text-amber-900 leading-relaxed">
              {unsealedDates.length} journée(s) avec du boulonnage n'ont pas encore leur registre scellé : leurs boulons ne sont pas comptés ici ni dans l'Excel ({unsealedDates.slice(0, 10).map(fmtDateFr).join(', ')}{unsealedDates.length > 10 ? '…' : ''}).
            </p>
          </div>
        )}
      </div>

      {/* HIGH-LEVEL GLOBAL KPIS GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <KpiCard
          label="Boulons SPLIT posés"
          value={fmtNum(totalRealBolts, 0)}
          note={`Prévu : ${fmtNum(totalPlannedBolts, 0)} · Taux : ${totalPlannedBolts > 0 ? `${Math.round((totalRealBolts / totalPlannedBolts) * 100)} %` : '—'}`}
          tone={totalPlannedBolts > 0 ? (totalRealBolts / totalPlannedBolts * 100 >= 100 ? 'ok' : totalRealBolts / totalPlannedBolts * 100 >= RED_BELOW_PCT ? 'warn' : 'bad') : 'neutral'}
          icon={<Hammer className="w-5 h-5" />}
        />
        <KpiCard
          label="Grillage installé"
          value={fmtNum(totalRealGrillage, 1)}
          unit="m²"
          note={`Prévu : ${fmtNum(totalPlannedGrillage, 1)} m² · Taux : ${totalPlannedGrillage > 0 ? `${Math.round((totalRealGrillage / totalPlannedGrillage) * 100)} %` : '—'}`}
          icon={<Layers className="w-5 h-5" />}
        />
        <KpiCard
          label="Équipes engagées"
          value={fmtNum(distinctTeams, 0)}
          note={`Binômes différents · ${fmtNum(workedRowsCount, 0)} fiche${workedRowsCount > 1 ? 's' : ''} avec pose sur ${fmtNum(allBoulonnageRows.length, 0)}`}
          icon={<HardHat className="w-5 h-5" />}
        />
      </div>

      {/* AUTRES TRAVAUX ANNEXES : un bloc par type présent sur la période */}
      {(() => {
        const t = otherAnnexTotals;
        const blocks: { label: string; lines: number; values: string[] }[] = [];
        const n = (k: string) => t.lines[k] || 0;
        if (n('Sondage T28')) blocks.push({ label: 'Sondage T28', lines: n('Sondage T28'), values: [`${fmtNum(t.sondageMeters, 2)} m forés`, `${t.sondageRatees} sondage(s) raté(s)`] });
        if (n("Trou d'ancrage")) blocks.push({ label: "Trou d'ancrage", lines: n("Trou d'ancrage"), values: [`${fmtNum(t.anchorHoles, 0)} trous`, ...(t.anchorMeters > 0 ? [`${fmtNum(t.anchorMeters, 1)} m forés`] : [])] });
        if (n('Mise à disposition')) blocks.push({ label: 'Mise à disposition', lines: n('Mise à disposition'), values: [] });
        if (n('Relevage et rectification')) blocks.push({ label: 'Relevage et rectification', lines: n('Relevage et rectification'), values: [
          ...(t.petards > 0 ? [`${fmtNum(t.petards, 0)} pétards`] : []), `${fmtNum(t.amorces, 0)} amorces`, `${fmtNum(t.tovex, 1)} kg de Tovex`, `${fmtNum(t.anfo, 1)} kg d'ANFO`] });
        Object.keys(t.lines).filter(k => !ANNEX_TYPES.includes(k as any)).forEach(k => blocks.push({ label: k, lines: t.lines[k], values: [] }));
        if (blocks.length === 0) return null;
        return (
          <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-3">
            <h3 className="text-[12px] font-black uppercase tracking-wider text-[#1B2A44]">Autres travaux annexes</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {blocks.map(b => (
                <div key={b.label} className="border border-slate-200 rounded-xl p-3 bg-slate-50/50">
                  <div className="text-[11px] font-black text-slate-800">{b.label}</div>
                  <div className="text-[10.5px] font-semibold text-slate-500 mt-0.5">{b.lines} ligne{b.lines > 1 ? 's' : ''}</div>
                  {b.values.map(v => <div key={v} className="text-[11px] font-bold text-slate-700 mt-1">{v}</div>)}
                </div>
              ))}
            </div>
            {t.nonFait > 0 && (
              <p className="text-[10.5px] font-semibold text-rose-700">{t.nonFait} ligne(s) non faite(s) parmi ces travaux : voir les explications.</p>
            )}
          </div>
        );
      })()}

      {/* DETAILED STATISTICS SUB-TABS */}
      <div className="bg-white border border-gray-200 rounded-3xl p-6 shadow-sm space-y-6">
        
        {/* LOADING INDICATOR */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-12 space-y-3">
            <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-black uppercase text-slate-500 tracking-wider">Chargement des données du registre...</p>
          </div>
        ) : (
          <div className="animate-fade-in">
            
            {/* SUB-TAB 1: CHANTIER */}
            {activeSubTab === 'chantier' && (
              <div className="space-y-4">
                <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-xl border border-gray-200">
                  <table className="w-full text-left border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-[#FFF8E1] text-[#7C6A3E] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-[#E2C675]">
                        <th className="p-3">Chantier</th>
                        <th className="p-3 text-center">Fiches boulonnage</th>
                        <th className="p-3 text-center">Fiches soutènement</th>
                        <th className="p-3 text-center">Boulons prévus</th>
                        <th className="p-3 text-center bg-[#FCEFC7]">Boulons posés</th>
                        <th className="p-3 text-center">Grillage prévu (m²)</th>
                        <th className="p-3 text-center bg-[#EAF5EC] text-[#2E6B47]">Grillage posé (m²)</th>
                        <th className="p-3 text-center">Taux boulons</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[11px] font-bold text-slate-700">
                      {chantierStats
                        .filter(item => item.chantierName.toLowerCase().includes(searchQuery.trim().toLowerCase()))
                        .map((c) => {
                          const boltsRatio: number | null = c.plannedBolts > 0 ? (c.realBolts / c.plannedBolts) * 100 : null;
                          return (
                            <tr key={c.chantierId} className="hover:bg-slate-50 transition-colors">
                              <td className="p-3 text-slate-900 font-extrabold flex items-center gap-2">
                                <Building className="w-4 h-4 text-slate-400" /> {c.chantierName}
                              </td>
                              <td className="p-3 text-center font-mono">{c.boulonnageCount}</td>
                              <td className="p-3 text-center font-mono">{c.soutenementCount}</td>
                              <td className="p-3 text-center font-mono text-slate-400">{fmtNum(c.plannedBolts, 0)} u.</td>
                              <td className="p-3 text-center font-mono font-black text-amber-900 bg-amber-50/40">{fmtNum(c.realBolts, 0)} u.</td>
                              <td className="p-3 text-center font-mono text-slate-400">{fmtNum(c.plannedGrillage, 1)}</td>
                              <td className="p-3 text-center font-mono font-black text-emerald-900 bg-emerald-50/40">{fmtNum(c.realGrillage, 1)}</td>
                              <td className="p-3 text-center">
                                <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-extrabold font-mono uppercase ${rateBadge(boltsRatio === null ? null : Math.round(boltsRatio))}`} title={boltsRatio === null ? 'Aucun boulon prévu : taux non calculable' : undefined}>
                                  {boltsRatio === null ? '—' : `${Math.round(boltsRatio)} %`}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      {chantierStats.filter(item => item.chantierName.toLowerCase().includes(searchQuery.trim().toLowerCase())).length === 0 && (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-slate-500 uppercase font-black tracking-wider text-xs">
                            {searchQuery.trim() ? 'Aucun résultat pour cette recherche' : 'Aucune donnée enregistrée sur cette période'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUB-TAB 2: MINEURS */}
            {activeSubTab === 'miner' && (
              <div className="space-y-4">
                <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-xl border border-gray-200">
                  <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                      <tr className="bg-[#FFF8E1] text-[#7C6A3E] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-[#E2C675]">
                        <th className="p-3">Matricule</th>
                        <th className="p-3">Mineur</th>
                        <th className="p-3 text-center">Fiches</th>
                        <th className="p-3 text-center">Boulons prévus</th>
                        <th className="p-3 text-center bg-[#FCEFC7]">Boulons SPLIT posés</th>
                        <th className="p-3 text-center">Grillage posé (m²)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[11px] font-bold text-slate-700">
                      {minerStats
                        .filter(item => 
                          item.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) || 
                          item.matricule.toLowerCase().includes(searchQuery.trim().toLowerCase())
                        )
                        .map((m) => (
                          <tr 
                            key={m.matricule} 
                            onClick={() => setSelectedEmployeeReport({ matricule: m.matricule, name: m.name, role: 'miner' })}
                            className="hover:bg-amber-50/40 cursor-pointer transition-colors"
                            title="Ouvrir la fiche individuelle"
                          >
                            <td className="p-3 font-mono font-black text-slate-500">{m.matricule}</td>
                            <td className="p-3 text-slate-900 font-extrabold flex items-center gap-2">
                              <HardHat className="w-4 h-4 text-slate-400" /> {m.name}
                            </td>
                            <td className="p-3 text-center font-mono">{m.sessionsCount}</td>
                            <td className="p-3 text-center font-mono text-slate-400">{fmtNum(m.plannedBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono font-black text-amber-900 bg-amber-50/40">{fmtNum(m.realBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono">{fmtNum(m.realGrillage, 1)}</td>
                          </tr>
                        ))}
                      {minerStats.filter(item => item.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) || item.matricule.toLowerCase().includes(searchQuery.trim().toLowerCase())).length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-500 uppercase font-black tracking-wider text-xs">
                            {searchQuery.trim() ? 'Aucun résultat pour cette recherche' : 'Aucune donnée enregistrée sur cette période'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUB-TAB 3: AIDE-MINEURS */}
            {activeSubTab === 'assistant' && (
              <div className="space-y-4">
                <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-xl border border-gray-200">
                  <table className="w-full text-left border-collapse min-w-[640px]">
                    <thead>
                      <tr className="bg-[#FFF8E1] text-[#7C6A3E] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-[#E2C675]">
                        <th className="p-3">Matricule</th>
                        <th className="p-3">Aide-mineur</th>
                        <th className="p-3 text-center">Fiches</th>
                        <th className="p-3 text-center">Boulons prévus</th>
                        <th className="p-3 text-center bg-[#FCEFC7]">Boulons SPLIT posés</th>
                        <th className="p-3 text-center">Grillage posé (m²)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[11px] font-bold text-slate-700">
                      {assistantStats
                        .filter(item => 
                          item.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) || 
                          item.matricule.toLowerCase().includes(searchQuery.trim().toLowerCase())
                        )
                        .map((m) => (
                          <tr 
                            key={m.matricule} 
                            onClick={() => setSelectedEmployeeReport({ matricule: m.matricule, name: m.name, role: 'assistant' })}
                            className="hover:bg-amber-50/40 cursor-pointer transition-colors"
                            title="Ouvrir la fiche individuelle"
                          >
                            <td className="p-3 font-mono font-black text-slate-500">{m.matricule}</td>
                            <td className="p-3 text-slate-900 font-extrabold flex items-center gap-2">
                              <Users className="w-4 h-4 text-slate-400" /> {m.name}
                            </td>
                            <td className="p-3 text-center font-mono">{m.sessionsCount}</td>
                            <td className="p-3 text-center font-mono text-slate-400">{fmtNum(m.plannedBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono font-black text-amber-900 bg-amber-50/40">{fmtNum(m.realBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono">{fmtNum(m.realGrillage, 1)}</td>
                          </tr>
                        ))}
                      {assistantStats.filter(item => item.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) || item.matricule.toLowerCase().includes(searchQuery.trim().toLowerCase())).length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-500 uppercase font-black tracking-wider text-xs">
                            {searchQuery.trim() ? 'Aucun résultat pour cette recherche' : 'Aucune donnée enregistrée sur cette période'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* SUB-TAB 4: HISTORY */}
            {activeSubTab === 'history' && (
              <div className="space-y-4">
                <div className="overflow-x-auto scrollbar-thin overscroll-x-contain rounded-xl border border-gray-200">
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="bg-[#FFF8E1] text-[#7C6A3E] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-[#E2C675]">
                        <th className="p-3 w-40">Date</th>
                        <th className="p-3 w-28 text-center">Poste</th>
                        <th className="p-3">Chantier</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Mineur</th>
                        <th className="p-3">Aide-mineur</th>
                        <th className="p-3 text-center">Prévu</th>
                        <th className="p-3 text-center bg-[#FCEFC7]">Réalisé</th>
                        <th className="p-3 text-center">Grillage (m²)</th>
                        <th className="p-3">Remarques</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[11px] font-bold text-slate-700">
                      {historyRows
                        .map(({ date, poste, row }, index) => {
                          const chantierName = chantierLabel(row.reel?.chantierId || row.plan?.chantierId);
                          return (
                            <tr key={index} className="hover:bg-slate-50 transition-colors">
                              <td className="p-3 text-slate-900 whitespace-nowrap font-extrabold flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5 text-slate-400" /> {formatFrenchDate(date)}
                              </td>
                              <td className="p-3 text-center">
                                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                                  poste === 'Poste 1' ? 'bg-amber-50 border border-amber-200 text-amber-800' :
                                  poste === 'Poste 2' ? 'bg-sky-50 border border-sky-200 text-sky-800' :
                                  'bg-indigo-50 border border-indigo-200 text-indigo-800'
                                }`}>
                                  {poste}
                                </span>
                              </td>
                              <td className="p-3 text-slate-900 uppercase font-extrabold">{chantierName}</td>
                              <td className="p-3">
                                <span className={`inline-block px-2 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                  typeOf(row) === 'Soutènement' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-800'
                                }`}>
                                  {typeOf(row)}
                                </span>
                              </td>
                              {(['miner', 'assistant'] as const).map(role => {
                                const who = personOf(row, role);
                                const nm = (who.matricule && employeesMap[who.matricule]) || who.name;
                                return (
                                  <td key={role} className={`p-3 ${role === 'miner' ? 'text-slate-900 font-extrabold' : 'text-slate-700'}`}>
                                    {nm || who.matricule || <span className="text-slate-400 italic font-semibold">Non renseigné</span>}
                                  </td>
                                );
                              })}
                              <td className="p-3 text-center font-mono text-slate-400">{fmtNum(whole(row.plan?.plannedBolts), 0)}</td>
                              <td className="p-3 text-center font-mono font-black text-amber-900 bg-amber-50/40">{fmtNum(whole(row.reel?.realBolts), 0)} u.</td>
                              <td className="p-3 text-center font-mono">{fmtNum(m2(row.reel?.grillageQuantity), 1)}</td>
                              <td className="p-3 text-slate-500 uppercase text-[10px] max-w-xs truncate" title={row.reel?.remarks || ''}>
                                {row.reel?.remarks || '-'}
                              </td>
                            </tr>
                          );
                        })}
                      {historyRows.length === 0 && (
                        <tr>
                          <td colSpan={10} className="p-8 text-center text-slate-500 uppercase font-black tracking-wider text-xs">
                            {searchQuery.trim() ? 'Aucun résultat pour cette recherche' : 'Aucune donnée enregistrée sur cette période'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        )}

      </div>

      {/* DETAILED EMPLOYEE REPORT MODAL */}
      {selectedEmployeeReport && employeeReportData && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-2.5 sm:p-4 animate-fade-in font-sans" onClick={() => setSelectedEmployeeReport(null)}>
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-amber-300 shadow-2xl max-w-4xl w-full overflow-hidden transform transition-all flex flex-col max-h-[92vh] my-auto" onClick={e => e.stopPropagation()}>
            
            {/* Header */}
            <div className="bg-[#FFF8E1] p-5 flex items-center justify-between border-b border-[#E2C675] select-none">
              <div className="flex items-center gap-3.5">
                <div className="bg-white border border-[#E2C675] p-2.5 rounded-2xl shrink-0">
                  <HardHat className="w-6 h-6 text-[#B8860B]" />
                </div>
                <div>
                  <span className="font-extrabold text-[9px] uppercase tracking-widest text-[#9C8552] block mb-0.5">
                    Fiche individuelle boulonnage ({selectedEmployeeReport.role === 'miner' ? 'mineur' : 'aide-mineur'}) • {periodMeta.periodShort}
                  </span>
                  <h3 className="font-black text-base uppercase tracking-wider text-[#1B2A44]">
                    {selectedEmployeeReport.name}
                  </h3>
                  <p className="text-[10px] text-[#7C6A3E] font-bold uppercase mt-0.5 font-mono">
                    Matricule : {selectedEmployeeReport.matricule}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmployeeReport(null)}
                title="Fermer (Échap)"
                className="text-[#7C6A3E] hover:bg-white p-2 rounded-xl transition-all cursor-pointer border border-[#E2C675]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body with Scrollable Area */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1">
              
              {/* Quick Metrics */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Boulons Posés</span>
                  <span className="text-xl font-mono font-black text-slate-900 block mt-1">
                    {fmtNum(employeeReportData.totalRealBolts, 0)} u.
                  </span>
                  <span className="text-[9px] font-bold text-slate-500 uppercase block mt-0.5">
                    Sur {employeeReportData.list.length} fiche{employeeReportData.list.length > 1 ? 's' : ''}
                  </span>
                </div>
                
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Grillage Installé</span>
                  <span className="text-xl font-mono font-black text-slate-900 block mt-1">
                    {fmtNum(employeeReportData.totalRealGrillage, 1)} m²
                  </span>
                  <span className="text-[9px] font-bold text-slate-500 uppercase block mt-0.5">
                    Grillage posé sur la période
                  </span>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Fiches</span>
                  <span className="text-xl font-mono font-black text-slate-900 block mt-1">
                    {employeeReportData.list.length}
                  </span>
                  <span className="text-[9px] font-bold text-slate-500 uppercase block mt-0.5">
                    Une fiche = un poste sur un chantier
                  </span>
                </div>
              </div>

              {/* Detail Table */}
              <div className="space-y-3">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-800 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-amber-500" /> Historique détaillé des chantiers
                </h4>
                
                <div className="overflow-x-auto rounded-xl border border-gray-200 max-h-[300px] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FFF8E1] text-[#7C6A3E] uppercase text-[9px] tracking-wider font-extrabold select-none border-b border-[#E2C675] sticky top-0 z-10">
                        <th className="p-2.5 w-32">Date</th>
                        <th className="p-2.5 w-24 text-center">Poste</th>
                        <th className="p-2.5">Chantier</th>
                        <th className="p-2.5">Type</th>
                        <th className="p-2.5 text-center">Boulons SPLIT</th>
                        <th className="p-2.5 text-center">Grillage (m²)</th>
                        <th className="p-2.5">Co-équipier</th>
                        <th className="p-2.5">Remarques</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[10.5px] font-bold text-slate-700">
                      {employeeReportData.list.map(({ date, poste, row }, index) => {
                        const chantierName = chantierLabel(row.reel?.chantierId || row.plan?.chantierId);
                        const mate = personOf(row, selectedEmployeeReport.role === 'miner' ? 'assistant' : 'miner');
                        const teammateName = (mate.matricule && employeesMap[mate.matricule]) || mate.name || (selectedEmployeeReport.role === 'miner' ? 'Aucun aide-mineur' : 'Aucun mineur');
                        const teammateMatricule = mate.matricule;

                        return (
                          <tr key={index} className="hover:bg-slate-50 transition-colors">
                            <td className="p-2.5 text-slate-900 whitespace-nowrap">
                              {formatFrenchDate(date)}
                            </td>
                            <td className="p-2.5 text-center">
                              <span className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                poste === 'Poste 1' ? 'bg-amber-50 border border-amber-200 text-amber-800' :
                                poste === 'Poste 2' ? 'bg-sky-50 border border-sky-200 text-sky-800' :
                                'bg-indigo-50 border border-indigo-200 text-indigo-800'
                              }`}>
                                {poste}
                              </span>
                            </td>
                            <td className="p-2.5 text-slate-900 uppercase font-extrabold">{chantierName}</td>
                            <td className="p-2.5">
                              <span className={`inline-block px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase ${
                                typeOf(row) === 'Soutènement' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-800'
                              }`}>
                                {typeOf(row)}
                              </span>
                            </td>
                            <td className="p-2.5 text-center font-mono text-amber-900 bg-amber-50/20">{fmtNum(whole(row.reel?.realBolts), 0)} u.</td>
                            <td className="p-2.5 text-center font-mono">{fmtNum(m2(row.reel?.grillageQuantity), 1)} m²</td>
                            <td className="p-2.5">
                              <div className="font-extrabold text-slate-800">{teammateName}</div>
                              {teammateMatricule && <div className="text-[9px] text-slate-400 font-mono">Matricule : {teammateMatricule}</div>}
                            </td>
                            <td className="p-2.5 text-slate-500 max-w-xs truncate" title={row.reel?.remarks || ''}>
                              {row.reel?.remarks || '-'}
                            </td>
                          </tr>
                        );
                      })}
                      {employeeReportData.list.length === 0 && (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-slate-500 uppercase font-black tracking-wider text-xs">
                            {searchQuery.trim() ? 'Aucun résultat pour cette recherche' : 'Aucune donnée enregistrée sur cette période'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>

            {/* Footer */}
            <div className="bg-slate-50 p-4 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                {getReportSiteName()} • registres journaliers scellés
              </span>
              <button
                type="button"
                onClick={() => setSelectedEmployeeReport(null)}
                className="px-5 py-2 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white font-extrabold uppercase text-[10px] tracking-wider rounded-xl transition-all shadow-md cursor-pointer"
              >
                Fermer
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
