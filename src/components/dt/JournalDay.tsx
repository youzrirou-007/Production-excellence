import React from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, ClipboardList, FileDown, StickyNote, UserRound } from 'lucide-react';
import { toFixedFr } from '../../lib/formatNumber';
import { rateTone } from '../../lib/sectorAggregates';
import { serverNow } from '../../lib/serverClock';

/* ──────────────────────────────────────────────────────────────────────────
   Journal de la Mine (Espace DT) : la page du registre d'UN jour.
   Chaque chiffre du jour est dit une fois, à sa place, et mène à la page qui le prouve.
   Aucun calcul métier ici : l'Espace DT donne les chiffres (mêmes règles que l'Analyse).
   ────────────────────────────────────────────────────────────────────────── */

export type PosteStatus = 'scelle' | 'planifie' | 'non_scelle' | 'non_saisi';

export interface JournalSectorLine {
  name: string;
  planMet: number;
  realMet: number;
  rate: number | null;
  ratees: number;
  chef: string | null;
}

export interface JournalPoste {
  n: 1 | 2 | 3;
  label: string;
  hours: string;
  status: PosteStatus;
  chef: string | null;
  sectors: JournalSectorLine[];
  planMet: number;
  realMet: number;
  rate: number | null;
  wagons: number;
  wagonsPlan: number;
  anfo: number;
  tovex: number;
  amorces: number;
  tirs: number;
  ratees: number;
  gaps: number;
  gapsExplained: number;
  explications: Array<{ id: string; chantier: string; cause: string; remarks?: string; by?: string }>;
}

export interface JournalDayData {
  date: string;
  todayStr: string;
  sealed: boolean;
  /** Message quand le registre n'est pas scellé ou absent (sinon null). */
  notice: string | null;
  totalReel: number;
  totalPlan: number;
  metRate: number | null;
  wagonsReel: number;
  wagonsPlan: number;
  wagRate: number | null;
  anfo: number;
  /** ANFO des seules lignes comptées au mètre (jamais un creusement divers) : base du « kg/m ». */
  ratioAnfo: number;
  tovex: number;
  amorces: number;
  ecartsTotal: number;
  ecartsExpliques: number;
  postes: JournalPoste[];
  /** Cumul de la période de clôture jusqu'au jour affiché inclus ; null sans registre scellé. */
  month: { label: string; meters: number; wagons: number; anfo: number; ratioAnfo: number; days: number } | null;
}

