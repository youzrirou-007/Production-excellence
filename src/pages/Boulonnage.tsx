import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  doc,
  query,
  where,
  onSnapshot
} from 'firebase/firestore';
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
  AlertTriangle
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { getMonthPeriod, previousMonthKey, ClosuresMap } from '../lib/closurePeriods';
import { fmtNum } from '../lib/formatNumber';
import { serverTodayStr } from '../lib/serverClock';
import { isSealedRegister } from '../lib/registerStatus';
import { fmtDateFr, BoulonnageLine, ChantierInfoMap, PostLabel } from '../lib/boulonnageReport';
import { BoulonnageExcelButton } from '../components/BoulonnageExcelButton';

interface ExcelBoulonnage {
  sectorGroup?: string;
  chantierId: string;
  minerMatricule: string;
  minerName: string;
  assistantMatricule: string;
  assistantName: string;
  type: 'Boulonnage' | 'Soutenement';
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
// Boulons et m² de grillage : toujours des nombres ENTIERS ≥ 0 (une ancienne saisie décimale est arrondie fiche par fiche)
const whole = (v: unknown): number => Math.max(0, Math.round(Number(v) || 0));

export const Boulonnage: React.FC = () => {
  const { activeSiteId } = useSite();

  // Période : un mois (période de CLÔTURE par défaut, ou mois calendaire). Les dates restent modifiables à la main.
  const [monthKey, setMonthKey] = useState<string>(() => serverTodayStr().slice(0, 7));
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

  // Loaded data
  const [productionDays, setProductionDays] = useState<ProductionDay[]>([]);
  const [unsealedCandidates, setUnsealedCandidates] = useState<string[]>([]);
  const [chantierInfo, setChantierInfo] = useState<ChantierInfoMap>({});
  const [employeesMap, setEmployeesMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Dates de clôture des mois (Règle B), comme Analytics / Chantiers / Analyse
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosures(snap.exists() ? (snap.data() as ClosuresMap) : {});
    }, () => setClosures({}));
    return () => unsub();
  }, []);

  // Load chantiers to resolve names (and sectors, for the Excel report)
  useEffect(() => {
    const q = query(collection(db, 'chantiers'));
    const unsub = onSnapshot(q, (snap) => {
      const mapping: ChantierInfoMap = {};
      snap.forEach(d => {
        const data = d.data();
        mapping[d.id] = { name: String(data.name ?? d.id), sector: data.sector };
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
    const q = query(collection(db, 'personnel'));
    const unsub = onSnapshot(q, (snap) => {
      const mapping: Record<string, string> = {};
      snap.forEach(d => {
        const data = d.data();
        const mat = normMatricule(data.matricule || d.id);
        const fullName = `${data.prenom || data.firstName || ''} ${data.nom || data.lastName || ''}`.trim() || data.name;
        if (mat && fullName) {
          mapping[mat] = fullName;
        }
      });
      setEmployeesMap(mapping);
    });
    return () => unsub();
  }, []);

  // Load production days filtered by site
  useEffect(() => {
    if (!activeSiteId) return;

    const q = query(
      collection(db, 'production'),
      where('siteId', '==', activeSiteId)
    );

    setLoading(true);
    const unsub = onSnapshot(q, (snap) => {
      const days: ProductionDay[] = [];
      const pending: string[] = [];
      snap.forEach((d) => {
        const data = d.data() as Omit<ProductionDay, 'id'> & { status?: string };
        if (!data.date) return;
        // Ne compter que le travail validé/scellé (on ignore les brouillons)…
        if (!isSealedRegister(data)) {
          // …mais on repère les journées avec du boulonnage dont le registre n'est pas scellé, pour avertir.
          const postes: any = data.postes || {};
          const hasBoulonnage = ['poste1', 'poste2', 'poste3'].some(k =>
            (postes[k]?.boulonnage || []).some((r: any) => r?.reel?.chantierId || r?.plan?.chantierId)
          );
          if (hasBoulonnage) pending.push(data.date);
          return;
        }
        days.push({
          id: d.id,
          ...data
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
  }, [activeSiteId]);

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
    let k = serverTodayStr().slice(0, 7);
    for (let i = 0; i < 24; i++) { list.push(k); k = previousMonthKey(k); }
    if (!list.includes(monthKey)) list.push(monthKey);
    return list;
  }, [monthKey]);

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

  // Filter days based on the period
  const filteredDays = useMemo(
    () => productionDays.filter(day => day.date >= startDate && day.date <= endDate),
    [productionDays, startDate, endDate]
  );

  // Extract all boulonnage rows with context (date, poste)
  const allBoulonnageRows = useMemo(() => filteredDays.flatMap(day => {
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

  // Fiches réduites à l'essentiel pour l'Excel (dates, chantiers, boulons posés, grillage m²) — sans aucun nom
  const reportLines = useMemo<BoulonnageLine[]>(() => allBoulonnageRows
    .filter(({ row }) => !!row)
    .map(({ date, poste, row }) => ({
      date,
      poste: poste as PostLabel,
      chantierId: row.reel?.chantierId || row.plan?.chantierId || '',
      sectorGroup: row.reel?.sectorGroup || row.plan?.sectorGroup,
      bolts: whole(row.reel?.realBolts),
      grillage: whole(row.reel?.grillageQuantity),
    })), [allBoulonnageRows]);

  // Compute performance report data for the selected employee
  const employeeReportData = useMemo(() => {
    if (!selectedEmployeeReport) return null;
    const { matricule, role } = selectedEmployeeReport;
    const wanted = normMatricule(matricule);

    // Filter rows where the selected employee was involved in either actual (reel) or planned (plan) as fallback
    const list = allBoulonnageRows.filter(({ row }) => {
      if (!row) return false;
      const targetMat = role === 'miner'
        ? (row.reel?.minerMatricule || row.plan?.minerMatricule)
        : (row.reel?.assistantMatricule || row.plan?.assistantMatricule);
      return !!targetMat && normMatricule(targetMat) === wanted;
    });

    const totalRealBolts = list.reduce((acc, { row }) => acc + whole(row.reel?.realBolts), 0);
    const totalRealGrillage = list.reduce((acc, { row }) => acc + (whole(row.reel?.grillageQuantity)), 0);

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
      item.plannedGrillage += row.plan?.hasGrillage ? whole(row.plan?.grillageQuantity) : 0;
      item.realGrillage += whole(row.reel?.grillageQuantity);

      // Type réellement exécuté (le réalisé prime sur le prévu), comme dans le registre
      if ((row.reel?.type || row.plan?.type) === 'Soutenement') {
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
      const rawMat = role === 'miner'
        ? (row.reel?.minerMatricule || row.plan?.minerMatricule)
        : (row.reel?.assistantMatricule || row.plan?.assistantMatricule);
      const matricule = normMatricule(rawMat);
      if (!matricule) return;

      const rowName = role === 'miner'
        ? (row.reel?.minerName || row.plan?.minerName)
        : (row.reel?.assistantName || row.plan?.assistantName);
      const name = rowName || employeesMap[matricule] || ((role === 'miner' ? 'Mineur ' : 'Aide ') + matricule);

      if (!stats[matricule]) {
        stats[matricule] = { matricule, name, plannedBolts: 0, realBolts: 0, realGrillage: 0, sessionsCount: 0 };
      }

      const item = stats[matricule];
      item.plannedBolts += whole(row.plan?.plannedBolts);
      item.realBolts += whole(row.reel?.realBolts);
      item.realGrillage += whole(row.reel?.grillageQuantity);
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
      const haystack = [
        row.reel?.minerName || row.plan?.minerName,
        row.reel?.assistantName || row.plan?.assistantName,
        row.reel?.minerMatricule || row.plan?.minerMatricule,
        row.reel?.assistantMatricule || row.plan?.assistantMatricule,
        chantierLabel(row.reel?.chantierId || row.plan?.chantierId),
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allBoulonnageRows, searchQuery, chantiersMap]);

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
  const totalPlannedGrillage = allBoulonnageRows.reduce((acc, r) => acc + (r.row?.plan?.hasGrillage ? whole(r.row?.plan?.grillageQuantity) : 0), 0);
  const totalRealGrillage = allBoulonnageRows.reduce((acc, r) => acc + whole(r.row?.reel?.grillageQuantity), 0);
  // Équipes réellement à l'œuvre : fiches avec des boulons ou du grillage posés (les fiches prévues mais à 0 ne comptent pas)
  const workedRowsCount = allBoulonnageRows.filter(r => whole(r.row?.reel?.realBolts) > 0 || whole(r.row?.reel?.grillageQuantity) > 0).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 py-6 font-sans">
      
      {/* Header Banner with Banner excellence image */}
      <div 
        id="boulonnage-header-banner" 
        className="p-6 sm:p-8 rounded-3xl border border-amber-500/30 shadow-xl relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6"
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div 
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-5 text-center flex-col md:flex-row mx-auto">
            <Hammer className="w-12 h-12 text-[#ffd700] shrink-0" />
            <div className="text-center">
              <div className="subtle-glow-line w-24 mb-1 mx-auto opacity-80" />
              <h1 className="gold-title text-xl sm:text-2xl md:text-3xl font-black tracking-wider leading-none uppercase">
                SUIVI DU BOULONNAGE
              </h1>
              <div className="subtle-glow-line w-full mt-1.5 mb-2 mx-auto opacity-80" />
              <p className="text-[10px] sm:text-xs font-black uppercase text-slate-700 tracking-widest">
                Analyses & Performances terrain du soutènement mécanique
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* FILTERS CARD */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Mois */}
            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <span className="text-[10px] font-black uppercase text-slate-600 tracking-wider">Mois :</span>
              <select
                value={monthKey}
                onChange={e => { setMonthKey(e.target.value); setCustomRange(null); }}
                className="bg-transparent text-slate-800 font-extrabold text-xs cursor-pointer outline-none"
              >
                {monthOptions.map(mk => (
                  <option key={mk} value={mk}>{monthLabelFr(mk)}</option>
                ))}
              </select>
            </div>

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
                      : 'text-gray-500 hover:text-slate-800'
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
                className="pl-9 pr-4 py-2 bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-slate-800 placeholder-slate-400 border border-slate-200 focus:border-amber-500 rounded-xl w-full text-xs font-bold transition-all outline-none"
              />
            </div>

            {/* Excel mensuel */}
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
        
        {/* KPI 1: Boulons Réalisés */}
        <div className="p-4 rounded-2xl shadow-lg border border-amber-500/30 relative overflow-hidden flex items-center justify-between gap-4 group">
          <div 
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10">
            <span className="text-[10px] font-black text-amber-200 uppercase tracking-wider block drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Boulons SPLIT Posés</span>
            <span className="text-2xl font-mono font-black text-white block mt-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{fmtNum(totalRealBolts, 0)}</span>
            <span className="text-[10px] font-bold text-amber-100 uppercase tracking-wide mt-0.5 block drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              Prévu: {fmtNum(totalPlannedBolts, 0)} • Taux: {totalPlannedBolts > 0 ? `${((totalRealBolts / totalPlannedBolts) * 100).toFixed(0)}%` : '—'}
            </span>
          </div>
          <div className="relative z-10 w-12 h-12 rounded-xl bg-slate-900/80 backdrop-blur-md border border-amber-400/40 flex items-center justify-center text-[#ffd700] shadow-md">
            <Hammer className="w-6 h-6" />
          </div>
        </div>

        {/* KPI 2: Grillage Réalisé */}
        <div className="p-4 rounded-2xl shadow-lg border border-amber-500/30 relative overflow-hidden flex items-center justify-between gap-4 group">
          <div 
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10">
            <span className="text-[10px] font-black text-amber-200 uppercase tracking-wider block drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Grillage Installé</span>
            <span className="text-2xl font-mono font-black text-white block mt-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{fmtNum(totalRealGrillage, 0)} <span className="text-xs text-amber-200 uppercase">m²</span></span>
            <span className="text-[10px] font-bold text-amber-100 uppercase tracking-wide mt-0.5 block drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              Prévu: {fmtNum(totalPlannedGrillage, 0)} m² • Taux: {totalPlannedGrillage > 0 ? `${((totalRealGrillage / totalPlannedGrillage) * 100).toFixed(0)}%` : '—'}
            </span>
          </div>
          <div className="relative z-10 w-12 h-12 rounded-xl bg-slate-900/80 backdrop-blur-md border border-sky-400/40 flex items-center justify-center text-sky-400 shadow-md">
            <Layers className="w-6 h-6" />
          </div>
        </div>

        {/* KPI 3: Nombre d'équipes de soutènement engagées */}
        <div className="p-4 rounded-2xl shadow-lg border border-amber-500/30 relative overflow-hidden flex items-center justify-between gap-4 group">
          <div 
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10">
            <span className="text-[10px] font-black text-amber-200 uppercase tracking-wider block drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Équipes Engagées</span>
            <span className="text-2xl font-mono font-black text-white block mt-1 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{fmtNum(workedRowsCount, 0)}</span>
            <span className="text-[10px] font-bold text-amber-100 uppercase tracking-wide mt-0.5 block drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              Fiches avec boulons ou grillage posés • sur {fmtNum(allBoulonnageRows.length, 0)} fiche(s)
            </span>
          </div>
          <div className="relative z-10 w-12 h-12 rounded-xl bg-slate-900/80 backdrop-blur-md border border-purple-400/40 flex items-center justify-center text-purple-300 shadow-md">
            <HardHat className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* DETAILED STATISTICS SUB-TABS */}
      <div className="bg-white border border-gray-200 rounded-3xl p-6 shadow-sm space-y-6">
        
        {/* Sub-navigation buttons */}
        <div className="flex flex-wrap gap-2 p-1 bg-gray-100 rounded-2xl self-start max-w-fit">
          <button
            onClick={() => setActiveSubTab('chantier')}
            className={`px-4 py-2 rounded-xl font-extrabold text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === 'chantier'
                ? 'bg-white text-slate-950 shadow-sm border border-gray-200/50'
                : 'text-gray-500 hover:text-slate-800'
            }`}
          >
            <Building className="w-3.5 h-3.5 inline mr-1.5" /> Synthèse par Chantier
          </button>
          <button
            onClick={() => setActiveSubTab('miner')}
            className={`px-4 py-2 rounded-xl font-extrabold text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === 'miner'
                ? 'bg-white text-slate-950 shadow-sm border border-gray-200/50'
                : 'text-gray-500 hover:text-slate-800'
            }`}
          >
            <HardHat className="w-3.5 h-3.5 inline mr-1.5" /> Performance Mineurs
          </button>
          <button
            onClick={() => setActiveSubTab('assistant')}
            className={`px-4 py-2 rounded-xl font-extrabold text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === 'assistant'
                ? 'bg-white text-slate-950 shadow-sm border border-gray-200/50'
                : 'text-gray-500 hover:text-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5 inline mr-1.5" /> Performance Aide-Mineurs
          </button>
          <button
            onClick={() => setActiveSubTab('history')}
            className={`px-4 py-2 rounded-xl font-extrabold text-[11px] uppercase tracking-wider transition-all cursor-pointer ${
              activeSubTab === 'history'
                ? 'bg-white text-slate-950 shadow-sm border border-gray-200/50'
                : 'text-gray-500 hover:text-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5 inline mr-1.5" /> Registre d'Exploitation
          </button>
        </div>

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
                      <tr className="bg-slate-900 text-[#ffd700] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-slate-700">
                        <th className="p-3">Nom du Chantier</th>
                        <th className="p-3 text-center">Interventions Boulonnage</th>
                        <th className="p-3 text-center">Interventions Soutènement</th>
                        <th className="p-3 text-center">Boulons Planifiés</th>
                        <th className="p-3 text-center bg-amber-500/10 text-amber-200">Boulons Réalisés</th>
                        <th className="p-3 text-center">Grillage Planifié (m²)</th>
                        <th className="p-3 text-center bg-emerald-500/10 text-emerald-200">Grillage Réalisé (m²)</th>
                        <th className="p-3 text-center">Ratio Réalisation</th>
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
                              <td className="p-3 text-center font-mono text-slate-400">{fmtNum(c.plannedGrillage, 0)}</td>
                              <td className="p-3 text-center font-mono font-black text-emerald-900 bg-emerald-50/40">{fmtNum(c.realGrillage, 0)}</td>
                              <td className="p-3 text-center">
                                <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-extrabold font-mono uppercase ${
                                  boltsRatio === null ? 'bg-slate-100 text-slate-500' :
                                  boltsRatio >= 95 ? 'bg-emerald-100 text-emerald-800' :
                                  boltsRatio >= 75 ? 'bg-amber-100 text-amber-800' :
                                  'bg-rose-100 text-rose-800'
                                }`} title={boltsRatio === null ? 'Aucun boulon planifié : taux non calculable' : undefined}>
                                  {boltsRatio === null ? '—' : `${boltsRatio.toFixed(0)}%`}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      {chantierStats.length === 0 && (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-slate-400 uppercase font-black tracking-wider text-xs">
                            Aucune donnée enregistrée sur cette période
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
                      <tr className="bg-slate-900 text-[#ffd700] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-slate-700">
                        <th className="p-3">Matricule</th>
                        <th className="p-3">Nom du Mineur</th>
                        <th className="p-3 text-center">Fiches Signées</th>
                        <th className="p-3 text-center">Boulons Planifiés</th>
                        <th className="p-3 text-center bg-amber-500/10 text-amber-200">Boulons SPLIT Posés</th>
                        <th className="p-3 text-center">Grillage Posé (m²)</th>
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
                            title="Cliquez pour afficher le rapport de performance détaillé"
                          >
                            <td className="p-3 font-mono font-black text-slate-500">{m.matricule}</td>
                            <td className="p-3 text-slate-900 font-extrabold flex items-center gap-2">
                              <HardHat className="w-4 h-4 text-slate-400" /> {m.name}
                            </td>
                            <td className="p-3 text-center font-mono">{m.sessionsCount}</td>
                            <td className="p-3 text-center font-mono text-slate-400">{fmtNum(m.plannedBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono font-black text-amber-900 bg-amber-50/40">{fmtNum(m.realBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono">{fmtNum(m.realGrillage, 0)}</td>
                          </tr>
                        ))}
                      {minerStats.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-400 uppercase font-black tracking-wider text-xs">
                            Aucune donnée enregistrée sur cette période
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
                      <tr className="bg-slate-900 text-[#ffd700] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-slate-700">
                        <th className="p-3">Matricule</th>
                        <th className="p-3">Nom de l'Aide-Mineur</th>
                        <th className="p-3 text-center">Fiches Remplies</th>
                        <th className="p-3 text-center">Boulons Planifiés</th>
                        <th className="p-3 text-center bg-amber-500/10 text-amber-200">Boulons SPLIT Posés</th>
                        <th className="p-3 text-center">Grillage Posé (m²)</th>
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
                            title="Cliquez pour afficher le rapport de performance détaillé"
                          >
                            <td className="p-3 font-mono font-black text-slate-500">{m.matricule}</td>
                            <td className="p-3 text-slate-900 font-extrabold flex items-center gap-2">
                              <Users className="w-4 h-4 text-slate-400" /> {m.name}
                            </td>
                            <td className="p-3 text-center font-mono">{m.sessionsCount}</td>
                            <td className="p-3 text-center font-mono text-slate-400">{fmtNum(m.plannedBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono font-black text-amber-900 bg-amber-50/40">{fmtNum(m.realBolts, 0)} u.</td>
                            <td className="p-3 text-center font-mono">{fmtNum(m.realGrillage, 0)}</td>
                          </tr>
                        ))}
                      {assistantStats.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-400 uppercase font-black tracking-wider text-xs">
                            Aucune donnée enregistrée sur cette période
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
                      <tr className="bg-slate-900 text-[#ffd700] uppercase text-[10px] tracking-wider font-extrabold select-none border-b border-slate-700">
                        <th className="p-3 w-40">Date</th>
                        <th className="p-3 w-28 text-center">Poste</th>
                        <th className="p-3">Chantier</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Mineur (Perforateur)</th>
                        <th className="p-3">Aide-Mineur</th>
                        <th className="p-3 text-center">Prévu</th>
                        <th className="p-3 text-center bg-amber-500/10 text-amber-200">Réalisé</th>
                        <th className="p-3 text-center">Grillage (m²)</th>
                        <th className="p-3">Remarques & Incidents</th>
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
                                  row.reel?.type === 'Soutenement' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-800'
                                }`}>
                                  {row.reel?.type || 'Boulonnage'}
                                </span>
                              </td>
                              <td className="p-3 text-slate-900 font-extrabold">{row.reel?.minerName || row.plan?.minerName || employeesMap[normMatricule(row.reel?.minerMatricule || row.plan?.minerMatricule)] || 'Inconnu'}</td>
                              <td className="p-3 text-slate-700">{row.reel?.assistantName || row.plan?.assistantName || employeesMap[normMatricule(row.reel?.assistantMatricule || row.plan?.assistantMatricule)] || 'Inconnu'}</td>
                              <td className="p-3 text-center font-mono text-slate-400">{fmtNum(whole(row.plan?.plannedBolts), 0)}</td>
                              <td className="p-3 text-center font-mono font-black text-amber-900 bg-amber-50/40">{fmtNum(whole(row.reel?.realBolts), 0)} u.</td>
                              <td className="p-3 text-center font-mono">{fmtNum(whole(row.reel?.grillageQuantity), 0)}</td>
                              <td className="p-3 text-slate-500 uppercase text-[10px] max-w-xs truncate" title={row.reel?.remarks || ''}>
                                {row.reel?.remarks || '-'}
                              </td>
                            </tr>
                          );
                        })}
                      {historyRows.length === 0 && (
                        <tr>
                          <td colSpan={10} className="p-8 text-center text-slate-400 uppercase font-black tracking-wider text-xs">
                            Aucune donnée enregistrée sur cette période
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
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 backdrop-blur-xs p-2.5 sm:p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-amber-300 shadow-2xl max-w-4xl w-full overflow-hidden transform transition-all flex flex-col max-h-[92vh] my-auto">
            
            {/* Header */}
            <div className="bg-slate-900 p-5 text-white flex items-center justify-between border-b border-amber-500 select-none">
              <div className="flex items-center gap-3.5">
                <div className="bg-gradient-to-br from-amber-400 to-[#b8860b] p-2.5 rounded-2xl shrink-0">
                  <HardHat className="w-6 h-6 text-slate-950" />
                </div>
                <div>
                  <span className="font-extrabold text-[9px] uppercase tracking-widest text-amber-200 block mb-0.5">
                    Fiche d'Évaluation Individuelle ({selectedEmployeeReport.role === 'miner' ? 'Mineur' : 'Aide-Mineur'})
                  </span>
                  <h3 className="font-black text-base uppercase tracking-wider text-white">
                    {selectedEmployeeReport.name}
                  </h3>
                  <p className="text-[10px] text-slate-400 font-bold uppercase mt-0.5 font-mono">
                    Matricule : {selectedEmployeeReport.matricule}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEmployeeReport(null)}
                className="text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 p-2 rounded-xl transition-all cursor-pointer border border-slate-700"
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
                    Sur {employeeReportData.list.length} interventions
                  </span>
                </div>
                
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Grillage Installé</span>
                  <span className="text-xl font-mono font-black text-slate-900 block mt-1">
                    {fmtNum(employeeReportData.totalRealGrillage, 0)} m²
                  </span>
                  <span className="text-[9px] font-bold text-slate-500 uppercase block mt-0.5">
                    Renforcement voûte
                  </span>
                </div>

                <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider block">Fiches Remplies</span>
                  <span className="text-xl font-mono font-black text-slate-900 block mt-1">
                    {employeeReportData.list.length}
                  </span>
                  <span className="text-[9px] font-bold text-slate-500 uppercase block mt-0.5">
                    Postes de travail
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
                      <tr className="bg-slate-900 text-[#ffd700] uppercase text-[9px] tracking-wider font-extrabold select-none border-b border-slate-700 sticky top-0 z-10">
                        <th className="p-2.5 w-32">Date</th>
                        <th className="p-2.5 w-24 text-center">Poste</th>
                        <th className="p-2.5">Chantier</th>
                        <th className="p-2.5">Type</th>
                        <th className="p-2.5 text-center">Boulons SPLIT</th>
                        <th className="p-2.5 text-center">Grillage (m²)</th>
                        <th className="p-2.5">Co-équipier</th>
                        <th className="p-2.5">Remarques & Incidents</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-[10.5px] font-bold text-slate-700">
                      {employeeReportData.list.map(({ date, poste, row }, index) => {
                        const chantierName = chantierLabel(row.reel?.chantierId || row.plan?.chantierId);
                        const teammateName = selectedEmployeeReport.role === 'miner'
                          ? row.reel?.assistantName || row.plan?.assistantName || 'Aucun aide'
                          : row.reel?.minerName || row.plan?.minerName || 'Aucun mineur';
                        const teammateMatricule = selectedEmployeeReport.role === 'miner'
                          ? row.reel?.assistantMatricule || row.plan?.assistantMatricule
                          : row.reel?.minerMatricule || row.plan?.minerMatricule;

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
                                row.reel?.type === 'Soutenement' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-800'
                              }`}>
                                {row.reel?.type || 'Boulonnage'}
                              </span>
                            </td>
                            <td className="p-2.5 text-center font-mono text-amber-900 bg-amber-50/20">{fmtNum(whole(row.reel?.realBolts), 0)} u.</td>
                            <td className="p-2.5 text-center font-mono">{fmtNum(whole(row.reel?.grillageQuantity), 0)} m²</td>
                            <td className="p-2.5">
                              <div className="font-extrabold text-slate-800">{teammateName}</div>
                              {teammateMatricule && <div className="text-[9px] text-slate-400 font-mono">Matr: {teammateMatricule}</div>}
                            </td>
                            <td className="p-2.5 text-slate-500 max-w-xs truncate" title={row.reel?.remarks || ''}>
                              {row.reel?.remarks || '-'}
                            </td>
                          </tr>
                        );
                      })}
                      {employeeReportData.list.length === 0 && (
                        <tr>
                          <td colSpan={8} className="p-8 text-center text-slate-400 uppercase font-black tracking-wider text-xs">
                            Aucune donnée enregistrée sur cette période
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
                S.M.I Imiter - Service de Suivi Technique
              </span>
              <button
                type="button"
                onClick={() => setSelectedEmployeeReport(null)}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-extrabold uppercase text-[10px] tracking-wider rounded-xl transition-all shadow-md cursor-pointer"
              >
                Fermer le Rapport
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
