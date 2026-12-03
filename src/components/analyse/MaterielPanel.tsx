import React, { useMemo, useState } from 'react';
import { Truck, Layers, Wrench, Cpu, ChevronDown, Users, CalendarClock } from 'lucide-react';
import { KpiCard } from '../KpiCard';
import { SummaryPill, CollapsibleSection } from '../dt/VueEnsembleKit';
import { fmtNum, toFixedFr } from '../../lib/formatNumber';
import { maintenanceReelOf, maintenanceHoursOf, isMaintenanceRowFilled } from '../../lib/maintenanceRows';
import { monthKeyForDate, type ClosuresMap } from '../../lib/closurePeriods';

/**
 * Matériels & Maintenance (Analyse) — une carte par engin de déblayage.
 * Règles :
 *  - Volume, godets et postes : registres SCELLÉS de la période, dans les trois secteurs (mêmes totaux que le Cockpit).
 *    Le travail hors de ces secteurs (stock…) est montré à part, jamais ajouté au total.
 *  - Une ligne de déblayage compte si elle a des godets ou un volume (les lignes vides du tableau ne comptent pas).
 *  - Dernière activité : dernier registre scellé où l'engin a déblayé (tous secteurs), jusqu'au dernier registre de la période.
 *  - « Sans activité » : 4 jours ou plus sans déblayage (même règle que les alertes).
 */

export const ENGINE_INACTIVITY_DAYS = 4;
const ENGIN_NON_PRECISE = 'NON PRÉCISÉ';

const engineCodeOf = (r: any): string => String(r?.engineCode || r?.engineId || '').toUpperCase().trim();
const dateOf = (d: any): string => String(d?.date || d?.id || '').slice(0, 10);
const dayNum = (s: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || '');
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN;
};
const dateFr = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '—');
const POSTE_LABEL: Record<string, string> = { poste1: 'Poste 1', poste2: 'Poste 2', poste3: 'Poste 3' };
const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const monthLabel = (key: string) => { const [y, m] = key.split('-').map(Number); return y && m ? `${MONTHS_FR[m - 1]} ${y}` : key; };

interface EngineStats {
  code: string;
  volume: number;
  godets: number;
  lines: number;
  shifts: Set<string>;
  outVolume: number;
  outLines: number;
  drivers: Record<string, number>;
  maintHours: number;
  maintCount: number;
}

interface MaintLine { date: string; poste: string; agent: string; engine: string; hours: number; work: string }

const newStats = (code: string): EngineStats => ({ code, volume: 0, godets: 0, lines: 0, shifts: new Set(), outVolume: 0, outLines: 0, drivers: {}, maintHours: 0, maintCount: 0 });

