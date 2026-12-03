import React, { useMemo, useRef, useState } from 'react';
import { barsIn } from '../../lib/operationTypes';
import { barLabelOf } from '../../lib/yieldClassification';
import type { RibbonData, RibbonDay, RibbonStop } from '../../lib/chantierInsights';
import { toFixedFr, fmtNum } from '../../lib/formatNumber';

/**
 * RUBAN DE GALERIE — la galerie dessinée de 0 m jusqu'à l'objectif, comme on la lit au fond.
 *  - chaque jour de tir est un segment (bleu = barre 1,8 m, vert = barre 2,4 m, mêlé si les deux) ;
 *  - un arrêt (≥ N jours sans tir) est une encoche ;
 *  - une volée ratée est une marque rouge au front du jour ;
 *  - au-delà de l'objectif, la galerie continue et l'objectif reste marqué.
 * L'axe est en MÈTRES (pas en jours) : c'est la galerie, pas un calendrier.
 */

const C18 = '#2E6FA8';
const C24 = '#3B8F5C';
const CMIX = '#6A8E7F';

const colorOf = (d: RibbonDay) => (d.rounds18 > 0 && d.rounds24 > 0 ? CMIX : d.rounds24 > 0 ? C24 : C18);
const dayFr = (d: string) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

interface Props {
  data: RibbonData;
  /** 'compact' : tableau et cartes (fine, sans survol) ; 'full' : fiche (survol, clic, légende). */
  variant?: 'compact' | 'full';
  onDayClick?: (date: string) => void;
  className?: string;
}

type Hover = { x: number; day?: RibbonDay; stop?: RibbonStop; failed?: string[] };

