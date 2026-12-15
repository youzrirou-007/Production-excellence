import React from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Cell } from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import { toFixedFr } from '../../lib/formatNumber';
import type { ExplosifsEcartState } from '../../lib/explosifsDeviation';

/* ──────────────────────────────────────────────────────────────────────────
   Suivi Explosifs (Espace DT) : la consommation du mois de clôture, comparée
   au calcul technique (théorique), jour par jour et secteur par secteur.
   Aucun calcul métier ici : l'Espace DT donne les chiffres (registres scellés).
   ────────────────────────────────────────────────────────────────────────── */

/**
 * `anfo` / `tovex` / `amorces` = consommation totale (creusements divers compris). Les ratios « par mètre » utilisent
 * `ratioAnfo` / `ratioTovex` / `ratioAmorces` : explosifs des seules lignes comptées au mètre (porte du métrage).
 */
export interface ExpDay { date: string; sealed: boolean; anfo: number; tovex: number; amorces: number; meters: number; rounds: number; theo: number; knownAnfo: number; ratioAnfo: number }
export interface ExpSector { name: string; anfo: number; tovex: number; meters: number; theo: number; knownAnfo: number; ratioAnfo: number }
export interface ExpStats {
  anfo: number; tovex: number; amorces: number; meters: number; rounds: number;
  ratioAnfo: number; ratioTovex: number; ratioAmorces: number;
  planMeters: number; theo: number; knownAnfo: number; ecartPct: number | null; state: ExplosifsEcartState; unknownRounds: number;
}