export const MaterielPanel: React.FC<{
  /** Registres scellés de la période choisie. */
  periodDocs: any[];
  /** Registres scellés de tout l'historique. */
  allProductionDocs: any[];
  employees: any[];
  /** Même règle de secteur que le Cockpit (trois secteurs d'exploitation). */
  inSectors: (row: any) => boolean;
  closures: ClosuresMap;
  periodLabel: string;
}> = ({ periodDocs, allProductionDocs, employees, inSectors, closures, periodLabel }) => {
  const [openEngine, setOpenEngine] = useState<string>('');
  const [brigadeOpen, setBrigadeOpen] = useState(true);

  const nameOf = useMemo(() => {
    const map = new Map<string, string>();
    employees.forEach((e: any) => { const m = String(e.matricule || '').trim().toUpperCase(); if (m) map.set(m, `${e.nom || ''} ${e.prenom || ''}`.trim() || m); });
    return (mat: unknown) => { const m = String(mat || '').trim().toUpperCase(); return m ? map.get(m) || m : ''; };
  }, [employees]);

  // Dernier registre de la période : date de référence de l'inactivité (jamais « aujourd'hui » sans registre)
  const asOf = useMemo(() => periodDocs.map(dateOf).filter(Boolean).sort().pop() || '', [periodDocs]);

  const { engines, unknown, maint, totals } = useMemo(() => {
    const map = new Map<string, EngineStats>();
    const unknownAcc = { volume: 0, lines: 0 };
    const maintLines: MaintLine[] = [];
    const ensure = (c: string) => { let s = map.get(c); if (!s) { s = newStats(c); map.set(c, s); } return s; };
    periodDocs.forEach(d => {
      const date = dateOf(d);
      ['poste1', 'poste2', 'poste3'].forEach(pk => {
        const post = d?.postes?.[pk];
        if (!post) return;
        (post.deblayage || []).forEach((row: any) => {
          const r = row?.reel || row || {};
          const vol = Number(r.volumeEstimated) || 0;
          const god = Number(r.godets) || 0;
          if (!(vol > 0 || god > 0)) return;
          const code = engineCodeOf(r);
          if (!code) { if (inSectors(row)) { unknownAcc.volume += vol; unknownAcc.lines++; } return; }
          const s = ensure(code);
          if (!inSectors(row)) { s.outVolume += vol; s.outLines++; return; }
          s.volume += vol; s.godets += god; s.lines++;
          s.shifts.add(`${date}|${pk}`);
          const drv = String(r.driverMatricule || '').trim().toUpperCase();
          if (drv) s.drivers[drv] = (s.drivers[drv] || 0) + 1;
        });
        (post.maintenance || []).forEach((row: any) => {
          if (!isMaintenanceRowFilled(row)) return;
          const r = maintenanceReelOf(row);
          const code = engineCodeOf(r) || ENGIN_NON_PRECISE;
          const h = maintenanceHoursOf(row);
          if (code !== ENGIN_NON_PRECISE) { const s = ensure(code); s.maintHours += h; s.maintCount++; }
          maintLines.push({ date, poste: POSTE_LABEL[pk], agent: nameOf(r.agentMatricule || r.mechanicMatricule) || String(r.agentName || '') || '—', engine: code, hours: h, work: String(r.workDescription || '').trim() });
        });
      });
    });

    // Engins vus dans l'historique (90 jours avant la fin de période) mais à l'arrêt sur la période
    if (asOf) {
      const from = dayNum(asOf) - 90;
      allProductionDocs.forEach(d => {
        const dn = dayNum(dateOf(d));
        if (!(dn >= from && dn <= dayNum(asOf))) return;
        ['poste1', 'poste2', 'poste3'].forEach(pk => (d?.postes?.[pk]?.deblayage || []).forEach((row: any) => {
          const r = row?.reel || row || {};
          const code = engineCodeOf(r);
          if (code && ((Number(r.volumeEstimated) || 0) > 0 || (Number(r.godets) || 0) > 0)) ensure(code);
        }));
      });
    }

    const list = Array.from(map.values()).sort((a, b) => b.volume - a.volume || b.maintHours - a.maintHours || a.code.localeCompare(b.code));
    const t = list.reduce((acc, e) => ({ volume: acc.volume + e.volume, godets: acc.godets + e.godets }), { volume: 0, godets: 0 });
    maintLines.sort((a, b) => b.date.localeCompare(a.date) || a.poste.localeCompare(b.poste));
    return { engines: list, unknown: unknownAcc, maint: maintLines, totals: { ...t, volume: t.volume + unknownAcc.volume } };
  }, [periodDocs, allProductionDocs, inSectors, nameOf, asOf]);

  // Dernière activité de chaque engin (tous secteurs), jusqu'au dernier registre de la période
  const lastActive = useMemo(() => {
    const out: Record<string, string> = {};
    allProductionDocs.forEach(d => {
      const date = dateOf(d);
      if (!date || (asOf && date > asOf)) return;
      ['poste1', 'poste2', 'poste3'].forEach(pk => (d?.postes?.[pk]?.deblayage || []).forEach((row: any) => {
        const r = row?.reel || row || {};
        const code = engineCodeOf(r);
        if (!code || !((Number(r.volumeEstimated) || 0) > 0 || (Number(r.godets) || 0) > 0)) return;
        if (!out[code] || date > out[code]) out[code] = date;
      }));
    });
    return out;
  }, [allProductionDocs, asOf]);

  // Historique mois par mois de l'engin ouvert
  const history = useMemo(() => {
    if (!openEngine) return [] as Array<{ key: string; volume: number; godets: number; shifts: number; hours: number; out: number }>;
    const byMonth = new Map<string, { key: string; volume: number; godets: number; shifts: Set<string>; hours: number; out: number }>();
    allProductionDocs.forEach(d => {
      const date = dateOf(d);
      const key = monthKeyForDate(date, closures);
      if (!key) return;
      ['poste1', 'poste2', 'poste3'].forEach(pk => {
        const post = d?.postes?.[pk];
        if (!post) return;
        const acc = () => { let m = byMonth.get(key); if (!m) { m = { key, volume: 0, godets: 0, shifts: new Set(), hours: 0, out: 0 }; byMonth.set(key, m); } return m; };
        (post.deblayage || []).forEach((row: any) => {
          const r = row?.reel || row || {};
          if (engineCodeOf(r) !== openEngine) return;
          const vol = Number(r.volumeEstimated) || 0; const god = Number(r.godets) || 0;
          if (!(vol > 0 || god > 0)) return;
          const m = acc();
          if (!inSectors(row)) { m.out += vol; return; }
          m.volume += vol; m.godets += god; m.shifts.add(`${date}|${pk}`);
        });
        (post.maintenance || []).forEach((row: any) => {
          if (!isMaintenanceRowFilled(row) || engineCodeOf(maintenanceReelOf(row)) !== openEngine) return;
          acc().hours += maintenanceHoursOf(row);
        });
      });
    });
    return Array.from(byMonth.values()).map(m => ({ ...m, shifts: m.shifts.size })).sort((a, b) => b.key.localeCompare(a.key)).slice(0, 12);
  }, [openEngine, allProductionDocs, closures, inSectors]);

  const active = engines.filter(e => e.lines > 0);
  const maintTotal = maint.reduce((s, l) => s + l.hours, 0);
  const idleDays = (code: string): number | null => {
    const last = lastActive[code];
    if (!last || !asOf) return null;
    return Math.round(dayNum(asOf) - dayNum(last));
  };

  // Brigade regroupée par engin
  const maintByEngine = useMemo(() => {
    const g = new Map<string, MaintLine[]>();
    maint.forEach(l => { const k = l.engine; (g.get(k) || g.set(k, []).get(k)!).push(l); });
    return Array.from(g.entries()).sort((a, b) => (a[0] === ENGIN_NON_PRECISE ? 1 : b[0] === ENGIN_NON_PRECISE ? -1 : b[1].reduce((s, l) => s + l.hours, 0) - a[1].reduce((s, l) => s + l.hours, 0)));
  }, [maint]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard layout="stack" label="Engins actifs" icon={<Cpu />} value={String(active.length)} unit={active.length > 1 ? 'engins' : 'engin'} note={`ont déblayé sur ${periodLabel}`} />
        <KpiCard layout="stack" label="Volume déblayé" icon={<Layers />} value={fmtNum(totals.volume, 1)} unit="m³" note="dans les trois secteurs" />
        <KpiCard layout="stack" label="Godets chargés" icon={<Truck />} value={fmtNum(totals.godets, 0)} unit="godets" note={unknown.lines > 0 ? `hors ${unknown.lines} ligne${unknown.lines > 1 ? 's' : ''} sans engin indiqué` : 'tous engins confondus'} />
        <KpiCard layout="stack" label="Brigade technique" icon={<Wrench />} value={toFixedFr(maintTotal, 1)} unit="h" note={maint.length > 0 ? `${maint.length} intervention${maint.length > 1 ? 's' : ''} déclarée${maint.length > 1 ? 's' : ''}` : 'aucune intervention déclarée'} />
      </div>

      {unknown.lines > 0 && (
        <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
          {unknown.lines} ligne{unknown.lines > 1 ? 's' : ''} de déblayage sans engin indiqué ({fmtNum(unknown.volume, 1)} m³) : comptées dans le volume, pas sur une carte d'engin. À compléter dans le registre.
        </p>
      )}

      {/* Une carte par engin */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {engines.map(e => {
          const idle = idleDays(e.code);
          const isIdle = idle !== null && idle >= ENGINE_INACTIVITY_DAYS;
          const share = totals.volume > 0 ? (e.volume / totals.volume) * 100 : 0;
          const shifts = e.shifts.size;
          const drivers = (Object.entries(e.drivers) as Array<[string, number]>).sort((a, b) => b[1] - a[1]);
          const isOpen = openEngine === e.code;
          return (
            <div key={e.code} className={`kpi-card kpi-card--stack !p-5 ${isIdle ? 'kpi-card--bad' : e.lines > 0 ? 'kpi-card--ok' : ''} ${isOpen ? 'md:col-span-2 xl:col-span-3' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#9C7A2B] block">Engin de déblayage</span>
                  <span className="text-xl font-black font-mono text-slate-900">{e.code}</span>
                </div>
                {isIdle
                  ? <SummaryPill tone="bad">Sans activité depuis {idle} j</SummaryPill>
                  : e.lines > 0 ? <SummaryPill tone="ok">Actif</SummaryPill> : <SummaryPill tone="none">Aucun déblayage</SummaryPill>}
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-black text-slate-900">{fmtNum(e.volume, 1)}</span>
                  <span className="text-sm font-bold text-slate-500">m³</span>
                  {e.volume > 0 && <span className="ml-auto text-[11px] font-black text-[#9C7A2B]">{toFixedFr(share, 0)} % du volume</span>}
                </div>
                <div className="h-1.5 rounded-full bg-[#F1E9D2] overflow-hidden mt-2">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#b8860b] to-[#e0b83a]" style={{ width: `${Math.min(100, share)}%` }} />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  ['Godets', fmtNum(e.godets, 0)],
                  ['Postes', fmtNum(shifts, 0)],
                  ['m³ / poste', shifts > 0 ? toFixedFr(e.volume / shifts, 1) : '—'],
                ].map(([l, v]) => (
                  <div key={l} className="rounded-xl bg-white border border-[#EBDDB2] py-2">
                    <span className="block text-[8.5px] font-black uppercase text-slate-500">{l}</span>
                    <span className="block text-sm font-black font-mono text-slate-900">{v}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 text-[11px] font-semibold text-slate-600">
                {e.outVolume > 0 && <p>+ {fmtNum(e.outVolume, 1)} m³ hors des trois secteurs ({e.outLines} ligne{e.outLines > 1 ? 's' : ''}), non comptés dans le total.</p>}
                <p className="flex items-start gap-1.5"><Users className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#9C7A2B]" />
                  {drivers.length > 0 ? drivers.map(([m, n]) => `${nameOf(m)} (${n})`).join(', ') : 'Aucun conducteur sur la période'}
                </p>
                <p className="flex items-center gap-1.5"><CalendarClock className="w-3.5 h-3.5 shrink-0 text-[#9C7A2B]" />
                  Dernier déblayage : <span className="font-black text-slate-800">{dateFr(lastActive[e.code] || '')}</span>
                </p>
                <p className="flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5 shrink-0 text-[#9C7A2B]" />
                  Brigade technique : <span className="font-black text-slate-800">{e.maintCount > 0 ? `${toFixedFr(e.maintHours, 1)} h · ${e.maintCount} intervention${e.maintCount > 1 ? 's' : ''}` : 'aucune intervention'}</span>
                </p>
              </div>

              <button type="button" onClick={() => setOpenEngine(isOpen ? '' : e.code)} aria-expanded={isOpen}
                className="mt-auto inline-flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#7C6A3E] py-1.5 rounded-lg hover:bg-[#FFF8E1] cursor-pointer">
                {isOpen ? 'Fermer l\'historique' : 'Historique mois par mois'} <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && (
                <div className="overflow-x-auto bg-white border border-[#EBDDB2] rounded-xl">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#FFF8E1] border-b border-[#E9D49A] text-[#7C6A3E] uppercase text-[8.5px] font-bold">
                        {['Mois', 'Volume m³', 'Godets', 'Postes', 'm³ / poste', 'Hors secteurs m³', 'Brigade h'].map(h => <th key={h} className="p-2.5 whitespace-nowrap">{h}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1E6C6]">
                      {history.map(m => (
                        <tr key={m.key}>
                          <td className="p-2.5 font-black text-slate-800 whitespace-nowrap">{monthLabel(m.key)}</td>
                          <td className="p-2.5 font-mono">{fmtNum(m.volume, 1)}</td>
                          <td className="p-2.5 font-mono">{fmtNum(m.godets, 0)}</td>
                          <td className="p-2.5 font-mono">{fmtNum(m.shifts, 0)}</td>
                          <td className="p-2.5 font-mono">{m.shifts > 0 ? toFixedFr(m.volume / m.shifts, 1) : '—'}</td>
                          <td className="p-2.5 font-mono">{m.out > 0 ? fmtNum(m.out, 1) : '—'}</td>
                          <td className="p-2.5 font-mono">{m.hours > 0 ? toFixedFr(m.hours, 1) : '—'}</td>
                        </tr>
                      ))}
                      {history.length === 0 && <tr><td colSpan={7} className="p-3 text-center text-slate-400 font-bold">Aucun historique.</td></tr>}
                    </tbody>
                  </table>
                  <p className="px-3 py-2 text-[10px] font-semibold text-slate-500">12 derniers mois de clôture, registres scellés.</p>
                </div>
              )}
            </div>
          );
        })}
        {engines.length === 0 && (
          <div className="kpi-card kpi-card--stack md:col-span-2 xl:col-span-3 text-center text-[12px] font-bold text-slate-500">Aucun engin n'a déblayé sur {periodLabel}.</div>
        )}
      </div>

      {/* Brigade technique, regroupée par engin */}
      <CollapsibleSection
        id="mat_brigade"
        title="Affectations de la brigade technique"
        icon={<Wrench />}
        summary={<SummaryPill tone="none">{toFixedFr(maintTotal, 1)} h · {maint.length} intervention{maint.length > 1 ? 's' : ''}</SummaryPill>}
        open={brigadeOpen}
        onToggle={setBrigadeOpen}
      >
          <div className="space-y-4">
            {maintByEngine.length === 0 && <p className="text-[12px] font-bold text-slate-500 text-center py-4">Aucune affectation de la brigade technique déclarée sur {periodLabel}.</p>}
            {maintByEngine.map(([code, lines]) => (
              <div key={code} className="bg-white border border-[#EBDDB2] rounded-xl overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-[#FFFBF0] border-b border-[#F1E6C6]">
                  <span className="font-mono font-black text-slate-900">{code === ENGIN_NON_PRECISE ? 'Engin non précisé' : code}</span>
                  <span className="text-[11px] font-black text-[#7C6A3E]">{toFixedFr(lines.reduce((s, l) => s + l.hours, 0), 1)} h · {lines.length} intervention{lines.length > 1 ? 's' : ''}</span>
                </div>
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="text-[#7C6A3E] uppercase text-[8.5px] font-bold border-b border-[#F1E6C6]">
                      {['Date', 'Poste', 'Technicien', 'Durée', 'Travaux'].map(h => <th key={h} className="px-4 py-2 whitespace-nowrap">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F5EED8]">
                    {lines.map((l, i) => (
                      <tr key={i}>
                        <td className="px-4 py-2 font-bold text-slate-600 whitespace-nowrap">{dateFr(l.date)}</td>
                        <td className="px-4 py-2 font-bold text-slate-500 whitespace-nowrap">{l.poste}</td>
                        <td className="px-4 py-2 font-black text-slate-800 uppercase">{l.agent}</td>
                        <td className="px-4 py-2 font-mono font-black text-slate-900 whitespace-nowrap">{toFixedFr(l.hours, 1)} h</td>
                        <td className="px-4 py-2 text-slate-600">{l.work || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
      </CollapsibleSection>
    </div>
  );
};
