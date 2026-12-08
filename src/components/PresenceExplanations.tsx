import React, { useEffect, useMemo, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { CheckCircle2, Edit2, Save, User, UserX, X } from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { subscribeShared } from '../lib/sharedData';
import { serverIso } from '../lib/serverClock';
import { formatDateTimeFr } from '../lib/approvals';
import { isSealedRegister } from '../lib/registerStatus';
import { isDateInMonthPeriod, type ClosuresMap } from '../lib/closurePeriods';
import { isDateInClosedMonth } from '../lib/registerSeal';
import { actorFromAuth, commitWithAudit } from '../lib/auditTrail';
import {
  PRESENCE_CAUSES, PRESENCE_CAUSE_AUTRE, PRESENCE_CAUSE_CHANGEMENT_POSTE, PRESENCE_POSTE_LABELS, PRESENCE_TRACKING_START,
  buildPresenceExplanation, describeReplacements, detectPresenceGapsForDoc, isPresenceTracked, presenceCauseById,
  type PresenceGap,
} from '../lib/planPresence';
import { notify } from './ToastHost';

/**
 * Page « Explications » : personnel PLANIFIÉ absent du réalisé (registres scellés du mois affiché).
 * Même détection que le Registre journalier (lib/planPresence.ts) et mêmes causes.
 */

interface Props {
  productionDocs: any[];
  explanations: Record<string, any>;
  chantiers: { id: string; name?: string }[];
  filterMonth: string;
  closures: ClosuresMap;
  filterPost: 'all' | 'poste1' | 'poste2' | 'poste3';
  /** Nombre d'absences encore à justifier (pour le compteur global de la page). */
  onPendingChange?: (n: number) => void;
}

const frDate = (d: string) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d);

