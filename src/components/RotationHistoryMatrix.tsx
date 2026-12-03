import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { addDays, format } from 'date-fns';
import { AlertTriangle, RefreshCw, Search } from 'lucide-react';
import { db } from '../lib/firebase';
import {
  AUTO_ROTATE_FUNCTIONS, dateFr, getRoleLabel, isPoste, normalizeSector, personName, plural,
  type PersonLite, type Poste,
} from '../lib/rotation';

/**
 * Historique des postes sur 8 semaines (une ligne par agent, une colonne par semaine).
 * Source unique : les rotations VALIDÉES (collection rotations_history, champ assignments).
 * Une semaine sans rotation validée reste vide : on n'invente jamais le poste tenu.
 * Un agent qui tourne normalement (cycle 1 → 2 → 3) et qui reste au même poste depuis
 * N semaines ou plus est signalé ; N se règle dans Administration → Paramètres opérationnels.
 */

const WEEKS = 8;
const DEFAULT_STUCK_WEEKS = 4;

type Week = { monday: string; validated: boolean; assignments: Record<string, string>; upcoming: boolean };

const POST_STYLE: Record<Poste, { bg: string; text: string; short: string }> = {
  'Poste 1': { bg: '#FFF1CC', text: '#8A6410', short: 'P1' },
  'Poste 2': { bg: '#E3EEF9', text: '#2D5C8A', short: 'P2' },
  'Poste 3': { bg: '#ECE6F7', text: '#5A4387', short: 'P3' },
};

const shiftMonday = (monday: string, weeks: number): string =>
  format(addDays(new Date(`${monday}T12:00:00`), weeks * 7), 'yyyy-MM-dd');

