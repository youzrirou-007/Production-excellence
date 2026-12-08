import React from 'react';
import { Lock, Unlock, Loader2 } from 'lucide-react';
import { collection, doc, limit, onSnapshot, orderBy, query, setDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { actorFromAuth, commitWithAudit } from '../lib/auditTrail';
import { ApprovalRequest, formatDateTimeFr, reopenMonthDirect, submitApprovalRequest } from '../lib/approvals';
import { serverIso, serverTodayStr } from '../lib/serverClock';
import { isFutureMonth, validateClosure } from '../lib/closureRules';

/**
 * Clôture mensuelle.
 *  - Secrétaire / Responsable de chantier / Direction / Superadmin : peuvent CLÔTURER un mois.
 *  - Direction / Superadmin : peuvent le ROUVRIR directement.
 *  - Secrétaire / Responsable : demandent la réouverture ; la Direction ou le Superadmin approuve
 *    depuis la cloche de l'en-tête, et l'approbation rouvre réellement le mois.
 */
export const MonthClosurePanel: React.FC = () => {
  const { user, profile } = useAuth();
  const role = profile?.role || '';
  const isDecider = role === 'admin' || role === 'direction';
  const canClose = isDecider || role === 'secretary' || role === 'responsible';
  const actor = actorFromAuth(user, profile);

  const [closures, setClosures] = React.useState<Record<string, any>>({});
  const [requests, setRequests] = React.useState<ApprovalRequest[]>([]);
  const [open, setOpen] = React.useState(false);
  const [dateInputs, setDateInputs] = React.useState<Record<string, string>>({});
  const [confirm, setConfirm] = React.useState<{ kind: 'close' | 'reopen' | 'request'; month: string } | null>(null);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Le message de résultat disparaît tout seul (6 s pour un succès, 9 s pour une erreur).
  React.useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.type === 'ok' ? 6000 : 9000);
    return () => clearTimeout(t);
  }, [msg]);

  React.useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'closures'), (snap) => setClosures(snap.exists() ? snap.data() : {}), () => setClosures({}));
    return () => unsub();
  }, []);

  React.useEffect(() => {
    if (!user || !role || role === 'pending') return;
    // Décideur : 100 demandes les plus récentes (même borne que la cloche) ; terrain : uniquement les siennes.
    const q = isDecider
      ? query(collection(db, 'approval_requests'), orderBy('requestedAt', 'desc'), limit(100))
      : query(collection(db, 'approval_requests'), where('requestedByUid', '==', user.uid));
    const unsub = onSnapshot(q, (snap) => setRequests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as ApprovalRequest))), () => setRequests([]));
    return () => unsub();
  }, [user, role, isDecider]);

  const [yearSel, setYearSel] = React.useState<string>(() => serverTodayStr().substring(0, 4));
  if (!canClose) return null;

  const today = serverTodayStr();
  const year = Number(yearSel);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const pendingReopen = (m: string) => requests.find((r) => r.type === 'reopen_month' && r.targetId === m && r.status === 'pending');

  const run = async (fn: () => Promise<void>, okText: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ type: 'ok', text: okText });
      setConfirm(null);
      setReason('');
    } catch (err: any) {
      setMsg({ type: 'err', text: err?.message || 'L\'opération a échoué. Rien n\'a été modifié.' });
    } finally {
      setBusy(false);
    }
  };

  const doClose = (m: string) => {
    const closureDate = (dateInputs[m] || `${m}-25`).trim();
    const problem = validateClosure(m, closureDate, serverTodayStr(), closures);
    if (problem) {
      setConfirm(null);
      setMsg({ type: 'err', text: problem });
      return;
    }
    run(async () => {
      // Action et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'set', ref: doc(db, 'settings', 'closures'), data: {
        [m]: { closedBy: actor.name, closedByUid: actor.uid, closedAt: serverIso(), closureDate, month: m },
      }, options: { merge: true } }], actor, 'CLOTURE_MOIS', `Clôture du mois ${m} (date de clôture ${closureDate}).`, { month: m, closureDate });
    }, `Mois ${m} clôturé.`);
  };

  const doReopen = (m: string) => run(() => reopenMonthDirect(m, actor), `Mois ${m} rouvert.`);

  const doRequest = (m: string) =>
    run(
      () => submitApprovalRequest({ type: 'reopen_month', targetId: m, targetLabel: `Mois ${m}`, reason, actor }),
      'Demande envoyée à la Direction / au Superadmin.'
    );

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <button type="button" onClick={() => setOpen(!open)} className="w-full p-4 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer">
        <span className="flex items-center gap-2 text-[12px] font-black uppercase tracking-wider text-slate-700">
          <Lock className="w-4 h-4 text-[#8B0000]" /> Clôture mensuelle des activités
        </span>
        <span className="text-[10px] font-black uppercase text-slate-400">{open ? 'Masquer' : 'Afficher'}</span>
      </button>

      {open && (
        <div className="p-4 border-t border-slate-100 space-y-3">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
            Clôturer verrouille la production et le planning du mois. Seule la Direction ou le Superadmin peut rouvrir un mois ; vous pouvez en faire la demande.
          </p>
          {msg && (
            <div className={`text-[11px] font-semibold rounded-lg px-3 py-2 border ${msg.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>{msg.text}</div>
          )}
<div className="flex items-center gap-2">
              <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">Année</label>
              <select value={yearSel} onChange={(e) => setYearSel(e.target.value)} className="text-xs border border-slate-300 bg-white px-2 py-1 font-bold rounded cursor-pointer" aria-label="Année de clôture">
                {[Number(serverTodayStr().substring(0, 4)) - 1, Number(serverTodayStr().substring(0, 4))].map(y => <option key={y} value={String(y)}>{y}</option>)}
              </select>
            </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            {months.map((m) => {
              const closure = closures[m];
              const pending = pendingReopen(m);
              const active = confirm?.month === m ? confirm : null;
              return (
                <div key={m} className={`flex flex-col gap-2 p-3 border rounded-lg text-xs ${closure ? 'bg-red-50/70 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="flex items-center justify-between font-black uppercase tracking-wider">
                    <span>{m}</span>
                    {closure
                      ? <span className="text-[9px] text-red-700 bg-red-100 px-1 py-0.5 rounded-sm inline-flex items-center gap-0.5"><Lock className="w-2.5 h-2.5" /> Clôturé</span>
                      : <span className="text-[9px] text-emerald-700 bg-emerald-50 px-1 py-0.5 rounded-sm inline-flex items-center gap-0.5"><Unlock className="w-2.5 h-2.5" /> Ouvert</span>}
                  </div>

                  {closure ? (
                    <>
                      <div className="text-[9.5px] text-slate-500 font-medium">
                        Par <strong className="text-slate-800">{closure.closedBy}</strong><br />
                        Le {closure.closedAt ? formatDateTimeFr(closure.closedAt) : '—'}
                        {closure.closureDate && <><br />Clôture au : <strong className="text-slate-800">{closure.closureDate}</strong></>}
                      </div>

                      {pending ? (
                        <div className="text-[9.5px] font-black uppercase text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1">Réouverture demandée</div>
                      ) : active?.kind === 'reopen' ? (
                        <div className="space-y-1.5">
                          <p className="text-[10px] font-semibold text-slate-700">Rouvrir {m} ? Plannings et registres redeviendront modifiables.</p>
                          <div className="flex gap-1.5">
                            <button type="button" disabled={busy} onClick={() => { setConfirm(null); setMsg(null); }} className="flex-1 py-1 rounded bg-slate-200 text-slate-700 text-[9.5px] font-black uppercase cursor-pointer">Retour</button>
                            <button type="button" disabled={busy} onClick={() => doReopen(m)} className="flex-1 py-1 rounded bg-emerald-600 text-white text-[9.5px] font-black uppercase cursor-pointer flex items-center justify-center gap-1">{busy && <Loader2 className="w-3 h-3 animate-spin" />}Confirmer</button>
                          </div>
                        </div>
                      ) : active?.kind === 'request' ? (
                        <div className="space-y-1.5">
                          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="Motif de la réouverture (obligatoire)" className="w-full text-[10.5px] border border-slate-300 rounded p-1.5 outline-none focus:border-[#8B0000]" />
                          <div className="flex gap-1.5">
                            <button type="button" disabled={busy} onClick={() => { setConfirm(null); setReason(''); }} className="flex-1 py-1 rounded bg-slate-200 text-slate-700 text-[9.5px] font-black uppercase cursor-pointer">Retour</button>
                            <button type="button" disabled={busy || !reason.trim()} onClick={() => doRequest(m)} className="flex-1 py-1 rounded bg-[#8B0000] text-white text-[9.5px] font-black uppercase cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1">{busy && <Loader2 className="w-3 h-3 animate-spin" />}Envoyer</button>
                          </div>
                        </div>
                      ) : isDecider ? (
                        <button type="button" onClick={() => { setConfirm({ kind: 'reopen', month: m }); setMsg(null); }} className="w-full py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] font-black uppercase cursor-pointer flex items-center justify-center gap-1"><Unlock className="w-3 h-3" />Réouvrir le mois</button>
                      ) : (
                        <button type="button" onClick={() => { setConfirm({ kind: 'request', month: m }); setReason(''); setMsg(null); }} className="w-full py-1 rounded border border-[#8B0000] text-[#8B0000] hover:bg-red-50 text-[9.5px] font-black uppercase cursor-pointer">Demander la réouverture</button>
                      )}
                    </>
                  ) : active?.kind === 'close' ? (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-semibold text-slate-700">Clôturer {m} au <strong>{(dateInputs[m] || `${m}-25`)}</strong> ? Plus aucune modification ne sera possible sans approbation.</p>
                      <div className="flex gap-1.5">
                        <button type="button" disabled={busy} onClick={() => { setConfirm(null); setMsg(null); }} className="flex-1 py-1 rounded bg-slate-200 text-slate-700 text-[9.5px] font-black uppercase cursor-pointer">Retour</button>
                        <button type="button" disabled={busy} onClick={() => doClose(m)} className="flex-1 py-1 rounded bg-[#141414] text-white text-[9.5px] font-black uppercase cursor-pointer flex items-center justify-center gap-1">{busy && <Loader2 className="w-3 h-3 animate-spin" />}Clôturer</button>
                      </div>
                    </div>
                  ) : isFutureMonth(m, today) ? (
                    <p className="text-[10px] font-semibold text-slate-500">Mois à venir : on ne peut pas le clôturer.</p>
                  ) : (
                    <>
                      <label className="text-[9px] font-bold uppercase text-slate-500 leading-tight">Date de clôture<br />(1er jour de la période suivante)</label>
                      <input type="date" value={dateInputs[m] || `${m}-25`} max={today} onChange={(e) => setDateInputs((p) => ({ ...p, [m]: e.target.value }))} className="text-xs border border-slate-300 p-1.5 font-bold outline-none focus:border-[#8B0000] bg-white rounded w-full" />
                      <button type="button" onClick={() => {
                        const problem = validateClosure(m, (dateInputs[m] || `${m}-25`).trim(), today, closures);
                        if (problem) { setMsg({ type: 'err', text: problem }); return; }
                        setConfirm({ kind: 'close', month: m }); setMsg(null);
                      }} className="w-full py-1 rounded bg-[#141414] hover:bg-red-700 text-white text-[9.5px] font-black uppercase cursor-pointer inline-flex items-center justify-center gap-1"><Lock className="w-3 h-3" /> Clôturer le mois</button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