export const PresenceExplanations: React.FC<Props> = ({ productionDocs, explanations, chantiers, filterMonth, closures, filterPost, onPendingChange }) => {
  const { user, profile } = useAuth();
  // Saisie : secrétaire, responsable, super-admin ; la Direction consulte. Un mois clôturé est figé.
  const canWrite = ['admin', 'responsible', 'secretary'].includes(profile?.role || '');
  const isLocked = (date: string) => isDateInClosedMonth(date, closures);
  const [employees, setEmployees] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { cause: string; remarks: string }>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => subscribeShared('personnel', {}, (docs) => setEmployees(docs), () => { /* noms non disponibles */ }), []);

  const nameOf = useMemo(() => {
    const map = new Map<string, string>();
    employees.forEach((e: any) => {
      const m = String(e.matricule || '').trim().toUpperCase();
      if (m) map.set(m, `${e.nom || ''} ${e.prenom || ''}`.trim());
    });
    return (m: string) => map.get(m) || '';
  }, [employees]);

  const gaps: PresenceGap[] = useMemo(() => {
    const list: PresenceGap[] = [];
    productionDocs.forEach(d => {
      const date = String(d.date || d.id || '').slice(0, 10);
      if (!isSealedRegister(d) || !isPresenceTracked(date)) return;
      if (!isDateInMonthPeriod(date, filterMonth, closures)) return;
      detectPresenceGapsForDoc({ ...d, date }, {
        nameOf,
        chantierName: (id) => {
          if (id === 'goulotte_BURE') return 'Remplissage de la goulotte';
          if (id === 'fosse_BURE') return 'Déblayage de la fosse';
          if (id.startsWith('stock_')) return id.replace('stock_', 'STOCK : ');
          return chantiers.find(c => c.id === id)?.name || '';
        },
      }).forEach(g => { if (filterPost === 'all' || g.poste === filterPost) list.push(g); });
    });
    return list.sort((a, b) => b.date.localeCompare(a.date) || a.poste.localeCompare(b.poste) || a.name.localeCompare(b.name));
  }, [productionDocs, filterMonth, closures, filterPost, chantiers, nameOf]);

  const pending = gaps.filter(g => !g.seenInPoste && !explanations[g.id]).length;
  useEffect(() => { onPendingChange?.(pending); }, [pending, onPendingChange]);

  const save = async (g: PresenceGap) => {
    const dr = drafts[g.id] || { cause: explanations[g.id]?.cause || '', remarks: explanations[g.id]?.remarks || '' };
    const cause = presenceCauseById(dr.cause);
    if (!cause || !user || !canWrite || isLocked(g.date)) return;
    if (cause.id === PRESENCE_CAUSE_AUTRE && !dr.remarks.trim()) {
      notify({ type: 'error', title: 'Cause « Autre »', message: 'Précisez la cause avant d\'enregistrer.' });
      return;
    }
    setSavingId(g.id);
    try {
      const before = explanations[g.id];
      // Traçabilité : l'ancienne cause reste dans le journal d'audit
      // Action et trace : un seul lot (tout ou rien).
      await commitWithAudit([{ type: 'set', ref: doc(db, 'non_realisation_explanations', g.id), data: buildPresenceExplanation(g, cause, dr.remarks, { email: user.email, uid: user.uid }, serverIso()) }], actorFromAuth(user, profile),
        before ? 'MODIFICATION_EXPLICATION_PRESENCE' : 'CREATION_EXPLICATION_PRESENCE',
        `Absence du ${frDate(g.date)} (${PRESENCE_POSTE_LABELS[g.poste]}) — ${g.name || g.matricule} : ${cause.label}.`,
        {
          targetId: g.id,
          before: before ? { cause: before.cause, causeLabel: before.causeLabel, remarks: before.remarks ?? null, reportedBy: before.reportedBy, reportedAt: before.reportedAt } : null,
          after: { cause: cause.id, causeLabel: cause.label, remarks: dr.remarks.trim() || null }
        });
      setEditing(prev => ({ ...prev, [g.id]: false }));
      setDrafts(prev => { const n = { ...prev }; delete n[g.id]; return n; });
      notify({ type: 'success', title: 'Cause enregistrée', message: `${g.name || g.matricule} : ${cause.label}.` });
    } catch (err: any) {
      notify({ type: 'error', title: 'Cause non enregistrée', message: err?.message || String(err) });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section id="presence-explanations" className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-xs">
      <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserX className={`w-4 h-4 ${pending > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
          <h2 className="text-[12.5px] font-black text-slate-900">Personnel planifié absent du réalisé</h2>
          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${pending > 0 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>
            {gaps.length === 0 ? 'Aucune absence' : pending > 0 ? `${pending} cause${pending > 1 ? 's' : ''} à indiquer sur ${gaps.length}` : `${gaps.length} absence${gaps.length > 1 ? 's' : ''}, toutes expliquées`}
          </span>
        </div>
        <p className="text-[10.5px] font-semibold text-slate-500">
          Personne planifiée inscrite nulle part dans le réalisé de son poste. Suivi depuis le registre du {frDate(PRESENCE_TRACKING_START)}.
        </p>
      </div>

      {gaps.length === 0 ? (
        <p className="px-4 py-6 text-[11.5px] font-bold text-slate-500 text-center">
          Toutes les personnes planifiées figurent dans le réalisé des registres scellés de cette période.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[9.5px] font-black uppercase tracking-wider text-slate-500">
                <th className="p-3 text-center w-24">Registre</th>
                <th className="p-3 text-center w-20">Poste</th>
                <th className="p-3 w-48">Agent</th>
                <th className="p-3">Planifié comme</th>
                <th className="p-3 w-52">Remplacé par</th>
                <th className="p-3 w-72">Cause</th>
                <th className="p-3 text-center w-28">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {gaps.map(g => {
                const saved = explanations[g.id];
                const locked = isLocked(g.date);
                const open = canWrite && !locked && !g.seenInPoste && (!saved || !!editing[g.id]);
                const dr = drafts[g.id] || { cause: saved?.cause || '', remarks: saved?.remarks || '' };
                const needsRemark = dr.cause === PRESENCE_CAUSE_AUTRE && !dr.remarks.trim();
                const canSave = !!dr.cause && !needsRemark && savingId !== g.id;
                const repl = describeReplacements(g.roles);
                return (
                  <tr key={g.id} className={`align-top ${open ? 'bg-amber-50/30' : ''}`}>
                    <td className="p-3 text-center font-mono font-bold text-slate-700">{frDate(g.date)}</td>
                    <td className="p-3 text-center">
                      <span className="inline-flex px-2 py-0.5 rounded-sm text-[10px] font-black bg-slate-100 text-slate-700">{PRESENCE_POSTE_LABELS[g.poste]}</span>
                    </td>
                    <td className="p-3">
                      <p className="font-black text-slate-900 text-[11.5px]">{g.name || 'Nom inconnu'}</p>
                      <p className="font-mono font-bold text-[10px] text-slate-500">{g.matricule}</p>
                    </td>
                    <td className="p-3 text-[11px] text-slate-700 font-semibold">
                      {g.roles.map((r, i) => <span key={i} className="block">{r.roleLabel} · <span className="text-slate-500">{r.place}</span></span>)}
                    </td>
                    <td className="p-3 text-[11px] font-semibold text-slate-700">{repl || <span className="text-slate-400">Personne</span>}</td>
                    <td className="p-3">
                      {g.seenInPoste ? (
                        <span className="text-[11px] font-bold text-sky-800">Changement de poste : inscrit au {PRESENCE_POSTE_LABELS[g.seenInPoste]}</span>
                      ) : open ? (
                        <div className="space-y-1.5 max-w-xs">
                          <select
                            value={dr.cause}
                            onChange={e => setDrafts(prev => ({ ...prev, [g.id]: { ...dr, cause: e.target.value } }))}
                            className="w-full bg-white border border-slate-300 rounded-md p-1.5 text-xs font-bold text-slate-800"
                          >
                            <option value="" disabled>-- Choisir une cause --</option>
                            {PRESENCE_CAUSES.filter(c => c.id !== PRESENCE_CAUSE_CHANGEMENT_POSTE || saved?.cause === PRESENCE_CAUSE_CHANGEMENT_POSTE).map(c => (
                              <option key={c.id} value={c.id}>{c.label}</option>
                            ))}
                          </select>
                          <textarea
                            value={dr.remarks}
                            rows={2}
                            onChange={e => setDrafts(prev => ({ ...prev, [g.id]: { ...dr, remarks: e.target.value } }))}
                            placeholder={dr.cause === PRESENCE_CAUSE_AUTRE ? 'Précisez la cause (obligatoire pour « Autre »)…' : 'Remarques (facultatif)…'}
                            className={`w-full text-xs p-2 border rounded-md resize-y ${needsRemark ? 'border-red-500' : 'border-slate-300'}`}
                          />
                        </div>
                      ) : !saved ? (
                        <span className="text-slate-400 font-bold text-[10.5px] italic">Aucune cause saisie</span>
                      ) : (
                        <div className="space-y-0.5 max-w-xs">
                          <p className="font-extrabold text-slate-900 text-[11px]">
                            {saved?.causeLabel}
                            {saved?.imputable === false && <span className="ml-1.5 text-[9px] font-black text-slate-500">(non imputable à l'agent)</span>}
                          </p>
                          {saved?.remarks && <p className="text-slate-500 text-[10px] italic bg-slate-50 p-1.5 rounded border border-slate-100">{saved.remarks}</p>}
                          {saved?.reportedBy && (
                            <p className="flex items-center gap-1 text-[9px] font-bold text-slate-400">
                              <User className="w-2.5 h-2.5 text-[#b8860b]" />
                              {String(saved.reportedBy).split('@')[0]}{saved.reportedAt ? ` · ${formatDateTimeFr(saved.reportedAt)}` : ''}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      {g.seenInPoste ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-sky-50 text-sky-800 border border-sky-200">Automatique</span>
                      ) : open ? (
                        <div className="flex flex-col gap-1.5 items-stretch w-28 mx-auto">
                          <button
                            type="button"
                            onClick={() => void save(g)}
                            disabled={!canSave}
                            className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider border ${canSave ? 'bg-gradient-to-r from-[#b8860b] to-[#e0b83a] border-[#b8860b]/30 text-white' : 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'}`}
                          >
                            <Save className="w-3 h-3" /> Enregistrer
                          </button>
                          {saved && (
                            <button
                              type="button"
                              onClick={() => { setEditing(prev => ({ ...prev, [g.id]: false })); setDrafts(prev => { const n = { ...prev }; delete n[g.id]; return n; }); }}
                              className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-wider bg-white border border-slate-200 text-slate-600"
                            >
                              <X className="w-3 h-3" /> Annuler
                            </button>
                          )}
                        </div>
                      ) : !saved ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-200">À justifier</span>
                      ) : (
                        <div className="flex flex-col items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" /> Justifié
                          </span>
                          {locked ? (
                            <span className="text-[9.5px] font-bold text-slate-400">Mois clôturé</span>
                          ) : canWrite && (
                          <button
                            type="button"
                            onClick={() => setEditing(prev => ({ ...prev, [g.id]: true }))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[9.5px] font-black uppercase bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700"
                          >
                            <Edit2 className="w-3 h-3" /> Modifier
                          </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default PresenceExplanations;
