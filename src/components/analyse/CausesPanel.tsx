import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';
import { Bomb, Gauge, UserX, ArrowRight, AlertTriangle, CalendarDays } from 'lucide-react';
import { db } from '../../lib/firebase';
import { KpiCard } from '../KpiCard';
import { SummaryPill, CollapsibleSection } from '../dt/VueEnsembleKit';
import { GoldSegment } from './AnalyseHeader';
import { getMonthPeriod, monthKeyForDate, previousMonthKey, type ClosuresMap } from '../../lib/closurePeriods';
import { detectMinageGapsForDoc, isResolvedStatus, MINAGE_ACTIVITY, GAP_KIND_LABELS, type MinageGapKind } from '../../lib/nonRealisation';
import { detectPresenceGapsForDoc, isPresenceTracked, presenceCauseById, PRESENCE_ACTIVITY } from '../../lib/planPresence';
import { toFixedFr } from '../../lib/formatNumber';

/**
 * Causes de non-réalisation (Analyse) — à partir des registres SCELLÉS du mois de clôture :
 *  - écarts de forage DÉTECTÉS (volées ratées, rendements faibles) : expliqués, non justifiés, en attente ;
 *  - causes saisies (camemberts) ; les explications d'un ancien format, qui ne correspondent à aucun écart
 *    détecté, sont comptées à part (« écart non typé ») pour que les totaux concordent ;
 *  - absences du réalisé (registre de présence) : causes, imputables ou justifiées.
 */

const PALETTE = ['#b8860b', '#0E7490', '#B42318', '#6D28D9', '#15803D', '#C2410C', '#475569', '#DB2777', '#0F766E', '#A16207'];
const MONTHS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const monthLabel = (key: string) => { const [y, m] = key.split('-').map(Number); return y && m ? `${MONTHS_FR[m - 1]} ${y}` : key; };
const dateFr = (iso: string) => iso.split('-').reverse().join('/');
const dateOf = (d: any): string => String(d?.date || d?.id || '').slice(0, 10);
const pctTxt = (n: number, d: number) => (d > 0 ? `${toFixedFr((n / d) * 100, 0)} %` : '—');

interface Slice { id: string; name: string; value: number }
const groupSlices = (items: Array<{ cause?: string; causeLabel?: string }>): Slice[] => {
  const acc = new Map<string, Slice>();
  items.forEach(e => {
    const id = String(e.cause || 'autre');
    const s = acc.get(id) || { id, name: e.causeLabel || id, value: 0 };
    s.value++;
    acc.set(id, s);
  });
  return Array.from(acc.values()).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
};

