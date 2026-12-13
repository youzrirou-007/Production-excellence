import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Download,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Trash2,
  Filter,
  TrendingDown,
  MapPin,
  HelpCircle,
  TrendingUp,
  Info,
  ArrowRight,
  Printer,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { collection, query, onSnapshot, doc, deleteDoc, where } from 'firebase/firestore';
import { serverNow } from '../lib/serverClock';
import { submitApprovalRequest } from '../lib/approvals';
import { getFreeWindowMs, getFreeWindowHours } from '../lib/operationalDelays';
import { getReportSiteName } from '../lib/reportBranding';
import { printElement } from '../lib/printElement';
import { actorFromAuth, commitWithAudit } from '../lib/auditTrail';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { PhotoBannerBg } from '../components/PhotoBanner';
import {
  ResponsiveContainer,
  LineChart,
  ComposedChart,
  Bar,
  Cell,
  ReferenceLine,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { axisTickFr, chartTooltipFormatter, toFixedFr } from '../lib/formatNumber';
import { subscribeShared } from '../lib/sharedData';
import { getMonthPeriod, monthKeyForDate, type ClosuresMap } from '../lib/closurePeriods';
import { isDateInClosedMonth } from '../lib/registerSeal';
import {
  FAILED_BLAST_POSTS,
  FAILED_BLAST_SECTORS,
  FAILED_BLAST_STATUS_LABELS,
  NO_CAUSE_LABEL,
  SECTOR_UNKNOWN,
  buildFailedBlastRegistry,
  causeForStats,
  entriesForReport,
  groupFailedBlasts,
  monthKeyOfEntry,
  semesterOfMonthKey,
  sumLostMeters,
  type CountRow,
  type FailedBlastEntry,
  type FailedBlastStatus,
  type ReportScope,
} from '../lib/failedBlasts';
import { notify } from '../components/ToastHost';
import { KpiCard } from '../components/KpiCard';

/**
 * VOLÉES RATÉES — registre en LECTURE SEULE.
 *
 * Une volée ratée se déclare dans Production (case « V.R » de la ligne de minage) : elle apparaît ici toute seule.
 * La cause se renseigne dans « Explications ». Il n'y a donc plus de saisie sur cette page : une seule source,
 * aucun doublon possible. Les anciennes déclarations manuelles restent visibles ; seul le Superadmin les supprime
 * directement (Secrétaire / Responsable : demande à la Direction passé 48 h), toujours tracé dans le journal.
 */

type SortField = 'date' | 'sector' | 'post' | 'chantier' | 'plannedMeterage' | 'realMeterage' | 'lostMeterage' | 'cause' | 'status';
type ReportKind = 'mensuel' | 'semestriel' | 'annuel';

const MONTH_SHORT = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];

const fmtDateFr = (iso: string | undefined | null): string =>
  iso ? String(iso).substring(0, 10).split('-').reverse().join('/') : '—';

const capitalize = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** « novembre 2026 » à partir de 'AAAA-MM'. */
const monthLabel = (monthKey: string): string => {
  const d = new Date(`${monthKey}-01T12:00:00`);
  return isNaN(d.getTime()) ? monthKey : capitalize(format(d, 'MMMM yyyy', { locale: fr }));
};

const metersText = (v: number): string => `${toFixedFr(v, 1)} m`;

const statusClass = (s: FailedBlastStatus): string =>
  s === 'explained'
    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
    : s === 'unjustified'
      ? 'bg-red-50 text-red-800 border-red-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';