const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;
const SLATE = '#0E2A38';
const GOLD_BTN = 'inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const TONE: Record<string, { ring: string; chip: string; bar: string; frise: string }> = {
  ok: { ring: '#059669', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200', bar: 'bg-emerald-500', frise: '#10B981' },
  warn: { ring: '#D97706', chip: 'bg-amber-50 text-amber-700 border-amber-200', bar: 'bg-amber-500', frise: '#F59E0B' },
  bad: { ring: '#E11D48', chip: 'bg-rose-50 text-rose-700 border-rose-200', bar: 'bg-rose-500', frise: '#F43F5E' },
  none: { ring: '#94A3B8', chip: 'bg-slate-50 text-slate-500 border-slate-200', bar: 'bg-slate-300', frise: '#CBD5E1' },
};
const toneOf = (r: number | null) => TONE[rateTone(r)] || TONE.none;
const pctTxt = (r: number | null) => (r === null ? '—' : `${toFixedFr(r, 0)} %`);
const STATUS: Record<PosteStatus, { label: string; chip: string }> = {
  scelle: { label: 'Scellé', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  planifie: { label: 'Planifié', chip: 'bg-sky-50 text-sky-700 border-sky-200' },
  non_scelle: { label: 'Non scellé', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  non_saisi: { label: 'Non saisi', chip: 'bg-slate-50 text-slate-500 border-slate-200' },
};
const longDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d.getTime())) return iso;
  const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const dayFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const Ring: React.FC<{ uid: string; rate: number | null }> = ({ uid, rate }) => {
  const r = 23.5, c = 2 * Math.PI * r, f = rate === null ? 0 : Math.max(0, Math.min(rate / 100, 1));
  return (
    <svg viewBox="0 0 64 64" width="60" height="60" className="shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-bz`} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F7E3A1" /><stop offset="45%" stopColor="#D9B45A" /><stop offset="100%" stopColor="#9C7A2B" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#FFF9E3" stroke={`url(#${uid}-bz)`} strokeWidth="2.5" />
      <circle cx="32" cy="32" r={r} fill="none" stroke="#F0E2B6" strokeWidth="5" />
      {f > 0 && <circle className="dt-dial__arc" cx="32" cy="32" r={r} fill="none" stroke={toneOf(rate).ring} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${f * c} ${c}`} transform="rotate(-90 32 32)" />}
      <text x="32" y="36" textAnchor="middle" style={{ ...MONO, fontSize: 11.5, fontWeight: 800, fill: SLATE }}>{rate === null ? '—' : `${toFixedFr(rate, 0)}%`}</text>
    </svg>
  );
};

const Tile: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
    <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2.5">{label}</p>
    {children}
  </div>
);

/** La journée de 07h00 à 07h00 : les trois postes à leur taux, la dernière heure (tir) marquée. */
const DayFrise: React.FC<{ date: string; postes: JournalPoste[]; sealed: boolean }> = ({ date, postes, sealed }) => {
  const start = new Date(`${date}T07:00:00`).getTime();
  const elapsed = (serverNow() - start) / 60000;
  const now = elapsed >= 0 && elapsed < 1440 ? elapsed / 1440 : null;
  const pos = (h: number) => `${(h / 24) * 100}%`;
  return (
    <div className="rounded-2xl border border-[#E8E4DA] bg-white px-4 pt-3 pb-2.5">
      <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2">La journée, de 07h00 à 07h00</p>
      <div className="relative h-9">
        <div className="absolute inset-x-0 top-1/2 h-px bg-[#E8E4DA]" />
        {postes.map((p, i) => {
          const from = i * 8, t = toneOf(sealed ? p.rate : null);
          return (
            <div key={p.n} className="absolute top-1 bottom-1 rounded-lg overflow-hidden flex" style={{ left: pos(from), width: pos(7) }}
              title={`${p.label} · ${p.hours} · ${sealed ? `${toFixedFr(p.realMet, 1)} / ${toFixedFr(p.planMet, 1)} m` : 'registre non scellé'}`}>
              <div className={`flex-1 flex items-center px-2 ${sealed ? '' : 'border border-dashed border-slate-300 bg-white'}`} style={sealed ? { background: `${t.frise}26`, borderLeft: `3px solid ${t.frise}` } : undefined}>
                <span className="text-[10px] font-black text-[#0E2A38] whitespace-nowrap">P{p.n}</span>
                <span className="ml-1.5 text-[10px] font-bold text-slate-500 whitespace-nowrap" style={MONO}>{sealed ? pctTxt(p.rate) : '—'}</span>
                {p.ratees > 0 && <span className="ml-auto w-4 h-4 rounded-full bg-rose-600 text-white grid place-items-center text-[9px] font-black" title={`${p.ratees} volée(s) ratée(s)`}>{p.ratees}</span>}
              </div>
              <div className="w-[14.3%] dt-gallery__tirzone" title="Heure du tir" />
            </div>
          );
        })}
        {now !== null && (
          <div className="absolute top-0 bottom-0 w-0.5 bg-[#0E2A38]" style={{ left: `${now * 100}%` }}>
            <span className="absolute -top-0.5 -left-[3px] w-2 h-2 rounded-full bg-[#0E2A38]" />
          </div>
        )}
      </div>
      <div className="relative h-4 mt-1" aria-hidden="true">
        {[0, 7, 8, 15, 16, 23, 24].map((h) => (
          <span key={h} className={`absolute -translate-x-1/2 text-[9px] font-black text-slate-400 ${[7, 15, 23].includes(h) ? 'hidden sm:inline' : ''}`} style={{ left: pos(h), ...MONO }}>
            {String((7 + h) % 24).padStart(2, '0')}h
          </span>
        ))}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-3 text-[10px] font-semibold text-slate-400">
        <span className="inline-flex items-center gap-1"><i className="w-3 h-2 rounded-sm dt-gallery__tirzone" />Heure du tir</span>
        <span>Couleur : taux de forage du poste</span>
        {now !== null && <span className="inline-flex items-center gap-1"><i className="w-0.5 h-3 bg-[#0E2A38]" />Maintenant</span>}
      </p>
    </div>
  );
};

export const JournalDay: React.FC<{
  data: JournalDayData;
  loading: boolean;
  onPickDate: (d: string) => void;
  /** Jour de registre précédent / suivant (les jours sans registre sont sautés) ; null = bouton désactivé. */
  prevDate: string | null;
  nextDate: string | null;
  onOpenRegister: (date: string) => void;
  onOpenExplications: (date: string) => void;
  onOpenOverview: () => void;
  onPdf: () => void;
  generatingPdf: boolean;
}> = ({ data: d, loading, onPickDate, prevDate, nextDate, onOpenRegister, onOpenExplications, onOpenOverview, onPdf, generatingPdf }) => {
  const uid = React.useId().replace(/:/g, '');
  const isToday = d.date === d.todayStr;
  const dayStatus = d.sealed ? STATUS.scelle : d.postes.some((p) => p.status === 'non_scelle') ? STATUS.non_scelle : d.postes.some((p) => p.status === 'planifie') ? STATUS.planifie : STATUS.non_saisi;
  const maxPlan = Math.max(1, ...d.postes.map((p) => Math.max(p.planMet, p.realMet)));
  const ecartsAExpliquer = d.ecartsTotal - d.ecartsExpliques;

  return (
    <div className="space-y-4">
      {/* En-tête du jour */}
      <div className="rounded-2xl border border-[#E2C675] bg-[#FFFCF1] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Registre du jour{isToday ? " · aujourd'hui" : ''}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2.5">
              <span className="text-[22px] sm:text-[26px] font-extrabold leading-tight text-[#0E2A38]">{longDate(d.date)}</span>
              <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wide ${dayStatus.chip}`}>{dayStatus.label}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={GOLD_BTN} disabled={!prevDate} onClick={() => prevDate && onPickDate(prevDate)} title={prevDate ? `Registre précédent : ${dayFr(prevDate)}` : 'Aucun registre plus ancien'}>
              <ChevronLeft className="w-3.5 h-3.5" />{prevDate ? `Précédent · ${dayFr(prevDate)}` : 'Précédent'}
            </button>
            <button type="button" className={GOLD_BTN} disabled={isToday} onClick={() => onPickDate(d.todayStr)}>Aujourd'hui</button>
            <button type="button" className={GOLD_BTN} disabled={!nextDate} onClick={() => nextDate && onPickDate(nextDate)} title={nextDate ? `Registre suivant : ${dayFr(nextDate)}` : 'Pas de jour suivant'}>
              {nextDate ? `Suivant · ${dayFr(nextDate)}` : 'Suivant'}<ChevronRight className="w-3.5 h-3.5" />
            </button>
            <input type="date" value={d.date} max={d.todayStr} aria-label="Choisir une date"
              onChange={(e) => { if (e.target.value) onPickDate(e.target.value); }}
              className="bg-white border border-[#E2C675] text-[#7C6A3E] text-[11px] font-bold rounded-lg px-3 py-1.5 outline-none" />
            <button type="button" className={GOLD_BTN} onClick={onPdf} disabled={generatingPdf || loading}>
              <FileDown className="w-3.5 h-3.5" />{generatingPdf ? 'Préparation…' : 'PDF du jour'}
            </button>
          </div>
        </div>
        {d.notice && !loading && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800">{d.notice}</p>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white h-64 grid place-items-center text-[11px] font-bold text-[#7C6A3E]">Chargement du journal…</div>
      ) : (
        <>
          {/* Les quatre lectures du jour, une seule fois */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <Tile label="Forage">
              <div className="flex items-center gap-3">
                <Ring uid={`${uid}a`} rate={d.metRate} />
                <div>
                  <p className="text-[19px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{d.sealed ? toFixedFr(d.totalReel, 1) : '—'}<span className="text-[11px] font-bold text-slate-400"> / {toFixedFr(d.totalPlan, 1)} m</span></p>
                  <p className="text-[10px] font-semibold text-slate-400 mt-1">{d.sealed ? (d.metRate === null ? 'Aucun prévu' : 'Réalisé / prévu') : 'Registre non scellé'}</p>
                </div>
              </div>
            </Tile>
            <Tile label="Wagons extraits">
              <div className="flex items-center gap-3">
                <Ring uid={`${uid}b`} rate={d.wagRate} />
                <div>
                  <p className="text-[19px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{d.sealed ? d.wagonsReel : '—'}<span className="text-[11px] font-bold text-slate-400"> / {d.wagonsPlan}</span></p>
                  <p className="text-[10px] font-semibold text-slate-400 mt-1">{d.sealed ? (d.wagRate === null ? 'Aucun prévu' : 'Réalisé / prévu') : 'Registre non scellé'}</p>
                </div>
              </div>
            </Tile>
            <Tile label="Explosifs">
              {!d.sealed ? (
                <><p className="text-[22px] font-extrabold leading-none text-slate-300" style={MONO}>—</p><p className="text-[10px] font-semibold text-slate-400 mt-1.5">Comptés une fois le registre scellé</p></>
              ) : <>
              <p className="text-[22px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{toFixedFr(d.anfo, 0)}<span className="text-[11px] font-bold text-slate-400"> kg ANFO</span></p>
              <p className="text-[11px] font-semibold text-slate-500 mt-1.5" style={MONO}>Tovex {toFixedFr(d.tovex, 1)} kg · {toFixedFr(d.amorces, 0)} amorces</p>
              <p className="text-[10px] font-semibold text-slate-400">{d.totalReel > 0 ? `${toFixedFr(d.ratioAnfo / d.totalReel, 1)} kg d'ANFO par mètre` : 'Aucun mètre foré'}</p>
              </>}
            </Tile>
            <Tile label="Écarts de minage">
              {!d.sealed ? (
                <><p className="text-[22px] font-extrabold leading-none text-slate-300" style={MONO}>—</p><p className="text-[10px] font-semibold text-slate-400 mt-1.5">Lus une fois le registre scellé</p></>
              ) : <>
              <p className={`text-[22px] font-extrabold leading-none ${ecartsAExpliquer > 0 ? 'text-amber-700' : d.ecartsTotal > 0 ? 'text-emerald-700' : 'text-[#0E2A38]'}`} style={MONO}>
                {d.ecartsExpliques}<span className="text-[11px] font-bold text-slate-400"> / {d.ecartsTotal} expliqués</span>
              </p>
              <p className="text-[10px] font-semibold text-slate-400 mt-1.5">Volées ratées, rendements faibles, changements de galerie, prévus non réalisés</p>
              {d.ecartsTotal > 0 && (
                <button type="button" onClick={() => onOpenExplications(d.date)} className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#7C6A3E] hover:underline cursor-pointer">
                  {ecartsAExpliquer > 0 ? `${ecartsAExpliquer} à expliquer` : 'Voir les explications'}<ArrowUpRight className="w-3 h-3" />
                </button>
              )}
              </>}
            </Tile>
          </div>

          <DayFrise date={d.date} postes={d.postes} sealed={d.sealed} />

          {/* Les trois postes */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {d.postes.map((p) => {
              const st = STATUS[p.status];
              const pending = p.gaps - p.gapsExplained;
              return (
                <div key={p.n} className={`rounded-2xl border bg-white p-4 flex flex-col ${p.status === 'scelle' ? 'border-[#D9B45A]' : 'border-[#E8E4DA]'}`}>
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#EEEAE0]">
                    <div className="min-w-0">
                      <p className="text-[15px] font-extrabold text-[#0E2A38]">{p.label} <span className="text-[11px] font-bold text-slate-400" style={MONO}>{p.hours}</span></p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] font-semibold text-slate-500 truncate">
                        <UserRound className="w-3 h-3 shrink-0" />Chef : <span className={p.chef ? 'font-bold text-slate-700' : 'italic text-slate-400'}>{p.chef || 'non renseigné'}</span>
                      </p>
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wide ${st.chip}`}>{st.label}</span>
                  </div>

                  <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mt-3 mb-1.5">Avancement par secteur</p>
                  <div className="space-y-1.5">
                    {p.sectors.map((s) => {
                      const r = d.sealed ? s.rate : null;
                      return (
                        <div key={s.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 items-center">
                          <p className="min-w-0 flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-slate-700 whitespace-nowrap">{s.name}</span>
                            {s.ratees > 0 && <span className="px-1.5 rounded-full bg-rose-50 border border-rose-200 text-[9px] font-black text-rose-700 whitespace-nowrap">{s.ratees} V.R</span>}
                            {s.chef && s.chef !== p.chef && <span className="text-[9px] font-semibold text-slate-400 truncate">· {s.chef}</span>}
                          </p>
                          <p className="flex items-center gap-1.5 justify-end">
                            <span className="text-[10px] font-semibold text-slate-500 whitespace-nowrap" style={MONO}>{d.sealed ? toFixedFr(s.realMet, 1) : '—'} / {toFixedFr(s.planMet, 1)} m</span>
                            <span className={`w-11 text-center px-1 rounded border text-[9px] font-black ${toneOf(r).chip}`}>{pctTxt(r)}</span>
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#EEEAE0] grid grid-cols-3 gap-1.5 text-center">
                    {([['ANFO', `${toFixedFr(p.anfo, 0)} kg`], ['Tovex', `${toFixedFr(p.tovex, 1)} kg`], ['Amorces', toFixedFr(p.amorces, 0)]] as const).map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-[#FBF8EF] py-1.5">
                        <p className="text-[11px] font-black text-[#0E2A38]" style={MONO}>{d.sealed ? v : '—'}</p>
                        <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{k}</p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#EEEAE0] flex-1">
                    {!d.sealed ? (
                      <p className="text-[10px] font-semibold text-slate-400">Les écarts sont lus une fois le registre scellé.</p>
                    ) : p.gaps === 0 && p.explications.length === 0 ? (
                      <p className="text-[10px] font-semibold text-slate-400">Aucun écart de minage{p.tirs > 0 ? ` · ${p.tirs} tir${p.tirs > 1 ? 's' : ''}` : ''}</p>
                    ) : (
                      <>
                        <p className={`text-[10px] font-black ${pending > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {p.gaps} écart{p.gaps > 1 ? 's' : ''} de minage · {pending > 0 ? `${pending} sans explication` : 'tous expliqués'}
                        </p>
                        {p.explications.length > 0 && (
                          <div className="mt-1.5 max-h-[120px] overflow-y-auto space-y-1 pr-1">
                            {p.explications.map((e) => (
                              <div key={e.id} className="rounded-lg bg-[#FBF8EF] px-2 py-1.5 text-[10px]">
                                <p className="flex justify-between gap-2"><span className="font-bold text-slate-700 truncate">{e.chantier}</span>{e.by && <span className="text-slate-400 shrink-0">{e.by}</span>}</p>
                                <p className="text-slate-600"><StickyNote className="inline w-3 h-3 mr-1 -mt-0.5 text-slate-400" />{e.cause}{e.remarks ? <span className="italic"> — « {e.remarks} »</span> : null}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button type="button" className={GOLD_BTN} onClick={() => onOpenRegister(d.date)}><ClipboardList className="w-3.5 h-3.5" />Registre</button>
                    {d.sealed && p.gaps > 0 && <button type="button" className={GOLD_BTN} onClick={() => onOpenExplications(d.date)}><StickyNote className="w-3.5 h-3.5" />Explications</button>}
                  </div>
                </div>
              );
            })}
          </div>

          {/* La réglette des postes */}
          <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">Les trois postes côte à côte</p>
            <div className="space-y-2">
              {d.postes.map((p) => {
                const r = d.sealed ? p.rate : null;
                return (
                  <div key={p.n} className="grid grid-cols-[52px_minmax(0,1fr)] sm:grid-cols-[60px_minmax(0,1fr)_150px_90px] items-center gap-x-3 gap-y-1">
                    <span className="text-[11px] font-extrabold text-[#0E2A38]">Poste {p.n}</span>
                    <div className="relative h-3 rounded-full bg-[#F3EFE4] overflow-hidden">
                      <div className="absolute inset-y-0 left-0 rounded-full bg-[#E6DCC0]" style={{ width: `${(p.planMet / maxPlan) * 100}%` }} />
                      {d.sealed && <div className={`absolute inset-y-0 left-0 rounded-full ${toneOf(r).bar}`} style={{ width: `${(p.realMet / maxPlan) * 100}%` }} />}
                    </div>
                    <span className="col-start-2 sm:col-start-auto text-[11px] font-bold text-slate-600" style={MONO}>{d.sealed ? toFixedFr(p.realMet, 1) : '—'} / {toFixedFr(p.planMet, 1)} m · <span className="font-black">{pctTxt(r)}</span></span>
                    <span className="col-start-2 sm:col-start-auto text-[11px] font-bold text-slate-600 sm:text-right" style={MONO}>{d.sealed ? p.wagons : '—'} wagons</span>
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] font-semibold text-slate-400 mt-2.5">Barre claire : le prévu du poste. Barre colorée : le réalisé, à la couleur de son taux.</p>
          </div>

          {/* Le mois, en une ligne : le détail est dans la Vue d'ensemble */}
          {d.month && (
            <button type="button" onClick={onOpenOverview}
              className="w-full flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E2C675] bg-[#FFFCF1] px-4 py-3 text-left hover:border-[#b8860b] transition-colors cursor-pointer">
              <span className="text-[11px] font-semibold text-slate-600">
                <span className="font-black text-[#0E2A38] capitalize">{d.month.label}</span>, cumul au soir du {dayFr(d.date)} ({d.month.days} registre{d.month.days > 1 ? 's' : ''} scellé{d.month.days > 1 ? 's' : ''}) :
                <span className="font-black text-[#0E2A38]" style={MONO}> {toFixedFr(d.month.meters, 1)} m</span> ·
                <span className="font-black text-[#0E2A38]" style={MONO}> {d.month.wagons} wagons</span> ·
                <span className="font-black text-[#0E2A38]" style={MONO}> {d.month.meters > 0 ? toFixedFr(d.month.ratioAnfo / d.month.meters, 1) : '—'} kg d'ANFO/m</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#7C6A3E]">Vue d'ensemble<ArrowUpRight className="w-3.5 h-3.5" /></span>
            </button>
          )}
        </>
      )}
    </div>
  );
};
