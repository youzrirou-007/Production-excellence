import React, { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import {
  collection, query, onSnapshot, getDoc, doc, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import {
  Check, CheckCircle2, AlertTriangle, ArrowLeftRight, ArrowRight, CalendarDays, Download, Eye, Printer,
  RefreshCw, Save, Search, ShieldAlert, Sliders, Users, X,
} from 'lucide-react';
import { PhotoBannerBg } from '../components/PhotoBanner';
import { planAuditOp } from '../components/AuditLogsDrawer';
import { RotationBoardTables } from '../components/RotationBoardTables';
import { RotationPrintPages, PAGE_W, PAGE_H, type PrintScope } from '../components/RotationPrintPages';
import {
  POSTES, plural, ROTATION_FUNCTIONS, PARC_FUNCTIONS, applyPostChange, buildBoard, cleanStringMap, dateFr, dateLongFr, dateTimeFr,
  defaultNextPost, emptyPlan, getRoleLabel, isBureMember, isContrePuitsMember, isPoste, localDateStr, mondayAfter, mondayOnOrBefore,
  normalizeSector, personName, postOf, resolveContrePuitsSite, rotationConfigFromSettings, rotationDueMonday, rotationWarnings, tallyByPost, toPersonLite,
  type Board, type PersonLite, type Poste, type WeekPlan,
} from '../lib/rotation';
import { serverNow, serverIso, isServerClockSynced, syncServerClock } from '../lib/serverClock';
import { applyDueRotation } from '../lib/applyDueRotation';
import { downloadRotationPdf, printRotationPdf, rotationPdfFileName } from '../lib/rotationPdf';
import { confirmDialog } from '../components/ConfirmHost';
import { notify } from '../components/ToastHost';
import { KpiCard } from '../components/KpiCard';

interface Employee {
  id: string;
  matricule: string;
  nom: string;
  prenom: string;
  fonction: string;
  status: 'actif' | 'inactif';
  sector?: string;
  currentPost?: string;
}

type Tab = 'prep' | 'board' | 'history';

// Historique 8 semaines : chargé seulement à l'ouverture de l'onglet
const RotationHistoryMatrix = lazy(() => import('../components/RotationHistoryMatrix'));
type ExportJob = { mode: 'download' | 'print'; scope: PrintScope; popup: Window | null; generatedAt: string; board: Board; monday: string; validatedAt?: string };

/* ───────── lecture des documents Firestore ───────── */

// Copie locale des modifications non enregistrées d'une semaine (restaurée au retour sur la page)
const UNSAVED_KEY = (monday: string) => `rotation_unsaved_${monday}`;

const sanitizePosts = (raw: any): Record<string, Poste | ''> => {
  const out: Record<string, Poste | ''> = {};
  if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach(k => { const v = raw[k]; if (isPoste(v) || v === '') out[k] = v; });
  }
  return out;
};

const sanitizeStrings = (raw: any): Record<string, string> => {
  const out: Record<string, string> = {};
  if (raw && typeof raw === 'object') {
    Object.keys(raw).forEach(k => { if (typeof raw[k] === 'string' && raw[k]) out[k] = raw[k]; });
  }
  return out;
};

/** Brouillon (nextPosts) ou historique validé (assignments) → choix de la semaine. */
const planFromDoc = (d: any, kind: 'draft' | 'history'): WeekPlan => {
  // Format actuel : extractionPostAssigned = BURE N340 (Imiter Est) ; contrePuitsPostAssigned = équipe contre-puits.
  // Anciennes rotations (sans contrePuitsPostAssigned) : extractionPostAssigned désignait l'équipe d'Imiter 2, devenue « contre-puits ».
  const current = isPoste(d?.contrePuitsPostAssigned);
  const legacyPost: Poste = isPoste(d?.extractionPostAssigned) ? d.extractionPostAssigned : 'Poste 1';
  return {
    posts: sanitizePosts(kind === 'history' ? d?.assignments : d?.nextPosts),
    engines: sanitizeStrings(d?.engineAssignments),
    pumps: sanitizeStrings(d?.pumpAssignments),
    extractionPost: current ? legacyPost : 'Poste 1',
    contrePuitsPost: current ? d.contrePuitsPostAssigned : legacyPost,
    contrePuitsSite: typeof d?.contrePuitsSiteAssigned === 'string' ? d.contrePuitsSiteAssigned : '',
  };
};

const sectorBadge = (sec?: string, fonction?: string) => {
  if (fonction && PARC_FUNCTIONS.includes(fonction)) return 'bg-amber-50 text-amber-800 border-amber-200';
  const n = normalizeSector(sec);
  if (n === 'Imiter 2') return 'bg-violet-50 text-violet-700 border-violet-200';
  if (n === 'Imiter 1') return 'bg-sky-50 text-sky-700 border-sky-200';
  if (n === 'Imiter Est') return 'bg-teal-50 text-teal-700 border-teal-200';
  return 'bg-amber-50 text-amber-800 border-amber-200';
};

const StatCard: React.FC<{ icon: React.ReactNode; value: React.ReactNode; label: string }> = ({ icon, value, label }) => (
  <KpiCard label={label} value={value} icon={icon} />
);

/** Aperçu des pages A4 à l'échelle de l'écran. */
const PreviewPages: React.FC<{ board: Board; monday: string; validatedAt?: string; generatedAt: string; scope: PrintScope }> = (props) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(1000);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setW(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = Math.min(1.3, Math.max(0.2, (w - 32) / PAGE_W));
  const n = props.scope === 'overview' ? 1 : 5;
  const gap = 24;
  return (
    <div ref={wrapRef} className="flex-1 overflow-auto bg-slate-200 p-4">
      <div style={{ width: PAGE_W * scale, height: (n * PAGE_H + (n - 1) * gap) * scale, margin: '0 auto' }}>
        <div
          className="[&_[data-rot-page]]:shadow-xl"
          style={{ width: PAGE_W, transform: `scale(${scale})`, transformOrigin: 'top left', display: 'flex', flexDirection: 'column', gap }}
        >
          <RotationPrintPages {...props} />
        </div>
      </div>
    </div>
  );
};

export const RotationPoste: React.FC = () => {
  const { user, profile } = useAuth();
  // Préparation et validation : secrétaire, responsable, super-admin. La Direction consulte (lecture seule).
  const canWrite = ['admin', 'responsible', 'secretary'].includes(profile?.role || '');
  const { settings, loaded: settingsLoaded } = usePlatformSettings();
  const config = useMemo(() => rotationConfigFromSettings(settings), [settings]);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    notify({ type, message });
  };

  /* ───── Dates (heure SERVEUR) ───── */
  const [nowMs, setNowMs] = useState<number>(() => serverNow());
  useEffect(() => {
    if (user && !isServerClockSynced()) syncServerClock(user.uid).then(() => setNowMs(serverNow()));
    const t = setInterval(() => setNowMs(serverNow()), 60 * 1000);
    return () => clearInterval(t);
  }, [user?.uid]);
  const today = localDateStr(nowMs);
  const currentMonday = mondayOnOrBefore(nowMs);
  const nextMonday = mondayAfter(nowMs);
  const dueMonday = rotationDueMonday(nowMs); // samedi/dimanche → lundi prochain ; lundi → aujourd'hui ; sinon null

  /* ───── Personnel en temps réel ───── */
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(query(collection(db, 'personnel')), (snapshot) => {
      const list: Employee[] = [];
      snapshot.forEach(d => {
        const data = d.data() as Omit<Employee, 'id'>;
        if (data.status === 'actif' && ROTATION_FUNCTIONS.includes(data.fonction)) list.push({ id: d.id, ...data });
      });
      list.sort((a, b) => (a.nom || '').localeCompare(b.nom || '', 'fr', { sensitivity: 'base' }) || (a.prenom || '').localeCompare(b.prenom || '', 'fr', { sensitivity: 'base' }));
      setEmployees(list);
      setLoading(false);
    }, (error) => {
      console.error('Erreur de synchronisation du personnel :', error);
      setLoading(false);
    });
    return () => unsub();
  }, [user?.uid]);

  /* ───── Rotation de la semaine EN COURS (document d'historique, en direct) ───── */
  const [currentHist, setCurrentHist] = useState<any | null>(null);
  const [currentChecked, setCurrentChecked] = useState(false);
  useEffect(() => {
    if (!user) return;
    setCurrentChecked(false);
    const unsub = onSnapshot(doc(db, 'rotations_history', currentMonday), (snap) => {
      setCurrentHist(snap.exists() ? snap.data() : null);
      setCurrentChecked(true);
    }, (err) => {
      console.error("Erreur de lecture de la rotation en cours :", err);
      setCurrentChecked(true);
    });
    return () => unsub();
  }, [user?.uid, currentMonday]);

  /* ───── Semaine visée : choisie une fois, puis conservée pendant la session ─────
     Lundi sans rotation validée → rattrapage (on vise AUJOURD'HUI) ; sinon le lundi prochain. */
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!currentChecked) return;
    if (target !== null && target >= currentMonday) return;
    setTarget(dueMonday === currentMonday && !currentHist ? currentMonday : nextMonday);
  }, [currentChecked, target, currentMonday, nextMonday, dueMonday, currentHist]);
  const isCatchUp = target !== null && target <= today;

  /* ───── Choix de la semaine (brouillon ou rotation validée) ───── */
  const [rawPlan, setRawPlan] = useState<WeekPlan>(emptyPlan());
  const [planReady, setPlanReady] = useState(false);
  const [validatedDoc, setValidatedDoc] = useState<any | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('prep');

  useEffect(() => {
    if (!user || !target) return;
    let cancelled = false;
    setPlanReady(false);
    (async () => {
      try {
        const hSnap = await getDoc(doc(db, 'rotations_history', target));
        if (cancelled) return;
        if (hSnap.exists()) {
          const data: any = hSnap.data();
          setValidatedDoc(data);
          setRawPlan(data?.assignments ? planFromDoc(data, 'history') : emptyPlan());
          setHasDraft(false);
          setDirty(false);
          setActiveTab('board');
          return;
        }
        setValidatedDoc(null);
        const dSnap = await getDoc(doc(db, 'rotations_drafts', target));
        if (cancelled) return;
        const draft: any = dSnap.exists() ? dSnap.data() : null;
        // Modifications non enregistrées laissées en quittant la page : elles sont restaurées, jamais perdues.
        let local: WeekPlan | null = null;
        try {
          const raw = window.localStorage.getItem(UNSAVED_KEY(target));
          if (raw) local = JSON.parse(raw) as WeekPlan;
        } catch { local = null; }
        if (local && local.posts && typeof local.posts === 'object') {
          setRawPlan({ ...emptyPlan(), ...local });
          setDirty(true);
          teamInitFor.current = target; // brouillon local restauré : les postes des équipes spéciales ne doivent pas être réécrasés
          notify({ type: 'info', message: 'Modifications non enregistrées restaurées : pensez à enregistrer le brouillon.' });
        } else {
          setRawPlan(draft ? planFromDoc(draft, 'draft') : emptyPlan());
          setDirty(false);
        }
        setHasDraft(!!draft);
        setActiveTab('prep');
      } catch (err) {
        console.error('Erreur de lecture de la rotation :', err);
        showToast('Lecture de la rotation impossible. Réessayez dans un instant.', 'error');
      } finally {
        if (!cancelled) setPlanReady(true);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, user?.uid]);

  /* ───── Personnes de la semaine visée : « poste actuel » = poste tenu la semaine d'avant ───── */
  const baseAssignments: Record<string, string> | null =
    target !== null && target === nextMonday && currentHist?.assignments && typeof currentHist.assignments === 'object' ? currentHist.assignments : null;

  const people: PersonLite[] = useMemo(() => employees.map(e => {
    const fromHistory = baseAssignments && isPoste(baseAssignments[e.id]) ? baseAssignments[e.id] : undefined;
    return toPersonLite({ ...e, currentPost: fromHistory ?? e.currentPost ?? '' });
  }), [employees, baseAssignments]);

  const personById = useMemo(() => new Map(people.map(p => [p.id, p] as const)), [people]);

  const legacyValidated = !!validatedDoc && !validatedDoc.assignments;
  const plan: WeekPlan = useMemo(() => {
    if (!legacyValidated) return rawPlan;
    // ancienne validation : les fiches portent déjà les postes de cette semaine
    const posts: Record<string, Poste | ''> = {};
    employees.forEach(e => { posts[e.id] = isPoste(e.currentPost) ? e.currentPost : ''; });
    return { ...rawPlan, posts: { ...posts, ...rawPlan.posts } };
  }, [rawPlan, legacyValidated, employees]);

  // Postes par défaut des équipes spéciales (semaine neuve) : le poste où se trouvent déjà le plus de leurs membres,
  // pour que personne ne tombe dans « Autres » tant que la secrétaire n'a rien choisi.
  const teamInitFor = useRef<string | null>(null);
  useEffect(() => {
    if (!planReady || loading || !target || !!validatedDoc || hasDraft || teamInitFor.current === target) return;
    teamInitFor.current = target;
    const majority = (members: PersonLite[], fallback: Poste): Poste => {
      const n: Record<Poste, number> = { 'Poste 1': 0, 'Poste 2': 0, 'Poste 3': 0 };
      members.forEach(m => { n[defaultNextPost(m.fonction, m.currentPost)] += 1; });
      let best: Poste = fallback;
      let max = 0;
      POSTES.forEach(po => { if (n[po] > max) { max = n[po]; best = po; } });
      return best;
    };
    setRawPlan(p => ({
      ...p,
      extractionPost: majority(people.filter(isBureMember), p.extractionPost),
      contrePuitsPost: majority(people.filter(isContrePuitsMember), p.contrePuitsPost),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planReady, loading, target, validatedDoc, hasDraft, people]);

  const isValidated = !!validatedDoc;
  const isValidatedRef = useRef(false);
  isValidatedRef.current = isValidated;
  const postsLocked = isValidated || !canWrite;

  /* ───── Vue : semaine visée (modifiable) ou semaine en cours (lecture seule) ───── */
  const canViewCurrent = !!currentHist?.assignments && !!target && currentMonday !== target;
  const [viewMode, setViewMode] = useState<'next' | 'current'>('next');
  const mode: 'next' | 'current' = canViewCurrent ? viewMode : 'next';
  const readOnly = mode === 'current';
  const tab: Tab = readOnly ? (activeTab === 'history' ? 'history' : 'board') : activeTab;

  const board = useMemo(() => buildBoard(people, plan, config), [people, plan, config]);
  const snapshotPeople = useMemo(() => {
    const src = currentHist?.people && typeof currentHist.people === 'object' ? currentHist.people : {};
    return Object.keys(src).map(id => toPersonLite({ id, ...src[id], currentPost: '' }));
  }, [currentHist]);
  const snapshotPlan = useMemo(() => planFromDoc(currentHist, 'history'), [currentHist]);
  const snapshotBoard = useMemo(() => buildBoard(snapshotPeople, snapshotPlan, config), [snapshotPeople, snapshotPlan, config]);

  const view = readOnly
    ? { board: snapshotBoard, people: snapshotPeople, plan: snapshotPlan, monday: currentMonday, validatedAt: currentHist?.validatedAt as string | undefined, doc: currentHist }
    : { board, people, plan, monday: target || nextMonday, validatedAt: validatedDoc?.validatedAt as string | undefined, doc: validatedDoc };

  const tallies = useMemo(() => tallyByPost(people, plan), [people, plan]);
  const warnings = useMemo(
    () => (readOnly || !settingsLoaded ? [] : rotationWarnings(board, people, plan, config)),
    [readOnly, settingsLoaded, board, people, plan, config],
  );
  const manualCount = useMemo(
    () => people.filter(p => postOf(p, plan) !== defaultNextPost(p.fonction, p.currentPost)).length,
    [people, plan],
  );

  /* ───── Modifications ───── */
  const mutate = (fn: (p: WeekPlan) => WeekPlan) => { if (!canWrite) return; setRawPlan(fn); setDirty(true); };

  // Tant que des modifications ne sont pas enregistrées : copie locale (restaurée au retour) + alerte à la fermeture
  useEffect(() => {
    if (!target) return;
    try {
      // Écrite seulement quand il y a des modifications ; effacée par « Enregistrer » et « Valider »
      // (jamais au chargement, sinon la copie serait supprimée avant d'être restaurée).
      if (dirty && !isValidatedRef.current) window.localStorage.setItem(UNSAVED_KEY(target), JSON.stringify(rawPlan));
    } catch { /* stockage local indisponible */ }
  }, [dirty, rawPlan, target]);
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = 'Modifications de la rotation non enregistrées.'; return e.returnValue; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sectorFilter, setSectorFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');

  /** Change le poste de ces personnes (celles qui y sont déjà ne sont pas touchées : leurs engins restent). */
  const changePost = (p: WeekPlan, ids: string[], post: Poste | ''): WeekPlan =>
    applyPostChange(p, ids.filter(id => { const x = personById.get(id); return !x || postOf(x, p) !== post; }), post);
  const setPost = (id: string, value: Poste | '') => mutate(p => changePost(p, [id], value));
  const cyclePost = (id: string, current: Poste | '') => {
    const next: Poste = current === 'Poste 1' ? 'Poste 2' : current === 'Poste 2' ? 'Poste 3' : 'Poste 1';
    setPost(id, next);
  };
  const bulkAssign = (post: Poste) => {
    if (selectedIds.length === 0) { showToast("Cochez d'abord des agents dans la liste.", 'error'); return; }
    mutate(p => changePost(p, selectedIds, post));
    showToast(`${plural(selectedIds.length, 'agent')} placé${selectedIds.length > 1 ? 's' : ''} au ${post}.`);
    setSelectedIds([]);
  };
  const setEngine = (id: string, engine: string) => mutate(p => {
    const engines = { ...p.engines };
    if (engine) engines[id] = engine; else delete engines[id];
    return { ...p, engines };
  });
  const setPump = (pointId: string, pompisteId: string, cellIds: string[]) => mutate(p => {
    const pumps = { ...p.pumps };
    cellIds.forEach(id => { if (pumps[id] === pointId) delete pumps[id]; });
    pumps[pompisteId] = pointId;
    return { ...p, pumps };
  });
  /** Équipe d'extraction BURE N340 (Imiter Est) : tous ses membres passent au poste choisi. */
  const setExtractionPost = (post: Poste) => mutate(p => {
    const ids = people.filter(isBureMember).map(e => e.id);
    return { ...changePost(p, ids, post), extractionPost: post };
  });
  /** Équipe contre-puits : un seul poste par semaine, tous ses membres le rejoignent. */
  const setContrePuitsPost = (post: Poste) => mutate(p => {
    const ids = people.filter(isContrePuitsMember).map(e => e.id);
    return { ...changePost(p, ids, post), contrePuitsPost: post };
  });
  /** Emplacement de l'équipe contre-puits (Imiter 2 · Niveau 300 / Niveau 1070 / Imiter Est). */
  const setContrePuitsSite = (siteId: string) => mutate(p => ({ ...p, contrePuitsSite: siteId }));

  /* ───── Enregistrement ───── */
  const [saving, setSaving] = useState(false);
  const [validating, setValidating] = useState(false);

  const cleanedMaps = () => {
    const byId = new Map(people.map(p => [p.id, p] as const));
    const eng: Record<string, string> = {};
    const pump: Record<string, string> = {};
    Object.keys(plan.engines).forEach(id => { if (byId.get(id)?.fonction === 'CONDUCTEUR_ENGIN') eng[id] = plan.engines[id]; });
    Object.keys(plan.pumps).forEach(id => { if (byId.get(id)?.fonction === 'POMPISTE') pump[id] = plan.pumps[id]; });
    return { engineAssignments: cleanStringMap(eng), pumpAssignments: cleanStringMap(pump) };
  };

  const effectivePosts = () => {
    const out: Record<string, string> = {};
    people.forEach(p => { out[p.id] = postOf(p, plan); });
    return out;
  };

  const save = async () => {
    if (!target || saving || !canWrite) return;
    if (!user?.email) { showToast('Session sans e-mail : reconnectez-vous avant d\'enregistrer.', 'error'); return; }
    setSaving(true);
    try {
      const who = user.email;
      if (isValidated) {
        if (legacyValidated) { showToast("Cette rotation a été validée avec l'ancienne version : elle n'est plus modifiable.", 'error'); return; }
        // Modification et trace : un seul lot (tout ou rien)
        const rotAudit = planAuditOp(who, 'MODIFICATION ROTATION VALIDÉE', 'TOUS LES SECTEURS', target, 'Modification des engins, pompes ou du lieu du Contre-puits après validation de la rotation.');
        const rotBatch = writeBatch(db);
        rotBatch.update(doc(db, 'rotations_history', target), { ...cleanedMaps(), contrePuitsSiteAssigned: resolveContrePuitsSite(plan, config).id, updatedAt: serverIso(), updatedBy: who });
        rotBatch.set(rotAudit.ref, rotAudit.data);
        await rotBatch.commit();
        setValidatedDoc((prev: any) => prev ? { ...prev, ...cleanedMaps(), contrePuitsSiteAssigned: resolveContrePuitsSite(plan, config).id } : prev);
        showToast('Modifications enregistrées dans la rotation validée.');
      } else {
        await setDoc(doc(db, 'rotations_drafts', target), {
          date: target,
          updatedAt: serverIso(),
          updatedBy: who,
          nextPosts: effectivePosts(),
          ...cleanedMaps(),
          extractionPostAssigned: plan.extractionPost,
          contrePuitsPostAssigned: plan.contrePuitsPost,
          contrePuitsSiteAssigned: resolveContrePuitsSite(plan, config).id,
        });
        setHasDraft(true);
        showToast('Brouillon enregistré.');
      }
      try { window.localStorage.removeItem(UNSAVED_KEY(target)); } catch { /* ignore */ }
      setDirty(false);
    } catch (err) {
      console.error('Erreur enregistrement :', err);
      showToast("Enregistrement impossible. Vérifiez la connexion et réessayez.", 'error');
    } finally {
      setSaving(false);
    }
  };

  const validate = async () => {
    if (!target || isValidated || validating || !canWrite) return;
    if (!user?.email) { showToast('Session sans e-mail : reconnectez-vous avant de valider.', 'error'); return; }
    const changes = people
      .map(p => ({ p, from: p.currentPost || '', to: postOf(p, plan) }))
      .filter(c => c.from !== c.to)
      .map(c => ({
        id: c.p.id, matricule: c.p.matricule, name: personName(c.p), fonction: c.p.fonction,
        sector: c.p.sector || 'Non assigné', fromPost: c.from, toPost: c.to,
      }));
    const msg =
      `Valider la rotation de la semaine du lundi ${dateFr(target)} ?\n\n` +
      `- Agents concernés : ${people.length}\n` +
      `- Changements de poste : ${changes.length}\n` +
      `- Postes saisis à la main (différents du cycle automatique) : ${manualCount}\n` +
      `- Sans poste : ${board.sansPoste.length}\n\n` +
      (isCatchUp
        ? 'Nous sommes lundi : la rotation sera appliquée immédiatement aux fiches du personnel.'
        : `Les fiches du personnel changeront de poste le lundi ${dateFr(target)}. Jusque-là, les suggestions de planning restent sur la rotation actuelle.`) +
      '\n\nAprès validation, les postes ne sont plus modifiables (engins, pompage et emplacement contre-puits le restent).';
    if (!(await confirmDialog({ title: 'Valider la rotation ?', message: msg.replace(/^Valider la rotation de la semaine du lundi ([^\n]*?) \?\n\n/, 'Semaine du lundi $1\n\n'), confirmLabel: 'Valider la rotation' }))) return;

    setValidating(true);
    try {
      const who = user.email;
      const snapshot: Record<string, { matricule: string; nom: string; prenom: string; fonction: string; sector: string }> = {};
      people.forEach(p => { snapshot[p.id] = { matricule: p.matricule, nom: p.nom, prenom: p.prenom, fonction: p.fonction, sector: p.sector }; });
      const data = {
        date: target,
        status: 'valide',
        appliedBy: who,
        validatedAt: serverIso(),
        changes,
        talliesScheduled: tallies,
        assignments: effectivePosts(),
        ...cleanedMaps(),
        extractionPostAssigned: plan.extractionPost,
        contrePuitsPostAssigned: plan.contrePuitsPost,
        contrePuitsSiteAssigned: resolveContrePuitsSite(plan, config).id,
        people: snapshot,
        applied: false,
      };
      // Validation et trace : un seul lot (tout ou rien)
      const valAudit = planAuditOp(
        who, 'COMMUTATION ROTATION', 'TOUS LES SECTEURS', target,
        `Validation de la rotation hebdomadaire (${changes.length} changements de poste, ${manualCount} saisies manuelles).`,
      );
      const valBatch = writeBatch(db);
      valBatch.set(doc(db, 'rotations_history', target), data);
      valBatch.set(valAudit.ref, valAudit.data);
      await valBatch.commit();

      let applyError = false;
      if (target <= localDateStr(serverNow())) {
        try { await applyDueRotation(user?.uid || '', who); } catch (err) { console.warn('Application immédiate impossible :', err); applyError = true; }
      }

      const fresh = await getDoc(doc(db, 'rotations_history', target));
      setValidatedDoc(fresh.exists() ? fresh.data() : { ...data });
      try { window.localStorage.removeItem(UNSAVED_KEY(target)); } catch { /* ignore */ }
      setDirty(false);
      setActiveTab('board');
      if (applyError) showToast("Rotation validée, mais les fiches n'ont pas pu être mises à jour : elles le seront à la prochaine ouverture de l'application.", 'error');
      else showToast(isCatchUp ? 'Rotation validée et appliquée.' : `Rotation validée : elle s'appliquera le lundi ${dateFr(target)}.`);
    } catch (err) {
      console.error('Erreur de validation de la rotation :', err);
      showToast('Validation impossible : rien n\'a été modifié. Réessayez.', 'error');
    } finally {
      setValidating(false);
    }
  };

  /* ───── PDF : aperçu, téléchargement, impression ───── */
  const [scope, setScope] = useState<PrintScope>('overview');
  const [previewAt, setPreviewAt] = useState<string | null>(null);
  useEffect(() => {
    if (!previewAt) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreviewAt(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewAt]);
  const [job, setJob] = useState<ExportJob | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const jobRunning = useRef<ExportJob | null>(null);

  const startExport = (mode: 'download' | 'print') => {
    if (job) return;
    let popup: Window | null = null;
    if (mode === 'print') {
      // l'onglet doit être ouvert pendant le clic, sinon le navigateur le bloque
      try {
        popup = window.open('', '_blank');
        popup?.document.write('<p style="font-family:sans-serif;padding:24px">Préparation du PDF…</p>');
      } catch { popup = null; }
    }
    setJob({ mode, scope, popup, generatedAt: serverIso(), board: view.board, monday: view.monday, validatedAt: view.validatedAt });
  };

  useEffect(() => {
    if (!job || jobRunning.current === job) return;
    jobRunning.current = job;
    (async () => {
      try {
        const root = exportRef.current;
        if (!root) throw new Error('Conteneur PDF introuvable');
        const name = rotationPdfFileName(job.monday, job.scope);
        if (job.mode === 'download') {
          await downloadRotationPdf(root, name);
          showToast('PDF téléchargé.');
        } else {
          const r = await printRotationPdf(root, name, job.popup);
          showToast(r === 'printed'
            ? "PDF ouvert dans un nouvel onglet. Si l'impression ne démarre pas, utilisez le bouton imprimante du lecteur."
            : "Le navigateur a bloqué l'onglet : le PDF a été téléchargé. Ouvrez-le pour l'imprimer.");
        }
      } catch (err) {
        console.error('Erreur génération PDF :', err);
        try { job.popup?.close(); } catch { /* ignore */ }
        showToast('Impossible de générer le PDF. Réessayez.', 'error');
      } finally {
        setJob(null);
      }
    })();
  }, [job]);

  /* ───── Liste de préparation ───── */
  const filteredEmployees = employees.filter(emp => {
    const q = searchQuery.toLowerCase();
    const nameMatch = `${emp.nom} ${emp.prenom} ${emp.matricule}`.toLowerCase().includes(q);
    const sectorMatch = sectorFilter === 'ALL' || (emp.sector || 'Non assigné') === sectorFilter;
    const roleMatch = roleFilter === 'ALL' || emp.fonction === roleFilter;
    return nameMatch && sectorMatch && roleMatch;
  });
  const sectorsInList: string[] = Array.from(new Set<string>(employees.map(e => e.sector || 'Non assigné')));
  const rolesInList: string[] = Array.from(new Set<string>(employees.map(e => e.fonction)));
  const allFilteredSelected = filteredEmployees.length > 0 && filteredEmployees.every(e => selectedIds.includes(e.id));

  const ready = !loading && planReady && target !== null;
  const mondayLabel = target ? dateLongFr(target) : '';

  return (
    <div className="space-y-6 relative pb-12">

      {/* Bandeau rouge : rotation due et non validée */}
      {ready && !isValidated && isCatchUp && (
        <div id="monday-alert-banner" className="bg-[#FBF1EC] text-[#8A3B22] p-4 border border-[#F0D9CC] font-black text-xs flex items-center gap-3 rounded-2xl">
          <ShieldAlert className="w-6 h-6 flex-shrink-0 text-[#C1633F]" />
          <div className="flex-1">Nous sommes lundi et la rotation de cette semaine n'est pas validée. Validez-la maintenant : elle s'applique immédiatement aux fiches du personnel.</div>
        </div>
      )}
      {ready && !isValidated && !isCatchUp && dueMonday === target && (
        <div className="bg-amber-50 text-amber-900 p-4 border border-amber-300 font-bold text-xs flex items-center gap-3 rounded-2xl">
          <CalendarDays className="w-5 h-5 flex-shrink-0 text-amber-700" />
          <div className="flex-1">Rotation de la semaine prochaine : validez-la, imprimez le PDF et affichez-le pour que les équipes sachent leur poste dès le lundi.</div>
        </div>
      )}

      {/* En-tête */}
      <div id="unified-planning-banner" className="photo-banner p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden">
        {/* Photo de la bannière (rotation : relève à la cage) + voile sombre */}
        <PhotoBannerBg name="rotation" pos="62% 40%" />
        <div className="relative z-10 w-full flex flex-col items-center justify-center text-center gap-6 md:items-stretch md:text-left md:justify-between md:min-h-[364px]">
          <div className="flex flex-col justify-center items-center text-center space-y-3.5 max-w-3xl px-2 mx-auto w-full md:items-start md:text-left md:mx-0 md:max-w-[620px] md:px-0">
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            <h1 className="gold-title my-1 select-none text-[15px] sm:text-lg md:text-[20px] lg:text-[22px] tracking-[0.06em] whitespace-normal sm:whitespace-nowrap leading-none text-center md:text-left md:text-[30px] md:leading-[1.05] md:whitespace-normal">
              ROTATION<br className="hidden md:block" /> DES POSTES
            </h1>
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            <p className="uppercase tracking-[0.2em] my-1.5 block text-[9px] md:text-[10px] font-extrabold text-slate-700 text-center md:text-left">
              HYDROMINES • Rotation hebdomadaire des équipes
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1.5 w-full md:justify-start">
              <div className="inline-flex items-center gap-2 bg-white/90 border border-[#E2C675] px-3 py-1.5 rounded-xl shadow-sm">
                <CalendarDays className="w-4 h-4 text-[#C9962E]" />
                <span className="text-[11px] font-black text-[#7C6A3E] tracking-wide">
                  {readOnly ? 'Semaine en cours' : 'Semaine'} du <strong>{readOnly ? dateLongFr(currentMonday) : mondayLabel}</strong>
                </span>
              </div>
              {!readOnly && hasDraft && !isValidated && (
                <span className="inline-flex items-center bg-[#FDF6E7] text-[#9C7A3A] font-black text-[10px] uppercase tracking-wider px-2.5 py-1.5 rounded-xl border border-[#F1E0B8]">
                  Brouillon chargé
                </span>
              )}
              {view.doc && view.validatedAt && (
                <span className="inline-flex items-center gap-1.5 bg-[#F1F7F1] text-[#2E6B47] font-black text-[10px] uppercase tracking-wider px-2.5 py-1.5 rounded-xl border border-[#DCEBDD]">
                  <Check className="w-3.5 h-3.5" />
                  Validée le {dateTimeFr(view.validatedAt)}
                  {view.doc.applied === false && ` · s'applique le ${dateFr(view.monday)}`}
                </span>
              )}
            </div>
            {canViewCurrent && (
              <div className="inline-flex rounded-xl overflow-hidden border border-[#E2C675] bg-white/90 text-[11px] font-black uppercase tracking-wide">
                <button type="button" onClick={() => setViewMode('next')} className={`px-3.5 py-1.5 cursor-pointer ${mode === 'next' ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white' : 'text-[#7C6A3E] hover:bg-[#FCF3E3]'}`}>Semaine prochaine</button>
                <button type="button" onClick={() => setViewMode('current')} className={`px-3.5 py-1.5 cursor-pointer ${mode === 'current' ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white' : 'text-[#7C6A3E] hover:bg-[#FCF3E3]'}`}>Semaine en cours</button>
              </div>
            )}
          </div>

          {!readOnly && !canWrite && (
            <p className="text-[11px] font-bold text-[#7C6A3E] bg-white/90 border border-[#E2C675] rounded-xl px-3 py-1.5">Consultation seule : la rotation est préparée et validée par le secrétariat, les responsables ou l'administrateur.</p>
          )}
          {!readOnly && canWrite && (
            <div className="flex flex-wrap items-center justify-center gap-3 w-full mx-auto md:justify-start">
              {!(isValidated && legacyValidated) && (
                <button
                  type="button"
                  onClick={save}
                  disabled={!ready || saving}
                  className={`flex items-center gap-2 px-4 py-3 rounded-xl border border-gray-200 shadow-sm text-xs font-black uppercase tracking-wider transition-all ${
                    !ready || saving ? 'bg-gray-100 text-gray-400 cursor-not-allowed' : 'bg-white hover:bg-gray-50 text-gray-800 cursor-pointer'
                  }`}
                  title={isValidated ? "Enregistrer les engins, le pompage et l'emplacement contre-puits" : 'Enregistrer comme brouillon'}
                >
                  <Save className="w-4 h-4 text-sky-600" />
                  {saving ? 'Enregistrement…' : isValidated ? 'Enregistrer les modifications' : 'Enregistrer le brouillon'}
                  {dirty && !saving && <span className="w-2 h-2 rounded-full bg-amber-500" title="Modifications non enregistrées" />}
                </button>
              )}
              {isValidated ? (
                <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3.5 rounded-xl font-black uppercase tracking-wide text-[11px]">
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>Rotation validée</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={validate}
                  disabled={!ready || validating || employees.length === 0}
                  className={`flex items-center gap-2 px-5 py-3.5 rounded-xl shadow-md text-xs font-black uppercase tracking-widest transition-all border ${
                    !ready || validating || employees.length === 0
                      ? 'bg-neutral-100 text-neutral-400 border-neutral-200 cursor-not-allowed'
                      : 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white border-[#b8860b]/30 cursor-pointer'
                  }`}
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  {validating ? 'Validation…' : `Valider la rotation (${plural(employees.length, 'agent')})`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Indicateurs */}
      {!readOnly && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard icon={<Users className="w-5 h-5" />} value={employees.length} label="Agents en rotation" />
          <StatCard icon={<Sliders className="w-5 h-5" />} value={manualCount} label="Postes saisis à la main" />
          {(() => {
            const n1 = people.filter(p => p.currentPost === 'Poste 1').length;
            const n2 = people.filter(p => p.currentPost === 'Poste 2').length;
            const n3 = people.filter(p => p.currentPost === 'Poste 3').length;
            const none = people.length - n1 - n2 - n3;
            // Les agents sans poste actuel sont comptés à part : la somme retombe toujours sur l'effectif
            return (
              <KpiCard
                icon={<CheckCircle2 className="w-5 h-5" />}
                value={`${n1} / ${n2} / ${n3}`}
                label="Répartition actuelle (P1 / P2 / P3)"
                note={none > 0 ? `+ ${plural(none, 'agent')} sans poste actuel (non configuré${none > 1 ? 's' : ''})` : `${plural(people.length, 'agent')} au total`}
                tone={none > 0 ? 'warn' : 'neutral'}
              />
            );
          })()}
        </div>
      )}

      {/* Équilibre des postes + points à contrôler */}
      {!readOnly && ready && (
        <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {POSTES.map(po => {
              const t = tallies[po];
              const chip = (label: string, n: number, warn = false) => (
                <span key={label} className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold ${warn && n === 0 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                  {label} <span className="font-mono font-black">{n}</span>
                </span>
              );
              return (
                <div key={po} className="border border-gray-100 rounded-xl p-3.5 bg-gray-50/50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-gray-950 tracking-wider">{po}</span>
                    <span className="text-xs font-mono font-black text-sky-700 bg-sky-50 border border-sky-200 rounded px-2">{plural(t.total, 'agent')}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {chip('Chefs', t.chefs, true)}
                    {chip('Mineurs', t.mineurs, true)}
                    {chip('Aides', t.aides)}
                    {chip('Conducteurs', t.conducteurs, true)}
                    {chip('Pompistes', t.pompistes)}
                  </div>
                </div>
              );
            })}
          </div>
          {warnings.length > 0 && (
            <details className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900" open={warnings.length <= 4}>
              <summary className="font-black cursor-pointer flex items-center gap-2 select-none">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                {warnings.length} point{warnings.length > 1 ? 's' : ''} à contrôler (non bloquant)
              </summary>
              <ul className="mt-2 space-y-1 list-disc pl-6 font-semibold">
                {warnings.map(w => (<li key={w.key}>{w.text}</li>))}
              </ul>
            </details>
          )}
        </div>
      )}

      {/* Onglets */}
      <div className="flex border-b border-gray-200 gap-2 pb-1">
        {!readOnly && (
          <button
            type="button"
            onClick={() => setActiveTab('prep')}
            className={`px-4 py-2.5 text-xs font-black uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              tab === 'prep' ? 'border-[#C9962E] text-[#7C6A3E] bg-[#FFF8E1]/60 rounded-t-lg' : 'border-transparent text-gray-500 hover:text-gray-950 bg-transparent'
            }`}
          >
            Préparation des équipes
          </button>
        )}
          <button
            type="button"
            onClick={() => setActiveTab('board')}
            className={`px-4 py-2.5 text-xs font-black uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              tab === 'board' ? 'border-[#C9962E] text-[#7C6A3E] bg-[#FFF8E1]/60 rounded-t-lg' : 'border-transparent text-gray-500 hover:text-gray-950 bg-transparent'
            }`}
          >
            Tableau officiel
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2.5 text-xs font-black uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              tab === 'history' ? 'border-[#C9962E] text-[#7C6A3E] bg-[#FFF8E1]/60 rounded-t-lg' : 'border-transparent text-gray-500 hover:text-gray-950 bg-transparent'
            }`}
          >
            Historique 8 semaines
          </button>
      </div>

      {!ready ? (
        <div className="bg-white border border-gray-200 rounded-2xl p-12 text-center text-gray-400 font-bold uppercase text-xs tracking-wider flex flex-col items-center gap-2">
          <RefreshCw className="w-5 h-5 text-[#C9962E] animate-spin" />
          <span>Chargement de la rotation…</span>
        </div>
      ) : tab === 'history' ? (
        <Suspense fallback={<div className="bg-white border border-gray-200 rounded-2xl p-12 text-center text-gray-400 font-bold uppercase text-xs">Chargement…</div>}>
          <RotationHistoryMatrix
            people={people}
            currentMonday={currentMonday}
            upcoming={validatedDoc?.assignments && target && target > currentMonday ? { monday: target, assignments: validatedDoc.assignments } : null}
          />
        </Suspense>
      ) : tab === 'board' ? (
        <div className="bg-white border border-gray-200 rounded-3xl p-5 md:p-6 shadow-sm space-y-5">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center border-b border-gray-100 pb-4 gap-4">
            <div>
              <h3 className="text-base font-black uppercase text-slate-900 tracking-wider">Tableau officiel • semaine du {dateFr(view.monday)}</h3>
              <p className="text-xs text-slate-500 font-semibold mt-0.5">
                {readOnly
                  ? 'Rotation en cours (lecture seule).'
                  : "Choisissez ici l'engin de chaque conducteur, le pompiste de chaque point de pompage, et le poste et l'emplacement des équipes spéciales."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={scope}
                onChange={e => setScope(e.target.value as PrintScope)}
                className="px-3 py-2 border border-gray-300 rounded-xl text-xs font-black text-gray-700 bg-white focus:outline-none cursor-pointer"
                aria-label="Contenu du PDF"
              >
                <option value="overview">Vue d'ensemble (1 page)</option>
                <option value="full">Dossier complet (5 pages)</option>
              </select>
              <button
                type="button"
                onClick={() => setPreviewAt(serverIso())}
                className="px-3.5 py-2 bg-white text-slate-800 border border-gray-300 hover:bg-gray-50 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4" /> Aperçu
              </button>
              <button
                type="button"
                onClick={() => startExport('download')}
                disabled={!!job}
                className="px-3.5 py-2 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white disabled:opacity-50 disabled:cursor-not-allowed rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Download className="w-4 h-4" /> {job?.mode === 'download' ? 'Génération…' : 'Télécharger PDF'}
              </button>
              <button
                type="button"
                onClick={() => startExport('print')}
                disabled={!!job}
                className="px-3.5 py-2 bg-white text-[#5B4A2A] border border-[#E2C675] hover:bg-[#FCF3E3] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                <Printer className="w-4 h-4" /> {job?.mode === 'print' ? 'Préparation…' : 'Imprimer'}
              </button>
            </div>
          </div>

          <RotationBoardTables
            board={view.board}
            people={view.people}
            plan={view.plan}
            config={config}
            readOnly={readOnly || !canWrite}
            postsLocked={postsLocked}
            onEngine={setEngine}
            onPump={setPump}
            onExtractionPost={setExtractionPost}
            onContrePuitsPost={setContrePuitsPost}
            onContrePuitsSite={setContrePuitsSite}
          />
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
          {isValidated && (
            <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-bold text-emerald-800">
              Rotation validée : les postes sont verrouillés. Les engins, le pompage et l'emplacement contre-puits se modifient dans le tableau officiel.
            </div>
          )}
          <div className="p-4 bg-gray-50/70 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Rechercher nom, prénom, matricule…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-1.5 border border-gray-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-gray-950 focus:border-gray-950 transition-all bg-white"
                />
                {searchQuery && (
                  <button type="button" onClick={() => setSearchQuery('')} className="absolute right-3 top-2.5 text-gray-400 hover:text-gray-950 cursor-pointer bg-transparent border-0" aria-label="Effacer la recherche">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <select value={sectorFilter} onChange={e => setSectorFilter(e.target.value)} className="px-3 py-1.5 border border-gray-200 rounded-xl text-xs font-black text-gray-700 bg-white focus:outline-none cursor-pointer">
                <option value="ALL">Tous les secteurs</option>
                {sectorsInList.map(sec => (<option key={sec} value={sec}>{sec}</option>))}
              </select>
              <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} className="px-3 py-1.5 border border-gray-200 rounded-xl text-xs font-black text-gray-700 bg-white focus:outline-none cursor-pointer">
                <option value="ALL">Toutes les fonctions</option>
                {rolesInList.map(role => (<option key={role} value={role}>{getRoleLabel(role)}</option>))}
              </select>
            </div>

            {selectedIds.length > 0 && !postsLocked && (
              <div className="bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[10px] font-black uppercase tracking-wider">
                <span className="text-amber-800">{selectedIds.length > 1 ? `Placer les ${selectedIds.length} sélectionnés` : 'Placer le sélectionné'} :</span>
                <div className="flex gap-1">
                  {POSTES.map(po => (
                    <button key={po} type="button" onClick={() => bulkAssign(po)} className="px-2 py-1 bg-white hover:bg-gray-100 border border-gray-200 rounded text-[10px] font-bold text-gray-800 cursor-pointer">{po}</button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="overflow-x-auto bg-white">
            {filteredEmployees.length === 0 ? (
              <div className="p-12 text-center text-gray-400 font-bold uppercase text-xs">Aucun collaborateur trouvé pour les filtres actifs.</div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-neutral-50/70 border-b border-gray-200">
                    <th className="p-3 w-12 text-center">
                      <input
                        type="checkbox"
                        disabled={postsLocked}
                        checked={allFilteredSelected}
                        onChange={() => setSelectedIds(allFilteredSelected ? [] : filteredEmployees.map(e => e.id))}
                        className="rounded accent-sky-600 cursor-pointer"
                        aria-label="Tout sélectionner"
                      />
                    </th>
                    <th className="p-3 text-[10px] font-black uppercase text-gray-700">Matricule</th>
                    <th className="p-3 text-[10px] font-black uppercase text-gray-700">Nom et prénom</th>
                    <th className="p-3 text-[10px] font-black uppercase text-gray-700">Fonction</th>
                    <th className="p-3 text-[10px] font-black uppercase text-gray-700">Secteur</th>
                    <th className="p-3 text-[10px] font-black uppercase text-gray-700 text-center">Poste actuel</th>
                    <th className="p-3 text-[10px] font-black uppercase text-gray-700 text-center">Poste de la semaine</th>
                    <th className="p-3 text-[10px] font-black uppercase text-gray-700 text-center">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredEmployees.map(employee => {
                    const p = personById.get(employee.id);
                    if (!p) return null;
                    const base = p.currentPost || '';
                    const toPost = postOf(p, plan);
                    const hasChange = base !== toPost;
                    const isOverridden = toPost !== defaultNextPost(p.fonction, base);
                    const isSelected = selectedIds.includes(employee.id);
                    return (
                      <tr key={employee.id} className={`transition-colors ${isSelected ? 'bg-amber-50/30' : hasChange ? 'bg-[#00BFFF]/5 hover:bg-[#00BFFF]/10' : 'hover:bg-neutral-50/50'}`}>
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            disabled={postsLocked}
                            checked={isSelected}
                            onChange={() => setSelectedIds(prev => prev.includes(employee.id) ? prev.filter(x => x !== employee.id) : [...prev, employee.id])}
                            className="rounded accent-sky-600 cursor-pointer"
                            aria-label={`Sélectionner ${personName(employee)}`}
                          />
                        </td>
                        <td className="p-3 font-mono font-bold text-[#8B0000] text-xs">{employee.matricule}</td>
                        <td className="p-3 font-black uppercase text-xs text-slate-800">{personName(employee)}</td>
                        <td className="p-3 text-xs">
                          <span className="font-semibold text-gray-600 bg-gray-100/70 border border-gray-100 px-2 py-0.5 rounded text-[10px] uppercase">{getRoleLabel(employee.fonction)}</span>
                        </td>
                        <td className="p-3">
                          <span className={`inline-block px-2 py-0.5 border rounded-full text-[10px] font-bold ${sectorBadge(employee.sector, employee.fonction)}`}>
                            {PARC_FUNCTIONS.includes(employee.fonction) ? 'Parc Hydromines' : (employee.sector || 'Non assigné')}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          {base ? (
                            <span className="inline-block px-2.5 py-1 bg-gray-100 text-gray-800 font-black text-[10px] uppercase rounded-lg border border-gray-200">{base}</span>
                          ) : (
                            <span className="inline-block px-2 py-1 bg-amber-50 text-amber-700 text-[10px] font-bold uppercase rounded border border-amber-200">Non configuré</span>
                          )}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <select
                              value={toPost}
                              disabled={postsLocked}
                              onChange={e => setPost(employee.id, e.target.value as Poste | '')}
                              className="bg-white border border-gray-200 px-2.5 py-1 text-[11px] rounded-lg font-black uppercase text-gray-800 outline-none focus:ring-1 focus:ring-sky-600 cursor-pointer disabled:bg-gray-100 disabled:cursor-not-allowed"
                              aria-label={`Poste de ${personName(employee)}`}
                            >
                              <option value="">Sans poste</option>
                              {POSTES.map(po => (<option key={po} value={po}>{po}</option>))}
                            </select>
                            {!postsLocked && (
                              <button
                                type="button"
                                onClick={() => cyclePost(employee.id, toPost)}
                                className="p-1 text-slate-400 hover:text-sky-600 bg-slate-50 hover:bg-slate-100 rounded border border-gray-200 cursor-pointer"
                                title="Passer au poste suivant"
                                aria-label={`Poste suivant pour ${personName(employee)}`}
                              >
                                <RefreshCw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          {isOverridden ? (
                            <span className="inline-flex items-center text-[9px] bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full font-black uppercase tracking-wider">Saisie manuelle</span>
                          ) : hasChange ? (
                            <span className="inline-flex items-center text-[9px] bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded-full font-black uppercase tracking-wider gap-0.5">
                              <ArrowRight className="w-3 h-3" /> Cycle auto
                            </span>
                          ) : (
                            <span className="inline-block text-[9px] bg-neutral-100 text-neutral-500 px-2 py-0.5 rounded-full font-bold uppercase">Inchangé</span>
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
      )}

      {/* Aperçu A4 */}
      {previewAt && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-sm flex items-stretch justify-center p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Aperçu du PDF" onClick={() => setPreviewAt(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-gray-200 bg-white">
              <div className="text-sm font-black uppercase tracking-wider text-slate-900">
                Aperçu • {scope === 'overview' ? "vue d'ensemble (1 page)" : 'dossier complet (5 pages)'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={scope} onChange={e => setScope(e.target.value as PrintScope)} className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs font-black text-gray-700 bg-white cursor-pointer" aria-label="Contenu du PDF">
                  <option value="overview">Vue d'ensemble (1 page)</option>
                  <option value="full">Dossier complet (5 pages)</option>
                </select>
                <button type="button" onClick={() => startExport('download')} disabled={!!job} className="px-3 py-1.5 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white disabled:opacity-50 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer">
                  <Download className="w-4 h-4" /> Télécharger PDF
                </button>
                <button type="button" onClick={() => startExport('print')} disabled={!!job} className="px-3 py-1.5 bg-white text-[#5B4A2A] border border-[#E2C675] hover:bg-[#FCF3E3] disabled:opacity-50 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer">
                  <Printer className="w-4 h-4" /> Imprimer
                </button>
                <button type="button" onClick={() => setPreviewAt(null)} className="px-3 py-1.5 bg-white text-slate-700 border border-gray-300 hover:bg-gray-50 rounded-lg text-xs font-black uppercase cursor-pointer" title="Fermer (Échap)">Fermer</button>
              </div>
            </div>
            <PreviewPages board={view.board} monday={view.monday} validatedAt={view.validatedAt} generatedAt={previewAt} scope={scope} />
          </div>
        </div>
      )}

      {/* Pages A4 cachées, uniquement le temps de la génération du PDF */}
      {job && (
        <div data-rot-export aria-hidden="true" ref={exportRef} style={{ position: 'fixed', left: -20000, top: 0, width: PAGE_W, pointerEvents: 'none' }}>
          <RotationPrintPages board={job.board} monday={job.monday} validatedAt={job.validatedAt} generatedAt={job.generatedAt} scope={job.scope} />
        </div>
      )}
    </div>
  );
};
