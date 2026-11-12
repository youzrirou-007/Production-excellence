import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar,
  AlertTriangle,
  CheckCircle,
  X,
  Edit2,
  Save,
  AlertCircle,
  TrendingDown,
  Info,
  Ban,
  User,
  CheckCircle2,
  PauseCircle
} from 'lucide-react';
import { collection, onSnapshot, doc, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';
import { fmtNum } from '../lib/formatNumber';
import { isSealedRegister } from '../lib/registerStatus';
import { serverIso, serverNow } from '../lib/serverClock';
import { formatDateTimeFr } from '../lib/approvals';
import { getMonthPeriod, isDateInMonthPeriod, monthKeyForDate, type ClosuresMap } from '../lib/closurePeriods';
import {
  CAUSE_AUTRE,
  CAUSE_NON_JUSTIFIE,
  GAP_KIND_LABELS,
  LOW_YIELD_EXPLANATION_MAX,
  MINAGE_ACTIVITY,
  MINAGE_ACTIVITY_LABEL,
  detectMinageGapsForDoc,
  getCausesForKind,
  type DetectedMinageGap,
  type MinageGapKind,
} from '../lib/nonRealisation';

// Types inside the page
interface Chantier {
  id: string;
  name?: string;
  sector?: string;
}

type ExplanationStatus = 'pending' | 'explained' | 'unjustified';

interface SavedExplanation {
  id: string;
  date: string;
  poste: string;
  chantierId: string;
  chantierName: string;
  activity: string;
  activityLabel: string;
  gapType?: MinageGapKind;
  barType?: string;
  plannedValue?: number;
  realValue?: number;
  yieldPerRound?: number | null;
  cause: string;
  causeLabel: string;
  /** Remarques libres (toujours possibles). */
  remarks?: string | null;
  /** Ancien champ : texte de la cause « Autre ». Lu pour les anciennes explications. */
  otherDetails?: string | null;
  reportedBy: string;
  reportedByUid: string;
  reportedAt: string;
  status: ExplanationStatus;
}

interface ViewGap extends DetectedMinageGap {
  status: ExplanationStatus;
  cause: string;
  causeLabel: string;
  remarks: string;
  reportedBy: string;
  reportedAt: string;
}

interface Draft {
  cause: string;
  remarks: string;
}

const frDate = (d: string): string => {
  const [y, m, day] = (d || '').split('-');
  return y && m && day ? `${day}/${m}/${y}` : d;
};

const lowYieldLabel = (bar: '1.8m' | '2.4m') =>
  `${bar === '1.8m' ? '1,8' : '2,4'} m : ≤ ${fmtNum(LOW_YIELD_EXPLANATION_MAX[bar], 2)} m`;

export const ExplicationNonRealise: React.FC = () => {
  const { user } = useAuth();

  // Date demandée par un lien « Voir les explications » (Production, Rapport journalier)
  const [gotoDate] = useState<string | null>(() => {
    const savedDate = window.sessionStorage.getItem('goto-explications-date');
    if (savedDate) window.sessionStorage.removeItem('goto-explications-date');
    return savedDate || null;
  });

  // Filters State — le mois suit la période de CLÔTURE (Règle B), comme le reste de la plateforme.
  const [filterMonth, setFilterMonth] = useState(() =>
    gotoDate ? gotoDate.substring(0, 7) : format(new Date(serverNow()), 'yyyy-MM')
  );
  const [closures, setClosures] = useState<ClosuresMap>({});
  const [closuresLoaded, setClosuresLoaded] = useState(false);
  const monthAligned = useRef(false);
  const [filterPost, setFilterPost] = useState<'all' | 'poste1' | 'poste2' | 'poste3'>('all');
  const [filterType, setFilterType] = useState<'all' | MinageGapKind>('all');

  // Firestore & Data State
  const [chantiers, setChantiers] = useState<Chantier[]>([]);
  const [productionDocs, setProductionDocs] = useState<any[]>([]);
  const [explanations, setExplanations] = useState<Record<string, SavedExplanation>>({});
  const [loading, setLoading] = useState(true);

  // Saisie : un brouillon par ligne (cause + remarques). Une ligne « à justifier » est ouverte d'office ;
  // une ligne déjà traitée s'ouvre avec « Modifier ».
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [editingIds, setEditingIds] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Toast State
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    const timer = setTimeout(() => {
      setToast(null);
    }, 4000);
    return () => clearTimeout(timer);
  };

  // Dates de clôture des mois (Règle B)
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => {
      setClosures(snap.exists() ? (snap.data() as ClosuresMap) : {});
      setClosuresLoaded(true);
    }, () => {
      setClosures({});
      setClosuresLoaded(true);
    });
    return () => unsub();
  }, []);

  // Une fois les clôtures connues : se placer sur le mois (de clôture) qui contient la date demandée,
  // ou aujourd'hui — sauf si l'utilisateur a déjà choisi un mois lui-même.
  useEffect(() => {
    if (!closuresLoaded || monthAligned.current) return;
    monthAligned.current = true;
    const ref = gotoDate || format(new Date(serverNow()), 'yyyy-MM-dd');
    setFilterMonth(monthKeyForDate(ref, closures));
  }, [closuresLoaded, closures, gotoDate]);

  // Real-time Firestore subscriptions
  useEffect(() => {
    if (!user) return;
    setLoading(true);

    // 1. Chantiers
    const unsubChantiers = onSnapshot(collection(db, 'chantiers'), (snap) => {
      setChantiers(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Chantier)));
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'chantiers');
    });

    // 2. Production (documents scellés)
    const unsubProduction = onSnapshot(collection(db, 'production'), (snap) => {
      const docs = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
      setProductionDocs(docs.filter(isSealedRegister));
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'production');
    });

    // 3. Saved Explanations
    const unsubExplanations = onSnapshot(collection(db, 'non_realisation_explanations'), (snap) => {
      const expMap: Record<string, SavedExplanation> = {};
      snap.docs.forEach(doc => {
        expMap[doc.id] = { id: doc.id, ...doc.data() } as SavedExplanation;
      });
      setExplanations(expMap);
      setLoading(false);
    }, (err) => {
      setLoading(false);
      handleFirestoreError(err, OperationType.GET, 'non_realisation_explanations');
    });

    return () => {
      unsubChantiers();
      unsubProduction();
      unsubExplanations();
    };
  }, [user]);

  // Détection : volées ratées (V.R) + volées à rendement faible, selon lib/nonRealisation.ts
  const detectedGaps = React.useMemo(() => {
    const list: ViewGap[] = [];

    productionDocs.forEach((docData) => {
      const date: string = docData.date || docData.id;
      if (!date || !isDateInMonthPeriod(date, filterMonth, closures)) return;

      const found = detectMinageGapsForDoc(docData, {
        poste: filterPost,
        chantierName: (chantierId, plan, reel) => {
          const chantierObj = chantiers.find(c => c.id === chantierId);
          return chantierObj?.name || plan.sector || reel.sector || 'Chantier inconnu';
        },
      });

      found.forEach((g) => {
        const saved = explanations[g.id];
        const handled = saved && (saved.status === 'explained' || saved.status === 'unjustified');
        list.push({
          ...g,
          status: handled ? saved.status : 'pending',
          cause: saved ? (saved.cause || '') : '',
          causeLabel: saved ? (saved.causeLabel || '') : '',
          remarks: saved ? (saved.remarks ?? saved.otherDetails ?? '') : '',
          reportedBy: saved ? (saved.reportedBy || '') : '',
          reportedAt: saved ? (saved.reportedAt || '') : '',
        });
      });
    });

    // Sort by date desc, then poste asc
    return list.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      if (a.poste !== b.poste) return a.poste.localeCompare(b.poste);
      return a.rowIndex - b.rowIndex;
    });
  }, [productionDocs, filterMonth, closures, filterPost, chantiers, explanations]);

  // Filtered Gaps for rendering
  const filteredGaps = React.useMemo(() => {
    return detectedGaps.filter((gap) => filterType === 'all' || gap.kind === filterType);
  }, [detectedGaps, filterType]);

  // Statistics calculation
  const stats = React.useMemo(() => {
    let pending = 0;
    let explained = 0;
    let unjustified = 0;
    let ratees = 0;
    let faibles = 0;

    detectedGaps.forEach((g) => {
      if (g.status === 'explained') explained++;
      else if (g.status === 'unjustified') unjustified++;
      else pending++;
      if (g.kind === 'volee_ratee') ratees++;
      else faibles++;
    });

    return { pending, explained, unjustified, ratees, faibles };
  }, [detectedGaps]);

  // --- Brouillons -------------------------------------------------------------
  const baseDraft = (gap: ViewGap): Draft => ({
    cause: getCausesForKind(gap.kind).some(o => o.id === gap.cause) ? gap.cause : '',
    remarks: gap.remarks || '',
  });

  const getDraft = (gap: ViewGap): Draft => drafts[gap.id] ?? baseDraft(gap);

  const patchDraft = (gap: ViewGap, patch: Partial<Draft>) => {
    setDrafts(prev => ({ ...prev, [gap.id]: { ...(prev[gap.id] ?? baseDraft(gap)), ...patch } }));
  };

  const clearDraft = (id: string) => {
    setDrafts(prev => {
      const { [id]: _removed, ...rest } = prev;
      return rest;
    });
    setEditingIds(prev => {
      const { [id]: _removed, ...rest } = prev;
      return rest;
    });
  };

  const handleStartEdit = (gap: ViewGap) => {
    setDrafts(prev => ({ ...prev, [gap.id]: baseDraft(gap) }));
    setEditingIds(prev => ({ ...prev, [gap.id]: true }));
  };

  const handleCancelEdit = (gap: ViewGap) => {
    clearDraft(gap.id);
  };

  // Save Explanation
  const handleSave = async (gap: ViewGap, forceStatus?: 'unjustified') => {
    if (!user) {
      showToast("Veuillez vous authentifier pour enregistrer l'explication", "error");
      return;
    }

    const draft = getDraft(gap);
    const remarks = draft.remarks.trim();
    const finalStatus: ExplanationStatus = forceStatus || 'explained';

    if (finalStatus === 'explained') {
      if (!draft.cause) {
        showToast("Choisissez une cause, ou cliquez sur « Non justifié ».", "error");
        return;
      }
      if (draft.cause === CAUSE_AUTRE && !remarks) {
        showToast("Cause « Autre » : précisez-la dans les remarques.", "error");
        return;
      }
    }

    const matchedOption = getCausesForKind(gap.kind).find(o => o.id === draft.cause);
    const finalCause = forceStatus === 'unjustified' ? CAUSE_NON_JUSTIFIE : draft.cause;
    const causeLabel = forceStatus === 'unjustified'
      ? 'Pas de cause identifiée'
      : (matchedOption ? matchedOption.label : 'Autre');

    const payload = {
      date: gap.date,
      poste: gap.poste,
      chantierId: gap.chantierId,
      chantierName: gap.chantierName,
      activity: MINAGE_ACTIVITY,
      activityLabel: MINAGE_ACTIVITY_LABEL,
      gapType: gap.kind,
      barType: gap.barType,
      plannedValue: gap.plannedMeters,
      realValue: gap.realMeters,
      yieldPerRound: gap.yieldPerRound,
      cause: finalCause,
      causeLabel,
      remarks: remarks || null,
      // Compatibilité : l'ancien champ ne contient que le texte de la cause « Autre ».
      otherDetails: finalStatus === 'explained' && finalCause === CAUSE_AUTRE ? remarks : null,
      reportedBy: user.email || 'user@email.com',
      reportedByUid: user.uid,
      // Heure du SERVEUR (pas l'horloge du PC) : la date d'une explication ne peut pas être truquée.
      reportedAt: serverIso(),
      status: finalStatus
    };

    setSavingId(gap.id);
    try {
      await setDoc(doc(db, 'non_realisation_explanations', gap.id), payload);
      clearDraft(gap.id);
      showToast(
        finalStatus === 'unjustified'
          ? "Écart marqué comme non justifié !"
          : "Explication enregistrée avec succès !",
        "success"
      );
    } catch (err: any) {
      console.error("Error writing explanation to Firestore:", err);
      showToast(`Erreur d'enregistrement : ${err?.message || err}`, "error");
    } finally {
      setSavingId(null);
    }
  };

  const monthLabel = (() => {
    try {
      return format(parseISO(`${filterMonth}-02`), 'MMMM yyyy', { locale: fr });
    } catch {
      return filterMonth;
    }
  })();
  const period = getMonthPeriod(filterMonth, closures);
  const periodKind = period.startIsClosure || period.endIsClosure
    ? 'période de clôture'
    : 'mois calendaire — clôture non saisie';

  return (
    <div className="space-y-6 relative max-w-7xl mx-auto px-1">
      {/* Custom Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-6 right-6 z-[999] flex items-center gap-3 px-5 py-3.5 shadow-xl rounded-xl border font-bold text-xs uppercase tracking-wider ${
              toast.type === 'success'
                ? 'bg-slate-900 text-white border-emerald-500'
                : 'bg-white text-rose-700 border-rose-200'
            }`}
          >
            {toast.type === 'success' ? (
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Corporate Title Banner with Banner excellence image */}
      <div
        id="explication-header-banner"
        className="p-6 md:p-8 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-6"
      >
        {/* Banner Image Background (100% original, untouched) */}
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
          style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
        />

        <div className="relative z-10 w-full flex flex-col lg:flex-row items-stretch justify-center gap-6">
          <div className="flex-1 flex flex-col justify-center text-center items-center">
            <div className="subtle-glow-line w-full opacity-80 mb-1" />
            <span className="text-[10px] font-black tracking-[0.3em] text-slate-700 uppercase mb-1">
              SOCIÉTÉ MÉTALLURGIQUE D'IMITER
            </span>
            <h1 className="gold-title text-2xl sm:text-3xl font-extrabold uppercase tracking-tight leading-none">
              EXPLICATIONS DE NON-RÉALISATION
            </h1>
            <div className="subtle-glow-line w-full opacity-80 my-1.5" />
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Justification des volées ratées et des volées à faible rendement
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 self-center">
            {/* Month Filter */}
            <div className="flex flex-col bg-slate-900/80 backdrop-blur-md p-3 rounded-2xl border border-amber-400/40 shadow-md">
              <label className="text-[8.5px] font-black uppercase tracking-[0.1em] text-[#ffd700] mb-1 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-[#ffd700]" /> Période d'analyse
              </label>
              <input
                type="month"
                value={filterMonth}
                onChange={(e) => {
                  if (!e.target.value) return;
                  monthAligned.current = true;
                  setFilterMonth(e.target.value);
                }}
                className="bg-slate-950 border border-amber-500/30 p-2 rounded-lg text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
              />
              <span className="mt-1.5 text-[9px] font-bold text-amber-100/90 leading-tight">
                du {frDate(period.start)} au {frDate(period.end)}
                <br />
                <span className="uppercase tracking-wide text-amber-300/90">({periodKind})</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Summary Panel */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Pending Badge Card */}
        <div className="p-5 border border-amber-500/30 rounded-2xl flex items-center justify-between shadow-lg relative overflow-hidden group">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10 space-y-1">
            <span className="text-[9px] font-black uppercase tracking-[0.15em] text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Écarts à justifier</span>
            <p className="text-2xl font-black text-white flex items-center gap-1.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              {stats.pending}
              {stats.pending > 0 && (
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
                </span>
              )}
            </p>
          </div>
          <div className={`relative z-10 p-3 rounded-xl border backdrop-blur-md shadow-md ${stats.pending > 0 ? 'bg-slate-900/80 border-rose-400/40 text-rose-400 animate-pulse' : 'bg-slate-900/80 border-amber-400/40 text-amber-200'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        {/* Explained Card */}
        <div className="p-5 border border-amber-500/30 rounded-2xl flex items-center justify-between shadow-lg relative overflow-hidden group">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10 space-y-1">
            <span className="text-[9px] font-black uppercase tracking-[0.15em] text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Écarts expliqués</span>
            <p className="text-2xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{stats.explained}</p>
          </div>
          <div className="relative z-10 p-3 bg-slate-900/80 backdrop-blur-md border border-emerald-400/40 text-emerald-400 rounded-xl shadow-md">
            <CheckCircle className="w-5 h-5" />
          </div>
        </div>

        {/* Unjustified Card */}
        <div className="p-5 border border-amber-500/30 rounded-2xl flex items-center justify-between shadow-lg relative overflow-hidden group">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10 space-y-1">
            <span className="text-[9px] font-black uppercase tracking-[0.15em] text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Non identifiés</span>
            <p className="text-2xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{stats.unjustified}</p>
          </div>
          <div className="relative z-10 p-3 bg-slate-900/80 backdrop-blur-md border border-slate-400/40 text-slate-300 rounded-xl shadow-md">
            <Ban className="w-5 h-5" />
          </div>
        </div>

        {/* Volées Ratées Card */}
        <div className="p-5 border border-amber-500/30 rounded-2xl flex items-center justify-between shadow-lg relative overflow-hidden group">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10 space-y-1">
            <span className="text-[9px] font-black uppercase tracking-[0.15em] text-rose-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-rose-400 inline-block" /> Volées Ratées</span>
            <p className="text-2xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{stats.ratees}</p>
          </div>
          <div className="relative z-10 p-3 bg-slate-900/80 backdrop-blur-md border border-rose-400/40 text-rose-400 rounded-xl shadow-md">
            <AlertTriangle className="w-5 h-5 animate-pulse" />
          </div>
        </div>

        {/* Rendement faible Card */}
        <div className="p-5 border border-amber-500/30 rounded-2xl flex items-center justify-between shadow-lg relative overflow-hidden group">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-transform duration-500 group-hover:scale-105"
            style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #0b1220 100%)' }}
          />
          <div className="relative z-10 space-y-1">
            <span className="text-[9px] font-black uppercase tracking-[0.15em] text-amber-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">Rendement faible</span>
            <p className="text-2xl font-black text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">{stats.faibles}</p>
          </div>
          <div className="relative z-10 p-3 bg-slate-900/80 backdrop-blur-md border border-amber-400/40 text-amber-300 rounded-xl shadow-md">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Main Filter & Table Area */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-xs">
        {/* Règle appliquée */}
        <div className="px-4 py-3 bg-amber-50/60 border-b border-amber-100 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-600">
          <span className="text-[#b8860b]">Une explication est demandée pour :</span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800">
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Volée ratée (V.R dans Production)
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
            Rendement faible — barre <span className="normal-case">{lowYieldLabel('1.8m')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
            Barre <span className="normal-case">{lowYieldLabel('2.4m')}</span>
          </span>
        </div>

        {/* Sub-Filters */}
        <div className="p-4 bg-slate-50/50 border-b border-slate-200 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            {/* Poste Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Poste :</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                {(['all', 'poste1', 'poste2', 'poste3'] as const).map((postOpt) => (
                  <button
                    key={postOpt}
                    onClick={() => {
                      setFilterPost(postOpt);
                    }}
                    className={`px-3 py-1 text-[10px] font-black uppercase tracking-tight rounded-md transition-all ${
                      filterPost === postOpt
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {postOpt === 'all' ? 'Tous' : postOpt === 'poste1' ? 'P1 (Matin)' : postOpt === 'poste2' ? 'P2 (Après-midi)' : 'P3 (Nuit)'}
                  </button>
                ))}
              </div>
            </div>

            {/* Type Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Type :</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                {(['all', 'rendement_faible', 'volee_ratee'] as const).map((typeOpt) => (
                  <button
                    key={typeOpt}
                    onClick={() => {
                      setFilterType(typeOpt);
                    }}
                    className={`px-3 py-1 text-[10px] font-black uppercase tracking-tight rounded-md transition-all ${
                      filterType === typeOpt
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {typeOpt === 'all' ? 'Tous' : GAP_KIND_LABELS[typeOpt]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="text-[10px] font-extrabold text-slate-500 flex items-center gap-1.5 uppercase tracking-wide shrink-0">
            <Info className="w-4 h-4 text-[#b8860b]" />
            {filteredGaps.length} écarts affichés sur {detectedGaps.length} détectés pour {monthLabel} ({frDate(period.start)} → {frDate(period.end)})
          </div>
        </div>

        {/* Real-time Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-16 flex flex-col items-center justify-center gap-3">
              <div className="w-8 h-8 border-2 border-[#b8860b] border-t-transparent rounded-full animate-spin" />
              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Chargement des données en temps réel...</p>
            </div>
          ) : detectedGaps.length === 0 ? (
            <div className="p-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
              <CheckCircle className="w-12 h-12 text-emerald-400" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-700 uppercase tracking-tight">Aucune volée à justifier</p>
                <p className="text-[10.5px] font-medium text-slate-400">Aucune volée ratée et aucun rendement faible dans les registres scellés de ce mois.</p>
              </div>
            </div>
          ) : filteredGaps.length === 0 ? (
            <div className="p-16 text-center text-slate-400 flex flex-col items-center justify-center gap-3">
              <CheckCircle className="w-12 h-12 text-emerald-400" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-700 uppercase tracking-tight">Aucun écart correspondant</p>
                <p className="text-[10.5px] font-medium text-slate-400">Aucun écart ne correspond aux critères de filtrage actuels.</p>
              </div>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[9.5px] font-black uppercase tracking-wider text-slate-500">
                  <th className="p-3 text-center w-24">Date</th>
                  <th className="p-3 text-center w-20">Poste</th>
                  <th className="p-3 w-40">Chantier</th>
                  <th className="p-3 text-center w-32">Type</th>
                  <th className="p-3 text-center w-20">Barre</th>
                  <th className="p-3 text-center w-28">Rendement</th>
                  <th className="p-3 w-72">Cause &amp; remarques</th>
                  <th className="p-3 text-center w-24">Statut</th>
                  <th className="p-3 text-center w-28">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredGaps.map((gap) => {
                  const isOpen = gap.status === 'pending' || !!editingIds[gap.id];
                  const isEditingSaved = !!editingIds[gap.id];
                  const draft = getDraft(gap);
                  const causeOptions = getCausesForKind(gap.kind);
                  const needsRemark = draft.cause === CAUSE_AUTRE && !draft.remarks.trim();
                  const canSave = !!draft.cause && !needsRemark && savingId !== gap.id;

                  return (
                    <tr
                      key={gap.id}
                      className={`hover:bg-slate-50/50 transition-colors align-top ${
                        isOpen ? 'bg-[#b8860b]/3' : ''
                      }`}
                    >
                      {/* Date */}
                      <td className="p-3 text-center font-mono font-bold text-slate-700">
                        {(() => {
                          const [y, m, d] = gap.date.split('-');
                          return `${d}/${m}/${y}`;
                        })()}
                      </td>

                      {/* Poste */}
                      <td className="p-3 text-center">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[10px] font-black bg-slate-100 text-slate-700 uppercase">
                           {gap.posteLabel.split(' ')[0]}
                        </span>
                      </td>

                      {/* Chantier */}
                      <td className="p-3 font-semibold text-slate-950 uppercase tracking-tight text-[11px]">
                        {gap.chantierName}
                      </td>

                      {/* Type */}
                      <td className="p-3 text-center">
                        {gap.kind === 'volee_ratee' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-600 text-white text-[9px] font-black uppercase tracking-wider rounded-lg">
                            <span className="w-2 h-2 rounded-full bg-white inline-block" /> Volée ratée
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase tracking-wider rounded-lg">
                            <TrendingDown className="w-3 h-3 shrink-0" /> Rendement faible
                          </span>
                        )}
                      </td>

                      {/* Barre */}
                      <td className="p-3 text-center font-mono font-bold text-slate-600">
                        {gap.barType === '2.4m' ? '2,4 m' : '1,8 m'}
                      </td>

                      {/* Rendement */}
                      <td className="p-3 text-center font-mono">
                        {gap.kind === 'volee_ratee' ? (
                          <span className="text-rose-600 font-black">0 m</span>
                        ) : (
                          <div className="leading-tight">
                            <span className="text-rose-700 font-black">{fmtNum(gap.yieldPerRound, 2)} m</span>
                            <div className="text-[9px] font-bold text-slate-400">seuil ≤ {fmtNum(gap.threshold, 2)} m</div>
                          </div>
                        )}
                      </td>

                      {/* Cause + remarques */}
                      <td className="p-3">
                        {isOpen ? (
                          <div className="space-y-2 max-w-sm">
                            <select
                              value={draft.cause}
                              onChange={(e) => patchDraft(gap, { cause: e.target.value })}
                              className="w-full bg-white border border-slate-300 rounded-md p-1.5 text-xs focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b] font-bold text-slate-800"
                            >
                              <option value="" disabled>-- Choisir une cause --</option>
                              {causeOptions.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            {/* Remarques : toujours ouvertes */}
                            <textarea
                              value={draft.remarks}
                              onChange={(e) => patchDraft(gap, { remarks: e.target.value })}
                              placeholder={
                                draft.cause === CAUSE_AUTRE
                                  ? 'Précisez la cause (obligatoire pour « Autre »)…'
                                  : 'Remarques (facultatif)…'
                              }
                              rows={2}
                              className={`w-full text-xs p-2 border rounded-md focus:ring-1 focus:ring-[#b8860b] focus:border-[#b8860b] font-medium resize-y ${
                                needsRemark ? 'border-red-500 focus:ring-red-500' : 'border-slate-300'
                              }`}
                            />
                            {needsRemark && (
                              <p className="text-[9px] text-red-600 font-bold uppercase tracking-tight">Remarque obligatoire si cause « Autre »</p>
                            )}
                          </div>
                        ) : gap.status === 'explained' ? (
                          <div className="space-y-0.5 max-w-xs">
                            <p className="font-extrabold text-slate-900 text-[11px] leading-tight">
                              {gap.causeLabel}
                            </p>
                            {gap.remarks && (
                              <p className="text-slate-500 text-[10px] italic font-medium break-words leading-tight bg-slate-50 p-1.5 rounded border border-slate-100">
                                {gap.remarks}
                              </p>
                            )}
                            {gap.reportedBy && (
                              <div className="flex items-center gap-1 text-[8px] font-black uppercase tracking-tight text-slate-400 mt-1">
                                <User className="w-2.5 h-2.5 text-[#b8860b]" />
                                {gap.reportedBy.split('@')[0]}
                                {gap.reportedAt && (
                                  <span className="normal-case font-bold text-slate-400">· {formatDateTimeFr(gap.reportedAt)}</span>
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5 max-w-xs">
                            <span className="text-slate-400 font-black uppercase text-[10px] tracking-wider italic">
                              Non justifié (absence de cause identifiée)
                            </span>
                            {gap.remarks && (
                              <p className="text-slate-500 text-[10px] italic font-medium break-words leading-tight bg-slate-50 p-1.5 rounded border border-slate-100">
                                {gap.remarks}
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Status Icon / Badge */}
                      <td className="p-3 text-center">
                        {gap.status === 'explained' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" /> Expliqué
                          </span>
                        ) : gap.status === 'unjustified' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-slate-100 text-slate-500 border border-slate-200">
                            <PauseCircle className="w-3 h-3" /> Non justifié
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-200">
                            En attente
                          </span>
                        )}
                      </td>

                      {/* Actions Button */}
                      <td className="p-3 text-center">
                        {isOpen ? (
                          <div className="flex flex-col gap-1.5 items-stretch w-28 mx-auto">
                            <button
                              onClick={() => handleSave(gap)}
                              disabled={!canSave}
                              className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all border ${
                                !canSave
                                  ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                  : 'bg-emerald-900 border-emerald-950 text-white hover:scale-[1.02] shadow-sm'
                              }`}
                            >
                              <Save className="w-3 h-3" /> Sauver
                            </button>
                            <button
                              onClick={() => handleSave(gap, 'unjustified')}
                              disabled={savingId === gap.id}
                              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-slate-100 border border-slate-200 text-slate-600 hover:bg-slate-200 transition-all"
                            >
                              <Ban className="w-3 h-3" /> Non Justifié
                            </button>
                            {isEditingSaved && (
                              <button
                                onClick={() => handleCancelEdit(gap)}
                                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 transition-all"
                              >
                                <X className="w-3 h-3" /> Annuler
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            onClick={() => handleStartEdit(gap)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 transition-all hover:scale-[1.02]"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Modifier
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
