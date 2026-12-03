import React, { useMemo, useState } from 'react';
import { ChevronDown, ArrowUpRight } from 'lucide-react';
import { toFixedFr } from '../../lib/formatNumber';
import {
  BLAST_SECTORS, calendarOf, peopleOf, totalsOf,
  type BlastLevel, type BlastRole, type BlastRow,
} from '../../lib/blastReview';
import type { SectorName } from '../../lib/sectorAggregates';

/* ──────────────────────────────────────────────────────────────────────────
   Volées ratées & explosifs (Espace DT).
   Une seule période pour tout le bloc : le mois de clôture affiché, registres scellés uniquement.
   Lecture de haut en bas : quatre chiffres, le calendrier des tirs (où et quand ça rate),
   les personnes et les causes (qui et pourquoi), puis les explosifs par secteur.
   Tous les calculs sont dans lib/blastReview.ts.
   ────────────────────────────────────────────────────────────────────────── */

const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;
const SLATE = '#0E2A38';
const dayFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const LEVEL: Record<BlastLevel, { label: string; chip: string; dot: string; bar: string }> = {
  recurrent: { label: 'Récurrent', chip: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-600', bar: 'bg-rose-500' },
  surveiller: { label: 'À surveiller', chip: 'bg-amber-50 text-amber-700 border-amber-200', dot: 'bg-amber-500', bar: 'bg-amber-500' },
  ponctuel: { label: 'Ponctuel', chip: 'bg-slate-50 text-slate-500 border-slate-200', dot: 'bg-slate-400', bar: 'bg-slate-400' },
};
const ECART: Record<string, { label: string; color: string; text: string }> = {
  normal: { label: 'Conforme', color: '#059669', text: 'text-emerald-700' },
  sur: { label: 'Surconsommation', color: '#E11D48', text: 'text-rose-700' },
  sous: { label: 'Sous-consommation', color: '#D97706', text: 'text-amber-700' },
  inconnu: { label: 'Sans théorique', color: '#94A3B8', text: 'text-slate-400' },
};

const Ring: React.FC<{ uid: string; fill: number; color: string; text: string }> = ({ uid, fill, color, text }) => {
  const r = 23.5, c = 2 * Math.PI * r, f = Math.max(0, Math.min(fill, 1));
  return (
    <svg viewBox="0 0 64 64" width="64" height="64" className="shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bz`} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F7E3A1" /><stop offset="45%" stopColor="#D9B45A" /><stop offset="100%" stopColor="#9C7A2B" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#FFF9E3" stroke={`url(#${uid}-bz)`} strokeWidth="2.5" />
      <circle cx="32" cy="32" r={r} fill="none" stroke="#F0E2B6" strokeWidth="5" />
      {f > 0 && <circle className="dt-dial__arc" cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${f * c} ${c}`} transform="rotate(-90 32 32)" />}
      <text x="32" y="36.5" textAnchor="middle" style={{ ...MONO, fontSize: 12, fontWeight: 800, fill: SLATE }}>{text}</text>
    </svg>
  );
};

/** Écart avec le mois précédent. `upIsGood` = null : simple constat, sans couleur. */
const Versus: React.FC<{ now: number | null; prev: number | null; unit: string; digits: number; label: string; upIsGood: boolean | null }> = ({ now, prev, unit, digits, label, upIsGood }) => {
  if (now === null || prev === null) return <p className="text-[10px] font-semibold text-slate-400 mt-2">{label} : pas de comparaison</p>;
  const diff = now - prev;
  const flat = Math.abs(diff) < Math.pow(10, -digits) / 2;
  const tone = flat || upIsGood === null ? 'text-slate-500' : (diff > 0) === upIsGood ? 'text-emerald-700' : 'text-rose-700';
  return (
    <p className="text-[10px] font-semibold text-slate-400 mt-2">
      <span className={`font-black ${tone}`} style={MONO}>{flat ? '=' : diff > 0 ? '▲ +' : '▼ −'}{flat ? '' : `${toFixedFr(Math.abs(diff), digits)} ${unit}`}</span>
      {' '}vs {label} ({toFixedFr(prev, digits)}{unit === 'pt' ? ' %' : ` ${unit}`})
    </p>
  );
};

const Tile: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
    <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">{label}</p>
    {children}
  </div>
);

export const BlastReview: React.FC<{
  rows: BlastRow[];
  prevRows: BlastRow[];
  /** Tous les jours écoulés de la période, avec ou sans registre scellé. */
  days: Array<{ date: string; sealed: boolean }>;
  monthLabel: string;
  prevLabel: string;
  tolerancePct: number;
  causes: Array<{ name: string; value: number; lastDate?: string }>;
  onOpenDay: (date: string) => void;
  onOpenPerson: (matricule: string) => void;
  /** Comparaison détaillée des secteurs, montée seulement à la demande. */
  renderFullCompare?: () => React.ReactNode;
}> = ({ rows, prevRows, days, monthLabel, prevLabel, tolerancePct, causes, onOpenDay, onOpenPerson, renderFullCompare }) => {
  const uid = React.useId().replace(/:/g, '');
  const [sector, setSector] = useState<SectorName | 'all'>('all');
  const [role, setRole] = useState<BlastRole>('miner');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showCompare, setShowCompare] = useState(false);

  const scoped = useMemo(() => (sector === 'all' ? rows : rows.filter((r) => r.sector === sector)), [rows, sector]);
  const scopedPrev = useMemo(() => (sector === 'all' ? prevRows : prevRows.filter((r) => r.sector === sector)), [prevRows, sector]);
  const t = useMemo(() => totalsOf(scoped), [scoped]);
  const p = useMemo(() => totalsOf(scopedPrev), [scopedPrev]);
  const cal = useMemo(() => calendarOf(scoped), [scoped]);
  const people = useMemo(() => peopleOf(scoped, role), [scoped, role]);
  const bySector = useMemo(() => BLAST_SECTORS.map((s) => ({ name: s, t: totalsOf(rows.filter((r) => r.sector === s)) })), [rows]);

  const sealedDays = days.filter((d) => d.sealed);
  const failedDates = useMemo(() => new Set(scoped.filter((r) => r.ratee).map((r) => r.date)), [scoped]);
  const cleanDays = sealedDays.filter((d) => !failedDates.has(d.date)).length;
  const lastFailed: string | null = (Array.from(failedDates) as string[]).sort().pop() || null;
  const maxKg = Math.max(0.1, ...bySector.map((s) => s.t.anfoPerMeter || 0));
  const maxCause = Math.max(1, ...causes.map((c) => c.value));
  const ecart = ECART[t.ecartState] || ECART.inconnu;
  const shown = showAll ? people : people.slice(0, 5);

  return (
    <div>
      {/* Période et secteur */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-[11px] font-semibold text-slate-500">
          <span className="font-black text-[#0E2A38] capitalize">{monthLabel}</span> · période de clôture · {sealedDays.length} registre{sealedDays.length > 1 ? 's' : ''} scellé{sealedDays.length > 1 ? 's' : ''}
        </p>
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Secteur">
          {(['all', ...BLAST_SECTORS] as const).map((s) => (
            <button key={s} type="button" onClick={() => { setSector(s); setExpanded(null); }} aria-pressed={sector === s}
              className={`text-[10px] font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${sector === s ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
              {s === 'all' ? 'Tous les secteurs' : s}
            </button>
          ))}
        </div>
      </div>

      {t.tirs === 0 ? (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white p-8 text-center">
          <p className="text-[13px] font-bold text-slate-700">Aucun tir enregistré sur cette période{sector === 'all' ? '' : ` pour ${sector}`}.</p>
          <p className="text-[11px] text-slate-400 mt-1">Les tirs apparaissent ici dès qu'un registre de production est scellé.</p>
        </div>
      ) : (
        <>
          {/* Quatre lectures */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <Tile label="Réussite des tirs">
              <div className="flex items-center gap-3">
                <Ring uid={`${uid}a`} fill={(t.successPct || 0) / 100} color="#B8860B" text={`${toFixedFr(t.successPct || 0, 0)}%`} />
                <div>
                  <p className="text-[20px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{t.ratees}<span className="text-[11px] font-bold text-slate-400"> ratée{t.ratees > 1 ? 's' : ''}</span></p>
                  <p className="text-[11px] font-semibold text-slate-500 mt-1">sur {t.tirs} tir{t.tirs > 1 ? 's' : ''}</p>
                </div>
              </div>
              <Versus now={t.successPct} prev={p.successPct} unit="pt" digits={1} label={prevLabel} upIsGood />
            </Tile>
            <Tile label="Jours sans volée ratée">
              <p className="text-[26px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{cleanDays}<span className="text-[12px] font-bold text-slate-400"> / {sealedDays.length} jours</span></p>
              <div className="mt-2.5 h-2 rounded-full bg-[#F0E2B6] overflow-hidden"><div className="h-full rounded-full bg-[#B8860B]" style={{ width: `${sealedDays.length ? (cleanDays / sealedDays.length) * 100 : 0}%` }} /></div>
              <p className="text-[10px] font-semibold text-slate-400 mt-2">
                {lastFailed ? <>Dernière volée ratée : <button type="button" onClick={() => onOpenDay(lastFailed)} className="font-black text-rose-700 underline decoration-dotted cursor-pointer">{dayFr(lastFailed)}</button></> : 'Aucune volée ratée sur la période'}
              </p>
            </Tile>
            <Tile label="ANFO réel / théorique">
              <div className="flex items-center gap-3">
                <Ring uid={`${uid}b`} fill={(t.anfoPctOfTheo || 0) / 100} color={ecart.color} text={t.anfoPctOfTheo === null ? '—' : `${toFixedFr(t.anfoPctOfTheo, 0)}%`} />
                <div>
                  <p className={`text-[13px] font-extrabold ${ecart.text}`}>{ecart.label}</p>
                  <p className="text-[11px] font-semibold text-slate-500 mt-0.5" style={MONO}>{toFixedFr(t.knownAnfo, 0)} / {toFixedFr(t.theo, 0)} kg</p>
                  <p className="text-[10px] font-semibold text-slate-400">tolérance ± {tolerancePct} %</p>
                </div>
              </div>
              <Versus now={t.anfoPctOfTheo} prev={p.anfoPctOfTheo} unit="pt" digits={1} label={prevLabel} upIsGood={null} />
            </Tile>
            <Tile label="ANFO par mètre foré">
              <p className="text-[26px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{t.anfoPerMeter === null ? '—' : toFixedFr(t.anfoPerMeter, 1)}<span className="text-[12px] font-bold text-slate-400"> kg/m</span></p>
              <p className="text-[11px] font-semibold text-slate-500 mt-2" style={MONO}>ANFO {toFixedFr(t.anfo, 0)} kg</p>
              <p className="text-[11px] font-semibold text-slate-500" style={MONO}>Tovex {toFixedFr(t.tovex, 0)} kg{t.tovexPerMeter === null ? '' : ` · ${toFixedFr(t.tovexPerMeter, 2)} kg/m`}</p>
              <p className="text-[10px] font-semibold text-slate-400">{toFixedFr(t.amorces, 0)} amorces{t.amorcesPerMeter === null ? '' : ` · ${toFixedFr(t.amorcesPerMeter, 2)} /m`} · {toFixedFr(t.meters, 1)} m forés</p>
              <Versus now={t.anfoPerMeter} prev={p.anfoPerMeter} unit="kg/m" digits={1} label={prevLabel} upIsGood={null} />
            </Tile>
          </div>
          {t.unknownRounds > 0 && (
            <p className="text-[10px] font-semibold text-slate-400 mt-2">{t.unknownRounds} volée{t.unknownRounds > 1 ? 's' : ''} sans gabarit connu : exclue{t.unknownRounds > 1 ? 's' : ''} de la comparaison au théorique.</p>
          )}

          {/* Calendrier des tirs */}
          <div className="mt-4 rounded-2xl border border-[#E8E4DA] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Calendrier des tirs · jour par poste</p>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-slate-500">
                <span className="inline-flex items-center gap-1"><i className="w-3 h-3 rounded-[4px] bg-[#C9DAE2]" />Tirs réussis</span>
                <span className="inline-flex items-center gap-1"><i className="w-3 h-3 rounded-[4px] bg-rose-600" />Volée ratée</span>
                <span className="inline-flex items-center gap-1"><i className="w-3 h-3 rounded-[4px] bg-[#F3EFE4]" />Pas de tir</span>
                <span className="inline-flex items-center gap-1"><i className="w-3 h-3 rounded-[4px] border border-dashed border-slate-300" />Sans registre scellé</span>
              </p>
            </div>
            <div className="overflow-x-auto pb-1">
              <div className="grid gap-[3px] items-center" style={{ gridTemplateColumns: `auto repeat(${days.length}, minmax(22px, 1fr))`, minWidth: 70 + days.length * 25 }}>
                <span />
                {days.map((d) => <span key={d.date} className="text-center text-[9px] font-bold text-slate-400" style={MONO}>{d.date.slice(8, 10)}</span>)}
                {[1, 2, 3].map((poste) => (
                  <React.Fragment key={poste}>
                    <span className="pr-2 text-[10px] font-bold text-slate-500 whitespace-nowrap">Poste {poste}</span>
                    {days.map((d) => {
                      const c = cal.get(`${d.date}|${poste}`);
                      const cls = !d.sealed ? 'border border-dashed border-slate-300 bg-white'
                        : !c ? 'bg-[#F3EFE4]'
                        : c.ratees > 0 ? 'bg-rose-600 text-white' : 'bg-[#C9DAE2]';
                      const title = `${dayFr(d.date)} · Poste ${poste} : ${!d.sealed ? 'pas de registre scellé' : !c ? 'pas de tir' : `${c.tirs} tir${c.tirs > 1 ? 's' : ''}, ${c.ratees} ratée${c.ratees > 1 ? 's' : ''}`}`;
                      return (
                        <button key={d.date} type="button" title={title} aria-label={title} onClick={() => onOpenDay(d.date)}
                          className={`dt-blast-cell h-[24px] w-full rounded-[5px] text-[10px] font-black leading-none cursor-pointer ${cls}`} style={MONO}>
                          {c && c.ratees > 0 ? c.ratees : ''}
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>
            <p className="text-[10px] font-semibold text-slate-400 mt-2">Le chiffre est le nombre de volées ratées du poste. Un clic ouvre le Journal de ce jour.</p>
          </div>

          {/* Qui, et pourquoi */}
          <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] gap-4">
            <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Personnes concernées</p>
                <div className="flex gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Fonction">
                  {([['miner', 'Mineurs'], ['chief', 'Chefs de poste'], ['aide', 'Aide-mineurs']] as const).map(([k, label]) => (
                    <button key={k} type="button" onClick={() => { setRole(k); setExpanded(null); setShowAll(false); }} aria-pressed={role === k}
                      className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${role === k ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{label}</button>
                  ))}
                </div>
              </div>
              {people.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-4">Aucune volée ratée pour cette fonction sur la période.</p>
              ) : (
                <div className="space-y-1.5">
                  {shown.map((x) => {
                    const m = LEVEL[x.level];
                    const open = expanded === x.matricule;
                    return (
                      <div key={x.matricule} className={`rounded-xl border ${x.level === 'recurrent' ? 'border-rose-200' : 'border-[#EEEAE0]'}`}>
                        <div className="flex items-center gap-2 px-3 py-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${m.dot}`} />
                          <button type="button" onClick={() => onOpenPerson(x.matricule)} title="Ouvrir le dossier RH"
                            className="flex-1 sm:flex-none min-w-0 sm:max-w-[40%] inline-flex items-center gap-1 text-left text-[12px] font-bold text-slate-800 hover:text-[#B8860B] cursor-pointer">
                            <span className="truncate">{x.name}</span><ArrowUpRight className="w-3 h-3 shrink-0 text-slate-300" />
                          </button>
                          <span className={`hidden sm:inline shrink-0 px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider ${m.chip}`}>{m.label}</span>
                          <span className="hidden sm:block flex-1 min-w-[40px] h-1.5 rounded-full bg-[#F3EFE4] overflow-hidden"><span className={`block h-full rounded-full ${m.bar}`} style={{ width: `${Math.min(100, x.failPct)}%` }} /></span>
                          <span className="shrink-0 text-right text-[11px] font-black text-slate-700" style={MONO}>
                            {x.ratees}/{x.tirs}<span className="hidden sm:inline font-semibold text-slate-400"> · {toFixedFr(x.failPct, 0)} %</span>
                          </span>
                          <button type="button" onClick={() => setExpanded(open ? null : x.matricule)} aria-expanded={open} aria-label={`Détail des volées ratées de ${x.name}`}
                            className="shrink-0 w-6 h-6 grid place-items-center rounded-md hover:bg-slate-100 cursor-pointer">
                            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
                          </button>
                        </div>
                        {open && (
                          <div className="border-t border-[#EEEAE0] bg-[#FFFCF4] px-3 py-2 space-y-1 rounded-b-xl">
                            {x.details.map((d, i) => (
                              <button key={i} type="button" onClick={() => onOpenDay(d.date)} className="w-full flex justify-between gap-2 text-left text-[10px] text-slate-600 hover:text-[#B8860B] cursor-pointer">
                                <span><span className="font-black" style={MONO}>{dayFr(d.date)}</span> · Poste {d.poste} · {d.chantier}</span>
                                {role !== 'chief' && <span className="text-slate-400 shrink-0">Chef : {d.chief}</span>}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {people.length > 5 && (
                    <button type="button" onClick={() => setShowAll(!showAll)} className="text-[10px] font-bold text-[#7C6A3E] hover:underline cursor-pointer pt-1">
                      {showAll ? 'Réduire la liste' : `Afficher les ${people.length - 5} autres`}
                    </button>
                  )}
                </div>
              )}
              <p className="text-[10px] font-semibold text-slate-400 mt-3">Ratées / tirs de la personne sur la période. Récurrent : 3 ratées, ou 2 sur deux jours, ou 30 % d'échec dès 3 tirs.</p>
            </div>

            <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">Causes expliquées des écarts de minage</p>
              {causes.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-4">Aucune explication saisie sur la période.</p>
              ) : (
                <div className="space-y-2.5">
                  {causes.map((c) => (
                    <div key={c.name}>
                      <p className="flex items-baseline justify-between gap-2 text-[11px]">
                        <span className="font-bold text-slate-700 truncate">{c.name}</span>
                        <span className="shrink-0 font-black text-slate-700" style={MONO}>{c.value}<span className="font-semibold text-slate-400"> fois{c.lastDate ? ` · ${dayFr(c.lastDate)}` : ''}</span></span>
                      </p>
                      <div className="mt-1 h-1.5 rounded-full bg-[#F3EFE4] overflow-hidden"><div className="h-full rounded-full bg-[#5C7785]" style={{ width: `${(c.value / maxCause) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10px] font-semibold text-slate-400 mt-3">Source : page Explications, tous secteurs.{sector !== 'all' ? ' Le filtre de secteur ne s\'applique pas ici.' : ''}</p>
            </div>
          </div>

          {/* Explosifs par secteur */}
          <div className="mt-4 rounded-2xl border border-[#E8E4DA] bg-white p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">Explosifs et tirs par secteur</p>
            <div className="space-y-1.5">
              {bySector.map(({ name, t: s }) => {
                const e = ECART[s.ecartState] || ECART.inconnu;
                return (
                  <button key={name} type="button" onClick={() => setSector(sector === name ? 'all' : name)} aria-pressed={sector === name}
                    className={`w-full grid grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[96px_150px_minmax(0,1fr)_170px] items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 text-left cursor-pointer transition-colors ${sector === name ? 'border-[#D9B45A] bg-[#FFF9E3]' : 'border-[#EEEAE0] hover:border-[#D9B45A]'}`}>
                    <span className="text-[12px] font-extrabold text-[#0E2A38]">{name}</span>
                    <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap" style={MONO}>{s.tirs} tir{s.tirs > 1 ? 's' : ''} · <span className={s.ratees > 0 ? 'font-black text-rose-700' : ''}>{s.ratees} ratée{s.ratees > 1 ? 's' : ''}</span></span>
                    <span className="col-span-2 sm:col-span-1 flex items-center gap-2">
                      <span className="flex-1 h-2 rounded-full bg-[#F3EFE4] overflow-hidden"><span className="block h-full rounded-full bg-[#B8860B]" style={{ width: `${((s.anfoPerMeter || 0) / maxKg) * 100}%` }} /></span>
                      <span className="shrink-0 w-[100px] text-right text-[11px] font-black text-slate-700" style={MONO}>{s.anfoPerMeter === null ? '—' : `ANFO ${toFixedFr(s.anfoPerMeter, 1)} kg/m`}</span>
                    </span>
                    <span className={`col-span-2 sm:col-span-1 sm:text-right text-[10px] font-bold ${e.text}`}>
                      {s.anfoPctOfTheo === null ? 'Sans théorique' : `ANFO ${toFixedFr(s.anfoPctOfTheo, 0)} % du théorique`}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] font-semibold text-slate-400 mt-2">Le Bure Imiter Est est compté dans Imiter Est. Un clic sur un secteur filtre tout le bloc.</p>
          </div>
        </>
      )}

      {renderFullCompare && (
        <div className="mt-4">
          <button type="button" onClick={() => setShowCompare(!showCompare)} aria-expanded={showCompare}
            className="inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer">
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showCompare ? 'rotate-180' : ''}`} />
            {showCompare ? 'Masquer la comparaison complète des secteurs' : 'Comparaison complète des secteurs'}
          </button>
          {showCompare && <div className="mt-3 rounded-2xl border border-[#E8E4DA] bg-white p-4">{renderFullCompare()}</div>}
        </div>
      )}
    </div>
  );
};
