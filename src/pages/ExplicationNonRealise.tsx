import React, { useState, useEffect, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  X,
  Edit2,
  Save,
  TrendingDown,
  Info,
  Ban,
  User,
  CheckCircle2,
  PauseCircle,
  History,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { onSnapshot, doc, setDoc, deleteField, increment } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import { PhotoBannerBg } from '../components/PhotoBanner';
import { fmtNum } from '../lib/formatNumber';
import { isSealedRegister } from '../lib/registerStatus';
import { serverIso, serverNow } from '../lib/serverClock';
import { formatDateTimeFr } from '../lib/approvals';
import { subscribeShared } from '../lib/sharedData';
import { getMonthPeriod, isDateInMonthPeriod, monthKeyForDate, nextMonthKey, previousMonthKey, type ClosuresMap } from '../lib/closurePeriods';
import {
  CAUSE_AUTRE,
  CAUSE_NON_JUSTIFIE,
  GAP_KIND_LABELS,
  lowYieldThreshold,
  MINAGE_ACTIVITY,
  MINAGE_ACTIVITY_LABEL,
  ANNEX_ACTIVITY,
  ANNEX_ACTIVITY_LABEL,
  detectAnnexGapsForDoc,
  detectMinageGapsForDoc,
  getCausesForKind,
  isResolvedStatus,
  type DetectedMinageGap,
  type GapKind,
} from '../lib/nonRealisation';
import { annexTypesOf, failureCausesOf } from '../lib/operationTypes';
import { barLabelOf } from '../lib/yieldClassification';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { notify } from '../components/ToastHost';
import { KpiCard } from '../components/KpiCard';
import { PresenceExplanations } from '../components/PresenceExplanations';
import { findChantierForRow } from '../lib/chantierProgress';
import { isDateInClosedMonth } from '../lib/registerSeal';
import { actorFromAuth, commitWithAudit } from '../lib/auditTrail';

// Types inside the page
interface Chantier {
  id: string;
  name: string;
  sector?: string;
  startDate?: string;
  createdAt?: string;
  closedAt?: string;
  status?: string;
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
  gapType?: GapKind;
  /** Type du travail annexe (écarts de travaux annexes). */
  annexType?: string | null;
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
  /** Versions précédentes (la plus ancienne d'abord), gardées dans le document à chaque modification. */
  history?: ExplanationVersion[];
}

interface ExplanationVersion {
  status: ExplanationStatus;
  cause: string;
  causeLabel: string;
  remarks: string | null;
  reportedBy: string;
  reportedAt: string;
}

/** Écart affiché : volée (ratée, rendement faible) ou travail annexe (non fait, sondage raté). */
interface ViewGap extends Omit<DetectedMinageGap, 'kind'> {
  kind: GapKind;
  /** Type du travail annexe ; absent pour une volée. */
  annexType?: string;
  status: ExplanationStatus;
  cause: string;
  causeLabel: string;
  remarks: string;
  reportedBy: string;
  reportedAt: string;
  history: ExplanationVersion[];
}

interface Draft {
  cause: string;
  remarks: string;
}

const frDate = (d: string): string => {
  const [y, m, day] = (d || '').split('-');
  return y && m && day ? `${day}/${m}/${y}` : d;
};

// Seuil « Faible » de l'Administration (jamais écrit en dur ici)
const lowYieldLabel = (bar: '1.8m' | '2.4m') =>
  `${bar === '1.8m' ? '1,8' : '2,4'} m : ≤ ${fmtNum(lowYieldThreshold(bar), 2)} m`;

// Même vocabulaire que la page Volées ratées
const STATUS_LABEL: Record<ExplanationStatus, string> = { pending: 'À justifier', explained: 'Justifié', unjustified: 'Non justifié' };

export const ExplicationNonRealise: React.FC = () => {
  const { user, profile } = useAuth();
  // Saisie réservée au terrain (secrétaire, responsable) et au super-admin ; la Direction consulte.
  const canWrite = ['admin', 'responsible', 'secretary'].includes(profile?.role || '');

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
  const [filterType, setFilterType] = useState<'all' | GapKind>('all');
  // Causes et types de travaux annexes réglés dans l'Administration (settings/platform)
  const { settings: platformRaw } = usePlatformSettings();
  const failureCauses = React.useMemo(() => failureCausesOf(platformRaw), [platformRaw]);
  const annexTypes = React.useMemo(() => annexTypesOf(platformRaw), [platformRaw]);
  const causesOf = (kind: GapKind, annexType?: string | null) => getCausesForKind(kind, failureCauses, annexType);
  // Écarts restés à justifier dans les mois anciens (repris du fichier SMI ou laissés en retard) : settings/explanation_backlog
  const [backlog, setBacklog] = useState<Record<string, number>>({});
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'explanation_backlog'), (snap) => {
      const d = snap.exists() ? snap.data() : {};
      setBacklog(Object.fromEntries(Object.entries(d).filter(([k, v]) => /^\d{4}-\d{2}$/.test(k) && Number(v) > 0).map(([k, v]) => [k, Number(v)])));
    }, () => setBacklog({}));
    return () => unsub();
  }, []);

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

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    notify({ type, message });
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
    // On attend les dates de clôture : sinon on lirait d'abord le mois calendaire, puis la vraie période.
    if (!user || !closuresLoaded) return;
    setLoading(true);

    // Fenêtre = période de clôture du mois affiché : on ne lit ni les registres ni les explications des autres mois.
    const win = getMonthPeriod(filterMonth, closures);
    const range = { from: win.start, to: win.end };

    // 1. Chantiers
    const unsubChantiers = subscribeShared('chantiers', {}, (docs) => {
      setChantiers(docs as unknown as Chantier[]);
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'chantiers');
    });

    // 2. Production (documents scellés)
    const unsubProduction = subscribeShared('production', range, (docs) => {
      setProductionDocs(docs.filter(isSealedRegister));
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, 'production');
    });

    // 3. Saved Explanations
    const unsubExplanations = subscribeShared('non_realisation_explanations', range, (docs) => {
      const expMap: Record<string, SavedExplanation> = {};
      docs.forEach(d => { expMap[d.id] = d as unknown as SavedExplanation; });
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
  }, [user, closuresLoaded, filterMonth, closures]);

  // Détection : volées ratées (V.R) + volées à rendement faible, selon lib/nonRealisation.ts
  const detectedGaps = React.useMemo(() => {
    const list: ViewGap[] = [];

    productionDocs.forEach((docData) => {
      const date: string = docData.date || docData.id;
      if (!date || !isDateInMonthPeriod(date, filterMonth, closures)) return;

      const found = detectMinageGapsForDoc(docData, {
        poste: filterPost,
        // Même rattachement que le reste de la plateforme : identifiant, puis nom (jamais le nom du secteur)
        chantierName: (chantierId, plan, reel) => {
          // Prévu A / réalisé B : le nom de repli vient du même côté que l'identifiant demandé
          const side = chantierId && chantierId === plan.chantierId && chantierId !== reel.chantierId ? plan.chantierName : reel.chantierName;
          const chantierObj = findChantierForRow(chantiers as any, chantierId, [side], date);
          return chantierObj?.name || side || 'Chantier inconnu';
        },
      });

      const annexFound: ViewGap[] = detectAnnexGapsForDoc(docData, {
        poste: filterPost,
        annexTypes,
        chantierName: (chantierId, plan, reel) => {
          const chantierObj = findChantierForRow(chantiers as any, chantierId, [plan.chantierName, reel.chantierName], date);
          return chantierObj?.name || plan.chantierName || reel.chantierName || 'Chantier inconnu';
        },
      }).map(g => ({ ...g, barType: null, plannedMeters: 0, realMeters: 0, yieldPerRound: null, threshold: null } as any));

      [...found, ...annexFound].forEach((g: any) => {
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
          history: saved && Array.isArray(saved.history) ? saved.history : [],
        });
      });
    });

    // Sort by date desc, then poste asc
    return list.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      if (a.poste !== b.poste) return a.poste.localeCompare(b.poste);
      return a.rowIndex - b.rowIndex;
    });
  }, [productionDocs, filterMonth, closures, filterPost, chantiers, explanations, annexTypes]);

  // Filtered Gaps for rendering
  const [presencePending, setPresencePending] = useState(0); // absences du personnel encore à justifier (bloc du bas)
  useEffect(() => { if (loading) setPresencePending(0); }, [loading]);
  const filteredGaps = React.useMemo(() => {
    return detectedGaps.filter((gap) => filterType === 'all' || gap.kind === filterType);
  }, [detectedGaps, filterType]);

  // Compteurs : calculés sur les lignes AFFICHÉES (filtres Poste et Type appliqués)
  const stats = React.useMemo(() => {
    let pending = 0;
    let explained = 0;
    let unjustified = 0;
    let ratees = 0;
    let faibles = 0;
    let annexes = 0;
    let galeries = 0; // changements de galerie et lignes prévues non réalisées (décision de Yahya)

    filteredGaps.forEach((g) => {
      if (g.status === 'explained') explained++;
      else if (g.status === 'unjustified') unjustified++;
      else pending++;
      if (g.kind === 'volee_ratee') ratees++;
      else if (g.kind === 'rendement_faible') faibles++;
      else if (g.kind === 'changement_galerie' || g.kind === 'prevu_non_realise' || g.kind === 'annexe_videe') galeries++;
      else annexes++;
    });

    return { pending, explained, unjustified, ratees, faibles, annexes, galeries };
  }, [filteredGaps]);

  // Un mois clôturé fige les explications DÉJÀ données ; un écart encore à justifier reste ouvert (sinon il ne
  // pourrait jamais l'être : c'est le cas des 9 volées ratées de septembre reprises du fichier SMI sans cause).
  const isLocked = (gap: ViewGap) => isDateInClosedMonth(gap.date, closures) && gap.status !== 'pending';

  // --- Brouillons -------------------------------------------------------------
  const baseDraft = (gap: ViewGap): Draft => ({
    cause: causesOf(gap.kind, (gap as any).annexType).some(o => o.id === gap.cause) ? gap.cause : '',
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
    if (!canWrite || isLocked(gap)) return;
    setDrafts(prev => ({ ...prev, [gap.id]: baseDraft(gap) }));
    setEditingIds(prev => ({ ...prev, [gap.id]: true }));
  };

  const handleCancelEdit = (gap: ViewGap) => {
    clearDraft(gap.id);
  };

  // Enregistre UNE explication (utilisée seule ou pour une saisie groupée : chaque ligne reste tracée séparément).
  // Renvoie true si l'écriture a réussi. `silent` : pas de message par ligne (la saisie groupée fait son propre bilan).
  const saveOne = async (gap: ViewGap, draft: Draft, forceStatus?: 'unjustified', silent = false): Promise<boolean> => {
    if (!user || !user.email) {
      showToast("Veuillez vous authentifier pour enregistrer l'explication", "error");
      return false;
    }
    if (!canWrite) {
      showToast("Consultation seule : la saisie des explications est réservée au secrétariat, aux responsables et à l'administrateur.", "error");
      return false;
    }
    if (isLocked(gap)) {
      showToast("Ce mois est clôturé : les explications déjà données ne sont plus modifiables.", "error");
      return false;
    }

    const remarks = draft.remarks.trim();
    const finalStatus: ExplanationStatus = forceStatus || 'explained';

    if (finalStatus === 'explained') {
      if (!draft.cause) {
        showToast("Choisissez une cause, ou cliquez sur « Non justifié ».", "error");
        return false;
      }
      if (draft.cause === CAUSE_AUTRE && !remarks) {
        showToast("Cause « Autre » : précisez-la dans les remarques.", "error");
        return false;
      }
    }

    const matchedOption = causesOf(gap.kind, (gap as any).annexType).find(o => o.id === draft.cause);
    const finalCause = forceStatus === 'unjustified' ? CAUSE_NON_JUSTIFIE : draft.cause;
    const causeLabel = forceStatus === 'unjustified'
      ? 'Pas de cause identifiée'
      : (matchedOption ? matchedOption.label : 'Autre');

    // Historique : la version remplacée est gardée dans le document (visible par tous, 20 dernières versions)
    const before = explanations[gap.id];
    const history: ExplanationVersion[] = before && isResolvedStatus(before.status)
      ? [...(Array.isArray(before.history) ? before.history : []), {
          status: before.status,
          cause: before.cause || '',
          causeLabel: before.causeLabel || '',
          remarks: (before.remarks ?? before.otherDetails ?? null) || null,
          reportedBy: before.reportedBy || '',
          reportedAt: before.reportedAt || ''
        }].slice(-20)
      : (before && Array.isArray(before.history) ? before.history : []);

    const payload = {
      date: gap.date,
      poste: gap.poste,
      chantierId: gap.chantierId,
      chantierName: gap.chantierName,
      // Changement de galerie : le chantier PRÉVU reste écrit dans l'explication (A → B)
      plannedChantierId: gap.plannedChantierId ?? null,
      plannedChantierName: gap.plannedChantierName ?? null,
      activity: gap.annexType ? ANNEX_ACTIVITY : MINAGE_ACTIVITY,
      activityLabel: gap.annexType ? ANNEX_ACTIVITY_LABEL : MINAGE_ACTIVITY_LABEL,
      gapType: gap.kind,
      annexType: gap.annexType ?? null,
      barType: gap.barType,
      plannedValue: gap.plannedMeters,
      realValue: gap.realMeters,
      yieldPerRound: gap.yieldPerRound,
      cause: finalCause,
      causeLabel,
      remarks: remarks || null,
      // Compatibilité : l'ancien champ ne contient que le texte de la cause « Autre ».
      otherDetails: finalStatus === 'explained' && finalCause === CAUSE_AUTRE ? remarks : null,
      reportedBy: user.email,
      reportedByUid: user.uid,
      // Heure du SERVEUR (pas l'horloge du PC) : la date d'une explication ne peut pas être truquée.
      reportedAt: serverIso(),
      status: finalStatus,
      history
    };

    setSavingId(gap.id);
    try {
      // Traçabilité : l'ancienne version (cause, remarque, auteur) reste aussi dans le journal d'audit
      // Action et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'set', ref: doc(db, 'non_realisation_explanations', gap.id), data: payload }], actorFromAuth(user, profile),
        before ? 'MODIFICATION_EXPLICATION' : 'CREATION_EXPLICATION',
        `${GAP_KIND_LABELS[gap.kind]} du ${frDate(gap.date)} (${gap.posteLabel}, ${gap.chantierName}) : ${STATUS_LABEL[finalStatus]}${finalStatus === 'explained' ? ` — ${causeLabel}` : ''}.`,
        {
          targetId: gap.id,
          before: before ? { status: before.status, cause: before.cause, causeLabel: before.causeLabel, remarks: before.remarks ?? before.otherDetails ?? null, reportedBy: before.reportedBy, reportedAt: before.reportedAt } : null,
          after: { status: finalStatus, cause: finalCause, causeLabel, remarks: remarks || null }
        });
      clearDraft(gap.id);
      // Arriéré (mois calendaire de l'écart) : un écart qui était à justifier vient d'être traité → un de moins.
      // Écriture best-effort : un échec ne bloque pas l'explication déjà enregistrée.
      const calMonth = gap.date.slice(0, 7);
      if ((backlog[calMonth] || 0) > 0 && !(before && isResolvedStatus(before.status))) {
        setDoc(doc(db, 'settings', 'explanation_backlog'), { [calMonth]: backlog[calMonth] > 1 ? increment(-1) : deleteField() }, { merge: true })
          .catch(e => console.warn("Arriéré des explications non mis à jour :", e));
      }
      if (!silent) {
        showToast(finalStatus === 'unjustified' ? "Écart marqué non justifié." : "Explication enregistrée.", "success");
      }
      return true;
    } catch (err: any) {
      console.error("Error writing explanation to Firestore:", err);
      showToast(`Erreur d'enregistrement : ${err?.message || err}`, "error");
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const handleSave = (gap: ViewGap, forceStatus?: 'unjustified') => saveOne(gap, getDraft(gap), forceStatus);

  // ─── File de travail ───
  const [viewMode, setViewMode] = useState<'queue' | 'table'>('queue');
  const effectiveView: 'queue' | 'table' = canWrite ? viewMode : 'table';
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [groupDraft, setGroupDraft] = useState<Draft>({ cause: '', remarks: '' });
  const [groupBusy, setGroupBusy] = useState(false);
  const [showTreated, setShowTreated] = useState(false);
  const [historyOpenId, setHistoryOpenId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const todayStr = format(new Date(serverNow()), 'yyyy-MM-dd');
  const ageDays = (g: ViewGap) => Math.max(0, Math.round((Date.parse(todayStr + 'T12:00:00Z') - Date.parse(g.date + 'T12:00:00Z')) / 86400000));

  // Lignes à justifier, de la plus ancienne à la plus récente (un écart à justifier d'un mois clôturé y reste)
  const pendingQueue = React.useMemo(() => filteredGaps
    .filter(g => g.status === 'pending')
    .sort((a, b) => a.date.localeCompare(b.date) || a.poste.localeCompare(b.poste) || a.rowIndex - b.rowIndex),
  [filteredGaps, closures]);
  const currentIndex = Math.max(0, pendingQueue.findIndex(g => g.id === currentId));
  const currentGap: ViewGap | undefined = pendingQueue.find(g => g.id === currentId) || pendingQueue[0];
  const treatedCount = filteredGaps.filter(g => g.status !== 'pending').length;

  // Groupes probables : au moins 2 lignes du même type sur le même chantier
  const groups = React.useMemo(() => {
    const m = new Map<string, { key: string; kind: GapKind; chantierName: string; items: ViewGap[] }>();
    pendingQueue.forEach(g => {
      const key = `${g.kind}|${g.chantierName}`;
      const e = m.get(key) || { key, kind: g.kind, chantierName: g.chantierName, items: [] };
      e.items.push(g);
      m.set(key, e);
    });
    return Array.from(m.values()).filter(x => x.items.length >= 2).sort((a, b) => b.items.length - a.items.length);
  }, [pendingQueue]);
  const selectedGaps = pendingQueue.filter(g => selectedIds.has(g.id));

  const toggleSelect = (g: ViewGap) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(g.id)) { next.delete(g.id); return next; }
      const first = pendingQueue.find(x => next.has(x.id));
      if (first && first.kind !== g.kind) {
        showToast("Saisie groupée : choisissez des lignes du même type (volées ratées, rendements faibles, changements de galerie, prévus non réalisés ou travaux annexes).", "error");
        return prev;
      }
      next.add(g.id);
      return next;
    });
  };

  const saveCurrent = async (force?: 'unjustified') => {
    const g = currentGap;
    if (!g) return;
    const idx = pendingQueue.findIndex(x => x.id === g.id);
    const next = pendingQueue[idx + 1] || pendingQueue[idx - 1];
    const ok = await saveOne(g, getDraft(g), force);
    if (ok) setCurrentId(next ? next.id : null);
  };

  const saveGroup = async (force?: 'unjustified') => {
    if (selectedGaps.length < 2) return;
    setGroupBusy(true);
    let ok = 0;
    const failedIds = new Set<string>();
    for (const g of selectedGaps) {
      if (await saveOne(g, groupDraft, force, true)) ok++;
      else failedIds.add(g.id);
    }
    setGroupBusy(false);
    // lignes non enregistrées (coupure réseau…) : elles restent sélectionnées avec leur saisie pour réessayer
    setSelectedIds(failedIds);
    if (failedIds.size === 0) setGroupDraft({ cause: '', remarks: '' });
    showToast(`${ok} ligne${ok > 1 ? 's' : ''} enregistrée${ok > 1 ? 's' : ''} sur ${selectedGaps.length}.`, ok === selectedGaps.length ? 'success' : 'error');
  };

  // Lien « Expliquer » depuis Volées ratées : la page s'ouvre directement sur la ligne demandée
  const gotoIdRef = useRef<string | null>(null);
  if (gotoIdRef.current === null) {
    const id = window.sessionStorage.getItem('goto-explications-id');
    gotoIdRef.current = id || '';
    if (id) window.sessionStorage.removeItem('goto-explications-id');
  }
  useEffect(() => {
    const id = gotoIdRef.current;
    if (!id || loading) return;
    const g = detectedGaps.find(x => x.id === id);
    if (!g) return;
    gotoIdRef.current = '';
    if (canWrite && g.status === 'pending') {
      setViewMode('queue');
      setCurrentId(g.id);
    } else {
      setViewMode('table');
      setHighlightId(g.id);
    }
    setTimeout(() => document.getElementById(`gap-${g.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
  }, [detectedGaps, loading, canWrite, closures]);

  // Raccourcis clavier de la file : 1..9 cause, Entrée enregistrer (Ctrl + Entrée dans la remarque), ↑ ↓ ligne
  useEffect(() => {
    if (effectiveView !== 'queue' || !currentGap) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const tag = t?.tagName;
      if (tag === 'TEXTAREA') {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void saveCurrent(); }
        return;
      }
      if (tag === 'INPUT' || tag === 'SELECT') return;
      const opts = causesOf(currentGap.kind);
      const n = Number(e.key);
      if (n >= 1 && n <= opts.length) { e.preventDefault(); patchDraft(currentGap, { cause: opts[n - 1].id }); return; }
      if (e.key === 'Enter') { e.preventDefault(); void saveCurrent(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const i = pendingQueue.findIndex(x => x.id === currentGap.id);
        const j = e.key === 'ArrowDown' ? Math.min(pendingQueue.length - 1, i + 1) : Math.max(0, i - 1);
        setCurrentId(pendingQueue[j].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Versions précédentes d'une explication (gardées dans le document)
  const renderHistory = (gap: ViewGap) => {
    if (!gap.history.length) return null;
    const open = historyOpenId === gap.id;
    return (
      <div className="mt-1">
        <button
          type="button"
          onClick={() => setHistoryOpenId(open ? null : gap.id)}
          className="inline-flex items-center gap-1 text-[9.5px] font-black uppercase tracking-tight text-[#B8860B] hover:underline cursor-pointer"
          title="Voir les versions précédentes de cette explication"
        >
          <History className="w-3 h-3" /> Modifié • {gap.history.length} version{gap.history.length > 1 ? 's' : ''} précédente{gap.history.length > 1 ? 's' : ''}
        </button>
        {open && (
          <div className="mt-1 rounded-lg border border-[#ECE4D3] bg-[#FDFBF6] divide-y divide-[#F1EAD6]">
            {[...gap.history].reverse().map((h, i) => (
              <div key={i} className="px-2 py-1.5 text-[10px] leading-snug">
                <span className="font-black text-slate-700">{h.status === 'unjustified' ? 'Non justifié' : h.causeLabel || h.cause}</span>
                {h.remarks && <span className="text-slate-500 italic"> — {h.remarks}</span>}
                <span className="block text-slate-400 font-bold">{(h.reportedBy || '').split('@')[0]}{h.reportedAt ? ` · ${formatDateTimeFr(h.reportedAt)}` : ''}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Tableau : en file de travail, il ne montre que les lignes déjà traitées (repliées par défaut)
  const tableGaps = effectiveView === 'queue' ? (showTreated ? filteredGaps.filter(g => g.status !== 'pending') : []) : filteredGaps;

  const monthLabel = (() => {
    try {
      return format(parseISO(`${filterMonth}-02`), 'MMMM yyyy', { locale: fr });
    } catch {
      return filterMonth;
    }
  })();
  // Navigation de période (même style que Chantiers) : ◀ mois ▶. Pas de mois futur : il n'y a rien à expliquer.
  const monthLabelOf = (m: string) => {
    try {
      const l = format(parseISO(`${m}-02`), 'MMMM yyyy', { locale: fr });
      return l.charAt(0).toUpperCase() + l.slice(1);
    } catch {
      return m;
    }
  };
  const currentMonthKey = monthKeyForDate(format(new Date(serverNow()), 'yyyy-MM-dd'), closures);
  const monthOptions = (() => {
    const set = new Set<string>([filterMonth, ...Object.keys(backlog)]);
    let m = currentMonthKey;
    for (let i = 0; i < 24; i++) { set.add(m); m = previousMonthKey(m); }
    return [...set].filter(k => /^\d{4}-\d{2}$/.test(k) && (k <= currentMonthKey || k === filterMonth)).sort((a, b) => b.localeCompare(a));
  })();
  const goToMonth = (m: string) => { monthAligned.current = true; setFilterMonth(m); };

  const period = getMonthPeriod(filterMonth, closures);
  const periodKind = period.startIsClosure || period.endIsClosure
    ? 'période de clôture'
    : 'mois calendaire — clôture non saisie';

  return (
    <div className="space-y-6 relative max-w-7xl mx-auto px-1">

      {/* Corporate Title Banner with Banner excellence image */}
      <div
        id="explication-header-banner"
        className="photo-banner p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-6 md:items-stretch"
      >
        {/* Photo de la bannière (explications : constat au front à moitié foré, galerie au quartz) + voile sombre */}
        <PhotoBannerBg name="explications" pos="70% 40%" />

        <div className="relative z-10 w-full flex flex-col lg:flex-row items-stretch justify-center gap-6 md:flex-col md:justify-between md:min-h-[364px]">
          <div className="flex-1 flex flex-col justify-center text-center items-center md:flex-none md:justify-start md:items-start md:text-left md:max-w-[560px]">
            <div className="subtle-glow-line w-full opacity-80 mb-1 md:w-[230px] md:mb-3" />
            <span className="text-[10px] font-black tracking-[0.3em] text-slate-700 uppercase mb-1">
              Hydromines • Travaux fond SMI Imiter
            </span>
            <h1 className="gold-title text-2xl sm:text-3xl md:text-[30px] font-extrabold uppercase tracking-tight leading-none md:leading-[1.05]">
              EXPLICATIONS<br className="hidden md:block" /> DE NON-RÉALISATION
            </h1>
            <div className="subtle-glow-line w-full opacity-80 my-1.5 md:w-[230px] md:my-3" />
            <p className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              Volées ratées, volées à faible rendement, changements de galerie, lignes prévues non réalisées, travaux annexes non faits et personnel planifié absent
            </p>
          </div>

          {/* Période : ◀ mois ▶ en bas à droite de la bannière (même style que Chantiers) */}
          <div className="flex flex-col items-center md:items-end gap-2 self-center md:self-end">
            <p className="text-[10px] font-bold text-slate-400 text-center md:text-right">
              Période : du {frDate(period.start)} au {frDate(period.end)} ({periodKind}){isDateInClosedMonth(period.start, closures) ? ' • mois clôturé' : ''}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => goToMonth(previousMonthKey(filterMonth))}
                className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center shadow-2xs"
                title="Mois précédent"
                aria-label="Mois précédent"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="pb-keep flex items-center bg-white border border-[#E4D5A8] rounded-xl px-3 py-1.5 shadow-2xs">
                <select
                  value={filterMonth}
                  onChange={e => goToMonth(e.target.value)}
                  aria-label="Mois (période de clôture)"
                  className="text-xs font-black text-[#1B2A44] bg-transparent outline-none cursor-pointer pr-1"
                >
                  {monthOptions.map(m => (
                    <option key={m} value={m}>{monthLabelOf(m)}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => goToMonth(nextMonthKey(filterMonth))}
                disabled={filterMonth >= currentMonthKey}
                className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center shadow-2xs"
                title="Mois suivant"
                aria-label="Mois suivant"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Summary Panel */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          label="À justifier"
          tone={stats.pending + presencePending > 0 ? 'bad' : 'neutral'}
          value={stats.pending + presencePending}
          icon={<AlertTriangle className="w-5 h-5" />}
        />
        <KpiCard label="Justifiés" tone="ok" value={stats.explained} icon={<CheckCircle className="w-5 h-5" />} />
        <KpiCard label="Non justifiés" value={stats.unjustified} icon={<Ban className="w-5 h-5" />} />
        <KpiCard label="Volées ratées" tone="bad" value={stats.ratees} icon={<AlertTriangle className="w-5 h-5" />} />
        <KpiCard label="Rendement faible" tone="warn" value={stats.faibles} icon={<TrendingDown className="w-5 h-5" />} />
      </div>
      {stats.galeries > 0 && (
        <p className="text-[11px] font-bold text-sky-800 -mt-3">Dont {stats.galeries} changement{stats.galeries > 1 ? 's' : ''} de galerie ou ligne{stats.galeries > 1 ? 's' : ''} prévue{stats.galeries > 1 ? 's' : ''} non réalisée{stats.galeries > 1 ? 's' : ''}.</p>
      )}
      {stats.annexes > 0 && (
        <p className="text-[11px] font-bold text-violet-800 -mt-3">Dont {stats.annexes} écart{stats.annexes > 1 ? 's' : ''} de travaux annexes (travail non fait ou sondage raté).</p>
      )}

      {/* Arriéré : écarts restés à justifier dans d'autres mois */}
      {Object.keys(backlog).filter(m => m !== filterMonth).length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-wrap items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span className="text-[11px] font-bold text-rose-900">Écarts encore à justifier dans d'autres mois :</span>
          {Object.entries(backlog).filter(([m]) => m !== filterMonth).sort().map(([m, n]) => (
            <button key={m} type="button" onClick={() => { monthAligned.current = true; setFilterMonth(m); }}
              className="px-3 py-1 rounded-lg bg-white border border-rose-300 text-[11px] font-black text-rose-800 hover:bg-rose-100 cursor-pointer">
              {format(parseISO(`${m}-01`), 'MMMM yyyy', { locale: fr })} : {n}
            </button>
          ))}
        </div>
      )}

      {/* Main Filter & Table Area */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-xs">
        {/* Règle appliquée */}
        <div className="px-4 py-3 bg-amber-50/60 border-b border-amber-100 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-600">
          <span className="text-[#8C6A1F]">Une explication est demandée pour :</span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800">
            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Volée ratée (V.R dans Production)
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800">
            Changement de galerie (prévu A, réalisé B) ou ligne prévue vidée
          </span>
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-800">
            Travail annexe non fait ou sondage raté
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
                        ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {postOpt === 'all' ? 'Tous' : postOpt === 'poste1' ? 'Poste 1' : postOpt === 'poste2' ? 'Poste 2' : 'Poste 3'}
                  </button>
                ))}
              </div>
            </div>

            {/* Type Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Type :</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                {(['all', 'rendement_faible', 'volee_ratee', 'changement_galerie', 'prevu_non_realise', 'annexe_non_faite', 'sondage_rate'] as const).map((typeOpt) => (
                  <button
                    key={typeOpt}
                    onClick={() => {
                      setFilterType(typeOpt);
                    }}
                    className={`px-3 py-1 text-[10px] font-black uppercase tracking-tight rounded-md transition-all ${
                      filterType === typeOpt
                        ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-xs'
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

        {/* Vue : file de travail (une ligne à la fois) ou tableau complet */}
        {!loading && detectedGaps.length > 0 && canWrite && (
          <div className="px-4 pt-3 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#ECE4D3] bg-white p-1">
              {([
                { id: 'queue' as const, label: `File de travail (${pendingQueue.length + presencePending} à justifier)` },
                { id: 'table' as const, label: 'Tableau complet' }
              ]).map(o => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setViewMode(o.id)}
                  className={`px-3 py-1.5 text-[10.5px] font-black uppercase tracking-tight rounded-lg transition-all cursor-pointer ${viewMode === o.id ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            {viewMode === 'queue' && pendingQueue.length > 0 && (
              <span className="text-[10px] font-bold text-[#9C8552]">
                Raccourcis : <kbd className="px-1 border rounded">1</kbd> <kbd className="px-1 border rounded">2</kbd> <kbd className="px-1 border rounded">3</kbd> cause • <kbd className="px-1 border rounded">Entrée</kbd> enregistrer • <kbd className="px-1 border rounded">↑</kbd> <kbd className="px-1 border rounded">↓</kbd> ligne précédente / suivante
              </span>
            )}
          </div>
        )}

        {!loading && canWrite && viewMode === 'queue' && detectedGaps.length > 0 && (
          <div className="p-4 space-y-4">
            {pendingQueue.length === 0 ? (
              <div className="rounded-2xl border border-[#DCEBDD] bg-[#F1F7F1] p-6 text-center">
                <CheckCircle className="w-8 h-8 text-[#3B8F5C] mx-auto mb-1" />
                <p className="text-sm font-black text-[#2E6B47]">{presencePending > 0 ? 'Plus aucune volée à justifier pour les filtres choisis' : 'Rien à justifier pour les filtres choisis'}</p>
                {presencePending > 0 && <p className="text-[11px] font-bold text-amber-700">Il reste {presencePending} absence{presencePending > 1 ? 's' : ''} du personnel à justifier, plus bas dans la page.</p>}
                <p className="text-[11px] text-[#5B7F63]">Les lignes déjà traitées sont listées plus bas.</p>
              </div>
            ) : (
              <>
                {/* Groupes probables : même type et même chantier */}
                {groups.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#9C8552]">Groupes probables :</span>
                    {groups.map(gp => (
                      <button
                        key={gp.key}
                        type="button"
                        onClick={() => setSelectedIds(new Set(gp.items.map(x => x.id)))}
                        className="px-2.5 py-1 rounded-lg border border-[#E2C675] bg-white hover:bg-[#FCF3E3] text-[10.5px] font-bold text-[#5B4A2A] cursor-pointer"
                        title="Sélectionner ces lignes pour une saisie groupée"
                      >
                        {gp.items.length} × {GAP_KIND_LABELS[gp.kind].toLowerCase()} • {gp.chantierName}
                      </button>
                    ))}
                  </div>
                )}

                {/* Saisie groupée */}
                {selectedGaps.length >= 2 && (
                  <div className="rounded-2xl border border-[#E2C675] bg-[#FFF8E1] p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-black text-[#7C6A3E]">
                        Saisie groupée : {selectedGaps.length} lignes ({GAP_KIND_LABELS[selectedGaps[0].kind].toLowerCase()}) — chaque ligne reste tracée séparément
                      </p>
                      <button type="button" onClick={() => setSelectedIds(new Set())} className="text-[10px] font-bold text-[#9C8552] hover:underline cursor-pointer">Vider la sélection</button>
                    </div>
                    <div className="flex flex-wrap gap-2 items-start">
                      <select
                        value={groupDraft.cause}
                        onChange={e => setGroupDraft(d => ({ ...d, cause: e.target.value }))}
                        className="bg-white border border-[#E4D5A8] rounded-lg p-2 text-xs font-bold text-slate-800 min-w-[220px]"
                      >
                        <option value="" disabled>-- Choisir une cause --</option>
                        {causesOf(selectedGaps[0].kind).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                      <input
                        value={groupDraft.remarks}
                        onChange={e => setGroupDraft(d => ({ ...d, remarks: e.target.value }))}
                        placeholder={groupDraft.cause === CAUSE_AUTRE ? 'Précisez la cause (obligatoire pour « Autre »)…' : 'Remarque commune (facultatif)…'}
                        className="flex-1 min-w-[200px] bg-white border border-[#E4D5A8] rounded-lg p-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={groupBusy || !groupDraft.cause || (groupDraft.cause === CAUSE_AUTRE && !groupDraft.remarks.trim())}
                        onClick={() => void saveGroup()}
                        className="px-3 py-2 rounded-lg bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white text-[10.5px] font-black uppercase disabled:opacity-50 cursor-pointer"
                      >
                        {groupBusy ? 'Enregistrement…' : `Justifier les ${selectedGaps.length}`}
                      </button>
                      <button
                        type="button"
                        disabled={groupBusy}
                        onClick={() => void saveGroup('unjustified')}
                        className="px-3 py-2 rounded-lg bg-white border border-slate-200 text-slate-600 text-[10.5px] font-black uppercase disabled:opacity-50 cursor-pointer"
                      >
                        Non justifié pour les {selectedGaps.length}
                      </button>
                    </div>
                  </div>
                )}

                {/* Ligne en cours */}
                {currentGap && (() => {
                  const g = currentGap;
                  const d = getDraft(g);
                  const opts = causesOf(g.kind);
                  const needsRemark = d.cause === CAUSE_AUTRE && !d.remarks.trim();
                  const age = ageDays(g);
                  return (
                    <div id={`gap-${g.id}`} className="rounded-2xl border-2 border-[#E2C675] bg-white p-5 shadow-sm space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {g.kind === 'volee_ratee'
                          ? <span className="px-2.5 py-1 bg-rose-50 text-rose-800 border border-rose-200 text-[10px] font-black uppercase rounded-lg">Volée ratée</span>
                          : g.kind === 'rendement_faible'
                            ? <span className="px-2.5 py-1 bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-black uppercase rounded-lg">Rendement faible</span>
                            : g.kind === 'changement_galerie' || g.kind === 'prevu_non_realise'
                              ? <span className="px-2.5 py-1 bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-black uppercase rounded-lg">{GAP_KIND_LABELS[g.kind]}</span>
                              : <span className="px-2.5 py-1 bg-violet-50 text-violet-800 border border-violet-200 text-[10px] font-black uppercase rounded-lg">{GAP_KIND_LABELS[g.kind]}</span>}
                        <span className="text-sm font-black text-[#1B2A44]">{g.kind === 'changement_galerie' ? `Prévu ${g.plannedChantierName} → réalisé ${g.chantierName}` : g.chantierName}</span>
                        <span className="text-xs font-bold text-[#7C6A3E]">{frDate(g.date)} • {g.posteLabel} • {g.annexType ? g.annexType : `barre ${g.barType ? barLabelOf(g.barType) : 'non renseignée'}`}</span>
                        {g.kind === 'rendement_faible' && <span className="text-xs font-black text-rose-700">{fmtNum(g.yieldPerRound, 2)} m/volée (seuil ≤ {fmtNum(g.threshold, 2)} m)</span>}
                        <span className={`ml-auto text-[10px] font-black px-2 py-0.5 rounded-full border ${age >= 7 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-50 text-slate-500 border-slate-200'}`}>
                          à justifier depuis {age} jour{age > 1 ? 's' : ''}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {opts.map((o, i) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => patchDraft(g, { cause: o.id })}
                            className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${d.cause === o.id ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white border-[#b8860b]/30' : 'bg-white border-[#E4D5A8] text-[#3A3226] hover:bg-[#FCF3E3]'}`}
                          >
                            <kbd className={`mr-1.5 px-1 rounded text-[10px] ${d.cause === o.id ? 'bg-white/25' : 'bg-[#FFF8E1] border border-[#E2C675]'}`}>{i + 1}</kbd>{o.label}
                          </button>
                        ))}
                      </div>
                      <textarea
                        value={d.remarks}
                        onChange={e => patchDraft(g, { remarks: e.target.value })}
                        rows={2}
                        placeholder={d.cause === CAUSE_AUTRE ? 'Précisez la cause (obligatoire pour « Autre ») — Ctrl + Entrée pour enregistrer' : 'Remarque (facultatif) — Ctrl + Entrée pour enregistrer'}
                        className={`w-full text-xs p-2.5 border rounded-xl ${needsRemark ? 'border-red-400' : 'border-[#E4D5A8]'}`}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!d.cause || needsRemark || savingId === g.id}
                          onClick={() => void saveCurrent()}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white text-[11px] font-black uppercase disabled:opacity-50 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5 inline mr-1" /> Enregistrer
                        </button>
                        <button
                          type="button"
                          disabled={savingId === g.id}
                          onClick={() => void saveCurrent('unjustified')}
                          className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-[11px] font-black uppercase cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5 inline mr-1" /> Non justifié
                        </button>
                        <span className="ml-auto text-[10.5px] font-bold text-[#9C8552]">Ligne {currentIndex + 1} sur {pendingQueue.length}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Suivantes */}
                <div className="rounded-2xl border border-[#ECE4D3] overflow-hidden">
                  <div className="px-3 py-2 bg-[#FCF9F1] text-[10px] font-black uppercase tracking-wider text-[#9C8552] flex items-center justify-between">
                    <span>À justifier, de la plus ancienne à la plus récente</span>
                    <span className="normal-case font-bold">Cochez des lignes du même type pour une saisie groupée</span>
                  </div>
                  <div className="divide-y divide-[#F1EAD6] max-h-[300px] overflow-y-auto">
                    {pendingQueue.map(g => {
                      const age = ageDays(g);
                      const active = currentGap?.id === g.id;
                      return (
                        <div key={g.id} className={`flex items-center gap-3 px-3 py-2 text-[11px] ${active ? 'bg-[#FFF8E1]' : 'hover:bg-[#FCF3E3]'}`}>
                          <input
                            type="checkbox"
                            checked={selectedIds.has(g.id)}
                            onChange={() => toggleSelect(g)}
                            className="accent-[#b8860b] cursor-pointer"
                            aria-label="Sélectionner pour une saisie groupée"
                          />
                          <button type="button" onClick={() => setCurrentId(g.id)} className="flex-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-left cursor-pointer">
                            <span className="font-mono font-bold text-[#5B4A2A] w-20">{frDate(g.date)}</span>
                            <span className="font-bold text-slate-500 w-14">{g.posteLabel}</span>
                            <span className="font-black text-[#1B2A44]">{g.kind === 'changement_galerie' ? `${g.plannedChantierName} → ${g.chantierName}` : g.chantierName}</span>
                            <span className={g.kind === 'volee_ratee' ? 'text-rose-700 font-bold' : g.kind === 'changement_galerie' || g.kind === 'prevu_non_realise' ? 'text-sky-800 font-bold' : 'text-amber-800 font-bold'}>
                              {g.kind === 'volee_ratee' ? 'Volée ratée' : g.kind === 'rendement_faible' ? `Rendement ${fmtNum(g.yieldPerRound, 2)} m` : GAP_KIND_LABELS[g.kind]}
                            </span>
                          </button>
                          <span className={`text-[10px] font-black whitespace-nowrap ${age >= 7 ? 'text-rose-600' : 'text-slate-400'}`}>{age} j</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {treatedCount > 0 && (
              <button
                type="button"
                onClick={() => setShowTreated(v => !v)}
                className="text-[11px] font-black uppercase tracking-wider text-[#7C6A3E] hover:underline cursor-pointer"
              >
                {showTreated ? '▾' : '▸'} Déjà traitées ({treatedCount})
              </button>
            )}
          </div>
        )}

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
                <p className="text-[10.5px] font-medium text-slate-500">Aucune volée ratée et aucun rendement faible dans les registres scellés de ce mois.</p>
                {presencePending > 0 && <p className="text-[10.5px] font-bold text-amber-700">Il reste {presencePending} absence{presencePending > 1 ? 's' : ''} du personnel à justifier, plus bas dans la page.</p>}
              </div>
            </div>
          ) : effectiveView === 'queue' && tableGaps.length === 0 ? null : filteredGaps.length === 0 ? (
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
                  <th className="p-3 text-center w-24">Poste</th>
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
                {tableGaps.map((gap) => {
                  const locked = isLocked(gap);
                  const isOpen = canWrite && !locked && (gap.status === 'pending' || !!editingIds[gap.id]);
                  const isEditingSaved = !!editingIds[gap.id];
                  const draft = getDraft(gap);
                  const causeOptions = causesOf(gap.kind, (gap as any).annexType);
                  const needsRemark = draft.cause === CAUSE_AUTRE && !draft.remarks.trim();
                  const canSave = !!draft.cause && !needsRemark && savingId !== gap.id;

                  return (
                    <tr
                      key={gap.id}
                      id={`gap-${gap.id}`}
                      className={`hover:bg-slate-50/50 transition-colors align-top ${
                        highlightId === gap.id ? 'bg-[#FFF3C4]' : isOpen ? 'bg-[#b8860b]/3' : ''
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
                        <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[10px] font-black bg-slate-100 text-slate-700 whitespace-nowrap">
                          {gap.posteLabel}
                        </span>
                      </td>

                      {/* Chantier */}
                      <td className="p-3 font-semibold text-slate-950 uppercase tracking-tight text-[11px]">
                        {gap.kind === 'changement_galerie' ? `${gap.plannedChantierName} → ${gap.chantierName}` : gap.chantierName}
                      </td>

                      {/* Type */}
                      <td className="p-3 text-center">
                        {gap.kind === 'volee_ratee' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-50 text-rose-800 border border-rose-200 text-[9px] font-black uppercase tracking-wider rounded-lg">
                            <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Volée ratée
                          </span>
                        ) : gap.kind === 'changement_galerie' || gap.kind === 'prevu_non_realise' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-sky-50 text-sky-800 border border-sky-200 text-[9px] font-black uppercase tracking-wider rounded-lg">
                            {GAP_KIND_LABELS[gap.kind]}
                          </span>
                        ) : gap.annexType ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-violet-50 text-violet-800 border border-violet-200 text-[9px] font-black uppercase tracking-wider rounded-lg">
                            {GAP_KIND_LABELS[gap.kind]}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 text-amber-900 border border-amber-300 text-[9px] font-black uppercase tracking-wider rounded-lg">
                            <TrendingDown className="w-3 h-3 shrink-0" /> Rendement faible
                          </span>
                        )}
                      </td>

                      {/* Barre */}
                      <td className="p-3 text-center font-mono font-bold text-slate-600">
                        {gap.annexType ? <span className="font-sans text-[10px]">{gap.annexType}</span> : (gap.barType ? barLabelOf(gap.barType) : '—')}
                      </td>

                      {/* Rendement */}
                      <td className="p-3 text-center font-mono">
                        {gap.annexType || gap.kind === 'changement_galerie' || gap.kind === 'prevu_non_realise' ? (
                          <span className="text-slate-400">—</span>
                        ) : gap.kind === 'volee_ratee' ? (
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
                        ) : gap.status === 'pending' ? (
                          <span className="text-slate-400 font-bold text-[10.5px] italic">Aucune explication saisie</span>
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
                            {renderHistory(gap)}
                          </div>
                        ) : (
                          <div className="space-y-0.5 max-w-xs">
                            <span className="text-slate-400 font-black uppercase text-[10px] tracking-wider italic">
                              Non justifié (aucune cause identifiée)
                            </span>
                            {gap.remarks && (
                              <p className="text-slate-500 text-[10px] italic font-medium break-words leading-tight bg-slate-50 p-1.5 rounded border border-slate-100">
                                {gap.remarks}
                              </p>
                            )}
                            {renderHistory(gap)}
                          </div>
                        )}
                      </td>

                      {/* Status Icon / Badge */}
                      <td className="p-3 text-center">
                        {gap.status === 'explained' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" /> {STATUS_LABEL.explained}
                          </span>
                        ) : gap.status === 'unjustified' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-slate-100 text-slate-500 border border-slate-200">
                            <PauseCircle className="w-3 h-3" /> {STATUS_LABEL.unjustified}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                            {STATUS_LABEL.pending}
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
                                  : 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] border-[#b8860b]/30 text-white shadow-sm'
                              }`}
                            >
                              <Save className="w-3 h-3" /> Enregistrer
                            </button>
                            <button
                              onClick={() => handleSave(gap, 'unjustified')}
                              disabled={savingId === gap.id}
                              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-slate-100 border border-slate-200 text-slate-600 hover:bg-slate-200 transition-all"
                            >
                              <Ban className="w-3 h-3" /> Non justifié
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
                        ) : locked ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400" title="Mois clôturé : explication figée">
                            Mois clôturé
                          </span>
                        ) : !canWrite ? (
                          <span className="text-[10px] font-bold text-slate-400 italic">Consultation</span>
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

      {/* Personnel planifié absent du réalisé (même détection que le Registre journalier) */}
      {!loading && (
        <PresenceExplanations
          productionDocs={productionDocs}
          explanations={explanations}
          chantiers={chantiers}
          filterMonth={filterMonth}
          closures={closures}
          filterPost={filterPost}
          onPendingChange={setPresencePending}
        />
      )}
    </div>
  );
};