export const FailedBlasts: React.FC = () => {
  const { user, profile } = useAuth();
  const { activeSiteId } = useSite();

  // --- Données Firestore ------------------------------------------------------------------
  const [declarations, setDeclarations] = useState<any[]>([]);
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [productionDocs, setProductionDocs] = useState<any[]>([]);
  const [explanations, setExplanations] = useState<Record<string, any>>({});
  const [advances, setAdvances] = useState<{ advance_18m?: number; advance_24m?: number } | null>(null);
  const [closures, setClosures] = useState<ClosuresMap>({});
  const [closuresLoaded, setClosuresLoaded] = useState(false);
  const [ready, setReady] = useState({ decl: false, prod: false, expl: false });
  const loading = !(ready.decl && ready.prod && ready.expl);

  // --- Affichage ----------------------------------------------------------------------------
  const [activeSubTab, setActiveSubTab] = useState<'registre' | 'rapports'>('registre');
  const [reportKind, setReportKind] = useState<ReportKind>('mensuel');
  // Bloc du rapport : imprimé seul (Imprimer / PDF), exactement comme à l'écran
  const reportRef = useRef<HTMLDivElement>(null);

  // Filtres du registre (la période suit le mois de CLÔTURE, Règle B, comme le reste de la plateforme)
  const [filterMonth, setFilterMonth] = useState<string>('custom');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [filterSector, setFilterSector] = useState<string>('all');
  const [filterPost, setFilterPost] = useState<string>('all');
  const [filterCause, setFilterCause] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Période des rapports
  const [reportMonth, setReportMonth] = useState<string>('');
  const [reportYear, setReportYear] = useState<string>('');
  const [reportSemester, setReportSemester] = useState<1 | 2>(1);

  // Suppression d'une ancienne déclaration
  const [deleteTarget, setDeleteTarget] = useState<FailedBlastEntry | null>(null);
  const [requestTarget, setRequestTarget] = useState<FailedBlastEntry | null>(null);
  const [requestReason, setRequestReason] = useState('');
  const [isRequesting, setIsRequesting] = useState(false);

  const triggerToast = (message: string, type: 'success' | 'error' = 'success') => {
    notify({ type, message });
  };

  // --- Droits ---------------------------------------------------------------------------------
  // Consultation pour tous ; Superadmin : tout. Secrétaire / Responsable de chantier : peuvent supprimer une ancienne
  // déclaration pendant le délai libre (Administration, getFreeWindowHours) ; au-delà, demande validée par la Direction.
  // Direction : consultation.
  const role = profile?.role;
  const isAdmin = role === 'admin';
  const isField = role === 'secretary' || role === 'responsible';
  const canDeleteLegacy = isAdmin || isField;
  const requestedIdsRef = useRef<Set<string>>(new Set()); // demandes déjà envoyées pendant cette session (évite les doublons)
  const canDeleteDirect = (e: FailedBlastEntry): boolean => {
    if (isAdmin) return true;
    if (!isField) return false;
    const createdMs: number | undefined = e.createdAtTs?.toMillis?.();
    return typeof createdMs === 'number' && serverNow() - createdMs < getFreeWindowMs();
  };

  // --- Abonnements ----------------------------------------------------------------------------
  useEffect(() => {
    setReady({ decl: false, prod: false, expl: false });

    const unsubDecl = onSnapshot(
      query(collection(db, 'failed_blasts'), where('siteId', '==', activeSiteId)),
      (snap) => {
        setDeclarations(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setReady(r => ({ ...r, decl: true }));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'failed_blasts');
        setReady(r => ({ ...r, decl: true }));
      }
    );

    // Abonnements partagés (un seul par collection pour toute l'application, voir lib/sharedData.ts).
    // Ce registre couvre tout l'historique (filtres par dates libres) : pas de fenêtre ici.
    const unsubChantiers = subscribeShared('chantiers', { siteId: activeSiteId },
      (docs) => setChantiers(docs),
      (err) => handleFirestoreError(err, OperationType.LIST, 'chantiers')
    );

    const unsubProd = subscribeShared('production', {},
      (docs) => {
        setProductionDocs(docs);
        setReady(r => ({ ...r, prod: true }));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'production');
        setReady(r => ({ ...r, prod: true }));
      }
    );

    const unsubExpl = subscribeShared('non_realisation_explanations', {},
      (docs) => {
        const map: Record<string, any> = {};
        docs.forEach(d => { map[d.id] = d; });
        setExplanations(map);
        setReady(r => ({ ...r, expl: true }));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'non_realisation_explanations');
        setReady(r => ({ ...r, expl: true }));
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'platform_settings', 'config'),
      (snap) => setAdvances(snap.exists() ? (snap.data() as any) : null),
      (err) => console.warn('Réglages de la plateforme indisponibles :', err)
    );

    const unsubClosures = onSnapshot(
      doc(db, 'settings', 'closures'),
      (snap) => { setClosures(snap.exists() ? (snap.data() as ClosuresMap) : {}); setClosuresLoaded(true); },
      () => { setClosures({}); setClosuresLoaded(true); }
    );

    return () => {
      unsubDecl();
      unsubChantiers();
      unsubProd();
      unsubExpl();
      unsubSettings();
      unsubClosures();
    };
  }, [activeSiteId]);

  // --- Registre unifié ------------------------------------------------------------------------
  const registry = useMemo(
    () => buildFailedBlastRegistry({ productionDocs, declarations, chantiers, explanations, advances }),
    [productionDocs, declarations, chantiers, explanations, advances]
  );
  const entries = registry.entries;

  // Mois courant (de clôture) et période affichée par défaut — une fois les clôtures connues.
  const todayKey = useMemo(() => {
    const today = format(new Date(serverNow()), 'yyyy-MM-dd');
    return monthKeyForDate(today, closures);
  }, [closures]);

  const aligned = useRef(false);
  useEffect(() => {
    if (!closuresLoaded || aligned.current) return;
    aligned.current = true;
    const p = getMonthPeriod(todayKey, closures);
    setFilterMonth(todayKey);
    setStartDate(p.start);
    setEndDate(p.end);
    setReportMonth(todayKey);
    setReportYear(todayKey.substring(0, 4));
    setReportSemester(semesterOfMonthKey(todayKey));
  }, [closuresLoaded, closures, todayKey]);

  const monthOptions = useMemo(() => {
    const set = new Set<string>([todayKey]);
    entries.forEach(e => set.add(monthKeyOfEntry(e, closures)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [entries, closures, todayKey]);

  const yearOptions = useMemo(() => {
    const set = new Set<string>(monthOptions.map(m => m.substring(0, 4)));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [monthOptions]);

  const causeOptions = useMemo(
    () => Array.from(new Set<string>(entries.map(causeForStats))).sort((a, b) => a.localeCompare(b, 'fr')),
    [entries]
  );

  const sectorOptions = useMemo(() => {
    const list: string[] = [...FAILED_BLAST_SECTORS];
    if (entries.some(e => e.sector === SECTOR_UNKNOWN)) list.push(SECTOR_UNKNOWN);
    return list;
  }, [entries]);

  const handleMonthFilter = (value: string) => {
    setFilterMonth(value);
    if (value === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (value !== 'custom') {
      const p = getMonthPeriod(value, closures);
      setStartDate(p.start);
      setEndDate(p.end);
    }
  };

  const resetFilters = () => {
    handleMonthFilter(todayKey);
    setFilterSector('all');
    setFilterPost('all');
    setFilterCause('all');
    setFilterStatus('all');
  };

  const filtered = useMemo(() => entries.filter(e => {
    if (startDate && e.date < startDate) return false;
    if (endDate && e.date > endDate) return false;
    if (filterSector !== 'all' && e.sector !== filterSector) return false;
    if (filterPost !== 'all' && e.post !== filterPost) return false;
    if (filterCause !== 'all' && causeForStats(e) !== filterCause) return false;
    if (filterStatus !== 'all' && e.status !== filterStatus) return false;
    return true;
  }), [entries, startDate, endDate, filterSector, filterPost, filterCause, filterStatus]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'date' ? 'desc' : 'asc');
    }
  };

  const sorted = useMemo(() => {
    const val = (e: FailedBlastEntry): string | number => {
      switch (sortField) {
        case 'chantier': return e.chantierName;
        case 'cause': return causeForStats(e);
        case 'status': return FAILED_BLAST_STATUS_LABELS[e.status];
        case 'plannedMeterage': return e.plannedMeterage;
        case 'realMeterage': return e.realMeterage;
        case 'lostMeterage': return e.lostMeterage;
        case 'sector': return e.sector;
        case 'post': return e.post;
        default: return e.date;
      }
    };
    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'fr');
      return c !== 0 ? c * dir : b.date.localeCompare(a.date);
    });
  }, [filtered, sortField, sortDirection]);

  // Chiffres du haut de page (sur les volées filtrées)
  const stats = useMemo(() => {
    const total = filtered.length;
    const lost = sumLostMeters(filtered);
    const pending = filtered.filter(e => e.status === 'pending').length;
    const causes = groupFailedBlasts(filtered.filter(e => e.cause), e => e.cause);
    const sectors = groupFailedBlasts(filtered, e => e.sector);
    return { total, lost, pending, topCause: causes[0] as CountRow | undefined, topSector: sectors[0] as CountRow | undefined };
  }, [filtered]);

  // --- Rapports ---------------------------------------------------------------------------------
  const scope: ReportScope = useMemo(() => {
    if (reportKind === 'mensuel') return { kind: 'month', monthKey: reportMonth || todayKey };
    if (reportKind === 'semestriel') return { kind: 'semester', year: reportYear || todayKey.substring(0, 4), semester: reportSemester };
    return { kind: 'year', year: reportYear || todayKey.substring(0, 4) };
  }, [reportKind, reportMonth, reportYear, reportSemester, todayKey]);

  const reportEntries = useMemo(() => entriesForReport(entries, scope, closures), [entries, scope, closures]);

  const report = useMemo(() => {
    const total = reportEntries.length;
    const lost = sumLostMeters(reportEntries);
    const explained = reportEntries.filter(e => e.status === 'explained').length;
    const unjustified = reportEntries.filter(e => e.status === 'unjustified').length;
    const pending = total - explained - unjustified;
    const legacy = reportEntries.filter(e => e.source === 'declaration').length;
    const byChantier = groupFailedBlasts(reportEntries, e => e.chantierName);
    return {
      total, lost, explained, unjustified, pending, legacy,
      byCause: groupFailedBlasts(reportEntries, causeForStats),
      bySector: groupFailedBlasts(reportEntries, e => e.sector),
      byPost: groupFailedBlasts(reportEntries, e => e.post),
      byChantier,
    };
  }, [reportEntries]);

  const reportTitle = useMemo(() => {
    if (scope.kind === 'month') {
      const p = getMonthPeriod(scope.monthKey, closures);
      return { title: `Volées ratées — ${monthLabel(scope.monthKey)}`, sub: `Période du ${fmtDateFr(p.start)} au ${fmtDateFr(p.end)}`, code: `RPT-VR-${scope.monthKey}` };
    }
    // Les mois suivent les clôtures (ex. « janvier » = du 26 déc. au 25 janv.) : on affiche aussi les dates réelles.
    const span = (m1: number, m2: number) => {
      const k = (m: number) => `${scope.year}-${String(m).padStart(2, '0')}`;
      return `du ${fmtDateFr(getMonthPeriod(k(m1), closures).start)} au ${fmtDateFr(getMonthPeriod(k(m2), closures).end)}`;
    };
    if (scope.kind === 'semester') {
      return {
        title: `Volées ratées — ${scope.semester === 1 ? '1er' : '2e'} semestre ${scope.year}`,
        sub: `${scope.semester === 1 ? 'Mois de janvier à juin' : 'Mois de juillet à décembre'} (${scope.semester === 1 ? span(1, 6) : span(7, 12)})`,
        code: `RPT-VR-${scope.year}-S${scope.semester}`,
      };
    }
    return { title: `Volées ratées — année ${scope.year}`, sub: `Mois de janvier à décembre (${span(1, 12)})`, code: `RPT-VR-${scope.year}` };
  }, [scope, closures]);

  const curveData = useMemo(() => {
    if (scope.kind === 'month') return [];
    const months = scope.kind === 'year' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : scope.semester === 1 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];
    return months.map((m) => {
      const key = `${scope.year}-${String(m).padStart(2, '0')}`;
      const list = reportEntries.filter(e => monthKeyOfEntry(e, closures) === key);
      return { month: MONTH_SHORT[m - 1], ratees: list.length, lostMeters: Number(sumLostMeters(list).toFixed(1)) };
    });
  }, [scope, reportEntries, closures]);

  // Période exacte du rapport (mois de clôture) : sert aux liens « voir dans le registre »
  const reportRange = useMemo(() => {
    if (scope.kind === 'month') { const p = getMonthPeriod(scope.monthKey, closures); return { start: p.start, end: p.end }; }
    const months = scope.kind === 'year' ? [1, 12] : scope.semester === 1 ? [1, 6] : [7, 12];
    const k = (m: number) => `${scope.year}-${String(m).padStart(2, '0')}`;
    return { start: getMonthPeriod(k(months[0]), closures).start, end: getMonthPeriod(k(months[1]), closures).end };
  }, [scope, closures]);

  // Ouvre le registre avec des filtres précis (clic sur le Pareto ou le calendrier)
  const openRegistre = (f: { start: string; end: string; cause?: string; post?: string }) => {
    setFilterMonth('custom');
    setStartDate(f.start);
    setEndDate(f.end);
    setFilterCause(f.cause || 'all');
    setFilterPost(f.post || 'all');
    setFilterSector('all');
    setFilterStatus('all');
    setActiveSubTab('registre');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Pareto des causes : du plus fréquent au moins fréquent, avec le pourcentage cumulé
  const paretoData = useMemo(() => {
    const total = report.total || 1;
    let cum = 0;
    return report.byCause.map(r => {
      cum += r.count;
      return { label: r.label, count: r.count, lostMeters: Number(r.lostMeters.toFixed(1)), cumPct: Math.round((cum / total) * 100) };
    });
  }, [report]);

  // Calendrier : jours × postes (rapport mensuel) ou mois × postes (semestre, année)
  const heatmap = useMemo(() => {
    const cols: Array<{ key: string; label: string; start: string; end: string }> = [];
    if (scope.kind === 'month') {
      const cur = new Date(reportRange.start + 'T12:00:00Z');
      const end = new Date(reportRange.end + 'T12:00:00Z');
      while (cur <= end && cols.length < 62) {
        const d = cur.toISOString().substring(0, 10);
        cols.push({ key: d, label: d.substring(8, 10), start: d, end: d });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    } else {
      const months = scope.kind === 'year' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : scope.semester === 1 ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];
      months.forEach(m => {
        const key = `${scope.year}-${String(m).padStart(2, '0')}`;
        const p = getMonthPeriod(key, closures);
        cols.push({ key, label: MONTH_SHORT[m - 1], start: p.start, end: p.end });
      });
    }
    const count = (post: string, c: { start: string; end: string }) =>
      reportEntries.filter(e => e.post === post && e.date >= c.start && e.date <= c.end).length;
    const rows = FAILED_BLAST_POSTS.map(post => ({ post, cells: cols.map(c => ({ ...c, n: count(post, c) })) }));
    const max = Math.max(1, ...rows.flatMap(r => r.cells.map(c => c.n)));
    return { cols, rows, max };
  }, [scope, reportRange, reportEntries, closures]);
  const heatColor = (n: number, max: number) => {
    if (n <= 0) return '#F7F3EA';
    const t = n / max;
    return t >= 0.75 ? '#C1633F' : t >= 0.5 ? '#DE8B6C' : t >= 0.25 ? '#EBB39E' : '#F4D5C8';
  };

  // --- Actions ----------------------------------------------------------------------------------
  // Ouvre Explications directement sur la ligne (id = identifiant de l'écart, quand on le connaît)
  const goToExplanations = (date: string, gapId?: string) => {
    window.sessionStorage.setItem('goto-explications-date', date);
    if (gapId) window.sessionStorage.setItem('goto-explications-id', gapId);
    window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'explications' } }));
  };

  const entryLabel = (e: FailedBlastEntry) => `${fmtDateFr(e.date)} — ${e.chantierName} (${e.sector}, ${e.post})`;

  const handleDelete = (e: FailedBlastEntry) => {
    if (!canDeleteLegacy || e.source !== 'declaration') return;
    if (isDateInClosedMonth(e.date, closures)) {
      triggerToast('Ce mois est clôturé : cette déclaration ne peut plus être supprimée.', 'error');
      return;
    }
    if (canDeleteDirect(e)) {
      setDeleteTarget(e);
    } else {
      setRequestTarget(e);
      setRequestReason('');
    }
  };

  const submitDeleteRequest = async () => {
    if (!requestTarget?.declarationId) return;
    if (requestedIdsRef.current.has(requestTarget.declarationId)) {
      triggerToast('Une demande de suppression a déjà été envoyée pour cette déclaration.', 'error');
      setRequestTarget(null);
      return;
    }
    if (!requestReason.trim()) {
      triggerToast('Le motif de la demande est obligatoire.', 'error');
      return;
    }
    setIsRequesting(true);
    try {
      await submitApprovalRequest({
        type: 'delete_failed_blast',
        targetId: requestTarget.declarationId,
        targetLabel: entryLabel(requestTarget),
        reason: requestReason,
        actor: actorFromAuth(user, profile),
      });
      requestedIdsRef.current.add(requestTarget.declarationId);
      triggerToast('Demande envoyée à la Direction. Elle apparaît dans sa cloche de notifications.', 'success');
      setRequestTarget(null);
      setRequestReason('');
    } catch (err: any) {
      triggerToast(err?.message || "Erreur lors de l'envoi de la demande.", 'error');
    } finally {
      setIsRequesting(false);
    }
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    if (!target?.declarationId) return;
    const id = target.declarationId;
    try {
      const original: any = declarations.find(d => d.id === id);
      // Suppression et trace (avec la copie de la déclaration) : un seul lot (tout ou rien).
      const { createdAtTs: _c, ...snapshot } = original || {};
      await commitWithAudit(
        [{ type: 'delete', ref: doc(db, 'failed_blasts', id) }],
        actorFromAuth(user, profile),
        'SUPPRESSION_TIR_RATE',
        `Ancienne déclaration de tir raté supprimée : ${entryLabel(target)} — cause : ${original?.cause || 'non renseignée'}.`,
        { targetId: id, deletedSnapshot: original ? snapshot : null }
      );
      triggerToast('Ancienne déclaration supprimée.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `failed_blasts/${id}`);
      triggerToast('Erreur lors de la suppression.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  // PDF du registre (A4 paysage, textes complets, chiffres réels)
  const handleDownloadPDF = async () => {
    if (sorted.length === 0) { triggerToast('Aucune volée ratée à exporter pour les filtres choisis.', 'error'); return; }
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF('l', 'mm', 'a4');
    const W = 297;
    const H = 210;
    const M = 12;
    const contentW = W - M * 2;
    const nowDate = new Date(serverNow());

    const cols = [
      { key: 'date', label: 'Date', w: 22, align: 'left' },
      { key: 'sector', label: 'Secteur', w: 24, align: 'left' },
      { key: 'post', label: 'Poste', w: 16, align: 'left' },
      { key: 'chantier', label: 'Chantier', w: 54, align: 'left' },
      { key: 'planned', label: 'Planifié (m)', w: 22, align: 'right' },
      { key: 'real', label: 'Réalisé (m)', w: 22, align: 'right' },
      { key: 'lost', label: 'Perte (m)', w: 20, align: 'right' },
      { key: 'cause', label: 'Cause et remarque', w: 67, align: 'left' },
      { key: 'status', label: 'Statut', w: 26, align: 'left' },
    ] as const;
    const xOf: Record<string, number> = {};
    let acc = M;
    cols.forEach(c => { xOf[c.key] = acc; acc += c.w; });

    const drawTableHeader = (y: number) => {
      // En-tête clair, comme à l'écran
      pdf.setFillColor(255, 248, 225);
      pdf.rect(M, y, contentW, 8, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(124, 106, 62);
      cols.forEach(c => {
        if (c.align === 'right') pdf.text(c.label, xOf[c.key] + c.w - 2, y + 5.4, { align: 'right' });
        else pdf.text(c.label, xOf[c.key] + 2, y + 5.4);
      });
      return y + 8;
    };

    let y = 16;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(20);
    pdf.setTextColor(184, 134, 11);
    pdf.text(getReportSiteName(), M, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(100, 100, 100);
    pdf.text('Chantiers de la mine d\'argent d\'Imiter (SMI)', M, y + 5);
    pdf.setDrawColor(201, 150, 46);
    pdf.setLineWidth(0.8);
    pdf.line(M, y + 8, W - M, y + 8);

    y += 17;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(20, 20, 20);
    pdf.text('Registre des volées ratées', M, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(80, 80, 80);
    const periodText = startDate || endDate
      ? `Période : du ${startDate ? fmtDateFr(startDate) : 'début'} au ${endDate ? fmtDateFr(endDate) : 'jour même'}`
      : 'Période : toutes les volées enregistrées';
    pdf.text(periodText, M, y + 5.5);

    y += 11;
    pdf.setFillColor(248, 250, 252);
    pdf.rect(M, y, contentW, 17, 'F');
    const blocks = [
      { label: 'VOLÉES RATÉES', value: String(stats.total) },
      { label: 'MÉTRAGE PERDU', value: metersText(stats.lost) },
      { label: 'À JUSTIFIER', value: String(stats.pending) },
      { label: 'SECTEUR LE PLUS TOUCHÉ', value: stats.topSector ? `${stats.topSector.label} (${stats.topSector.count} sur ${stats.total})` : '—' },
      { label: 'CAUSE LA PLUS FRÉQUENTE', value: stats.topCause ? `${stats.topCause.label} (${stats.topCause.count} sur ${stats.total})` : 'Aucune cause saisie' },
    ];
    const blockW = contentW / blocks.length;
    blocks.forEach((b, i) => {
      const bx = M + 4 + i * blockW;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 100, 100);
      pdf.text(b.label, bx, y + 6);
      pdf.setFontSize(9.5);
      pdf.setTextColor(i < 3 ? 153 : 20, i < 3 ? 27 : 20, i < 3 ? 27 : 20);
      const lines = pdf.splitTextToSize(b.value, blockW - 6);
      pdf.text(lines.slice(0, 2), bx, y + 11.5);
    });

    y += 22;
    y = drawTableHeader(y);

    const lineH = 3.5;
    sorted.forEach((e) => {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      const chantierLines: string[] = pdf.splitTextToSize(e.chantierName, 54 - 4);
      const causeText = e.cause
        || (e.status === 'unjustified' ? 'Non justifiée (aucune cause identifiée)' : NO_CAUSE_LABEL);
      const causeLines: string[] = pdf.splitTextToSize(causeText + (e.source === 'declaration' ? ' (ancienne déclaration)' : ''), 67 - 4);
      const remarkLines: string[] = e.remarks ? pdf.splitTextToSize(`Remarque : ${e.remarks}`, 67 - 4) : [];
      const nLines = Math.max(chantierLines.length, causeLines.length + remarkLines.length, 1);
      const rowH = nLines * lineH + 3;

      if (y + rowH > H - 16) {
        pdf.addPage();
        y = drawTableHeader(14);
      }

      if (e.status === 'unjustified') pdf.setFillColor(254, 242, 242);
      else if (e.status === 'pending') pdf.setFillColor(255, 251, 235);
      else pdf.setFillColor(240, 253, 244);
      pdf.rect(M, y, contentW, rowH, 'F');
      pdf.setDrawColor(225, 225, 225);
      pdf.setLineWidth(0.15);
      pdf.line(M, y + rowH, W - M, y + rowH);

      const ty = y + 4;
      pdf.setTextColor(20, 20, 20);
      pdf.text(fmtDateFr(e.date), xOf.date + 2, ty);
      pdf.text(e.sector, xOf.sector + 2, ty);
      pdf.text(e.post, xOf.post + 2, ty);
      pdf.text(chantierLines, xOf.chantier + 2, ty, { lineHeightFactor: 1.15 });
      pdf.text(e.plannedMeterage > 0 ? toFixedFr(e.plannedMeterage, 1) : '—', xOf.planned + 22 - 2, ty, { align: 'right' });
      pdf.text(toFixedFr(e.realMeterage, 1), xOf.real + 22 - 2, ty, { align: 'right' });
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(153, 27, 27);
      pdf.text(e.lostMeterage > 0 ? toFixedFr(e.lostMeterage, 1) : '0,0', xOf.lost + 20 - 2, ty, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(20, 20, 20);
      pdf.text(causeLines, xOf.cause + 2, ty, { lineHeightFactor: 1.15 });
      if (remarkLines.length > 0) {
        pdf.setTextColor(100, 100, 100);
        pdf.text(remarkLines, xOf.cause + 2, ty + causeLines.length * lineH, { lineHeightFactor: 1.15 });
        pdf.setTextColor(20, 20, 20);
      }
      pdf.text(FAILED_BLAST_STATUS_LABELS[e.status], xOf.status + 2, ty);

      y += rowH;
    });

    // Total
    if (y + 9 > H - 16) { pdf.addPage(); y = 14; }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(20, 20, 20);
    pdf.text(`Total : ${sorted.length} volée${sorted.length > 1 ? 's' : ''} ratée${sorted.length > 1 ? 's' : ''} — ${metersText(sumLostMeters(sorted))} perdus`, M + 2, y + 6);

    const totalPages = pdf.getNumberOfPages();
    const stamp = `${format(nowDate, 'dd/MM/yyyy')} à ${format(nowDate, 'HH:mm')}`;
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setDrawColor(200, 200, 200);
      pdf.setLineWidth(0.2);
      pdf.line(M, H - 12, W - M, H - 12);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(120, 120, 120);
      pdf.text(`${getReportSiteName()} — SMI Imiter  ·  Édité le ${stamp}${user?.email ? ` par ${user.email}` : ''}`, M, H - 8);
      pdf.text(`Page ${i} sur ${totalPages}`, W - M, H - 8, { align: 'right' });
    }

    pdf.save(`Registre_Volees_Ratees_${startDate || 'debut'}_au_${endDate || 'fin'}.pdf`);
  };

  // --- Affichage --------------------------------------------------------------------------------
  const SortHead: React.FC<{ field: SortField; right?: boolean; children: React.ReactNode }> = ({ field, right, children }) => (
    <th
      onClick={() => handleSort(field)}
      className={`px-3 py-3.5 cursor-pointer hover:bg-[#FCEFC7] transition-colors whitespace-nowrap ${right ? 'text-right' : ''}`}
    >
      <div className={`flex items-center gap-1 ${right ? 'justify-end' : ''}`}>
        {children}
        {sortField === field && (sortDirection === 'asc' ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />)}
      </div>
    </th>
  );

  const BreakdownTable: React.FC<{ title: string; rows: CountRow[]; max?: number }> = ({ title, rows, max = 8 }) => (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-600">{title}</div>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-xs font-semibold text-slate-500">Aucune volée ratée sur cette période.</p>
      ) : (
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[9px] font-black uppercase tracking-wider text-slate-500">
              <th className="px-4 py-2 text-left">&nbsp;</th>
              <th className="px-3 py-2 text-right">Volées</th>
              <th className="px-4 py-2 text-right">Perte</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
            {rows.slice(0, max).map(r => (
              <tr key={r.label}>
                <td className="px-4 py-2">{r.label}</td>
                <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{r.count}</td>
                <td className="px-4 py-2 text-right font-mono text-red-800 whitespace-nowrap">{metersText(r.lostMeters)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > max && (
        <p className="px-4 py-2 text-[10px] font-semibold text-slate-500 border-t border-slate-100">et {rows.length - max} autre{rows.length - max > 1 ? 's' : ''}…</p>
      )}
    </div>
  );

  const selectCls = 'w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:outline-none focus:border-red-800 text-slate-800';
  const dateCls = 'w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-red-800 font-mono';

  return (
    <div className="min-h-screen bg-white text-slate-800 py-8 px-4 sm:px-6 lg:px-8">

      {/* EN-TÊTE */}
      <div
        id="failed-blasts-banner"
        className="photo-banner max-w-7xl mx-auto mb-6 p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-6 md:items-stretch"
      >
        {/* Photo de la bannière (volées ratées : lignes nonel au front) + voile sombre */}
        <PhotoBannerBg name="volees" pos="72% 40%" />
        <div className="relative z-10 w-full flex flex-col justify-between gap-6 md:min-h-[364px]">
          <div className="flex-1 flex flex-col items-center text-center space-y-2.5 w-full md:items-start md:text-left md:max-w-[620px]">
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            <h1 className="gold-title text-base sm:text-lg md:text-[30px] tracking-[0.06em] font-black leading-none">
              VOLÉES RATÉES
            </h1>
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            <p className="uppercase tracking-[0.18em] text-[9px] md:text-[10px] font-black text-amber-900">
              Registre alimenté automatiquement par le Registre Journalier
            </p>
          </div>
          {/* Bannière de pilotage : onglets en bas à gauche ; à droite, registre PDF et période */}
          <div className="w-full flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 shadow-xs w-full md:w-auto">
              {([['registre', 'Registre'], ['rapports', 'Rapports (mensuel, semestriel, annuel)']] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveSubTab(id)}
                  className={`flex-1 md:flex-none px-4 py-2 rounded-lg font-black text-[10px] uppercase tracking-wider md:whitespace-nowrap transition-all cursor-pointer ${
                    activeSubTab === id
                      ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-col items-center md:items-end gap-2.5">
              <button
                onClick={handleDownloadPDF}
                className="px-4 py-2 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white font-black rounded-xl border border-[#b8860b]/30 flex items-center justify-center gap-2 text-[10px] uppercase tracking-wider shadow-sm cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Télécharger le registre PDF
              </button>
              {activeSubTab === 'registre' && (() => {
                const isMonth = filterMonth !== 'all' && filterMonth !== 'custom';
                const i = monthOptions.indexOf(filterMonth);
                return (
                  <>
                    {(startDate || endDate) && (
                      <p className="text-[10px] font-bold text-slate-500 text-center md:text-right">
                        Période : du {startDate ? format(new Date(`${startDate}T12:00:00`), 'dd/MM/yyyy') : '…'} au {endDate ? format(new Date(`${endDate}T12:00:00`), 'dd/MM/yyyy') : '…'}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-center md:justify-end gap-2">
                      {isMonth && (
                        <button type="button" onClick={() => i < monthOptions.length - 1 && handleMonthFilter(monthOptions[i + 1])} disabled={i >= monthOptions.length - 1}
                          className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center shadow-2xs"
                          title="Mois précédent" aria-label="Mois précédent">
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      )}
                      <div className="pb-keep flex items-center bg-white border border-[#E4D5A8] rounded-xl px-3 py-1.5 shadow-2xs">
                        <select value={filterMonth} onChange={(e) => handleMonthFilter(e.target.value)} aria-label="Mois (période de clôture)"
                          className="text-xs font-black text-[#1B2A44] bg-transparent outline-none cursor-pointer pr-1">
                          <option value="all">Toute la période</option>
                          {filterMonth === 'custom' && <option value="custom">Dates choisies</option>}
                          {monthOptions.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
                        </select>
                      </div>
                      {isMonth && (
                        <button type="button" onClick={() => i > 0 && handleMonthFilter(monthOptions[i - 1])} disabled={i <= 0}
                          className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center shadow-2xs"
                          title="Mois suivant" aria-label="Mois suivant">
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                      <button type="button" onClick={resetFilters}
                        className="px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider cursor-pointer border bg-white text-slate-700 border-slate-200">
                        Mois en cours
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto">
        {/* Rappel du fonctionnement */}
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-2xl border border-sky-200 bg-sky-50 text-sky-950">
          <Info className="w-5 h-5 text-sky-600 shrink-0" />
          <p className="text-xs font-semibold leading-relaxed flex-1">
            Une volée ratée se déclare dans <strong>Production</strong> (case « V.R » de la ligne de minage) : elle s'affiche ici toute seule, sans
            double saisie. La cause se renseigne dans <strong>Explications</strong>. Cette page est en lecture seule.
          </p>
          <button
            type="button"
            onClick={() => goToExplanations(sorted.find(x => x.status === 'pending' && x.source === 'production')?.date || format(new Date(serverNow()), 'yyyy-MM-dd'))}
            className="shrink-0 px-3 py-2 bg-white hover:bg-sky-100 border border-sky-200 text-sky-800 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
          >
            Aller aux explications <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* ---- REGISTRE ---- */}
        {activeSubTab === 'registre' && (
          <div className="space-y-8 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                layout="stack"
                tone="bad"
                label="Volées ratées"
                value={stats.total}
                note={stats.pending > 0 ? `dont ${stats.pending} à justifier` : stats.total > 0 ? 'toutes justifiées' : 'sur la période'}
                icon={<AlertTriangle className="w-5 h-5" />}
              />
              <KpiCard
                layout="stack"
                label="Métrage perdu"
                value={toFixedFr(stats.lost, 1)}
                unit="m"
                note="Planifié non réalisé"
                icon={<TrendingDown className="w-5 h-5" />}
              />
              <KpiCard
                layout="stack"
                label="Cause la plus fréquente"
                valueKind="text"
                value={<span title={stats.topCause?.label}>{stats.topCause ? stats.topCause.label : 'Aucune cause saisie'}</span>}
                note={stats.topCause ? `${stats.topCause.count} sur ${stats.total} volée${stats.total > 1 ? 's' : ''}` : 'Voir la page Explications'}
                icon={<HelpCircle className="w-5 h-5" />}
              />
              <KpiCard
                layout="stack"
                label="Secteur le plus touché"
                valueKind="text"
                value={stats.topSector ? stats.topSector.label : 'Aucun'}
                note={stats.topSector ? `${stats.topSector.count} sur ${stats.total} volée${stats.total > 1 ? 's' : ''}` : 'Aucune donnée'}
                icon={<MapPin className="w-5 h-5" />}
              />
            </div>

            {/* Filtres */}
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase text-slate-500 border-b border-slate-100 pb-3">
                <Filter className="w-4 h-4" />
                <span>Filtres du registre</span>
                <span className="ml-auto text-[10px] font-black text-slate-500">
                  {sorted.length} résultat{sorted.length !== 1 ? 's' : ''}
                </span>

              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-500 block">Du</label>
                  <input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setFilterMonth('custom'); }} className={dateCls} />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-500 block">Au</label>
                  <input type="date" value={endDate} onChange={(e) => { setEndDate(e.target.value); setFilterMonth('custom'); }} className={dateCls} />
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-500 block">Secteur</label>
                  <select value={filterSector} onChange={(e) => setFilterSector(e.target.value)} className={selectCls}>
                    <option value="all">Tous les secteurs</option>
                    {sectorOptions.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-500 block">Poste</label>
                  <select value={filterPost} onChange={(e) => setFilterPost(e.target.value)} className={selectCls}>
                    <option value="all">Tous les postes</option>
                    {FAILED_BLAST_POSTS.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-500 block">Cause</label>
                  <select value={filterCause} onChange={(e) => setFilterCause(e.target.value)} className={selectCls}>
                    <option value="all">Toutes les causes</option>
                    {causeOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[9px] font-black uppercase text-slate-500 block">Statut</label>
                  <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={selectCls}>
                    <option value="all">Tous les statuts</option>
                    <option value="pending">{FAILED_BLAST_STATUS_LABELS.pending}</option>
                    <option value="explained">{FAILED_BLAST_STATUS_LABELS.explained}</option>
                    <option value="unjustified">{FAILED_BLAST_STATUS_LABELS.unjustified}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Tableau */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {loading ? (
                <div className="p-16 text-center text-xs font-black uppercase text-slate-500 animate-pulse tracking-widest">
                  Chargement des volées ratées…
                </div>
              ) : sorted.length === 0 ? (
                <div className="p-16 text-center text-xs font-bold uppercase text-slate-500 tracking-wider">
                  Aucune volée ratée pour les filtres choisis.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FFF8E1] text-[#7C6A3E] text-[9.5px] font-black uppercase tracking-wider border-b border-[#E2C675]">
                        <SortHead field="date">Date</SortHead>
                        <SortHead field="sector">Secteur</SortHead>
                        <SortHead field="post">Poste</SortHead>
                        <SortHead field="chantier">Chantier</SortHead>
                        <SortHead field="plannedMeterage" right>Planifié</SortHead>
                        <SortHead field="realMeterage" right>Réalisé</SortHead>
                        <SortHead field="lostMeterage" right>Perte</SortHead>
                        <SortHead field="cause">Cause</SortHead>
                        <SortHead field="status">Statut</SortHead>
                        <th className="px-3 py-3.5 text-center whitespace-nowrap">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                      {sorted.map((e) => {
                        const rowClass =
                          e.status === 'unjustified'
                            ? 'bg-red-50/50 hover:bg-red-100/60 text-red-950 border-l-4 border-l-red-600'
                            : e.status === 'pending'
                              ? 'bg-amber-50/50 hover:bg-amber-100/60 text-amber-950 border-l-4 border-l-amber-500'
                              : 'bg-emerald-50/50 hover:bg-emerald-100/60 text-emerald-950 border-l-4 border-l-emerald-500';
                        return (
                          <tr key={e.id} className={`${rowClass} transition-all duration-150 align-top`}>
                            <td className="px-3 py-3 font-mono whitespace-nowrap">{fmtDateFr(e.date)}</td>
                            <td className="px-3 py-3 whitespace-nowrap">{e.sector}</td>
                            <td className="px-3 py-3 whitespace-nowrap">{e.post}</td>
                            <td className="px-3 py-3 font-bold text-slate-900 min-w-[11rem]">{e.chantierName}</td>
                            <td className="px-3 py-3 text-right font-mono whitespace-nowrap">{e.plannedMeterage > 0 ? metersText(e.plannedMeterage) : '—'}</td>
                            <td className="px-3 py-3 text-right font-mono whitespace-nowrap">{metersText(e.realMeterage)}</td>
                            <td className="px-3 py-3 text-right font-mono font-black text-red-800 whitespace-nowrap">
                              {e.lostMeterage > 0 ? `-${toFixedFr(e.lostMeterage, 1)} m` : '0,0 m'}
                            </td>
                            <td className="px-3 py-3 min-w-[9rem]">
                              <span className={e.cause ? 'font-bold text-slate-900' : 'font-semibold text-slate-500 italic'}>
                                {e.cause || (e.status === 'unjustified' ? 'Aucune cause identifiée' : NO_CAUSE_LABEL)}
                              </span>
                              {e.remarks && <p className="text-[10px] text-slate-500 font-medium mt-1 leading-snug">{e.remarks}</p>}
                              {e.source === 'declaration' && (
                                <span className="block w-fit mt-1 px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[9px] font-black uppercase tracking-wider">
                                  Ancienne déclaration
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <span className={`px-2 py-1 rounded-lg text-[10px] font-black border block w-fit ${statusClass(e.status)}`}>
                                {FAILED_BLAST_STATUS_LABELS[e.status]}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-center whitespace-nowrap">
                              {e.source === 'production' ? (
                                <button
                                  type="button"
                                  onClick={() => goToExplanations(e.date, e.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-sky-800 hover:bg-sky-100 rounded-lg cursor-pointer"
                                  title="Ouvrir la page Explications à cette date"
                                >
                                  {e.status === 'pending' ? 'Expliquer' : 'Voir'} <ArrowRight className="w-3 h-3" />
                                </button>
                              ) : canDeleteLegacy ? (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(e)}
                                  className="p-1.5 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-all cursor-pointer"
                                  title={canDeleteDirect(e) ? 'Supprimer cette ancienne déclaration' : `Demander la suppression (plus de ${getFreeWindowHours()} h)`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <span className="text-[10px] text-slate-500 font-normal italic">Consultation</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            {registry.duplicatesHidden > 0 && (
              <p className="text-[10px] font-semibold text-slate-500">
                {registry.duplicatesHidden} ancienne{registry.duplicatesHidden > 1 ? 's' : ''} déclaration{registry.duplicatesHidden > 1 ? 's' : ''} identique{registry.duplicatesHidden > 1 ? 's' : ''} à
                une volée de Production {registry.duplicatesHidden > 1 ? 'ne sont' : "n'est"} pas recomptée{registry.duplicatesHidden > 1 ? 's' : ''}.
              </p>
            )}
          </div>
        )}

        {/* ---- RAPPORTS ---- */}
        {activeSubTab === 'rapports' && (
          <div className="space-y-8 animate-fade-in">
            <div className="flex flex-wrap items-end gap-3">
              {(['mensuel', 'semestriel', 'annuel'] as ReportKind[]).map(k => (
                <button
                  key={k}
                  onClick={() => setReportKind(k)}
                  className={`px-4 py-2.5 text-xs font-black uppercase tracking-wider rounded-xl transition-all border ${
                    reportKind === k ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white border-[#b8860b]/30' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  Rapport {k}
                </button>
              ))}

              <div className="flex flex-wrap items-end gap-3 sm:ml-auto">
                <button
                  type="button"
                  onClick={() => { if (!printElement(reportRef.current, `${reportTitle.title} — ${getReportSiteName()}`)) triggerToast("Impossible de lancer l'impression.", 'error'); }}
                  className="px-4 py-2.5 text-xs font-black uppercase tracking-wider rounded-xl border border-[#E2C675] bg-white hover:bg-[#FCF3E3] text-[#5B4A2A] inline-flex items-center gap-1.5 cursor-pointer"
                  title="Imprimer ce rapport ou l'enregistrer en PDF"
                >
                  <Printer className="w-4 h-4" /> Imprimer / PDF
                </button>
                {reportKind === 'mensuel' && (
                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase text-slate-500 block">Mois (période de clôture)</label>
                    <select value={reportMonth || todayKey} onChange={(e) => setReportMonth(e.target.value)} className={selectCls}>
                      {monthOptions.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
                    </select>
                  </div>
                )}
                {reportKind === 'semestriel' && (
                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase text-slate-500 block">Semestre</label>
                    <select value={reportSemester} onChange={(e) => setReportSemester(Number(e.target.value) as 1 | 2)} className={selectCls}>
                      <option value={1}>1er semestre (janvier à juin)</option>
                      <option value={2}>2e semestre (juillet à décembre)</option>
                    </select>
                  </div>
                )}
                {reportKind !== 'mensuel' && (
                  <div className="space-y-1">
                    <label className="text-[9px] font-black uppercase text-slate-500 block">Année</label>
                    <select value={reportYear || todayKey.substring(0, 4)} onChange={(e) => setReportYear(e.target.value)} className={selectCls}>
                      {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div ref={reportRef} className="bg-white border border-slate-200 rounded-3xl p-8 shadow-sm space-y-8 relative">

              <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-200 pb-6 gap-4">
                <div>
                  <h2 className="text-lg font-black uppercase tracking-widest text-[#8C6A1F]">{getReportSiteName()}</h2>
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Forage et minage — travaux fond SMI Imiter</p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Rapport {reportKind}</span>
                  <span className="text-xs font-mono font-black text-slate-900 uppercase">{reportTitle.code}</span>
                </div>
              </div>

              <div className="text-center py-4 bg-slate-50 rounded-2xl border border-slate-200/50">
                <h3 className="text-sm font-black uppercase tracking-widest text-slate-900">{reportTitle.title}</h3>
                <p className="text-[10px] text-slate-500 font-bold mt-1">
                  {reportTitle.sub} — édité le {format(new Date(serverNow()), 'd MMMM yyyy', { locale: fr })}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="p-5 rounded-2xl bg-red-50/50 border border-red-200 text-red-950">
                  <span className="text-[9px] font-black uppercase tracking-wider block text-red-800">Volées ratées</span>
                  <div className="text-3xl font-black font-mono mt-2">{report.total}</div>
                  <p className="text-[10px] text-red-700 font-bold mt-1">
                    {report.legacy > 0 ? `dont ${report.legacy} ancienne${report.legacy > 1 ? 's' : ''} déclaration${report.legacy > 1 ? 's' : ''}` : 'issues de Production'}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950">
                  <span className="text-[9px] font-black uppercase tracking-wider block text-sky-700">Métrage perdu</span>
                  <div className="text-3xl font-black font-mono mt-2">{metersText(report.lost)}</div>
                  <p className="text-[10px] text-sky-700 font-bold mt-1">Planifié non réalisé</p>
                </div>
                <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900">
                  <span className="text-[9px] font-black uppercase tracking-wider block text-slate-500">Chantier le plus touché</span>
                  <div className="text-lg font-black mt-2 truncate" title={report.byChantier[0]?.label}>
                    {report.byChantier[0] ? report.byChantier[0].label : '—'}
                  </div>
                  <p className="text-[10px] text-slate-500 font-bold mt-1">
                    {report.byChantier[0] ? `${report.byChantier[0].count} volée${report.byChantier[0].count > 1 ? 's' : ''}, ${metersText(report.byChantier[0].lostMeters)} perdus` : 'Aucune volée ratée'}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-emerald-50/50 border border-emerald-200 text-emerald-950">
                  <span className="text-[9px] font-black uppercase tracking-wider block text-emerald-800">Volées justifiées</span>
                  <div className="text-3xl font-black font-mono mt-2 text-emerald-800">
                    {report.explained} <span className="text-base font-bold text-emerald-700">sur {report.total}</span>
                  </div>
                  <p className="text-[10px] text-emerald-700 font-bold mt-1">
                    {report.unjustified} non justifiée{report.unjustified > 1 ? 's' : ''}, {report.pending} à justifier
                  </p>
                </div>
              </div>

              {/* Où agir : Pareto des causes */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase text-slate-950 tracking-wider">Où agir : les causes, de la plus fréquente à la moins fréquente</span>
                  <span className="text-[10px] font-bold text-slate-500">Barres : volées ratées • ligne : pourcentage cumulé • cliquez une barre pour voir ces volées</span>
                </div>
                {paretoData.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500">Aucune volée ratée sur cette période.</p>
                ) : (
                  <div className="h-64 bg-[#FDFBF6] rounded-2xl p-4 border border-[#ECE4D3]">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={paretoData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EFE8DC" />
                        <XAxis dataKey="label" tick={{ fontSize: 9, fontWeight: 700, fill: '#5B4A2A' }} interval={0} />
                        <YAxis yAxisId="left" tick={{ fontSize: 9, fill: '#9C8552' }} allowDecimals={false} width={34} />
                        <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 9, fill: '#B3A480' }} tickFormatter={(v) => `${v}%`} width={40} />
                        <Tooltip
                          contentStyle={{ fontSize: '11px', borderRadius: '10px', border: '1px solid #E2C675' }}
                          formatter={(v: any, name: any, p: any) => name === 'cumPct' ? [`${v} %`, 'Cumul'] : [`${v} volée${Number(v) > 1 ? 's' : ''} • ${toFixedFr(p?.payload?.lostMeters || 0, 1)} m perdus`, 'Volées ratées']}
                        />
                        <ReferenceLine yAxisId="right" y={80} stroke="#B3A480" strokeDasharray="4 3" label={{ value: '80 %', position: 'insideTopRight', fontSize: 9, fill: '#9C8552' }} />
                        <Bar yAxisId="left" dataKey="count" fill="#C9962E" radius={[6, 6, 0, 0]} maxBarSize={72} cursor="pointer"
                          onClick={(d: any) => d?.label && openRegistre({ start: reportRange.start, end: reportRange.end, cause: d.label })}>
                          {paretoData.map(d => (
                            // Volées encore sans cause : en gris, pour les distinguer des vraies causes
                            <Cell key={d.label} fill={d.label === NO_CAUSE_LABEL ? '#CFC6B4' : '#C9962E'} />
                          ))}
                        </Bar>
                        <Line yAxisId="right" type="monotone" dataKey="cumPct" stroke="#C1633F" strokeWidth={2} dot={{ r: 3 }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Calendrier des volées ratées */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase text-slate-950 tracking-wider">
                    Calendrier : {scope.kind === 'month' ? 'jours × postes' : 'mois × postes'}
                  </span>
                  <span className="text-[10px] font-bold text-slate-500">Plus la case est foncée, plus il y a de volées ratées • cliquez une case pour les voir</span>
                </div>
                <div className="overflow-x-auto rounded-2xl border border-[#ECE4D3] bg-white p-3">
                  <table className="border-separate" style={{ borderSpacing: 3 }}>
                    <thead>
                      <tr>
                        <th className="w-16" />
                        {heatmap.cols.map(c => (
                          <th key={c.key} className="text-[9px] font-black text-[#7A6A48] text-center min-w-[22px]">{c.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {heatmap.rows.map(r => (
                        <tr key={r.post}>
                          <td className="text-[10px] font-black text-[#5B4A2A] pr-2 whitespace-nowrap">{r.post}</td>
                          {r.cells.map(c => (
                            <td key={c.key} className="p-0">
                              <button
                                type="button"
                                disabled={c.n === 0}
                                onClick={() => openRegistre({ start: c.start, end: c.end, post: r.post })}
                                title={`${r.post} • ${scope.kind === 'month' ? fmtDateFr(c.start) : c.label} : ${c.n} volée${c.n > 1 ? 's' : ''} ratée${c.n > 1 ? 's' : ''}`}
                                className={`${scope.kind === 'month' ? 'w-[22px] h-[22px] text-[9px]' : 'w-14 h-7 text-[11px]'} rounded-md font-black ${c.n > 0 ? 'cursor-pointer text-white' : 'cursor-default text-transparent'}`}
                                style={{ background: heatColor(c.n, heatmap.max), color: c.n > 0 && c.n / heatmap.max < 0.5 ? '#7A3A22' : undefined }}
                              >
                                {c.n > 0 ? c.n : ''}
                              </button>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {scope.kind !== 'month' && (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-red-800" />
                    <span className="text-[11px] font-black uppercase text-slate-950 tracking-wider">
                      Évolution mois par mois : métrage perdu et nombre de volées ratées
                    </span>
                  </div>
                  <div className="h-64 bg-slate-50 rounded-2xl p-4 border border-slate-200">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={curveData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="month" tick={{ fontSize: 9, fontWeight: 'bold' }} />
                        <YAxis yAxisId="left" tick={{ fontSize: 9, fontWeight: 'bold' }} tickFormatter={axisTickFr} allowDecimals />
                        <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9, fontWeight: 'bold' }} allowDecimals={false} />
                        <Tooltip formatter={chartTooltipFormatter} contentStyle={{ fontSize: '10px', borderRadius: '8px' }} />
                        <Legend wrapperStyle={{ fontSize: '10px', fontWeight: 'bold' }} />
                        <Line yAxisId="left" name="Métrage perdu (m)" type="monotone" dataKey="lostMeters" stroke="#0284c7" strokeWidth={3} activeDot={{ r: 8 }} />
                        <Line yAxisId="right" name="Nombre de volées ratées" type="monotone" dataKey="ratees" stroke="#991b1b" strokeWidth={3} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <BreakdownTable title="Par cause" rows={report.byCause} />
                <BreakdownTable title="Par secteur" rows={report.bySector} />
                <BreakdownTable title="Par poste" rows={report.byPost} />
                <BreakdownTable title="Par chantier" rows={report.byChantier} />
              </div>

              <p className="text-[10px] text-slate-500 font-semibold italic text-center">
                Chiffres calculés sur les volées cochées « V.R » dans les registres de Production scellés{report.legacy > 0 ? ' et sur les anciennes déclarations' : ''}. Les mois suivent les dates de clôture.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Demande de suppression (passé le délai libre réglé dans l'Administration) */}
      {requestTarget && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-fade-in">
            <div className="bg-[#FFF8E1] border-b border-[#E2C675] text-[#7C6A3E] px-6 py-4 flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-[#B7791F] shrink-0" />
              <h3 className="text-sm font-black uppercase tracking-wider">Demande de suppression</h3>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                Cette ancienne déclaration a plus de {getFreeWindowHours()} heures (délai libre réglé dans l'Administration) : sa suppression doit être validée par la Direction. La demande et sa décision sont tracées dans le journal.
              </p>
              <p className="text-xs font-black text-slate-800">{entryLabel(requestTarget)}</p>
              <textarea
                value={requestReason}
                onChange={(ev) => setRequestReason(ev.target.value)}
                rows={3}
                placeholder="Motif de la suppression (obligatoire)"
                className="w-full text-xs border-2 border-slate-200 rounded-xl p-3 outline-none focus:border-red-700"
              />
            </div>
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => { setRequestTarget(null); setRequestReason(''); }}
                className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isRequesting || !requestReason.trim()}
                onClick={submitDeleteRequest}
                className="px-5 py-2 bg-red-800 hover:bg-red-900 disabled:opacity-50 text-white rounded-xl text-[10px] font-black uppercase tracking-wider shadow-md cursor-pointer"
              >
                {isRequesting ? 'Envoi…' : 'Envoyer la demande'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation de suppression directe */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden animate-fade-in">
            <div className="bg-[#FBF1EC] border-b border-[#F0D9CC] text-[#A0634A] px-6 py-4 flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-[#C1633F] shrink-0" />
              <h3 className="text-sm font-black uppercase tracking-wider">Supprimer cette déclaration ?</h3>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs font-black text-slate-800">{entryLabel(deleteTarget)}</p>
              <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                Cette suppression est définitive et tracée dans le journal. Elle modifie aussitôt les statistiques de la page Chantiers.
              </p>
            </div>
            <div className="bg-slate-50 px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-50 transition-all cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-5 py-2 bg-red-800 hover:bg-red-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-md cursor-pointer"
              >
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FailedBlasts;
