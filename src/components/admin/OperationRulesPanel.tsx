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
import { DEFAULT_PLANNED_BOLTS } from '../../lib/annexPlanRow';
import { db } from '../../lib/firebase';
import {
  ADVANCE_TYPES, ALL_BARS, ANNEX_TYPES, DEFAULT_BARS_BY_TYPE, DEFAULT_FAILURE_CAUSES,
  allowedBars, annexTypesOf, defaultTheoreticalExplosives, explosivesKey, failureCausesOf,
  type AdvanceType, type BarType, type BarsByType, type SectionM2, type TheoreticalExplosives,
  normalizeTypeKeys, DEFAULT_SECTIONS_BY_TYPE, allowedSections, parseSection, sectionLabel, NO_SECTION } from '../../lib/operationTypes';
import { barLabelOf } from '../../lib/yieldClassification';
import { notify } from '../ToastHost';

const CHIMNEY_BARS: BarType[] = ['0.8m', '1.2m', '1.6m'];
/** Sections par type : réglables ci-dessous (décision de Yahya, 18/12) — défauts dans lib/operationTypes. */
const FIELDS: Array<{ key: keyof TheoreticalExplosives; label: string; step: string }> = [
  { key: 'trous', label: 'Trous', step: '1' },
  { key: 'amorces', label: 'Amorces', step: '1' },
  { key: 'tovexKg', label: 'Tovex (kg)', step: '0.1' },
  { key: 'anfoKg', label: 'ANFO (kg)', step: '0.1' },
];

type ExplDraft = Record<string, Partial<Record<keyof TheoreticalExplosives, string>>>;

