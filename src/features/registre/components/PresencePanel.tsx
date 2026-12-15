import { UserCheck } from 'lucide-react';
import { describeReplacements, PRESENCE_POSTE_LABELS, PRESENCE_CAUSE_AUTRE, PRESENCE_CAUSES, PRESENCE_CAUSE_CHANGEMENT_POSTE } from '../../../lib/planPresence';

export interface RenderPresencePanelDeps {
  canExplainPresence: any;
  presenceExplanations: any;
  presenceGaps: any;
  presenceOtherDrafts: any;
  presenceOtherOpen: any;
  presencePendingCount: any;
  presenceSavingId: any;
  savePresenceCause: any;
  setPresenceOtherDrafts: any;
  setPresenceOtherOpen: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 1213 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderPresencePanel = (deps: RenderPresencePanelDeps) => {
  const { canExplainPresence, presenceExplanations, presenceGaps, presenceOtherDrafts, presenceOtherOpen, presencePendingCount, presenceSavingId, savePresenceCause, setPresenceOtherDrafts, setPresenceOtherOpen } = deps;
  return (
            <section id="presence-panel" className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/60">
                <div className="flex items-center gap-2">
                  <UserCheck className={`w-4 h-4 ${presencePendingCount > 0 ? 'text-amber-600' : 'text-emerald-600'}`} />
                  <h3 className="text-[12px] font-black text-slate-900">Personnel planifié absent du réalisé</h3>
                  {presenceGaps.length > 0 && (
                    <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${presencePendingCount > 0 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>
                      {presencePendingCount > 0
                        ? `${presencePendingCount} cause${presencePendingCount > 1 ? 's' : ''} à indiquer`
                        : 'Toutes les causes sont indiquées'}
                    </span>
                  )}
                </div>
                <p className="text-[10.5px] text-slate-500 font-semibold">
                  Changez les noms directement dans les tableaux : la personne planifiée qui n'est inscrite nulle part dans son poste apparaît ici.
                </p>
              </div>
              {presenceGaps.length === 0 ? (
                <p className="px-4 py-3 text-[11px] font-bold text-emerald-700">
                  Toute l'équipe planifiée est inscrite au réalisé.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {presenceGaps.map(g => {
                    const saved = presenceExplanations[g.id];
                    const replacements = describeReplacements(g.roles);
                    const otherOpen = !!presenceOtherOpen[g.id];
                    return (
                      <li key={g.id} className="px-4 py-2.5 grid grid-cols-1 lg:grid-cols-[88px_minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1fr)_minmax(250px,auto)] gap-x-4 gap-y-1.5 items-center">
                        <span className="text-[10px] font-black text-slate-600 bg-slate-100 border border-slate-200 rounded-md px-2 py-0.5 w-fit">{PRESENCE_POSTE_LABELS[g.poste]}</span>
                        <div className="min-w-0">
                          <p className="text-[12px] font-black text-slate-900 truncate">{g.name || 'Nom inconnu'}</p>
                          <p className="text-[10px] font-mono font-bold text-slate-500">{g.matricule}</p>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                          {g.roles.map((r, i) => (
                            <span key={i} className="block">{r.roleLabel} · <span className="text-slate-500">{r.place}</span></span>
                          ))}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-600 leading-snug">
                          {replacements ? <>Remplacé par <strong className="text-slate-900">{replacements}</strong></> : <span className="text-slate-400">Pas de remplaçant inscrit</span>}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
                          {g.seenInPoste ? (
                            <span className="text-[10.5px] font-bold text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-2 py-1">
                              Changement de poste : inscrit au {PRESENCE_POSTE_LABELS[g.seenInPoste]}
                            </span>
                          ) : (
                            <>
                              <select
                                aria-label={`Cause pour ${g.name || g.matricule}`}
                                value={otherOpen ? PRESENCE_CAUSE_AUTRE : (saved?.cause || '')}
                                disabled={presenceSavingId === g.id || !canExplainPresence}
                                onChange={e => {
                                  const v = e.target.value;
                                  if (!v) return;
                                  if (v === PRESENCE_CAUSE_AUTRE) {
                                    setPresenceOtherOpen(prev => ({ ...prev, [g.id]: true }));
                                    setPresenceOtherDrafts(prev => ({ ...prev, [g.id]: prev[g.id] ?? (saved?.remarks || '') }));
                                    return;
                                  }
                                  setPresenceOtherOpen(prev => ({ ...prev, [g.id]: false }));
                                  void savePresenceCause(g, v, null);
                                }}
                                className={`text-[11px] font-bold rounded-lg border px-2 py-1 bg-white cursor-pointer ${saved ? 'border-emerald-300 text-emerald-900' : 'border-amber-300 text-amber-900'}`}
                              >
                                <option value="">Cause à indiquer…</option>
                                {PRESENCE_CAUSES.filter(c => c.id !== PRESENCE_CAUSE_CHANGEMENT_POSTE || saved?.cause === PRESENCE_CAUSE_CHANGEMENT_POSTE).map(c => (
                                  <option key={c.id} value={c.id}>{c.label}</option>
                                ))}
                              </select>
                              {otherOpen && (
                                <>
                                  <input
                                    type="text"
                                    value={presenceOtherDrafts[g.id] ?? ''}
                                    onChange={e => setPresenceOtherDrafts(prev => ({ ...prev, [g.id]: e.target.value }))}
                                    placeholder="Préciser la cause"
                                    className="text-[11px] font-semibold rounded-lg border border-slate-300 px-2 py-1 w-44"
                                  />
                                  <button
                                    type="button"
                                    disabled={presenceSavingId === g.id || !canExplainPresence}
                                    onClick={() => void savePresenceCause(g, PRESENCE_CAUSE_AUTRE, presenceOtherDrafts[g.id] || '')}
                                    className="text-[10.5px] font-black text-white bg-slate-800 hover:bg-slate-900 rounded-lg px-2.5 py-1 cursor-pointer"
                                  >
                                    Enregistrer
                                  </button>
                                </>
                              )}
                              {saved && !otherOpen && saved.cause === PRESENCE_CAUSE_AUTRE && saved.remarks && (
                                <span className="text-[10px] font-semibold text-slate-500 truncate max-w-[180px]" title={saved.remarks}>{saved.remarks}</span>
                              )}
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
  );
};
