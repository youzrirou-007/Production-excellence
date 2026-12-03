import React from 'react';
import { ResponsiveContainer, ComposedChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell } from 'recharts';
import { ArrowUpRight, Minus, RotateCcw, TrendingDown, TrendingUp } from 'lucide-react';
import { toFixedFr } from '../../lib/formatNumber';

/* ──────────────────────────────────────────────────────────────────────────
   Comparaison inter-mois (Espace DT) : les mois de clôture côte à côte
   (déclaré, géomètre, explosifs, wagons), la dérive de déclaration et le
   simulateur « et si ». Aucun calcul métier ici.
   ────────────────────────────────────────────────────────────────────────── */

export interface CompareRow {
  month: string;
  declaredMeters: number;
  geometreMeters: number;
  hasDeclared: boolean;
  hasGeo: boolean;
  gap: number | null;
  gapPct: number | null;
  anfo: number;
  wagons: number;
  specificCharge: number | null;
  rounds: number;
  daysCount: number;
  isCurrent: boolean;
}
export type CompareMetric = 'meters' | 'explosives' | 'efficiency' | 'extraction';

const int0 = (v: number) => Math.round(v).toLocaleString('fr-FR');
const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;
const GOLD_BTN = 'inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer';
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const shortMonth = (k: string) => `${MONTHS[Number(k.slice(5, 7)) - 1] || k} ${k.slice(2, 4)}`;
const signed = (v: number, n = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${toFixedFr(Math.abs(v), n)}`;
const METRICS: Array<[CompareMetric, string]> = [['meters', 'Déclaré et géomètre'], ['explosives', 'ANFO'], ['efficiency', 'ANFO par mètre'], ['extraction', 'Wagons']];

const Slider: React.FC<{ label: string; value: string; min: number; max: number; step?: number; v: number; onChange: (n: number) => void }> = ({ label, value, min, max, step = 1, v, onChange }) => (
  <label className="block">
    <span className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1"><span>{label}</span><span className="font-black text-[#9C7A2B]" style={MONO}>{value}</span></span>
    <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => onChange(Number(e.target.value))} className="dt-range w-full cursor-pointer" />
  </label>
);

export const CompareView: React.FC<{
  rows: CompareRow[];
  metric: CompareMetric;
  onMetric: (m: CompareMetric) => void;
  monthLabel: (k: string) => string;
  seuilFiable: number;
  seuilSuspect: number;
  onOpenMonth: (k: string) => void;
  sim: {
    ref: { month: string; partial: boolean; rounds: number; meters: number; anfo: number; advancePerRound: number; kgPerMeter: number } | null;
    volees: number; longueur: number; succes: number; charge: number;
    setVolees: (n: number) => void; setLongueur: (n: number) => void; setSucces: (n: number) => void; setCharge: (n: number) => void;
    reset: () => void;
    metres: number; anfo: number;
  };
}> = ({ rows, metric, onMetric, monthLabel, seuilFiable, seuilSuspect, onOpenMonth, sim }) => {
  const valueOf = (r: CompareRow): number | null =>
    metric === 'explosives' ? (r.hasDeclared ? r.anfo : null)
    : metric === 'efficiency' ? r.specificCharge
    : metric === 'extraction' ? (r.hasDeclared ? r.wagons : null)
    : (r.hasDeclared ? r.declaredMeters : null);
  const fmt = (v: number) => (metric === 'efficiency' ? `${toFixedFr(v, 1)} kg/m` : metric === 'explosives' ? `${int0(v)} kg` : metric === 'extraction' ? `${int0(v)} wagons` : `${toFixedFr(v, 1)} m`);
  const chart = rows.map((r) => ({ month: r.month, label: shortMonth(r.month), v: valueOf(r), geo: r.hasGeo ? r.geometreMeters : null, current: r.isCurrent }));
  const comparable = rows.filter((r) => r.gapPct !== null && r.gap !== null);
  const last = comparable[comparable.length - 1];
  const tone = !last ? 'none' : Math.abs(last.gapPct as number) <= seuilFiable ? 'ok' : Math.abs(last.gapPct as number) <= seuilSuspect ? 'warn' : 'bad';
  const TONE = {
    ok: { box: 'border-emerald-200 bg-emerald-50/50', title: 'text-emerald-800', label: 'Déclarations cohérentes' },
    warn: { box: 'border-amber-200 bg-amber-50/50', title: 'text-amber-800', label: 'Écart à surveiller' },
    bad: { box: 'border-rose-200 bg-rose-50/50', title: 'text-rose-800', label: 'Dérive détectée' },
    none: { box: 'border-[#E8E4DA] bg-white', title: 'text-slate-600', label: 'Diagnostic impossible' },
  }[tone];

  return (
    <div className="space-y-4">
      {/* En-tête */}
      <div className="rounded-2xl border border-[#E2C675] bg-[#FFFCF1] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Comparaison inter-mois</p>
          <p className="text-[22px] sm:text-[26px] font-extrabold leading-tight text-[#0E2A38]">Les mois de clôture côte à côte</p>
          <p className="text-[11px] font-semibold text-slate-500">Six derniers mois de clôture et les mois avec attachement · registres scellés uniquement</p>
        </div>
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Lecture">
          {METRICS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => onMetric(k)} aria-pressed={metric === k}
              className={`text-[10px] font-bold px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${metric === k ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{label}</button>
          ))}
        </div>
      </div>

      {/* Graphique */}
      <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">
            {metric === 'meters' ? 'Métrage déclaré et métrage du géomètre' : metric === 'explosives' ? "ANFO consommé par mois" : metric === 'efficiency' ? "ANFO par mètre foré" : 'Wagons extraits par mois'}
          </p>
          <p className="flex items-center gap-3 text-[10px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1"><i className={`w-3 h-2.5 rounded-sm ${metric === 'meters' ? 'bg-[#5C7785]' : 'bg-[#D9B45A]'}`} />{metric === 'meters' ? 'Déclaré' : 'Mois clôturé'}</span>
            {metric === 'meters' && <span className="inline-flex items-center gap-1"><i className="w-3 h-2.5 rounded-sm bg-[#D9B45A]" />Géomètre</span>}
            <span className="inline-flex items-center gap-1"><i className="w-3 h-2.5 rounded-sm bg-[#F0E2B6] border border-dashed border-[#D9B45A]" />Mois en cours (partiel)</span>
          </p>
        </div>
        <div className="h-[260px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chart} margin={{ top: 6, right: 6, left: -6, bottom: 0 }} barGap={3}>
              <CartesianGrid strokeDasharray="3 3" stroke="#F1EDE2" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 10, fontWeight: 700 }} tickLine={false} axisLine={{ stroke: '#E8E4DA' }} />
              <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} tickLine={false} axisLine={false} width={48} />
              <Tooltip
                cursor={{ fill: 'rgba(217,180,90,0.12)' }}
                contentStyle={{ background: '#FFFDF6', border: '1px solid #E2C675', borderRadius: 10, fontSize: 11 }}
                labelStyle={{ color: '#0E2A38', fontWeight: 800 }}
                formatter={(v: any, name: any) => [v === null || v === undefined ? '—' : fmt(Number(v)), name === 'geo' ? 'Géomètre' : metric === 'meters' ? 'Déclaré' : 'Valeur']}
              />
              <Bar dataKey="v" radius={[4, 4, 0, 0]} maxBarSize={34}>
                {chart.map((d) => <Cell key={d.month} fill={d.current ? '#F0E2B6' : metric === 'meters' ? '#5C7785' : '#D9B45A'} stroke={d.current ? '#D9B45A' : undefined} strokeDasharray={d.current ? '3 2' : undefined} />)}
              </Bar>
              {metric === 'meters' && <Bar dataKey="geo" fill="#D9B45A" radius={[4, 4, 0, 0]} maxBarSize={34} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <p className="text-[10px] font-semibold text-slate-400 mt-1">Une barre absente = donnée absente (jamais un faux zéro).</p>
      </div>

      {/* Tableau */}
      <div className="rounded-2xl border border-[#E8E4DA] bg-white overflow-hidden">
        <p className="px-4 pt-4 pb-2 text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Mois par mois · un clic ouvre l'attachement du mois</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse">
            <thead>
              <tr className="bg-[#FBF8EF] text-[9px] font-black uppercase tracking-wider text-[#7C6A3E] border-y border-[#EEEAE0]">
                <th className="px-4 py-2">Mois</th>
                <th className="px-3 py-2 text-right">Déclaré</th>
                <th className="px-3 py-2 text-right">Géomètre</th>
                <th className="px-3 py-2 text-right">Écart</th>
                <th className="px-3 py-2 text-right">ANFO</th>
                <th className="px-3 py-2 text-right">ANFO / m</th>
                <th className="px-3 py-2 text-right">Wagons</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const prev = i > 0 ? rows[i - 1] : null;
                // Tendance seulement entre deux mois clôturés avec registres (±5 %).
                const rel = prev && prev.hasDeclared && r.hasDeclared && !r.isCurrent && prev.declaredMeters > 0 ? (r.declaredMeters - prev.declaredMeters) / prev.declaredMeters : null;
                const gapTone = r.gapPct === null ? 'text-slate-400' : Math.abs(r.gapPct) <= seuilFiable ? 'text-emerald-700' : Math.abs(r.gapPct) <= seuilSuspect ? 'text-amber-700' : 'text-rose-700';
                return (
                  <tr key={r.month} onClick={() => onOpenMonth(r.month)} className="border-b border-[#F3EFE4] hover:bg-[#FFFBEF] cursor-pointer text-[11px]" style={MONO}>
                    <td className="px-4 py-2.5 font-sans">
                      <span className="font-bold text-slate-800 capitalize">{monthLabel(r.month)}</span>
                      {r.isCurrent && <span className="ml-1.5 text-[9px] font-black uppercase text-[#9C7A2B] bg-[#FFF3C9] border border-[#E2C675] rounded px-1.5 py-0.5">en cours</span>}
                      {r.hasDeclared && <span className="block text-[10px] font-semibold text-slate-400">{r.daysCount} registre{r.daysCount > 1 ? 's' : ''} scellé{r.daysCount > 1 ? 's' : ''}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-[#0E2A38] whitespace-nowrap">
                      {rel !== null && (rel > 0.05 ? <TrendingUp className="inline w-3.5 h-3.5 mr-1 text-emerald-600" /> : rel < -0.05 ? <TrendingDown className="inline w-3.5 h-3.5 mr-1 text-rose-600" /> : <Minus className="inline w-3.5 h-3.5 mr-1 text-slate-400" />)}
                      {r.hasDeclared ? `${toFixedFr(r.declaredMeters, 1)} m` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-[#9C7A2B]">{r.hasGeo ? `${toFixedFr(r.geometreMeters, 1)} m` : <span className="font-sans text-[10px] font-semibold text-slate-400">non saisi</span>}</td>
                    <td className={`px-3 py-2.5 text-right font-black ${gapTone}`}>{r.gap !== null && r.gapPct !== null ? `${signed(r.gap, 1)} m · ${signed(r.gapPct, 1)} %` : '—'}</td>
                    <td className="px-3 py-2.5 text-right text-slate-600">{r.hasDeclared ? `${int0(r.anfo)} kg` : '—'}</td>
                    <td className="px-3 py-2.5 text-right text-slate-600">{r.specificCharge !== null ? toFixedFr(r.specificCharge, 1) : '—'}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-700">{r.hasDeclared ? int0(r.wagons) : '—'}</td>
                    <td className="px-4 py-2.5 text-right"><ArrowUpRight className="inline w-3.5 h-3.5 text-slate-300" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2.5 text-[10px] font-semibold text-slate-400">L'écart compare le géomètre aux registres des mêmes chantiers. Flèche : variation du déclaré de plus de 5 % par rapport au mois précédent (mois clôturés seulement).</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Dérive */}
        <div className={`rounded-2xl border p-4 ${TONE.box}`}>
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Dérive de déclaration</p>
          <p className={`mt-1 text-[16px] font-extrabold ${TONE.title}`}>{TONE.label}</p>
          {!last ? (
            <p className="text-[11px] font-semibold text-slate-500 mt-1.5">Aucun mois n'a à la fois des registres scellés et un attachement du géomètre.</p>
          ) : (
            <>
              <p className="text-[11px] font-semibold text-slate-600 mt-1.5">
                <span className="capitalize">{monthLabel(last.month)}</span> : <strong style={MONO}>{signed(last.gapPct as number, 1)} %</strong> ({signed(last.gap as number, 1)} m, {(last.gap as number) > 0 ? 'sur-déclaration' : 'sous-déclaration'}) sur {last.daysCount} registre{last.daysCount > 1 ? 's' : ''} scellé{last.daysCount > 1 ? 's' : ''}.
                {last.isCurrent && ' Mois en cours : lecture partielle.'}
              </p>
              {tone !== 'ok' && (
                <ul className="mt-2 space-y-1 text-[11px] text-slate-600 list-disc pl-5">
                  {(last.gap as number) > 0 ? (
                    <><li>Comparer chantier par chantier dans l'onglet Attachements.</li><li>Contrôler sur le terrain les chantiers les plus en écart.</li></>
                  ) : (
                    <><li>Vérifier qu'aucun registre du mois n'est resté non scellé.</li><li>Puis comparer chantier par chantier dans l'onglet Attachements.</li></>
                  )}
                </ul>
              )}
              <button type="button" className={`${GOLD_BTN} mt-3`} onClick={() => onOpenMonth(last.month)}>Ouvrir l'attachement<ArrowUpRight className="w-3.5 h-3.5" /></button>
            </>
          )}
          <p className="text-[10px] font-semibold text-slate-400 mt-3">Vigilance au-delà de ± {seuilFiable} %, critique au-delà de ± {seuilSuspect} %.</p>
        </div>

        {/* Simulateur */}
        <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Simulateur « et si »</p>
              <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                {sim.ref ? <>Départ : le réel de <span className="capitalize">{monthLabel(sim.ref.month)}</span>{sim.ref.partial ? ' (partiel)' : ''}. Ce sont des hypothèses, pas des données.</> : 'Aucun mois avec des volées : valeurs d\'exemple.'}
              </p>
            </div>
            {sim.ref && <button type="button" className={GOLD_BTN} onClick={sim.reset}><RotateCcw className="w-3.5 h-3.5" />Revenir au réel</button>}
          </div>
          <div className="mt-3 space-y-3">
            <Slider label="Volées par mois" value={`${int0(sim.volees)}`} min={Math.min(10, Math.floor(sim.ref?.rounds ?? 10))} max={Math.max(300, Math.ceil((sim.ref?.rounds ?? 100) * 1.5))} v={sim.volees} onChange={sim.setVolees} />
            <Slider label="Avancement moyen par volée" value={`${toFixedFr(sim.longueur, 2)} m`} min={Math.min(1, Math.floor((sim.ref?.advancePerRound ?? 2) * 20) / 20)} max={Math.max(4, Math.ceil(sim.ref?.advancePerRound ?? 2))} step={0.05} v={sim.longueur} onChange={sim.setLongueur} />
            <Slider label="Part des volées réussies" value={`${int0(sim.succes)} %`} min={50} max={100} v={sim.succes} onChange={sim.setSucces} />
            <Slider label="ANFO par mètre" value={`${toFixedFr(sim.charge, 1)} kg/m`} min={Math.min(5, Math.floor(sim.ref?.kgPerMeter ?? 20))} max={Math.max(60, Math.ceil((sim.ref?.kgPerMeter ?? 20) * 1.5))} step={0.5} v={sim.charge} onChange={sim.setCharge} />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {([['Avancement simulé', `${toFixedFr(sim.metres, 1)} m`, sim.ref ? `${signed(sim.metres - sim.ref.meters, 1)} m vs réel` : ''], ['ANFO simulé', `${int0(sim.anfo)} kg`, sim.ref ? `${signed(sim.anfo - sim.ref.anfo, 0)} kg vs réel` : '']] as const).map(([l, v, n]) => (
              <div key={l} className="rounded-xl bg-[#FBF8EF] border border-[#EEEAE0] p-3 text-center">
                <p className="text-[9px] font-black uppercase tracking-wider text-[#7C6A3E]">{l}</p>
                <p className="text-[18px] font-extrabold text-[#0E2A38]" style={MONO}>{v}</p>
                {n && <p className="text-[10px] font-semibold text-slate-400" style={MONO}>{n}</p>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