/** Affichage français d'un nombre déjà validé : 3.1 → « 3,1 ». La saisie accepte les deux (numOrNull). */
const fr = (v: unknown): string => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','));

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
  const [boltsNorm, setBoltsNorm] = useState('');
  const [sectionsDraft, setSectionsDraft] = useState<Record<AdvanceType, SectionM2[]>>({
    Avancement: [...DEFAULT_SECTIONS_BY_TYPE.Avancement],
    'Cheminée': [...DEFAULT_SECTIONS_BY_TYPE['Cheminée']],
    'Creusement divers': [...DEFAULT_SECTIONS_BY_TYPE['Creusement divers']],
  });
  const [newSection, setNewSection] = useState<Record<string, string>>({});

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'settings', 'platform'), (snap) => {
      const d: any = snap.exists() ? snap.data() : {};
      const bt: any = {};
      ADVANCE_TYPES.forEach(t => { bt[t] = [...allowedBars(t, d.barsByType || null)]; });
      setBarsByTypeDraft(bt);
      const sc: any = {};
      ADVANCE_TYPES.forEach(t => { sc[t] = [...allowedSections(t, d.sectionsByType || null)]; });
      setSectionsDraft(sc);
      const adv: any = {};
      CHIMNEY_BARS.forEach(b => { const v = Number(d.advances?.[b]); if (Number.isFinite(v) && v > 0) adv[b] = fr(v); });
      setAdvancesDraft(adv);
      const th: any = {};
      CHIMNEY_BARS.forEach(b => {
        const v = d.yieldThresholdsByBar?.[b];
        if (v && Number(v.performant) > 0 && Number(v.faible) > 0) th[b] = { performant: fr(v.performant), faible: fr(v.faible) };
      });
      setThresholds(th);
      const ex: ExplDraft = {};
      Object.entries(normalizeTypeKeys(d.theoreticalExplosives || {})).forEach(([k, v]: [string, any]) => {
        ex[k] = { trous: fr(v?.trous), amorces: fr(v?.amorces), tovexKg: fr(v?.tovexKg), anfoKg: fr(v?.anfoKg) };
      });
      setExpl(ex);
      setCauses(failureCausesOf(d));
      setExtraAnnex(annexTypesOf(d).slice(ANNEX_TYPES.length));
      setBoltsNorm(Number.isFinite(Number(d.plannedBoltsPerPost)) && d.plannedBoltsPerPost !== undefined && d.plannedBoltsPerPost !== null ? String(Math.floor(Number(d.plannedBoltsPerPost))) : '');
      setLoaded(true);
    }, () => setLoaded(true));
    return () => unsub();
  }, []);

  /** Lignes du tableau des explosifs : type × section × barre proposée. */
  const combos = useMemo(() => {
    const out: Array<{ type: AdvanceType; section: SectionM2; bar: BarType; key: string }> = [];
    ADVANCE_TYPES.forEach(type => sectionsDraft[type].forEach(section => barsByType[type].forEach(bar => {
      out.push({ type, section, bar, key: explosivesKey(type, section, bar) });
    })));
    return out;
  }, [barsByType, sectionsDraft]);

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
    return d ? fr(d[f]) : '';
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
        notify({ type: 'error', title: 'Explosifs incomplets', message: `${c.type} · ${sectionLabel(c.section)} · ${barLabelOf(c.bar)} : remplissez les 4 valeurs (ou videz-les toutes).` });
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
    const boltsTrim = boltsNorm.trim();
    const boltsVal = boltsTrim === '' ? null : Number(boltsTrim);
    if (boltsVal !== null && !(Number.isInteger(boltsVal) && boltsVal >= 0)) { notify({ type: 'error', title: 'Boulons invalides', message: 'La norme de boulons par poste doit être un nombre entier (0 ou plus).' }); return; }
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'platform'), {
        sectionsByType: sectionsDraft,
        plannedBoltsPerPost: boltsVal ?? DEFAULT_PLANNED_BOLTS,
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

  const GOLD = '#B8860B';
  const num = 'w-full h-8 text-right tabular-nums text-[13px] font-semibold bg-transparent border-0 border-b border-slate-200/80 focus:border-slate-900 outline-none px-1 text-slate-900 placeholder:text-slate-300 placeholder:font-normal disabled:text-slate-400';
  const txt = 'flex-1 h-9 rounded-lg border border-slate-200 px-3 text-[12.5px] outline-none focus:border-slate-900 placeholder:text-slate-400 disabled:bg-slate-50';
  const addBtn = 'h-9 px-3.5 rounded-lg bg-slate-900 text-white text-[11.5px] font-bold hover:bg-slate-800 disabled:opacity-40';

  const Card: React.FC<{ n: string; title: string; hint?: string; children: React.ReactNode }> = ({ n, title, hint, children }) => (
    <section className="h-full flex flex-col rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)]">
      <header className="flex items-baseline gap-2.5 px-5 pt-4 pb-3 border-b border-slate-100">
        <span className="text-[10px] font-black tabular-nums text-white bg-slate-900 rounded px-1.5 py-0.5 leading-4">{n}</span>
        <h5 className="text-[12.5px] font-black uppercase tracking-[.09em] text-slate-900">{title}</h5>
        {hint && <span className="ml-auto text-[11px] text-slate-400">{hint}</span>}
      </header>
      <div className="px-5 py-4 flex-1 flex flex-col">{children}</div>
    </section>
  );

  /** Une barre : refusée par la règle (cheminée 1,8 / 2,4), cochée, cochée par défaut, ou décochée mais possible. */
  const BarPill: React.FC<{ type: AdvanceType; bar: BarType }> = ({ type, bar }) => {
    const blocked = type === 'Cheminée' && (bar === '1.8m' || bar === '2.4m');
    const on = barsByType[type].includes(bar);
    const isDef = barsByType[type][0] === bar;
    if (blocked) return (
      <span title="Une cheminée ne se fore jamais à 1,8 m ni à 2,4 m" className="h-9 rounded-lg border border-dashed border-slate-200 bg-slate-50/60 text-slate-300 text-[12.5px] font-semibold flex items-center justify-center line-through decoration-slate-300">{barLabelOf(bar)}</span>
    );
    const base = 'relative h-9 rounded-lg text-[12.5px] flex items-center justify-center transition-colors';
    const look = isDef
      ? 'bg-slate-900 text-white font-bold ring-2 ring-offset-1'
      : on ? 'bg-slate-900 text-white font-bold border border-slate-900'
           : 'bg-white text-slate-400 font-semibold border border-slate-200 hover:border-slate-400 hover:text-slate-600';
    return (
      <button type="button" disabled={!canEdit}
        onClick={() => (on && !isDef ? makeDefault(type, bar) : toggleBar(type, bar))}
        title={on ? (isDef ? 'Barre par défaut' : 'Cliquer pour en faire la barre par défaut') : 'Cliquer pour proposer cette barre'}
        className={`${base} ${look} disabled:cursor-default`}
        style={isDef ? ({ ['--tw-ring-color' as any]: GOLD }) : undefined}>
        {barLabelOf(bar)}
        {/* or foncé #8C6A1F : texte blanc lisible (5,00:1) ; l'or vif #B8860B ne donnait que 3,25:1 */}
        {isDef && <span className="absolute -top-2 -right-1.5 text-[8px] font-black tracking-[.08em] text-white px-1 py-px rounded" style={{ background: '#8C6A1F' }}>DÉFAUT</span>}
      </button>
    );
  };

  const railOf: Record<string, string> = { Avancement: GOLD, 'Cheminée': '#0EA5E9', 'Creusement divers': '#64748B' };

  return (
    <div className="border-t border-slate-100 pt-6 mt-5">
      {/* en-tête */}
      <div className="flex items-end justify-between border-b-2 border-slate-900 pb-3 mb-4">
        <div>
          <div className="text-[9.5px] font-black uppercase tracking-[.22em]" style={{ color: GOLD }}>Administration · Paramètres</div>
          <h4 className="text-[21px] font-black tracking-[-.015em] text-slate-900 leading-tight mt-1">Types d'avancement, barres et explosifs théoriques</h4>
        </div>
        <p className="text-[11.5px] text-slate-500 max-w-[330px] text-right leading-snug">
          Ces réglages s'appliquent à la Planification, au Registre, aux Explications et à toutes les analyses.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_0.92fr_1fr] gap-4 items-stretch">
        {/* 0 · Sections par type (décision de Yahya, 18/12) */}
        <Card n="0" title="Sections par type d'avancement" hint="la première est la section par défaut">
          {ADVANCE_TYPES.map(type => (
            <div key={type} className="mb-4">
              <div className="text-[13px] font-bold text-slate-900 mb-2">{type}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {sectionsDraft[type].map(sct => (
                  <span key={sct} className="h-8 px-3 rounded-lg border text-[12px] font-semibold flex items-center gap-1.5" style={{ borderColor: GOLD, color: '#7A5A08', background: '#FFFCF5' }}>
                    {sectionLabel(sct)}
                    {canEdit && sectionsDraft[type].length > 1 && (
                      <button type="button" aria-label={`Retirer ${sectionLabel(sct)}`} className="text-slate-400 hover:text-red-700 text-[14px] leading-none"
                        onClick={() => setSectionsDraft(p => ({ ...p, [type]: p[type].filter(x => x !== sct) }))}>×</button>
                    )}
                  </span>
                ))}
                {canEdit && (<>
                  <input className={`${txt} w-24 flex-none`} inputMode="decimal" placeholder="m²" value={newSection[type] || ''}
                    onChange={e => setNewSection(p => ({ ...p, [type]: e.target.value }))} />
                  <button type="button" className={addBtn} onClick={() => {
                    // « 8 » est lu 9 m² (fichier SMI) : on le refuse plutôt que d'ajouter 9 m² sans prévenir (Gemini)
                    if (Number(String(newSection[type] || '').replace(/[^\d.,]/g, '').replace(',', '.')) === 8) { notify({ type: 'error', title: 'Section 8 m²', message: "8 m² est lu comme 9 m² (fichier SMI) : choisissez une autre valeur." }); return; }
                    const v = parseSection(newSection[type]);
                    if (v === null || v === NO_SECTION || sectionsDraft[type].includes(v)) return;
                    setSectionsDraft(p => ({ ...p, [type]: [...p[type], v] })); setNewSection(p => ({ ...p, [type]: '' }));
                  }}>Ajouter</button>
                  {type === 'Creusement divers' && !sectionsDraft[type].includes(NO_SECTION) && (
                    <button type="button" className={addBtn} onClick={() => setSectionsDraft(p => ({ ...p, [type]: [...p[type], NO_SECTION] }))}>Sans section (NS)</button>
                  )}
                </>)}
              </div>
            </div>
          ))}
          <p className="mt-auto pt-2 text-[11px] text-slate-400 leading-snug">« NS » = sans section, pour le creusement divers seulement. Chaque section ajoutée reçoit sa ligne d'explosifs théoriques plus bas.</p>
        </Card>

        {/* 1 · Barres par type */}
        <Card n="1" title="Barres par type d'avancement">
          {ADVANCE_TYPES.map(type => (
            <div key={type} className="mb-4">
              <div className="text-[13px] font-bold text-slate-900 mb-2">{type}</div>
              <div className="grid grid-cols-5 gap-1.5">
                {ALL_BARS.map(b => <BarPill key={b} type={type} bar={b} />)}
              </div>
            </div>
          ))}
          <div className="mt-auto pt-1 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2">
            <span className="text-[13px] leading-none mt-px" style={{ color: GOLD }}>■</span>
            <p className="text-[11px] text-slate-500 leading-snug">Une cheminée ne se fore jamais à 1,8 m ni à 2,4 m : ces barres restent refusées même si on les coche.</p>
          </div>
        </Card>

        {/* 2 · Avancées et seuils des barres de cheminée */}
        <Card n="2" title="Cheminée : avancée et seuils">
          <table className="w-full">
            <thead>
              <tr className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">
                <th className="text-left pb-2 font-black">Barre</th>
                <th className="text-right pb-2 font-black">Avancée (m)</th>
                <th className="text-right pb-2 font-black">Perf. ≥</th>
                <th className="text-right pb-2 font-black">Faible ≤</th>
              </tr>
            </thead>
            <tbody>
              {CHIMNEY_BARS.map(b => (
                <tr key={b} className="border-t border-slate-100">
                  <td className="py-1.5 text-[13px] font-bold text-slate-900">{barLabelOf(b)}</td>
                  <td className="py-1.5 w-[28%]">
                    <input className={num} disabled={!canEdit} inputMode="decimal" placeholder={fr(Math.round((parseFloat(b) - 0.1) * 10) / 10)}
                      value={advances[b] ?? ''} onChange={e => setAdvancesDraft(p => ({ ...p, [b]: e.target.value }))} />
                  </td>
                  <td className="py-1.5 w-[22%]">
                    <input className={num} disabled={!canEdit} inputMode="decimal" placeholder="—"
                      value={thresholds[b]?.performant ?? ''} onChange={e => setThresholds(p => ({ ...p, [b]: { performant: e.target.value, faible: p[b]?.faible ?? '' } }))} />
                  </td>
                  <td className="py-1.5 w-[22%]">
                    <input className={num} disabled={!canEdit} inputMode="decimal" placeholder="—"
                      value={thresholds[b]?.faible ?? ''} onChange={e => setThresholds(p => ({ ...p, [b]: { performant: p[b]?.performant ?? '', faible: e.target.value } }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-auto pt-3 text-[11px] text-slate-400 leading-snug">
            Avancée vide = barre − 0,1 m. Seuils facultatifs : vides, une cheminée n'est jamais classée « faible ».
            Les barres de 1,8 et 2,4 m se règlent dans les blocs ci-dessus.
          </p>
        </Card>

        {/* 3 · Causes */}
        <Card n="3" title="Causes des volées ratées" hint={`${causes.length} cause${causes.length > 1 ? 's' : ''}`}>
          {/* Deux colonnes : la liste reste entière, sans ascenseur ni ligne coupée. */}
          <ul className="grid grid-cols-2 gap-x-4">
            {causes.map((c, i) => (
              <li key={`${c}-${i}`} className="group flex items-center justify-between gap-2 py-[6px] border-t border-slate-100 first:border-t-0 [&:nth-child(2)]:border-t-0">
                <span className="text-[12px] text-slate-700 truncate" title={c}>{c}</span>
                {canEdit && c !== 'Autre' && (
                  <button type="button" aria-label={`Retirer ${c}`} onClick={() => setCauses(p => p.filter((_, j) => j !== i))}
                    className="w-5 h-5 shrink-0 rounded flex items-center justify-center text-slate-300 text-[14px] leading-none group-hover:text-red-700 group-hover:bg-red-50">×</button>
                )}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="mt-auto pt-3 flex gap-2">
              <input className={txt} placeholder="Nouvelle cause" value={newCause} onChange={e => setNewCause(e.target.value)} />
              <button type="button" className={addBtn} onClick={() => {
                const v = newCause.trim(); if (!v || causes.includes(v)) return;
                setCauses(p => [...p.filter(c => c !== 'Autre'), v, ...(p.includes('Autre') ? ['Autre'] : [])]); setNewCause('');
              }}>Ajouter</button>
            </div>
          )}
        </Card>
      </div>

      {/* 4 · Travaux annexes */}
      <div className="mt-4">
        <Card n="4" title="Travaux annexes" hint="les 6 types de départ ne se retirent pas">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              {ANNEX_TYPES.map(t => (
                <span key={t} className="h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 text-[12px] font-semibold text-slate-700 flex items-center">{t}</span>
              ))}
              {extraAnnex.map(t => (
                <span key={t} className="h-8 px-3 rounded-lg border text-[12px] font-semibold flex items-center gap-1.5" style={{ borderColor: GOLD, color: '#7A5A08', background: '#FFFCF5' }}>
                  {t}{canEdit && <button type="button" aria-label={`Retirer ${t}`} className="text-slate-400 hover:text-red-700 text-[14px] leading-none" onClick={() => setExtraAnnex(p => p.filter(x => x !== t))}>×</button>}
                </span>
              ))}
            </div>
            {canEdit && (
              <div className="ml-auto flex gap-2 shrink-0">
                <input className={`${txt} w-64 flex-none`} placeholder="Nouveau type de travail annexe" value={newAnnex} onChange={e => setNewAnnex(e.target.value)} />
                <button type="button" className={addBtn} onClick={() => {
                  const v = newAnnex.trim(); if (!v || (ANNEX_TYPES as readonly string[]).includes(v) || extraAnnex.includes(v)) return;
                  setExtraAnnex(p => [...p, v]); setNewAnnex('');
                }}>Ajouter</button>
              </div>
            )}
          </div>
          <p className="mt-3 text-[11px] text-slate-400">Un type ajouté a les champs communs : équipe, FAIT / NON FAIT, heures, remarque.</p>
          <label className="mt-3 flex items-center gap-2 text-[12px] font-semibold text-slate-700">
            Boulons prévus par poste de boulonnage (norme, proposée sur chaque nouvelle ligne)
            <input className={`${num} w-20`} disabled={!canEdit} inputMode="numeric" placeholder={String(DEFAULT_PLANNED_BOLTS)}
              value={boltsNorm} onChange={e => setBoltsNorm(e.target.value.replace(/[^0-9]/g, ''))} />
          </label>
        </Card>
      </div>

      {/* 5 · Explosifs théoriques */}
      <div className="mt-4">
        <Card n="5" title="Explosifs théoriques par volée" hint="type × section × barre">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">
                  <th className="text-left pb-2 pl-3 font-black">Type</th>
                  <th className="text-left pb-2 font-black">Section</th>
                  <th className="text-left pb-2 font-black">Barre</th>
                  {FIELDS.map(f => <th key={f.key} className="text-right pb-2 font-black w-[10%]">{f.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {combos.map((c, i) => {
                  const first = i === 0 || combos[i - 1].type !== c.type;
                  return (
                    <tr key={c.key} className={`${first ? 'border-t-2 border-slate-200' : 'border-t border-slate-100'} ${i % 2 ? 'bg-slate-50/50' : ''}`}>
                      <td className="py-[7px] pl-3 relative text-[12.5px] font-bold text-slate-900 whitespace-nowrap">
                        <span className="absolute left-0 top-0 bottom-0 w-[3px]" style={{ background: first ? railOf[c.type] : 'transparent' }} />
                        {first ? c.type : ''}
                      </td>
                      <td className="py-[7px] text-[12.5px] text-slate-500 tabular-nums whitespace-nowrap">{sectionLabel(c.section)}</td>
                      <td className="py-[7px] text-[12.5px] text-slate-500 tabular-nums whitespace-nowrap">{barLabelOf(c.bar)}</td>
                      {FIELDS.map(f => (
                        <td key={f.key} className="py-[7px] px-1">
                          <input className={num} disabled={!canEdit} inputMode="decimal" placeholder="—"
                            value={valueOf(c.key, f.key, c.type, c.section, c.bar)}
                            onChange={e => setExpl(p => ({ ...p, [c.key]: { ...Object.fromEntries(FIELDS.map(x => [x.key, valueOf(c.key, x.key, c.type, c.section, c.bar)])), ...p[c.key], [f.key]: e.target.value } }))} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between gap-4">
            <p className="text-[11px] text-slate-400">Une ligne vide n'a pas de théorique : aucun écart d'explosifs n'est alors affiché. Le Tovex se compte en kg (cartouche de 0,1 kg).</p>
            {canEdit && <button type="button" onClick={resetExplosives} className="text-[11px] font-bold shrink-0" style={{ color: GOLD }}>Valeurs par défaut</button>}
          </div>
        </Card>
      </div>

      {/* barre d'action */}
      {canEdit && (
        <div className="mt-4 flex items-center justify-end gap-3 border-t border-slate-200 pt-3">
          <span className="text-[11.5px] text-slate-400 mr-auto">Modification réservée au Superadmin · chaque enregistrement est tracé dans le journal</span>
          <button type="button" disabled={saving} onClick={save}
            className="h-10 px-5 rounded-lg text-white text-[12px] font-black tracking-[.04em] uppercase shadow-sm disabled:opacity-50" style={{ background: '#8B0000' }}>
            {saving ? 'Enregistrement…' : 'Enregistrer ces réglages'}
          </button>
        </div>
      )}
    </div>
  );
};
