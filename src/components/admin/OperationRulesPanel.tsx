/**
 * Administration → Paramètres : « Types d'avancement, barres et explosifs théoriques ».
 *
 * Réglages lus par toute la plateforme (via PlatformSettingsContext) et enregistrés dans `settings/platform` :
 *  - `barsByType`            : barres proposées pour chaque type d'avancement (la première = barre par défaut) ;
 *  - `advances`              : avancée des barres de cheminée (0,8 / 1,2 / 1,6 m) ; 1,8 et 2,4 m restent dans le bloc
 *                              « Avancement par barre » (document `platform_settings/config`) ;
 *  - `yieldThresholdsByBar`  : seuils de rendement des barres de cheminée (facultatifs : vide = pas de « faible ») ;
 *  - `theoreticalExplosives` : trous, amorces, Tovex et ANFO théoriques par type × section × barre ;
 *  - `failureCauses`         : causes des volées ratées et des travaux non faits ;
 *  - `annexTypes`            : types de travaux annexes ajoutés aux 6 types de départ.
 * Écriture réservée au Superadmin (règle Firestore `settings/{id}`).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  ADVANCE_TYPES, ALL_BARS, ANNEX_TYPES, DEFAULT_BARS_BY_TYPE, DEFAULT_FAILURE_CAUSES,
  allowedBars, annexTypesOf, defaultTheoreticalExplosives, explosivesKey, failureCausesOf,
  type AdvanceType, type BarType, type BarsByType, type SectionM2, type TheoreticalExplosives,
  normalizeTypeKeys,
} from '../../lib/operationTypes';
import { barLabelOf } from '../../lib/yieldClassification';
import { notify } from '../ToastHost';

const CHIMNEY_BARS: BarType[] = ['0.8m', '1.2m', '1.6m'];
/** Sections proposées pour chaque type (le 4 m² est la section des cheminées). */
const SECTIONS_OF: Record<AdvanceType, SectionM2[]> = {
  Avancement: [9, 12],
  'Cheminée': [4],
  'Creusement divers': [9, 12],
};
const FIELDS: Array<{ key: keyof TheoreticalExplosives; label: string; step: string }> = [
  { key: 'trous', label: 'Trous', step: '1' },
  { key: 'amorces', label: 'Amorces', step: '1' },
  { key: 'tovexKg', label: 'Tovex (kg)', step: '0.1' },
  { key: 'anfoKg', label: 'ANFO (kg)', step: '0.1' },
];

type ExplDraft = Record<string, Partial<Record<keyof TheoreticalExplosives, string>>>;