const int0 = (v: number) => Math.round(v).toLocaleString('fr-FR');
const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;
const STATE: Record<ExplosifsEcartState, { label: string; color: string; text: string; chip: string }> = {
  normal: { label: 'Conforme au calcul technique', color: '#059669', text: 'text-emerald-700', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  sur: { label: 'Surconsommation', color: '#E11D48', text: 'text-rose-700', chip: 'bg-rose-50 text-rose-700 border-rose-200' },
  sous: { label: 'Sous-consommation', color: '#D97706', text: 'text-amber-700', chip: 'bg-amber-50 text-amber-700 border-amber-200' },
  inconnu: { label: 'Sans théorique', color: '#94A3B8', text: 'text-slate-500', chip: 'bg-slate-50 text-slate-500 border-slate-200' },
};
const stateOf = (pct: number | null, tol: number): ExplosifsEcartState => (pct === null ? 'inconnu' : pct > tol ? 'sur' : pct < -tol ? 'sous' : 'normal');
const signed = (v: number, n = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${toFixedFr(Math.abs(v), n)}`;
const dayFr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

const Tile: React.FC<{ label: string; value: React.ReactNode; note?: React.ReactNode }> = ({ label, value, note }) => (
  <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
    <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2">{label}</p>
    <div className="text-[24px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{value}</div>
    {note && <div className="text-[10px] font-semibold text-slate-400 mt-2">{note}</div>}
  </div>
);
const unit = (u: string) => <span className="text-[12px] font-bold text-slate-400"> {u}</span>;

/** Jauge réel / théorique avec la bande de tolérance. */
const Gauge: React.FC<{ pct: number | null; tol: number }> = ({ pct, tol }) => {
  const span = Math.max(tol * 2.5, Math.abs(pct ?? 0) * 1.15);
  const x = (v: number) => `${50 + (Math.max(-span, Math.min(span, v)) / span) * 50}%`;
  return (
    <div className="relative h-8 mt-3" aria-hidden="true">
      <div className="absolute inset-x-0 top-3 h-2.5 rounded-full bg-[#F3EFE4]" />
      <div className="absolute top-3 h-2.5 bg-emerald-200" style={{ left: x(-tol), width: `calc(${x(tol)} - ${x(-tol)})` }} />
      <div className="absolute top-1.5 bottom-3.5 w-px bg-slate-400" style={{ left: '50%' }} />
      {pct !== null && <div className="absolute top-1 w-3.5 h-3.5 -ml-[7px] mt-[3px] rounded-full ring-2 ring-white" style={{ left: x(pct), background: STATE[stateOf(pct, tol)].color }} />}
      <span className="absolute left-0 bottom-0 text-[9px] font-bold text-slate-400" style={MONO}>−{int0(span)} %</span>
      <span className="absolute bottom-0 -translate-x-1/2 text-[9px] font-bold text-slate-500" style={{ left: '50%', ...MONO }}>théorique</span>
      <span className="absolute right-0 bottom-0 text-[9px] font-bold text-slate-400" style={MONO}>+{int0(span)} %</span>
    </div>
  );
};

export const ExplosifsView: React.FC<{
  month: string;
  onMonth: (m: string) => void;
  monthLabel: string;
  stats: ExpStats;
  tolerancePct: number;
  days: ExpDay[];
  sectors: ExpSector[];
  onOpenDay: (date: string) => void;
}> = ({ month, onMonth, monthLabel, stats: s, tolerancePct: tol, days, sectors, onOpenDay }) => {
  const st = STATE[s.state];
  const sealedDays = days.filter((d) => d.sealed);
  const chart = days.map((d) => ({
    date: d.date,
    label: dayFr(d.date),
    anfo: d.sealed ? d.anfo : null,
    // Barre pleine = ANFO comparé au théorique (gabarit connu) ; barre grise = ANFO sans gabarit connu, hors comparaison.
    anfoKnown: d.sealed ? Math.min(d.knownAnfo, d.anfo) : null,
    anfoOther: d.sealed ? Math.max(0, d.anfo - d.knownAnfo) : null,
    theo: d.sealed && d.theo > 0 ? d.theo : null,
    pct: d.sealed && d.theo > 0 ? ((d.knownAnfo - d.theo) / d.theo) * 100 : null,
  }));
  const maxKgm = Math.max(1, ...sectors.map((x) => (x.meters > 0 ? x.ratioAnfo / x.meters : 0)));

  return (
    <div className="space-y-4">
      {/* En-tête du mois */}
      <div className="rounded-2xl border border-[#E2C675] bg-[#FFFCF1] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Explosifs · période de clôture</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2.5">
            <span className="text-[22px] sm:text-[26px] font-extrabold leading-tight text-[#0E2A38] capitalize">{monthLabel}</span>
            <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wide ${st.chip}`}>{st.label}</span>
          </p>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">{sealedDays.length} registre{sealedDays.length > 1 ? 's' : ''} scellé{sealedDays.length > 1 ? 's' : ''} · {s.rounds} volée{s.rounds > 1 ? 's' : ''} tirée{s.rounds > 1 ? 's' : ''}</p>
        </div>
        <input type="month" value={month} onChange={(e) => e.target.value && onMonth(e.target.value)} aria-label="Mois de clôture"
          className="bg-white border border-[#E2C675] text-[#7C6A3E] text-[11px] font-bold rounded-lg px-3 py-1.5 outline-none" />
      </div>

      {/* Lectures du mois */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Tile label="ANFO consommé" value={<>{int0(s.anfo)}{unit('kg')}</>} note={s.rounds > 0 ? `${toFixedFr(s.anfo / s.rounds, 1)} kg par volée tirée` : 'Aucune volée tirée'} />
        <Tile label="Tovex et amorces" value={<>{toFixedFr(s.tovex, 1)}{unit('kg')}</>} note={`${int0(s.amorces)} amorces`} />
        <Tile label="ANFO par mètre foré" value={<>{s.meters > 0 ? toFixedFr(s.ratioAnfo / s.meters, 1) : '—'}{unit('kg/m')}</>}
          note={s.meters > 0 ? `Tovex ${toFixedFr(s.ratioTovex / s.meters, 2)} kg/m · amorces ${toFixedFr(s.ratioAmorces / s.meters, 2)} /m · ${toFixedFr(s.meters, 1)} m forés` : 'Aucun mètre foré'} />
        <Tile label="Forage du mois" value={<>{toFixedFr(s.meters, 1)}{unit(`/ ${toFixedFr(s.planMeters, 1)} m`)}</>}
          note={s.planMeters > 0 ? `${toFixedFr((s.meters / s.planMeters) * 100, 0)} % du prévu (planning de la veille)` : 'Aucun prévu'} />
      </div>

      {/* Réel et théorique */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-3">
        <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">ANFO réel et calcul technique</p>
          <p className={`mt-2 text-[28px] font-extrabold leading-none ${st.text}`} style={MONO}>{s.ecartPct === null ? '—' : `${signed(s.ecartPct, 1)} %`}</p>
          <p className="text-[11px] font-semibold text-slate-500 mt-1" style={MONO}>{int0(s.knownAnfo)} kg réels / {int0(s.theo)} kg théoriques</p>
          <Gauge pct={s.ecartPct} tol={tol} />
          <p className="text-[10px] font-semibold text-slate-400 mt-2">
            Bande verte : tolérance ± {tol} %. Le théorique additionne, volée par volée, l'ANFO du calcul technique de sa galerie (9 m² / 12 m²) et de sa barre (1,8 m / 2,4 m).
            {s.unknownRounds > 0 && ` ${s.unknownRounds} volée${s.unknownRounds > 1 ? 's' : ''} sans gabarit connu ${s.unknownRounds > 1 ? 'sont exclues' : 'est exclue'}.`}
          </p>
        </div>
        <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Jour par jour · un clic ouvre le Journal</p>
            <p className="flex items-center gap-3 text-[10px] font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1"><i className="w-3 h-2.5 rounded-sm bg-[#D9B45A]" />ANFO réel</span>
              <span className="inline-flex items-center gap-1"><i className="w-3 h-0.5 bg-[#0E2A38]" />Théorique</span>
              <span className="inline-flex items-center gap-1"><i className="w-3 h-2.5 rounded-sm bg-rose-400" />Hors tolérance</span>
              <span className="inline-flex items-center gap-1"><i className="w-3 h-2.5 rounded-sm bg-slate-300" />Hors comparaison</span>
            </p>
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}
                onClick={(e: any) => { const raw = e?.activeTooltipIndex ?? e?.activeIndex; const i = raw === null || raw === undefined || raw === '' ? NaN : Number(raw); const row = Number.isInteger(i) ? chart[i] : null; if (row) onOpenDay(row.date); }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#F1EDE2" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#94A3B8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#E8E4DA' }} interval="preserveStartEnd" />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} tickLine={false} axisLine={false} width={44} />
                <Tooltip
                  cursor={{ fill: 'rgba(217,180,90,0.12)' }}
                  contentStyle={{ background: '#FFFDF6', border: '1px solid #E2C675', borderRadius: 10, fontSize: 11 }}
                  labelStyle={{ color: '#0E2A38', fontWeight: 800 }}
                  formatter={(v: any, name: any) => [v === null || v === undefined ? '—' : `${int0(Number(v))} kg`, name === 'anfoKnown' ? 'ANFO comparé au théorique' : name === 'anfoOther' ? 'ANFO hors comparaison (gabarit inconnu ou aucune volée comptée)' : 'Théorique']}
                />
                <Bar dataKey="anfoKnown" stackId="a" maxBarSize={22} style={{ cursor: 'pointer' }}>
                  {chart.map((d) => <Cell key={d.date} fill={d.pct !== null && Math.abs(d.pct) > tol ? '#FB7185' : '#D9B45A'} />)}
                </Bar>
                <Bar dataKey="anfoOther" stackId="a" fill="#CBD5E1" radius={[4, 4, 0, 0]} maxBarSize={22} style={{ cursor: 'pointer' }} />
                <Line dataKey="theo" type="monotone" stroke="#0E2A38" strokeWidth={1.8} dot={false} connectNulls={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Par secteur */}
      <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
        <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">Par secteur</p>
        <div className="space-y-1.5">
          {sectors.map((x) => {
            const kgm = x.meters > 0 ? x.ratioAnfo / x.meters : null;
            const pct = x.theo > 0 ? ((x.knownAnfo - x.theo) / x.theo) * 100 : null;
            const sst = STATE[stateOf(pct, tol)];
            return (
              <div key={x.name} className="grid grid-cols-[90px_minmax(0,1fr)] sm:grid-cols-[100px_150px_minmax(0,1fr)_190px] items-center gap-x-3 gap-y-1 rounded-xl border border-[#EEEAE0] px-3 py-2">
                <span className="text-[12px] font-extrabold text-[#0E2A38]">{x.name}</span>
                <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap" style={MONO}>{int0(x.anfo)} kg · {toFixedFr(x.meters, 1)} m</span>
                <span className="col-span-2 sm:col-span-1 flex items-center gap-2">
                  <span className="flex-1 h-2 rounded-full bg-[#F3EFE4] overflow-hidden"><span className="block h-full rounded-full bg-[#B8860B]" style={{ width: `${((kgm ?? 0) / maxKgm) * 100}%` }} /></span>
                  <span className="shrink-0 w-[110px] text-right text-[11px] font-black text-slate-700" style={MONO}>{kgm === null ? '—' : `ANFO ${toFixedFr(kgm, 1)} kg/m`}</span>
                </span>
                <span className={`col-span-2 sm:col-span-1 sm:text-right text-[10px] font-bold ${sst.text}`}>{pct === null ? 'Sans théorique' : `ANFO ${signed(pct, 1)} % vs théorique`}</span>
              </div>
            );
          })}
        </div>
        <p className="text-[10px] font-semibold text-slate-400 mt-2">ANFO kg/m = ANFO seul ÷ mètres forés (Tovex et amorces sont comptés à part). Le Bure Imiter Est est compté dans Imiter Est.</p>
      </div>

      {/* Détail journalier */}
      <div className="rounded-2xl border border-[#E8E4DA] bg-white overflow-hidden">
        <p className="px-4 pt-4 pb-2 text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Détail journalier</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left border-collapse">
            <thead>
              <tr className="bg-[#FBF8EF] text-[9px] font-black uppercase tracking-wider text-[#7C6A3E] border-y border-[#EEEAE0]">
                <th className="px-4 py-2">Jour</th>
                <th className="px-3 py-2 text-right">ANFO</th>
                <th className="px-3 py-2 text-right">Théorique</th>
                <th className="px-3 py-2 text-right">Écart</th>
                <th className="px-3 py-2 text-right">Tovex</th>
                <th className="px-3 py-2 text-right">Amorces</th>
                <th className="px-3 py-2 text-right">ANFO kg/m</th>
                <th className="px-4 py-2 text-right" />
              </tr>
            </thead>
            <tbody>
              {days.map((d) => {
                const pct = d.sealed && d.theo > 0 ? ((d.knownAnfo - d.theo) / d.theo) * 100 : null;
                const dst = STATE[stateOf(pct, tol)];
                return (
                  <tr key={d.date} onClick={() => onOpenDay(d.date)} className="border-b border-[#F3EFE4] hover:bg-[#FFFBEF] cursor-pointer text-[11px]" style={MONO}>
                    <td className="px-4 py-2 font-sans font-bold text-slate-700">{dayFr(d.date)}{!d.sealed && <span className="ml-2 font-sans text-[9px] font-black uppercase text-slate-400">sans registre scellé</span>}</td>
                    <td className="px-3 py-2 text-right font-bold text-[#0E2A38]">{d.sealed ? `${int0(d.anfo)} kg` : '—'}</td>
                    <td className="px-3 py-2 text-right text-slate-500">{d.sealed && d.theo > 0 ? `${int0(d.theo)} kg` : '—'}</td>
                    <td className={`px-3 py-2 text-right font-black ${dst.text}`}>{pct === null ? "—" : `${signed(pct, 1)} %`}</td>
                    <td className="px-3 py-2 text-right text-slate-600">{d.sealed ? `${toFixedFr(d.tovex, 1)} kg` : '—'}</td>
                    <td className="px-3 py-2 text-right text-slate-600">{d.sealed ? int0(d.amorces) : '—'}</td>
                    <td className="px-3 py-2 text-right text-slate-600">{d.sealed && d.meters > 0 ? toFixedFr(d.ratioAnfo / d.meters, 1) : '—'}</td>
                    <td className="px-4 py-2 text-right"><ArrowUpRight className="inline w-3.5 h-3.5 text-slate-300" /></td>
                  </tr>
                );
              })}
              {days.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-[11px] font-semibold text-slate-400">Aucun jour sur cette période.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