const Donut: React.FC<{ title: string; slices: Slice[]; colorOf: (id: string) => string; empty: string; note?: string }> = ({ title, slices, colorOf, empty, note }) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  return (
    <div className="kpi-card kpi-card--stack !p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="kpi-card__label">{title}</span>
        <SummaryPill tone="none">{total} cause{total > 1 ? 's' : ''}</SummaryPill>
      </div>
      {total === 0 ? (
        <p className="text-[12px] font-semibold text-slate-500 py-10 text-center">{empty}</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-4 items-center">
          <div className="h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={slices} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={2} stroke="#fff" strokeWidth={2}>
                  {slices.map(s => <Cell key={s.id} fill={colorOf(s.id)} />)}
                </Pie>
                <Tooltip formatter={(v: number, n: string) => [`${v} cas`, n]} contentStyle={{ borderRadius: 10, border: '1px solid #E9D49A', fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="space-y-2">
            {slices.map(s => (
              <li key={s.id} className="flex items-center gap-2.5 text-[11.5px]">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: colorOf(s.id) }} />
                <span className="flex-1 font-semibold text-slate-700">{s.name}</span>
                <span className="font-mono font-black text-slate-900">{s.value}</span>
                <span className="font-mono text-slate-500 w-12 text-right">{pctTxt(s.value, total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {note && <p className="text-[10.5px] font-semibold text-slate-500">{note}</p>}
    </div>
  );
};

export const CausesPanel: React.FC<{
  /** Registres SCELLÉS de tout l'historique. */
  allProductionDocs: any[];
  chantiers: any[];
  closures: ClosuresMap;
  todayStr: string;
  /** Mois de clôture choisi en haut de page. */
  initialMonth: string;
}> = ({ allProductionDocs, chantiers, closures, todayStr, initialMonth }) => {
  const [month, setMonth] = useState(initialMonth);
  useEffect(() => { setMonth(initialMonth); }, [initialMonth]);
  const [kind, setKind] = useState<'all' | MinageGapKind>('all');
  const [explanations, setExplanations] = useState<Record<string, any>>({});
  const [openBlocks, setOpenBlocks] = useState<Record<string, boolean>>({ c_forage: true, c_absences: true });

  const months = useMemo(() => {
    const out: string[] = [];
    let key = monthKeyForDate(todayStr, closures);
    for (let i = 0; i < 12; i++) { out.push(key); key = previousMonthKey(key); }
    if (!out.includes(month)) out.push(month);
    return out;
  }, [todayStr, closures, month]);

  const period = useMemo(() => getMonthPeriod(month, closures), [month, closures]);

  useEffect(() => {
    setExplanations({});
    const q = query(collection(db, 'non_realisation_explanations'), where('date', '>=', period.start), where('date', '<=', period.end));
    const unsub = onSnapshot(q, snap => {
      const map: Record<string, any> = {};
      snap.docs.forEach(d => { map[d.id] = { id: d.id, ...d.data() }; });
      setExplanations(map);
    }, () => setExplanations({}));
    return () => unsub();
  }, [period.start, period.end]);

  const chantierName = useMemo(() => {
    const m = new Map<string, string>((chantiers || []).map((c: any) => [c.id, c.name || c.id]));
    return (id: string) => m.get(id) || id;
  }, [chantiers]);

  const docs = useMemo(() => allProductionDocs.filter(d => { const t = dateOf(d); return t >= period.start && t <= period.end; }), [allProductionDocs, period]);

  // ---- Forage : écarts détectés et leur statut ----
  const forage = useMemo(() => {
    const gaps = docs.flatMap(d => detectMinageGapsForDoc(d, { chantierName: (id) => chantierName(id) }));
    const gapIds = new Set(gaps.map(g => g.id));
    const byKind = (k: MinageGapKind) => {
      const list = gaps.filter(g => g.kind === k);
      let explained = 0, unjustified = 0, pending = 0;
      const causes: any[] = [];
      list.forEach(g => {
        const e = explanations[g.id];
        if (e && e.status === 'explained' && e.cause) { explained++; causes.push(e); }
        else if (e && e.status === 'unjustified') unjustified++;
        else if (!e || !isResolvedStatus(e.status)) pending++;
      });
      return { detected: list.length, explained, unjustified, pending, slices: groupSlices(causes), pendingList: list.filter(g => !isResolvedStatus(explanations[g.id]?.status)) };
    };
    const vr = byKind('volee_ratee');
    const rf = byKind('rendement_faible');
    // Règle n°15 (Yahya) : changements de galerie et lignes prévues non réalisées, comptés comme les autres écarts
    const cg = byKind('changement_galerie');
    const pn = byKind('prevu_non_realise');
    // Explications de forage qui ne correspondent à aucun écart détecté (ancien format ou registre modifié)
    const untyped = Object.values(explanations).filter((e: any) =>
      (!e.activity || e.activity === MINAGE_ACTIVITY) && e.status === 'explained' && e.cause && !gapIds.has(e.id));
    return { vr, rf, cg, pn, untyped, untypedSlices: groupSlices(untyped) };
  }, [docs, explanations, chantierName]);

  // ---- Absences du réalisé ----
  const absences = useMemo(() => {
    const gaps = docs.filter(d => isPresenceTracked(dateOf(d))).flatMap(d => detectPresenceGapsForDoc({ ...d, date: dateOf(d) }, { chantierName: (id) => chantierName(id) }));
    let imputable = 0, justified = 0, pending = 0, moved = 0;
    const causes: any[] = [];
    gaps.forEach(g => {
      if (g.seenInPoste) { moved++; justified++; causes.push({ cause: 'changement_poste_auto', causeLabel: 'Changement de poste (inscrit dans un autre poste)' }); return; }
      const e = explanations[g.id];
      if (!e || e.activity !== PRESENCE_ACTIVITY) { pending++; return; }
      causes.push(e);
      if (presenceCauseById(e.cause)?.imputable ?? e.imputable) imputable++; else justified++;
    });
    return { detected: gaps.length, imputable, justified, pending, moved, slices: groupSlices(causes), tracked: docs.some(d => isPresenceTracked(dateOf(d))) };
  }, [docs, explanations, chantierName]);

  // Une couleur stable par cause (même couleur dans tous les camemberts)
  const colorOf = useMemo(() => {
    const ids: string[] = [];
    [...forage.vr.slices, ...forage.rf.slices, ...forage.cg.slices, ...forage.pn.slices, ...forage.untypedSlices, ...absences.slices].forEach(s => { if (!ids.includes(s.id)) ids.push(s.id); });
    return (id: string) => PALETTE[Math.max(0, ids.indexOf(id)) % PALETTE.length];
  }, [forage, absences]);

  const goExplanations = () => window.dispatchEvent(new CustomEvent('navigate-to-tab', { detail: { tab: 'explications' } }));

  const allKinds = [forage.vr, forage.rf, forage.cg, forage.pn];
  const totalDetected = allKinds.reduce((t, k) => t + k.detected, 0);
  const totalResolved = allKinds.reduce((t, k) => t + k.explained + k.unjustified, 0);
  const totalPending = allKinds.reduce((t, k) => t + k.pending, 0);
  const galerieDetected = forage.cg.detected + forage.pn.detected;
  // « Tous » : les types sans aucun écart ce mois (changement de galerie, prévu non réalisé) ne prennent pas de place
  const shownKinds: MinageGapKind[] = kind === 'all'
    ? (['volee_ratee', 'rendement_faible', 'changement_galerie', 'prevu_non_realise'] as MinageGapKind[]).filter(k => k === 'volee_ratee' || k === 'rendement_faible' || kindDataOf(k).detected > 0)
    : [kind];
  function kindDataOf(k: MinageGapKind) {
    return k === 'volee_ratee' ? forage.vr : k === 'rendement_faible' ? forage.rf : k === 'changement_galerie' ? forage.cg : forage.pn;
  }
  const kindData = kindDataOf;

  return (
    <div className="space-y-6">
      {/* Choix du mois et du type d'écart */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 rounded-xl border border-[#E2C675] bg-[#FFFDF6] px-3 py-2 text-[12px] font-black text-[#7C6A3E]">
          <CalendarDays className="w-4 h-4" />
          <span className="uppercase text-[10px] tracking-wider">Mois</span>
          <select value={month} onChange={e => setMonth(e.target.value)} className="bg-transparent outline-none font-black text-slate-800 cursor-pointer">
            {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <span className="text-[10.5px] font-semibold text-slate-500 normal-case">du {dateFr(period.start)} au {dateFr(period.end)}</span>
        </label>
        <div className="w-full lg:w-auto lg:min-w-[26rem]">
          <GoldSegment value={kind} onChange={setKind} ariaLabel="Type d'écart"
            options={[['all', 'Tous les écarts'], ['volee_ratee', 'Volées ratées'], ['rendement_faible', 'Rendement faible'], ['changement_galerie', 'Changement de galerie'], ['prevu_non_realise', 'Prévu non réalisé']] as const} />
        </div>
      </div>

      {/* Chiffres du mois */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard layout="stack" label="Écarts de forage détectés" icon={<AlertTriangle />} value={String(totalDetected)} unit={totalDetected > 1 ? 'écarts' : 'écart'}
          note={`${forage.vr.detected} volée${forage.vr.detected > 1 ? 's' : ''} ratée${forage.vr.detected > 1 ? 's' : ''} · ${forage.rf.detected} rendement${forage.rf.detected > 1 ? 's' : ''} faible${forage.rf.detected > 1 ? 's' : ''}${galerieDetected > 0 ? ` · ${galerieDetected} changement${galerieDetected > 1 ? 's' : ''} de galerie ou prévu${galerieDetected > 1 ? 's' : ''} non réalisé${galerieDetected > 1 ? 's' : ''}` : ''}`} />
        <KpiCard layout="stack" label="Traités" icon={<Gauge />} value={pctTxt(totalResolved, totalDetected)} unit=""
          tone={totalDetected === 0 ? 'neutral' : totalResolved === totalDetected ? 'ok' : totalResolved / totalDetected >= 0.8 ? 'warn' : 'bad'}
          note={`${totalResolved} sur ${totalDetected} (expliqués ou non justifiés)`} />
        <KpiCard layout="stack" label="En attente d'explication" icon={<Bomb />} value={String(totalPending)} unit="" tone={totalPending > 0 ? 'bad' : 'ok'}
          note={totalPending > 0 ? 'à compléter dans la page Explications' : 'tout est traité'} />
        <KpiCard layout="stack" label="Absences du réalisé" icon={<UserX />} value={absences.tracked ? String(absences.detected) : '—'} unit=""
          tone={!absences.tracked ? 'neutral' : absences.pending > 0 ? 'bad' : absences.imputable > 0 ? 'warn' : 'ok'}
          note={absences.tracked ? `${absences.imputable} imputable${absences.imputable > 1 ? 's' : ''} · ${absences.justified} justifiée${absences.justified > 1 ? 's' : ''} · ${absences.pending} en attente` : 'suivi des présences à partir du 17/11/2026'} />
      </div>

      {totalPending + absences.pending > 0 && (
        <button type="button" onClick={goExplanations} className="w-full flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-left cursor-pointer hover:bg-rose-100/60">
          <span className="text-[12px] font-bold text-rose-800">
            {totalPending > 0 && `${totalPending} écart${totalPending > 1 ? 's' : ''} de forage`}{totalPending > 0 && absences.pending > 0 && ' et '}
            {absences.pending > 0 && `${absences.pending} absence${absences.pending > 1 ? 's' : ''}`} sans explication sur {monthLabel(month)}.
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-rose-800 whitespace-nowrap">Ouvrir les explications <ArrowRight className="w-3.5 h-3.5" /></span>
        </button>
      )}

      {/* Forage : causes par type d'écart */}
      <CollapsibleSection id="c_forage" title="Forage et minage : causes des écarts" icon={<Bomb />}
        summary={<SummaryPill tone={totalPending > 0 ? 'bad' : 'ok'}>{totalPending > 0 ? `${totalPending} en attente` : 'Tout est traité'}</SummaryPill>}
        open={openBlocks.c_forage !== false} onToggle={o => setOpenBlocks(b => ({ ...b, c_forage: o }))}>
        <div className="space-y-4">
          <div className={`grid grid-cols-1 ${shownKinds.length > 1 ? 'xl:grid-cols-2' : ''} gap-4`}>
            {shownKinds.map(k => {
              const d = kindData(k);
              return (
                <div key={k} className="space-y-3">
                  <Donut title={k === 'volee_ratee' ? 'Volées ratées' : k === 'rendement_faible' ? 'Rendements faibles' : GAP_KIND_LABELS[k]} slices={d.slices} colorOf={colorOf}
                    empty={d.detected === 0 ? `Aucun écart de ce type sur ${monthLabel(month)}.` : 'Aucune cause enregistrée pour ces écarts.'}
                    note={`${d.detected} détecté${d.detected > 1 ? 's' : ''} · ${d.explained} expliqué${d.explained > 1 ? 's' : ''} · ${d.unjustified} non justifié${d.unjustified > 1 ? 's' : ''} · ${d.pending} en attente`} />
                  {d.pendingList.length > 0 && (
                    <div className="bg-white border border-[#EBDDB2] rounded-xl overflow-hidden">
                      <div className="px-4 py-2 bg-[#FFFBF0] border-b border-[#F1E6C6] text-[10px] font-black uppercase tracking-wider text-[#7C6A3E]">En attente d'explication</div>
                      <ul className="divide-y divide-[#F5EED8] text-[11px]">
                        {d.pendingList.slice(0, 8).map(g => (
                          <li key={g.id} className="flex flex-wrap gap-x-3 px-4 py-2">
                            <span className="font-mono font-bold text-slate-600">{dateFr(g.date)}</span>
                            <span className="font-bold text-slate-500">{g.posteLabel}</span>
                            <span className="font-semibold text-slate-700">{g.kind === 'changement_galerie' ? `${g.plannedChantierName} → ${g.chantierName}` : g.chantierName}</span>
                            <span className="ml-auto font-mono text-slate-600">{g.kind === 'volee_ratee' ? 'volée ratée' : g.kind === 'rendement_faible' ? `${toFixedFr(g.yieldPerRound ?? 0, 2)} m/volée` : GAP_KIND_LABELS[g.kind].toLowerCase()}</span>
                          </li>
                        ))}
                        {d.pendingList.length > 8 && <li className="px-4 py-2 font-bold text-slate-500">… et {d.pendingList.length - 8} autre{d.pendingList.length - 8 > 1 ? 's' : ''}.</li>}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {kind === 'all' && forage.untyped.length > 0 && (
            <Donut title="Écarts non typés" slices={forage.untypedSlices} colorOf={colorOf} empty=""
              note={`${forage.untyped.length} explication${forage.untyped.length > 1 ? 's' : ''} enregistrée${forage.untyped.length > 1 ? 's' : ''} sur ${monthLabel(month)} qui ne correspond${forage.untyped.length > 1 ? 'ent' : ''} à aucun écart détecté dans les registres scellés (ancien format ou registre modifié depuis). Comptée${forage.untyped.length > 1 ? 's' : ''} à part.`} />
          )}
        </div>
      </CollapsibleSection>

      {/* Absences du réalisé */}
      <CollapsibleSection id="c_absences" title="Absences du réalisé : causes" icon={<UserX />}
        summary={<SummaryPill tone={!absences.tracked ? 'none' : absences.pending > 0 ? 'bad' : absences.imputable > 0 ? 'warn' : 'ok'}>
          {!absences.tracked ? 'Non suivi sur ce mois' : `${absences.detected} absence${absences.detected > 1 ? 's' : ''}`}</SummaryPill>}
        open={openBlocks.c_absences !== false} onToggle={o => setOpenBlocks(b => ({ ...b, c_absences: o }))}>
        {!absences.tracked ? (
          <p className="text-[12px] font-semibold text-slate-500">Le suivi des absences du réalisé commence le 17/11/2026 : aucun registre suivi sur ce mois.</p>
        ) : (
          <Donut title="Causes des absences" slices={absences.slices} colorOf={colorOf}
            empty={absences.detected === 0 ? `Aucune absence du réalisé sur ${monthLabel(month)}.` : 'Aucune cause enregistrée pour ces absences.'}
            note={`${absences.detected} absence${absences.detected > 1 ? 's' : ''} · ${absences.imputable} imputable${absences.imputable > 1 ? 's' : ''} · ${absences.justified} justifiée${absences.justified > 1 ? 's' : ''}${absences.moved > 0 ? ` (dont ${absences.moved} changement${absences.moved > 1 ? 's' : ''} de poste)` : ''} · ${absences.pending} en attente`} />
        )}
      </CollapsibleSection>
    </div>
  );
};