export const RotationHistoryMatrix: React.FC<{
  people: PersonLite[];
  currentMonday: string;
  /** Rotation déjà validée pour la semaine prochaine (affichée comme « prévue »). */
  upcoming?: { monday: string; assignments: Record<string, string> } | null;
}> = ({ people, currentMonday, upcoming }) => {
  const [weeks, setWeeks] = useState<Week[] | null>(null);
  const [stuckWeeks, setStuckWeeks] = useState<number>(DEFAULT_STUCK_WEEKS);
  const [search, setSearch] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [error, setError] = useState(false);

  // Seuil réglé dans l'Administration
  useEffect(() => {
    let cancelled = false;
    getDoc(doc(db, 'platform_settings', 'config'))
      .then(snap => {
        const n = Number(snap.exists() ? snap.data()?.rotationStuckWeeks : NaN);
        if (!cancelled && Number.isFinite(n) && n >= 2) setStuckWeeks(Math.round(n));
      })
      .catch(() => { /* seuil par défaut */ });
    return () => { cancelled = true; };
  }, []);

  // Les semaines passées (y compris la semaine en cours) : 8 lectures ciblées, une seule fois
  const upcomingMonday = upcoming?.monday && upcoming.monday > currentMonday ? upcoming.monday : null;
  const pastCount = upcomingMonday ? WEEKS - 1 : WEEKS;
  useEffect(() => {
    let cancelled = false;
    setWeeks(null);
    setError(false);
    const mondays = Array.from({ length: pastCount }, (_, i) => shiftMonday(currentMonday, i - (pastCount - 1)));
    Promise.all(mondays.map(m => getDoc(doc(db, 'rotations_history', m))))
      .then(snaps => {
        if (cancelled) return;
        setWeeks(snaps.map((s, i) => {
          const d: any = s.exists() ? s.data() : null;
          const assignments = d?.assignments && typeof d.assignments === 'object' ? d.assignments : {};
          return { monday: mondays[i], validated: !!d, assignments, upcoming: false };
        }));
      })
      .catch(err => {
        console.error("Erreur de lecture de l'historique des rotations :", err);
        if (!cancelled) { setWeeks([]); setError(true); }
      });
    return () => { cancelled = true; };
  }, [currentMonday, pastCount]);

  const columns: Week[] = useMemo(() => {
    if (!weeks) return [];
    if (!upcomingMonday || !upcoming) return weeks;
    return [...weeks, { monday: upcomingMonday, validated: true, assignments: upcoming.assignments || {}, upcoming: true }];
  }, [weeks, upcoming, upcomingMonday]);

  const rows = useMemo(() => {
    return people.map(p => {
      const cells = columns.map(w => {
        const v = w.assignments[p.id];
        return w.validated && isPoste(v) ? v : null;
      });
      // Semaines consécutives au même poste, en partant de la dernière colonne
      let streak = 0;
      const last = cells[cells.length - 1];
      if (last) {
        for (let i = cells.length - 1; i >= 0 && cells[i] === last; i--) streak++;
      }
      const rotates = AUTO_ROTATE_FUNCTIONS.includes(p.fonction);
      const flagged = rotates && streak >= stuckWeeks;
      return { p, cells, streak, last, rotates, flagged };
    }).sort((a, b) =>
      Number(b.flagged) - Number(a.flagged) || (b.flagged ? b.streak - a.streak : 0) || personName(a.p).localeCompare(personName(b.p), 'fr'),
    );
  }, [people, columns, stuckWeeks]);

  const flaggedCount = rows.filter(r => r.flagged).length;
  const q = search.trim().toLowerCase();
  const visible = rows.filter(r =>
    (!onlyFlagged || r.flagged) &&
    (!q || `${personName(r.p)} ${r.p.matricule} ${getRoleLabel(r.p.fonction)}`.toLowerCase().includes(q)),
  );
  const missingWeeks = columns.filter(w => !w.validated).length;

  if (!weeks) {
    return (
      <div className="bg-white border border-gray-200 rounded-2xl p-12 text-center text-gray-400 font-bold uppercase text-xs tracking-wider flex flex-col items-center gap-2">
        <RefreshCw className="w-5 h-5 text-[#C9962E] animate-spin" />
        <span>Lecture des 8 dernières rotations…</span>
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="p-4 md:p-5 border-b border-gray-100 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black uppercase text-slate-900 tracking-wider">Postes tenus sur {WEEKS} semaines</h3>
            <p className="text-xs text-slate-500 font-semibold mt-0.5">
              D'après les rotations validées, du {dateFr(columns[0]?.monday || currentMonday)} au {dateFr(columns[columns.length - 1]?.monday || currentMonday)}.
              {' '}Agent signalé : il tourne normalement mais reste au même poste depuis {plural(stuckWeeks, 'semaine')} ou plus.
            </p>
          </div>
          <div className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-black ${flaggedCount > 0 ? 'bg-[#FBEDE7] border-[#EBC3B2] text-[#8A3B1E]' : 'bg-[#F1F7F1] border-[#DCEBDD] text-[#2E6B47]'}`}>
            {flaggedCount > 0 && <AlertTriangle className="w-4 h-4" />}
            {flaggedCount > 0 ? `${plural(flaggedCount, 'agent signalé', 'agents signalés')}` : 'Aucun agent bloqué sur un poste'}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Rechercher un agent, un matricule, une fonction…"
              className="w-full pl-9 pr-3 py-2 text-xs font-semibold border border-gray-200 rounded-xl outline-none focus:border-[#C9962E] bg-white"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
            <input type="checkbox" checked={onlyFlagged} onChange={e => setOnlyFlagged(e.target.checked)} className="accent-[#C9962E] w-4 h-4" />
            Agents signalés seulement
          </label>
          <div className="flex items-center gap-1.5 ml-auto">
            {(Object.keys(POST_STYLE) as Poste[]).map(po => (
              <span key={po} className="px-2 py-1 rounded-md text-[10px] font-black" style={{ background: POST_STYLE[po].bg, color: POST_STYLE[po].text }}>{po}</span>
            ))}
            <span className="px-2 py-1 rounded-md text-[10px] font-black bg-[#F5F2EC] text-[#A89A7E]">— rotation non validée</span>
          </div>
        </div>
        {(error || missingWeeks > 0) && (
          <p className="text-[11px] font-bold text-[#7C6A3E] bg-[#FFF8E1] border border-[#F1E0B8] rounded-xl px-3 py-2">
            {error
              ? "L'historique n'a pas pu être lu. Vérifiez la connexion puis rouvrez cet onglet."
              : `${plural(missingWeeks, 'semaine')} sans rotation validée : ${missingWeeks > 1 ? 'ces colonnes restent vides' : 'cette colonne reste vide'} et interrompt le décompte.`}
          </p>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#FFF8E1] text-[#7C6A3E] border-b border-[#E2C675]">
              <th className="text-left px-4 py-2.5 font-black uppercase tracking-wider text-[10px]">Agent</th>
              {columns.map(w => (
                <th key={w.monday} className="px-1.5 py-2.5 font-black text-[10px] text-center whitespace-nowrap">
                  <div>{dateFr(w.monday).substring(0, 5)}</div>
                  <div className="text-[9px] font-bold normal-case opacity-70">
                    {w.upcoming ? 'prévue' : w.monday === currentMonday ? 'en cours' : ' '}
                  </div>
                </th>
              ))}
              <th className="px-3 py-2.5 font-black uppercase tracking-wider text-[10px] text-center whitespace-nowrap">Même poste depuis</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr><td colSpan={columns.length + 2} className="px-4 py-10 text-center text-slate-400 font-bold">
                {onlyFlagged ? 'Aucun agent signalé.' : 'Aucun agent ne correspond à la recherche.'}
              </td></tr>
            ) : visible.map(r => (
              <tr key={r.p.id} className={`border-b border-gray-100 ${r.flagged ? 'bg-[#FDF6F2]' : 'hover:bg-[#FFFBF2]'}`}>
                <td className="px-4 py-2">
                  <div className="font-black text-slate-900 whitespace-nowrap">{personName(r.p)}</div>
                  <div className="text-[10px] font-semibold text-slate-500 whitespace-nowrap">
                    {r.p.matricule} • {getRoleLabel(r.p.fonction)} • {normalizeSector(r.p.sector) === 'Autre' ? (r.p.sector || 'Non assigné') : normalizeSector(r.p.sector)}
                  </div>
                </td>
                {r.cells.map((c, i) => (
                  <td key={columns[i].monday} className="px-1 py-1.5 text-center">
                    <span
                      className="inline-flex items-center justify-center w-9 h-7 rounded-md text-[10px] font-black"
                      style={c ? { background: POST_STYLE[c].bg, color: POST_STYLE[c].text } : { background: '#F5F2EC', color: '#C4B9A3' }}
                      title={c ? `${dateFr(columns[i].monday)} : ${c}` : `${dateFr(columns[i].monday)} : ${columns[i].validated ? 'pas de poste dans la rotation' : 'rotation non validée'}`}
                    >
                      {c ? POST_STYLE[c].short : '—'}
                    </span>
                  </td>
                ))}
                <td className="px-3 py-2 text-center whitespace-nowrap">
                  {!r.last ? (
                    <span className="text-slate-300 font-bold">—</span>
                  ) : !r.rotates ? (
                    <span className="text-[10px] font-bold text-slate-400" title="Fonction du parc : garde son poste, déplacée à la main">poste fixe</span>
                  ) : (
                    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black border ${
                      r.flagged ? 'bg-[#FBEDE7] border-[#EBC3B2] text-[#8A3B1E]' : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}>
                      {r.flagged && <AlertTriangle className="w-3 h-3" />}
                      {plural(r.streak, 'semaine')}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default RotationHistoryMatrix;