export const GalleryRibbon: React.FC<Props> = ({ data, variant = 'compact', onDayClick, className = '' }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const full = variant === 'full';
  const H = full ? 30 : 10;
  const W = 1000;
  const sx = (m: number) => (m / data.scale) * W;
  const objX = data.objective > 0 ? sx(data.objective) : null;
  const overshoot = data.objective > 0 && data.total > data.objective;

  // Version compacte : jours consécutifs de même barre fusionnés (lisible dans une cellule de tableau)
  const runs = useMemo(() => {
    const out: Array<{ from: number; to: number; color: string }> = [];
    data.days.forEach(d => {
      const color = colorOf(d);
      const last = out[out.length - 1];
      if (last && last.color === color && Math.abs(last.to - d.from) < 1e-6) last.to = d.to;
      else out.push({ from: d.from, to: d.to, color });
    });
    return out;
  }, [data.days]);

  const failedByDate = useMemo(() => {
    const m = new Map<string, number>();
    data.failed.forEach(f => m.set(f.date, (m.get(f.date) || 0) + 1));
    return m;
  }, [data.failed]);

  const onMove = (e: React.MouseEvent) => {
    if (!full || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const m = (px / rect.width) * data.scale;
    // arrêt proche (± 0,6 % de la longueur) en priorité, puis jour de tir sous le curseur
    const tol = data.scale * 0.006;
    const stop = data.stops.find(s => Math.abs(s.at - m) <= tol);
    if (stop) { setHover({ x: px, stop }); return; }
    const fail = data.failed.filter(f => Math.abs(f.at - m) <= tol).map(f => f.date);
    let lo = 0, hi = data.days.length - 1, found: RibbonDay | undefined;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const d = data.days[mid];
      if (m < d.from) hi = mid - 1; else if (m > d.to) lo = mid + 1; else { found = d; break; }
    }
    setHover(found || fail.length ? { x: px, day: found, failed: fail.length ? fail : undefined } : null);
  };

  return (
    <div className={`relative ${className}`}>
      <div
        ref={ref}
        className={`relative w-full ${full ? 'cursor-pointer' : ''}`}
        style={{ height: H }}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        onClick={() => { if (full && hover?.day && onDayClick) onDayClick(hover.day.date); }}
        role="img"
        aria-label={`Galerie : ${toFixedFr(data.total, 1)} m creusés${data.objective > 0 ? ` sur ${fmtNum(data.objective)} m d'objectif` : ''}, ${data.days.length} jours de tir, ${data.failed.length} volée(s) ratée(s)`}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
          <defs>
            <linearGradient id={`rock-${variant}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#E9E2D2" />
              <stop offset="50%" stopColor="#F4EFE4" />
              <stop offset="100%" stopColor="#E2D9C5" />
            </linearGradient>
          </defs>
          {/* Roche non encore creusée */}
          <rect x={0} y={0} width={W} height={H} rx={full ? 6 : 3} fill={`url(#rock-${variant})`} />
          {/* Galerie creusée : par séries de même barre (compact) ou jour par jour (fiche) */}
          {!full && runs.map((r, i) => (
            <rect key={`r-${i}`} x={sx(r.from)} y={1} width={Math.max(sx(r.to) - sx(r.from), 0.6)} height={H - 2} fill={r.color} opacity={0.9} />
          ))}
          {full && data.days.map((d, i) => (
            <rect
              key={d.date}
              x={sx(d.from)}
              y={full ? 3 : 1}
              width={Math.max(sx(d.to) - sx(d.from), 0.6)}
              height={H - (full ? 6 : 2)}
              fill={colorOf(d)}
              opacity={hover?.day?.date === d.date ? 1 : i % 2 ? 0.78 : 0.92}
            />
          ))}
          {/* Arrêts */}
          {data.stops.map(s => (
            <rect key={`s-${s.afterDate}`} x={sx(s.at) - (full ? 1.5 : 1)} y={0} width={full ? 3 : 2} height={H} fill="#7C6A3E" opacity={0.85} />
          ))}
          {/* Volées ratées */}
          {data.failed.map((f, i) => (
            full
              ? <rect key={`f-${f.date}-${i}`} x={sx(f.at) - 1.5} y={-3} width={3} height={H + 6} fill="#C1633F" />
              : <rect key={`f-${f.date}-${i}`} x={sx(f.at) - 1} y={-3} width={2} height={4} fill="#C1633F" />
          ))}
          {/* Objectif (dépassé) */}
          {overshoot && objX !== null && (
            <line x1={objX} x2={objX} y1={full ? -5 : -3} y2={H + (full ? 5 : 3)} stroke="#1B2A44" strokeWidth={full ? 2 : 1.5} strokeDasharray="3 2" />
          )}
          {/* Front de taille */}
          {data.total > 0 && <rect x={sx(data.total) - (full ? 3 : 2)} y={0} width={full ? 3 : 2} height={H} fill="#C9962E" />}
        </svg>

        {full && hover && (
          <div
            className="absolute z-10 -translate-x-1/2 bottom-full mb-2 w-max max-w-[260px] bg-white border border-[#E2C675] rounded-xl shadow-lg px-3 py-2 text-[11px] text-[#3A3226] pointer-events-none"
            style={{ left: Math.min(Math.max(hover.x, 120), (ref.current?.clientWidth || 240) - 120) }}
          >
            {hover.stop ? (
              <>
                <p className="font-black text-[#7C6A3E]">Arrêt de {hover.stop.days} jour{hover.stop.days > 1 ? 's' : ''}</p>
                <p>Après le {dayFr(hover.stop.afterDate)}</p>
                <p>Reprise le {dayFr(hover.stop.beforeDate)}</p>
                <p className="text-[#9C8552]">au mètre {toFixedFr(hover.stop.at, 1)}</p>
              </>
            ) : (
              <>
                {hover.day && (
                  <>
                    <p className="font-black text-[#1B2A44] capitalize">{dayFr(hover.day.date)}</p>
                    <p><strong className="font-mono">+{toFixedFr(hover.day.meters, 2)} m</strong> <span className="text-[#9C8552]">(du mètre {toFixedFr(hover.day.from, 1)} au mètre {toFixedFr(hover.day.to, 1)})</span></p>
                    <p>
                      {(() => { const day = hover.day!; return barsIn(day.byBar).map(b => (
                        <span key={b} className={`font-bold ${b === '2.4m' ? 'text-[#3B8F5C]' : b === '1.8m' ? 'text-[#2E6FA8]' : 'text-[#7C6A3E]'}`}>{day.byBar[b]!.rounds} × {barLabelOf(b)} </span>
                      )); })()}
                    </p>
                    <p className="text-[#7C6A3E]">{hover.day.shifts.join(', ')}</p>
                    {hover.day.miners.length > 0 && <p className="text-[#7C6A3E]">Mineur{hover.day.miners.length > 1 ? 's' : ''} : {hover.day.miners.join(', ')}</p>}
                    {failedByDate.get(hover.day.date) && <p className="text-[#C1633F] font-bold">{failedByDate.get(hover.day.date)} volée(s) ratée(s) ce jour</p>}
                    {onDayClick && <p className="text-[#B3A480] mt-0.5">Cliquer pour voir ces lignes dans le journal</p>}
                  </>
                )}
                {!hover.day && hover.failed && <p className="text-[#C1633F] font-bold">Volée ratée le {hover.failed.map(dayFr).join(', ')}</p>}
              </>
            )}
          </div>
        )}
      </div>

      {full && (
        <>
          <div className="relative h-4 mt-1 text-[10px] font-bold text-[#9C8552]">
            <span className="absolute left-0">0 m</span>
            {objX !== null && (
              <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${(objX / W) * 100}%` }}>
                {overshoot ? `objectif ${fmtNum(data.objective)} m` : `${fmtNum(data.objective)} m`}
              </span>
            )}
            {overshoot && <span className="absolute right-0 text-[#3B8F5C]">{toFixedFr(data.total, 1)} m</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[10px] font-bold text-[#7C6A3E]">
            <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm" style={{ background: C18 }} /> barre 1,8 m</span>
            <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm" style={{ background: C24 }} /> barre 2,4 m</span>
            <span className="flex items-center gap-1"><span className="w-3 h-2 rounded-sm" style={{ background: CMIX }} /> les deux le même jour</span>
            <span className="flex items-center gap-1"><span className="w-1 h-3 rounded-sm bg-[#7C6A3E]" /> arrêt</span>
            <span className="flex items-center gap-1"><span className="w-1 h-3 rounded-sm bg-[#C1633F]" /> volée ratée</span>
            <span className="flex items-center gap-1"><span className="w-1 h-3 rounded-sm bg-[#C9962E]" /> front actuel</span>
          </div>
        </>
      )}
    </div>
  );
};
