import React from 'react';
import { Bell, Mail, Check, X, Clock, Users, ShieldAlert, Loader2 } from 'lucide-react';
import { collection, collectionGroup, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { actorFromAuth } from '../lib/auditTrail';
import {
  APPROVAL_TYPE_LABEL,
  ApprovalRequest,
  approveApprovalRequest,
  approvePlanningUnlock,
  formatDateTimeFr,
  rejectApprovalRequest,
  rejectPlanningUnlock,
  UNLOCK_WINDOW_MS,
} from '../lib/approvals';
import { serverNow } from '../lib/serverClock';

interface PlanningReq {
  id: string;
  refPath: string;
  dateId: string;
  requestedBy?: string;
  requestedByUid?: string;
  requestedAt?: string;
  reason?: string;
  status: string;
  approvedBy?: string;
  reopenUntil?: string;
  rejectReason?: string;
  rejectedAt?: string;
}

type Item =
  | { kind: 'planning'; key: string; at: string; data: PlanningReq }
  | { kind: 'approval'; key: string; at: string; data: ApprovalRequest };

const niceDate = (id: string) => (/^\d{4}-\d{2}-\d{2}$/.test(id) ? id.split('-').reverse().join('/') : id);

const seenKey = (uid: string) => `hm_seen_decisions_${uid}`;
const readSeen = (uid: string): string[] => {
  try { return JSON.parse(localStorage.getItem(seenKey(uid)) || '[]'); } catch { return []; }
};
const writeSeen = (uid: string, keys: string[]) => {
  try { localStorage.setItem(seenKey(uid), JSON.stringify(keys.slice(-200))); } catch { /* stockage indisponible : sans conséquence */ }
};

export const HeaderNotifications: React.FC<{
  setActiveTab: (tab: string) => void;
  unreadMessages: number;
  pendingAccounts: number;
}> = ({ setActiveTab, unreadMessages, pendingAccounts }) => {
  const { user, profile } = useAuth();
  const role = profile?.role || '';
  const isDecider = role === 'admin' || role === 'direction';
  const uid = user?.uid || '';

  const [planningReqs, setPlanningReqs] = React.useState<PlanningReq[]>([]);
  const [approvalReqs, setApprovalReqs] = React.useState<ApprovalRequest[]>([]);
  const [open, setOpen] = React.useState(false);
  const [seen, setSeen] = React.useState<string[]>([]);
  const [confirmingKey, setConfirmingKey] = React.useState<string | null>(null);
  const [rejectingKey, setRejectingKey] = React.useState<string | null>(null);
  const [rejectText, setRejectText] = React.useState('');
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [, setTick] = React.useState(0);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => { if (uid) setSeen(readSeen(uid)); }, [uid]);

  // Demandes de déverrouillage de planification (sous-collections). Sans filtre serveur : aucun index
  // de groupe de collections nécessaire ; le tri se fait ici.
  React.useEffect(() => {
    if (!user || !role || role === 'pending') { setPlanningReqs([]); return; }
    const unsub = onSnapshot(collectionGroup(db, 'modification_requests'), (snap) => {
      setPlanningReqs(snap.docs.map((d) => ({
        id: d.id,
        refPath: d.ref.path,
        dateId: d.ref.parent.parent?.id || '',
        ...(d.data() as any),
      })));
    }, (err) => console.warn('Notifications : demandes de planification indisponibles', err));
    return () => unsub();
  }, [user, role]);

  // Demandes génériques : le décideur voit tout, le terrain ne voit que les siennes.
  React.useEffect(() => {
    if (!user || !role || role === 'pending') { setApprovalReqs([]); return; }
    // Décideur : les 100 demandes les plus récentes seulement (la liste ne grossit plus avec les années ; le tri
    // sur un seul champ n'a besoin d'aucun index composite). Terrain : uniquement SES demandes (peu nombreuses).
    const q = isDecider
      ? query(collection(db, 'approval_requests'), orderBy('requestedAt', 'desc'), limit(100))
      : query(collection(db, 'approval_requests'), where('requestedByUid', '==', uid));
    const unsub = onSnapshot(q, (snap) => {
      setApprovalReqs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as ApprovalRequest)));
    }, (err) => console.warn('Notifications : demandes d\'approbation indisponibles', err));
    return () => unsub();
  }, [user, role, isDecider, uid]);

  // Rafraîchit les compteurs « expire à … » sans rechargement.
  React.useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const pendingItems: Item[] = React.useMemo(() => {
    if (!isDecider) return [];
    const list: Item[] = [
      ...planningReqs.filter((r) => r.status === 'pending').map((r) => ({ kind: 'planning' as const, key: `p:${r.refPath}`, at: r.requestedAt || '', data: r })),
      ...approvalReqs.filter((r) => r.status === 'pending').map((r) => ({ kind: 'approval' as const, key: `a:${r.id}`, at: r.requestedAt || '', data: r })),
    ];
    return list.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());
  }, [isDecider, planningReqs, approvalReqs]);

  // Décisions reçues (pour le terrain) : ses propres demandes déjà traitées, les 14 derniers jours.
  const decisionItems: Item[] = React.useMemo(() => {
    const limit = serverNow() - 14 * 24 * 60 * 60 * 1000;
    const list: Item[] = [
      ...planningReqs
        .filter((r) => r.requestedByUid === uid && r.status !== 'pending')
        .map((r) => ({ kind: 'planning' as const, key: `p:${r.refPath}:${r.status}`, at: r.rejectedAt || r.reopenUntil || r.requestedAt || '', data: r })),
      ...approvalReqs
        .filter((r) => r.requestedByUid === uid && r.status !== 'pending')
        .map((r) => ({ kind: 'approval' as const, key: `a:${r.id}:${r.status}`, at: r.decidedAt || r.requestedAt || '', data: r })),
    ].filter((i) => new Date(i.at || 0).getTime() > limit || (i.kind === 'planning' && i.data.status === 'approved'));
    return list.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());
  }, [planningReqs, approvalReqs, uid]);

  const ownPending: Item[] = React.useMemo(() => {
    if (isDecider) return [];
    return [
      ...planningReqs.filter((r) => r.requestedByUid === uid && r.status === 'pending').map((r) => ({ kind: 'planning' as const, key: `p:${r.refPath}`, at: r.requestedAt || '', data: r })),
      ...approvalReqs.filter((r) => r.requestedByUid === uid && r.status === 'pending').map((r) => ({ kind: 'approval' as const, key: `a:${r.id}`, at: r.requestedAt || '', data: r })),
    ];
  }, [isDecider, planningReqs, approvalReqs, uid]);

  // Décisions qui arrivent pendant que le panneau est ouvert : elles sont lues, le compteur ne reste pas bloqué.
  React.useEffect(() => {
    if (!open || !uid || decisionItems.length === 0) return;
    const missing = decisionItems.map((i) => i.key).filter((k) => !seen.includes(k));
    if (missing.length === 0) return;
    const merged = Array.from(new Set([...seen, ...missing]));
    setSeen(merged);
    writeSeen(uid, merged);
  }, [open, uid, decisionItems, seen]);

  const unseenDecisions = decisionItems.filter((i) => !seen.includes(i.key)).length;
  const bellCount = isDecider ? pendingItems.length + (pendingAccounts > 0 ? 1 : 0) : unseenDecisions;

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    setFeedback(null);
    setConfirmingKey(null);
    setRejectingKey(null);
    if (next && uid && decisionItems.length > 0) {
      const merged = Array.from(new Set([...seen, ...decisionItems.map((i) => i.key)]));
      setSeen(merged);
      writeSeen(uid, merged);
    }
  };

  if (!user || !role || role === 'pending') return null;
  const actor = actorFromAuth(user, profile);

  const approve = async (item: Item) => {
    setBusyKey(item.key);
    setFeedback(null);
    try {
      if (item.kind === 'planning') {
        const until = await approvePlanningUnlock(
          { refPath: item.data.refPath, dateId: item.data.dateId, requestedBy: item.data.requestedBy, reason: item.data.reason },
          actor
        );
        setFeedback({ type: 'ok', text: `Approuvé. Modification de la planification du ${niceDate(item.data.dateId)} autorisée jusqu'au ${formatDateTimeFr(until)}.` });
      } else {
        const res = await approveApprovalRequest(item.data, actor);
        setFeedback(res.outcome === 'executed'
          ? { type: 'ok', text: 'Approuvé et exécuté.' }
          : { type: 'ok', text: 'Cette demande est devenue sans objet (élément déjà modifié). Rien n\'a été supprimé.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'L\'approbation a échoué. Rien n\'a été modifié.' });
    } finally {
      setBusyKey(null);
      setConfirmingKey(null);
    }
  };

  const reject = async (item: Item) => {
    if (!rejectText.trim()) { setFeedback({ type: 'err', text: 'Le motif du refus est obligatoire.' }); return; }
    setBusyKey(item.key);
    setFeedback(null);
    try {
      if (item.kind === 'planning') {
        await rejectPlanningUnlock({ refPath: item.data.refPath, dateId: item.data.dateId, requestedBy: item.data.requestedBy }, actor, rejectText);
      } else {
        await rejectApprovalRequest(item.data, actor, rejectText);
      }
      setFeedback({ type: 'ok', text: 'Demande refusée. Rien n\'a été modifié.' });
      setRejectText('');
      setRejectingKey(null);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Le refus a échoué.' });
    } finally {
      setBusyKey(null);
    }
  };

  const titleOf = (item: Item) =>
    item.kind === 'planning'
      ? `Déverrouillage de la planification du ${niceDate(item.data.dateId)}`
      : `${APPROVAL_TYPE_LABEL[item.data.type]} — ${item.data.targetLabel}`;

  const effectOf = (item: Item) => {
    if (item.kind === 'planning') {
      return `La modification de cette planification sera autorisée pendant 24 h, jusqu'au ${formatDateTimeFr(serverNow() + UNLOCK_WINDOW_MS)} (heure exacte de votre approbation + 24 h).`;
    }
    if (item.data.type === 'delete_failed_blast') {
      return 'Le tir raté sera supprimé définitivement (une copie reste dans le journal d\'audit).';
    }
    if (item.data.type === 'unseal_register') {
      return `Le registre du ${niceDate(item.data.targetId)} sera descellé tout de suite : le terrain pourra le corriger puis le sceller à nouveau. Le motif et l'ancien état restent dans le journal d'audit.`;
    }
    return `Le mois ${item.data.targetId} sera rouvert : plannings et registres redeviendront modifiables.`;
  };

  const requesterOf = (item: Item) =>
    item.kind === 'planning' ? item.data.requestedBy || '—' : item.data.requestedByName || item.data.requestedBy || '—';

  const reasonOf = (item: Item) => (item.kind === 'planning' ? item.data.reason : item.data.reason) || '—';

  const renderPending = (item: Item) => {
    const busy = busyKey === item.key;
    return (
      <div key={item.key} className="p-3 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2">
        <div className="text-[11px] font-black uppercase tracking-wide text-slate-800 leading-snug">{titleOf(item)}</div>
        <div className="text-[10px] text-slate-500 font-semibold">
          Demandé par <strong className="text-slate-700">{requesterOf(item)}</strong>
          {item.at ? <> · {formatDateTimeFr(item.at)}</> : null}
        </div>
        <div className="text-[11px] text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
          <span className="text-[9px] font-black uppercase text-slate-400 block">Motif</span>{reasonOf(item)}
        </div>

        {confirmingKey === item.key ? (
          <div className="space-y-2">
            <p className="text-[10.5px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">{effectOf(item)}</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => setConfirmingKey(null)} className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase cursor-pointer disabled:opacity-50">Retour</button>
              <button type="button" disabled={busy} onClick={() => approve(item)} className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase cursor-pointer flex items-center justify-center gap-1 disabled:opacity-60">
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} Confirmer l'approbation
              </button>
            </div>
          </div>
        ) : rejectingKey === item.key ? (
          <div className="space-y-2">
            <textarea
              value={rejectText}
              onChange={(e) => setRejectText(e.target.value)}
              rows={2}
              placeholder="Motif du refus (obligatoire)"
              className="w-full text-[11px] border border-slate-300 rounded-lg p-2 outline-none focus:border-rose-500"
            />
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => { setRejectingKey(null); setRejectText(''); }} className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black uppercase cursor-pointer disabled:opacity-50">Retour</button>
              <button type="button" disabled={busy} onClick={() => reject(item)} className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-black uppercase cursor-pointer flex items-center justify-center gap-1 disabled:opacity-60">
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />} Confirmer le refus
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button type="button" onClick={() => { setRejectingKey(item.key); setConfirmingKey(null); setRejectText(''); setFeedback(null); }} className="flex-1 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-[10px] font-black uppercase cursor-pointer flex items-center justify-center gap-1"><X className="w-3.5 h-3.5" /> Refuser</button>
            <button type="button" onClick={() => { setConfirmingKey(item.key); setRejectingKey(null); setFeedback(null); }} className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black uppercase cursor-pointer flex items-center justify-center gap-1"><Check className="w-3.5 h-3.5" /> Approuver</button>
          </div>
        )}
      </div>
    );
  };

  const renderDecision = (item: Item) => {
    const status = item.data.status;
    const approved = status === 'approved';
    const obsolete = status === 'obsolete';
    const reopenUntil = item.kind === 'planning' ? item.data.reopenUntil : undefined;
    const expired = reopenUntil ? new Date(reopenUntil).getTime() <= serverNow() : false;
    const tone = approved ? 'border-emerald-200 bg-emerald-50/60' : obsolete ? 'border-slate-200 bg-slate-50' : 'border-rose-200 bg-rose-50/60';
    return (
      <div key={item.key} className={`p-3 rounded-xl border ${tone} space-y-1`}>
        <div className="text-[11px] font-black uppercase tracking-wide text-slate-800 leading-snug">{titleOf(item)}</div>
        <div className={`text-[10.5px] font-black uppercase ${approved ? 'text-emerald-700' : obsolete ? 'text-slate-500' : 'text-rose-700'}`}>
          {approved ? 'Approuvée' : obsolete ? 'Sans objet' : 'Refusée'}
        </div>
        {reopenUntil && approved && (
          <div className="text-[10.5px] font-semibold text-slate-700 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {expired ? 'Fenêtre expirée le ' : 'Modification autorisée jusqu\'au '}<strong>{formatDateTimeFr(reopenUntil)}</strong>
          </div>
        )}
        {status === 'rejected' && (
          <div className="text-[10.5px] text-slate-600">Motif : {(item.data as any).rejectReason || 'Non précisé'}</div>
        )}
        {obsolete && (item.data as any).note && <div className="text-[10.5px] text-slate-500">{(item.data as any).note}</div>}
      </div>
    );
  };

  const renderOwnPending = (item: Item) => (
    <div key={item.key} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1">
      <div className="text-[11px] font-black uppercase tracking-wide text-slate-800 leading-snug">{titleOf(item)}</div>
      <div className="text-[10.5px] font-semibold text-amber-700 flex items-center gap-1"><Clock className="w-3 h-3" /> En attente de décision de la Direction ou du Superadmin</div>
    </div>
  );

  const empty = isDecider
    ? pendingItems.length === 0 && pendingAccounts === 0
    : ownPending.length === 0 && decisionItems.length === 0;

  return (
    <div ref={rootRef} className="relative flex items-center gap-1.5 sm:gap-2">
      {/* Messagerie */}
      <button
        type="button"
        onClick={() => { setOpen(false); setActiveTab('messages'); }}
        className="relative p-2 hover:bg-slate-50 text-slate-600 hover:text-[#00BFFF] rounded-lg border border-slate-200 hover:border-[#00BFFF]/30 shadow-xs transition-all cursor-pointer"
        title="Directives & Messages"
        aria-label={unreadMessages > 0 ? `Messages : ${unreadMessages} non lu(s)` : 'Messages'}
      >
        <Mail className="w-4.5 h-4.5" />
        {unreadMessages > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">{unreadMessages > 99 ? '99+' : unreadMessages}</span>
        )}
      </button>

      {/* Notifications */}
      <button
        type="button"
        onClick={toggleOpen}
        className={`relative p-2 rounded-lg border shadow-xs transition-all cursor-pointer ${open ? 'bg-slate-100 border-[#00BFFF]/40 text-[#00BFFF]' : 'hover:bg-slate-50 text-slate-600 hover:text-[#00BFFF] border-slate-200 hover:border-[#00BFFF]/30'}`}
        title="Notifications"
        aria-label={bellCount > 0 ? `Notifications : ${bellCount}` : 'Notifications'}
        aria-expanded={open}
      >
        <Bell className="w-4.5 h-4.5" />
        {bellCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center animate-pulse">{bellCount > 99 ? '99+' : bellCount}</span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-2 right-2 sm:left-auto sm:right-0 top-[68px] sm:top-full sm:mt-2 sm:w-[420px] max-h-[75vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl z-50 p-3 space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-800">
              <Bell className="w-4 h-4 text-[#b8860b]" />
              {isDecider ? 'Demandes à traiter' : 'Mes demandes'}
            </div>
            <button type="button" onClick={() => setOpen(false)} className="p-1 rounded hover:bg-slate-100 text-slate-400 cursor-pointer" aria-label="Fermer"><X className="w-4 h-4" /></button>
          </div>

          {feedback && (
            <div className={`text-[11px] font-semibold rounded-lg px-3 py-2 border ${feedback.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
              {feedback.text}
            </div>
          )}

          {isDecider && pendingAccounts > 0 && (
            <button
              type="button"
              onClick={() => { setOpen(false); setActiveTab('configuration'); }}
              className="w-full text-left p-3 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 transition-colors cursor-pointer flex items-center gap-3"
            >
              <Users className="w-5 h-5 text-sky-600 shrink-0" />
              <span className="text-[11px] font-black uppercase text-sky-900">
                {pendingAccounts} compte{pendingAccounts > 1 ? 's' : ''} en attente d'activation
                <span className="block text-[10px] font-semibold normal-case text-sky-700">Choisir le rôle dans Administration › Comptes &amp; accès</span>
              </span>
            </button>
          )}

          {isDecider && pendingItems.map(renderPending)}
          {!isDecider && ownPending.map(renderOwnPending)}
          {!isDecider && decisionItems.map(renderDecision)}

          {empty && (
            <div className="py-8 text-center text-[11px] font-black uppercase tracking-wider text-slate-400 flex flex-col items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-slate-300" />
              {isDecider ? 'Aucune demande en attente' : 'Aucune demande en cours'}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