const numOrNull = (v: string | undefined): number | null => {
  if (v === undefined || v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

export const OperationRulesPanel: React.FC<{ canEdit: boolean }> = ({ canEdit }) => {
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [barsByType, setBarsByTypeDraft] = useState<Record<AdvanceType, BarType[]>>({
    Avancement: [...DEFAULT_BARS_BY_TYPE.Avancement],
    'Cheminée': [...DEFAULT_BARS_BY_TYPE['Cheminée']],
    'Creusement divers': [...DEFAULT_BARS_BY_TYPE['Creusement divers']],
  });
  const [advances, setAdvancesDraft] = useState<Partial<Record<BarType, string>>>({});
  const [thresholds, setThresholds] = useState<Partial<Record<BarType, { performant: string; faible: string }>>>({});
  const [expl, setExpl] = useState<ExplDraft>({});
  const [causes, setCauses] = useState<string[]>([...DEFAULT_FAILURE_CAUSES]);
  const [newCause, setNewCause] = useState('');
  const [extraAnnex, setExtraAnnex] = useState<string[]>([]);
  const [newAnnex, setNewAnnex] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'platform'), (snap) => {
      const d: any = snap.exists() ? snap.data() : {};
      const bt: any = {};
      ADVANCE_TYPES.forEach(t => { bt[t] = [...allowedBars(t, d.barsByType || null)]; });
      setBarsByTypeDraft(bt);
      const adv: any = {};
      CHIMNEY_BARS.forEach(b => { const v = Number(d.advances?.[b]); if (Number.isFinite(v) && v > 0) adv[b] = String(v); });
      setAdvancesDraft(adv);
      const th: any = {};
      CHIMNEY_BARS.forEach(b => {
        const v = d.yieldThresholdsByBar?.[b];
        if (v && Number(v.performant) > 0 && Number(v.faible) > 0) th[b] = { performant: String(v.performant), faible: String(v.faible) };
      });
      setThresholds(th);
      const ex: ExplDraft = {};
      Object.entries(normalizeTypeKeys(d.theoreticalExplosives || {})).forEach(([k, v]: [string, any]) => {
        ex[k] = { trous: String(v?.trous ?? ''), amorces: String(v?.amorces ?? ''), tovexKg: String(v?.tovexKg ?? ''), anfoKg: String(v?.anfoKg ?? '') };
      });
      setExpl(ex);
      setCauses(failureCausesOf(d));
      setExtraAnnex(annexTypesOf(d).slice(ANNEX_TYPES.length));
      setLoaded(true);
    }, () => setLoaded(true));
    return () => unsub();
  }, []);

  /** Lignes du tableau des explosifs : type × section × barre proposée. */
  const combos = useMemo(() => {
    const out: Array<{ type: AdvanceType; section: SectionM2; bar: BarType; key: string }> = [];
    ADVANCE_TYPES.forEach(type => SECTIONS_OF[type].forEach(section => barsByType[type].forEach(bar => {
      out.push({ type, section, bar, key: explosivesKey(type, section, bar) });
    })));
    return out;
  }, [barsByType]);

  const toggleBar = (type: AdvanceType, bar: BarType) => {
    setBarsByTypeDraft(prev => {
      const cur = prev[type];
      const next = cur.includes(bar) ? cur.filter(b => b !== bar) : [...cur, bar];
      return { ...prev, [type]: next.length ? next : cur }; // au moins une barre
    });
  };
  const makeDefault = (type: AdvanceType, bar: BarType) => {
    setBarsByTypeDraft(prev => ({ ...prev, [type]: [bar, ...prev[type].filter(b => b !== bar)] }));
  };
  const valueOf = (key: string, f: keyof TheoreticalExplosives, type: AdvanceType, section: SectionM2, bar: BarType): string => {
    const v = expl[key]?.[f];
    if (v !== undefined) return v;
    const d = defaultTheoreticalExplosives(type, section, bar);
    return d ? String(d[f]) : '';
  };

  const save = async () => {
    if (!canEdit) return;
    // Contrôles : avancée < barre ; seuils faible < performant ; explosifs complets ou vides
    for (const b of CHIMNEY_BARS) {
      const a = numOrNull(advances[b]);
      if (a !== null && !(a > 0 && a <= parseFloat(b))) { notify({ type: 'error', title: 'Avancée invalide', message: `Barre ${barLabelOf(b)} : l'avancée doit être positive et au plus égale à la barre.` }); return; }
      const t = thresholds[b];
      if (t && (t.performant.trim() || t.faible.trim())) {
        const p = numOrNull(t.performant), fa = numOrNull(t.faible);
        if (p === null || fa === null || !(fa > 0 && p > fa)) { notify({ type: 'error', title: 'Seuils invalides', message: `Barre ${barLabelOf(b)} : « faible » doit être positif et inférieur à « performant » (ou laissez les deux vides).` }); return; }
      }
    }
    const theoreticalExplosives: Record<string, TheoreticalExplosives> = {};
    for (const c of combos) {
      const vals = FIELDS.map(f => numOrNull(valueOf(c.key, f.key, c.type, c.section, c.bar)));
      if (vals.every(v => v === null)) continue;
      if (vals.some(v => v === null || v < 0)) {
        notify({ type: 'error', title: 'Explosifs incomplets', message: `${c.type} · ${c.section} m² · ${barLabelOf(c.bar)} : remplissez les 4 valeurs (ou videz-les toutes).` });
        return;
      }
      const def = defaultTheoreticalExplosives(c.type, c.section, c.bar);
      const v: TheoreticalExplosives = { trous: vals[0]!, amorces: vals[1]!, tovexKg: vals[2]!, anfoKg: vals[3]! };
      // On n'enregistre que ce qui diffère du défaut : un défaut modifié plus tard reste appliqué.
      if (!def || FIELDS.some(f => def[f.key] !== v[f.key])) theoreticalExplosives[c.key] = v;
    }
    const advancesOut: Partial<Record<BarType, number>> = {};
    CHIMNEY_BARS.forEach(b => { const a = numOrNull(advances[b]); if (a !== null) advancesOut[b] = a; });
    const yOut: Partial<Record<BarType, { performant: number; faible: number }>> = {};
    CHIMNEY_BARS.forEach(b => {
      const t = thresholds[b];
      const p = numOrNull(t?.performant), fa = numOrNull(t?.faible);
      if (p !== null && fa !== null) yOut[b] = { performant: p, faible: fa };
    });
    const causesOut = causes.map(c => c.trim()).filter(Boolean);
    const barsOut: BarsByType = {};
    ADVANCE_TYPES.forEach(t => { barsOut[t] = barsByType[t]; });
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'platform'), {
        barsByType: barsOut,
        advances: advancesOut,
        yieldThresholdsByBar: yOut,
        theoreticalExplosives,
        failureCauses: causesOut.length ? causesOut : [...DEFAULT_FAILURE_CAUSES],
        annexTypes: extraAnnex,
      }, { merge: true });
      notify({ type: 'success', title: 'Réglages enregistrés', message: "Types d'avancement, barres, explosifs théoriques, causes et travaux annexes : appliqués à toute la plateforme." });
    } catch (e: any) {
      notify({ type: 'error', title: 'Enregistrement impossible', message: e?.message || String(e) });
    } finally {
      setSaving(false);
    }
  };

  const resetExplosives = () => setExpl({});

  if (!loaded) return <div className="text-xs text-slate-400 font-bold">Chargement des réglages…</div>;

  const box = 'bg-slate-50 border border-slate-200 p-4 rounded space-y-3';
  const h5 = 'text-[10px] font-black uppercase text-slate-700 tracking-wider border-b border-slate-200 pb-1.5';
  const input = 'text-xs border border-slate-300 p-1.5 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded w-full disabled:bg-slate-100';

  return (
    <div className="border-t border-slate-100 pt-5 mt-4 space-y-4">
      <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">Types d'avancement, barres et explosifs théoriques</h4>
      <p className="text-[11px] text-slate-500 font-semibold">
        Ces réglages s'appliquent à la Planification, au Registre, aux Explications et à toutes les analyses.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Barres par type */}
        <div className={box}>
          <h5 className={h5}>Barres par type d'avancement</h5>
          {ADVANCE_TYPES.map(type => (
            <div key={type} className="space-y-1">
              <div className="text-[11px] font-black text-slate-800">{type}</div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_BARS.filter(b => type !== 'Cheminée' || (b !== '1.8m' && b !== '2.4m')).map(b => {
                  const on = barsByType[type].includes(b);
                  const isDef = barsByType[type][0] === b;
                  return (
                    <span key={b} className="inline-flex items-center gap-1">
                      <label className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-bold cursor-pointer ${on ? 'bg-white border-slate-400 text-slate-800' : 'bg-slate-100 border-slate-200 text-slate-400'}`}>
                        <input type="checkbox" disabled={!canEdit} checked={on} onChange={() => toggleBar(type, b)} />
                        {barLabelOf(b)}
                      </label>
                      {on && (isDef
                        ? <span className="text-[9px] font-black text-emerald-700">par défaut</span>
                        : canEdit && <button type="button" onClick={() => makeDefault(type, b)} className="text-[9px] font-bold text-slate-500 underline">mettre par défaut</button>)}
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
          <p className="text-[10px] text-slate-500">Une cheminée ne se fore jamais à 1,8 m ni à 2,4 m.</p>
        </div>

        {/* Avancées et seuils des barres de cheminée */}
        <div className={box}>
          <h5 className={h5}>Barres de cheminée : avancée et seuils</h5>
          <div className="grid grid-cols-4 gap-1.5 text-[9px] font-bold uppercase text-slate-500">
            <span>Barre</span><span className="text-center">Avancée (m)</span><span className="text-center text-emerald-700">Perf. ≥</span><span className="text-center text-rose-700">Faible ≤</span>
          </div>
          {CHIMNEY_BARS.map(b => (
            <div key={b} className="grid grid-cols-4 gap-1.5 items-center">
              <span className="text-[11px] font-black text-slate-800">{barLabelOf(b)}</span>
              <input className={input} disabled={!canEdit} inputMode="decimal" placeholder={String(Math.round((parseFloat(b) - 0.1) * 10) / 10).replace('.', ',')}
                value={advances[b] ?? ''} onChange={e => setAdvancesDraft(p => ({ ...p, [b]: e.target.value }))} />
              <input className={input} disabled={!canEdit} inputMode="decimal" placeholder="—"
                value={thresholds[b]?.performant ?? ''} onChange={e => setThresholds(p => ({ ...p, [b]: { performant: e.target.value, faible: p[b]?.faible ?? '' } }))} />
              <input className={input} disabled={!canEdit} inputMode="decimal" placeholder="—"
                value={thresholds[b]?.faible ?? ''} onChange={e => setThresholds(p => ({ ...p, [b]: { performant: p[b]?.performant ?? '', faible: e.target.value } }))} />
            </div>
          ))}
          <p className="text-[10px] text-slate-500">
            Avancée vide = barre − 0,1 m. Seuils facultatifs : vides, une cheminée n'est jamais classée « faible ».
            Les barres de 1,8 et 2,4 m se règlent dans les blocs ci-dessus.
          </p>
        </div>

        {/* Causes et travaux annexes */}
        <div className={box}>
          <h5 className={h5}>Causes des volées ratées et des travaux non faits</h5>
          <ul className="space-y-1 max-h-56 overflow-y-auto pr-1">
            {causes.map((c, i) => (
              <li key={`${c}-${i}`} className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 rounded px-2 py-1">
                <span className="truncate">{c}</span>
                {canEdit && c !== 'Autre' && <button type="button" onClick={() => setCauses(p => p.filter((_, j) => j !== i))} className="text-[10px] font-bold text-rose-700">Retirer</button>}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="flex gap-1.5">
              <input className={`${input} text-left`} placeholder="Nouvelle cause" value={newCause} onChange={e => setNewCause(e.target.value)} />
              <button type="button" className="px-2 text-[11px] font-black bg-[#8B0000] text-white rounded" onClick={() => {
                const v = newCause.trim(); if (!v || causes.includes(v)) return;
                setCauses(p => [...p.filter(c => c !== 'Autre'), v, ...(p.includes('Autre') ? ['Autre'] : [])]); setNewCause('');
              }}>Ajouter</button>
            </div>
          )}
          <h5 className={`${h5} pt-2`}>Travaux annexes</h5>
          <div className="flex flex-wrap gap-1.5">
            {ANNEX_TYPES.map(t => <span key={t} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10.5px] font-bold text-slate-700">{t}</span>)}
            {extraAnnex.map(t => (
              <span key={t} className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10.5px] font-bold text-amber-900 inline-flex items-center gap-1">
                {t}{canEdit && <button type="button" className="text-rose-700" onClick={() => setExtraAnnex(p => p.filter(x => x !== t))} aria-label={`Retirer ${t}`}>×</button>}
              </span>
            ))}
          </div>
          {canEdit && (
            <div className="flex gap-1.5">
              <input className={`${input} text-left`} placeholder="Nouveau type de travail annexe" value={newAnnex} onChange={e => setNewAnnex(e.target.value)} />
              <button type="button" className="px-2 text-[11px] font-black bg-[#8B0000] text-white rounded" onClick={() => {
                const v = newAnnex.trim(); if (!v || (ANNEX_TYPES as readonly string[]).includes(v) || extraAnnex.includes(v)) return;
                setExtraAnnex(p => [...p, v]); setNewAnnex('');
              }}>Ajouter</button>
            </div>
          )}
          <p className="text-[10px] text-slate-500">Les 6 types de départ ne se retirent pas. Un type ajouté a les champs communs : équipe, FAIT / NON FAIT, heures, remarque.</p>
        </div>
      </div>

      {/* Explosifs théoriques */}
      <div className={box}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
          <h5 className="text-[10px] font-black uppercase text-slate-700 tracking-wider">Explosifs théoriques par volée (type × section × barre)</h5>
          {canEdit && <button type="button" onClick={resetExplosives} className="text-[10px] font-black text-slate-600 underline">Valeurs par défaut</button>}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-[9px] font-bold uppercase text-slate-500">
                <th className="text-left py-1 pr-2">Type</th><th className="text-left pr-2">Section</th><th className="text-left pr-2">Barre</th>
                {FIELDS.map(f => <th key={f.key} className="text-center px-1">{f.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {combos.map(c => (
                <tr key={c.key} className="border-t border-slate-200">
                  <td className="py-1 pr-2 font-bold text-slate-800 whitespace-nowrap">{c.type}</td>
                  <td className="pr-2 whitespace-nowrap">{c.section} m²</td>
                  <td className="pr-2 whitespace-nowrap">{barLabelOf(c.bar)}</td>
                  {FIELDS.map(f => (
                    <td key={f.key} className="px-1 py-0.5 w-24">
                      <input className={input} disabled={!canEdit} inputMode="decimal" placeholder="—"
                        value={valueOf(c.key, f.key, c.type, c.section, c.bar)}
                        onChange={e => setExpl(p => ({ ...p, [c.key]: { ...Object.fromEntries(FIELDS.map(x => [x.key, valueOf(c.key, x.key, c.type, c.section, c.bar)])), ...p[c.key], [f.key]: e.target.value } }))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[10px] text-slate-500">Une ligne vide n'a pas de théorique : aucun écart d'explosifs n'est alors affiché. Le Tovex se compte en kg (cartouche de 0,1 kg).</p>
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <button type="button" disabled={saving} onClick={save}
            className="px-4 py-2 text-xs font-black uppercase tracking-wider bg-[#8B0000] text-white rounded disabled:opacity-50">
            {saving ? 'Enregistrement…' : 'Enregistrer ces réglages'}
          </button>
        </div>
      )}
    </div>
  );
};
