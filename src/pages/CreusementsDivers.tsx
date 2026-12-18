import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  AlertTriangle, ChevronLeft, ChevronRight, Download, FileText, Flame, Hammer, Layers, Lock, Shuffle, Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useSite } from '../contexts/SiteContext';
import { usePlatformSettings } from '../contexts/PlatformSettingsContext';
import { subscribeShared } from '../lib/sharedData';
import { getMonthPeriod, monthKeyForDate, type ClosuresMap } from '../lib/closurePeriods';
import { serverNow } from '../lib/serverClock';
import { printElement } from '../lib/printElement';
import { isSealedRegister } from '../lib/registerStatus';
import { theoreticalAnfoOfRow } from '../lib/theoreticalAnfo';
import { buildDfMonth, ecartPct, type DfChantier, type DfDay } from '../lib/creusementsDivers';
import { toFixedFr } from '../lib/formatNumber';
import { PhotoBannerBg } from '../components/PhotoBanner';
import { KpiCard } from '../components/KpiCard';
import { notify } from '../components/ToastHost';

/**
 * CREUSEMENTS DIVERS (DF, niches, recoupes) — page de LECTURE, catégorie Opérations, juste après Chantiers.
 *
 * Ma décision (Yahya) : un creusement divers est payé AU DEVIS, jamais au mètre. La page montre, par mois de clôture,
 * ce qu'il a coûté en postes, volées et explosifs. Les devis (photo, montant) arrivent fin janvier : leur place est
 * prête (colonne « Devis », bloc Devis de la fiche, onglet Rentabilité réservé à la Direction et au Superadmin).
 * Calcul : lib/creusementsDivers.ts (testé par scripts/creusements-divers-test.ts). Aucune écriture dans la base.
 */

type Tab = 'vue' | 'fiches' | 'rentabilite';

const POSTE_LABEL: Record<string, string> = { poste1: 'poste 1', poste2: 'poste 2', poste3: 'poste 3' };
const ENGIN_RATE_DH = 600; // ma décision (Yahya) : 600 DH/h par défaut, réglable à l'étape des devis

const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const monthLabel = (key: string) => {
  const d = new Date(`${key}-01T12:00:00`);
  return isNaN(d.getTime()) ? key : cap(format(d, 'MMMM yyyy', { locale: fr }));
};
const dmy = (iso: string) => (iso ? iso.substring(0, 10).split('-').reverse().join('/') : '—');
const dm = (iso: string) => (iso ? `${iso.substring(8, 10)}/${iso.substring(5, 7)}` : '—');
const kg = (v: number) => `${toFixedFr(v, 1)} kg`;
const pct = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${toFixedFr(v, 1)} %`);
const n0 = (v: number) => toFixedFr(v, 0);
const barText = (bars: Record<string, number>) =>
  Object.entries(bars).sort((a, b) => b[1] - a[1]).map(([b, n]) => `${b.replace('.', ',').replace('m', ' m')} sur ${n} ligne${n > 1 ? 's' : ''}`).join(', ');

/** Toutes les dates AAAA-MM-JJ de [start, end]. */
const datesBetween = (start: string, end: string): string[] => {
  const out: string[] = [];
  if (!start || !end) return out;
  const d = new Date(`${start}T12:00:00`);
  const last = new Date(`${end}T12:00:00`);
  while (d <= last && out.length < 62) {
    out.push(format(d, 'yyyy-MM-dd'));
    d.setDate(d.getDate() + 1);
  }
  return out;
};

const cardCls = 'bg-white border border-[#E4DFD0] rounded-2xl';
const h2Cls = 'text-base font-black text-slate-900 tracking-tight';

export const CreusementsDivers: React.FC = () => {
  const { profile } = useAuth();
  const { activeSiteId } = useSite();
  const { settings } = usePlatformSettings();
  const canSeeProfit = profile?.role === 'admin' || profile?.role === 'direction';

  const [docs, setDocs] = useState<any[]>([]);
  const [chantiers, setChantiers] = useState<any[]>([]);
  const [closures, setClosures] = useState<ClosuresMap>({});
  const [ready, setReady] = useState({ prod: false, closures: false });
  const [tab, setTab] = useState<Tab>('vue');
  const [monthKey, setMonthKey] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReady({ prod: false, closures: false });
    // Même abonnement sans filtre que le Registre et l'Analytique : un seul abonnement « chantiers » partagé (offre Spark)
    const unsubChantiers = subscribeShared('chantiers', {},
      (d) => setChantiers(d),
      (err) => handleFirestoreError(err, OperationType.LIST, 'chantiers'));
    const unsubProd = subscribeShared('production', {},
      (d) => { setDocs(d); setReady(r => ({ ...r, prod: true })); },
      (err) => { handleFirestoreError(err, OperationType.LIST, 'production'); setReady(r => ({ ...r, prod: true })); });
    const unsubClosures = onSnapshot(doc(db, 'settings', 'closures'),
      (snap) => { setClosures(snap.exists() ? (snap.data() as ClosuresMap) : {}); setReady(r => ({ ...r, closures: true })); },
      () => { setClosures({}); setReady(r => ({ ...r, closures: true })); });
    return () => { unsubChantiers(); unsubProd(); unsubClosures(); };
  }, [activeSiteId]);

  const todayKey = useMemo(() => monthKeyForDate(format(new Date(serverNow()), 'yyyy-MM-dd'), closures), [closures]);

  // Mois proposés : ceux qui ont des registres SCELLÉS (les seuls comptés), plus le mois en cours (le plus récent d'abord)
  const monthOptions = useMemo(() => {
    const set = new Set<string>([todayKey]);
    docs.forEach((d: any) => {
      if (!isSealedRegister(d)) return;
      const date = String(d?.date || d?.id || '').substring(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) set.add(monthKeyForDate(date, closures));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [docs, closures, todayKey]);

  useEffect(() => {
    if (!ready.closures) return;
    // Premier affichage : mois en cours ; mois choisi qui disparaît de la liste (registre descellé) : retour au mois en cours
    if (!monthKey || (ready.prod && !monthOptions.includes(monthKey))) setMonthKey(todayKey);
  }, [ready.closures, ready.prod, monthKey, monthOptions, todayKey]);

  const period = useMemo(() => (monthKey ? getMonthPeriod(monthKey, closures) : { start: '', end: '' }), [monthKey, closures]);

  const month = useMemo(
    () => buildDfMonth({ docs, chantiers, start: period.start, end: period.end, theoOf: (r) => theoreticalAnfoOfRow(r, chantiers) }),
    // `settings` : les réglages d'explosifs théoriques (Administration) changent le théorique
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [docs, chantiers, period.start, period.end, settings]
  );

  useEffect(() => {
    if (!month.chantiers.some(c => c.key === selectedKey)) setSelectedKey(month.chantiers[0]?.key || '');
  }, [month, selectedKey]);

  const selected = month.chantiers.find(c => c.key === selectedKey) || null;
  const t = month.totals;
  const monthEcart = ecartPct(t.knownAnfo, t.theoAnfo);
  const successRate = t.rounds + t.failed > 0 ? (t.rounds / (t.rounds + t.failed)) * 100 : null;
  const loading = !(ready.prod && ready.closures) || !monthKey;

  const mi = monthOptions.indexOf(monthKey);
  const openFiche = (key: string) => { setSelectedKey(key); setTab('fiches'); };

  const handlePdf = () => {
    const title = tab === 'fiches' && selected
      ? `Creusements divers — ${selected.name} — ${monthLabel(monthKey)}`
      : `Creusements divers — ${monthLabel(monthKey)}`;
    if (!printElement(printRef.current, title)) notify({ type: 'error', message: 'Impression impossible : réessayez.' });
  };

  // ── Cartes « À regarder » : uniquement des faits du mois, aucun seuil inventé ──
  const isPastMonth = !!monthKey && monthKey < todayKey;
  const watch = useMemo(() => {
    const out: { tone: 'bad' | 'warn'; title: string; text: string; key?: string }[] = [];
    if (month.chantiers.length > 0) {
      out.push({ tone: 'bad', title: 'Travail sans devis', text: `${month.chantiers.length} chantier${month.chantiers.length > 1 ? 's ont' : ' a'} tourné ce mois. Les devis arriveront fin janvier : leur place est prête.` });
    }
    month.chantiers.filter(c => c.failed > 0).sort((a, b) => b.failed - a.failed).slice(0, 2).forEach((c) => {
      const days = c.days.filter(d => d.failed > 0).map(d => `${dm(d.date)} (${d.failed})`).join(', ');
      out.push({ tone: 'warn', title: `${c.name} : ${c.failed} volée${c.failed > 1 ? 's' : ''} ratée${c.failed > 1 ? 's' : ''}`, text: `Jours : ${days}. ${isPastMonth ? 'Causes à voir dans Volées ratées.' : 'À expliquer avant la clôture.'}`, key: c.key });
    });
    const top = month.chantiers
      .map(c => ({ c, e: ecartPct(c.knownAnfo, c.theoAnfo) }))
      .filter(x => x.e !== null && (x.e as number) > 0)
      .sort((a, b) => (b.e as number) - (a.e as number))[0];
    if (top) out.push({ tone: 'warn', title: `Plus gros écart ANFO : ${top.c.name}`, text: `${kg(top.c.knownAnfo)} réels pour ${kg(top.c.theoAnfo)} théoriques (${pct(top.e)}).`, key: top.c.key });
    month.chantiers.filter(c => c.otherTypeRows > 0).forEach((c) => {
      out.push({ tone: 'warn', title: `${c.name} : types mélangés`, text: `${c.otherTypeRows} ligne${c.otherTypeRows > 1 ? 's' : ''} d'un autre type (comptée${c.otherTypeRows > 1 ? 's' : ''} au mètre) sur ce chantier ce mois. Vérifiez le type au registre.`, key: c.key });
    });
    return out;
  }, [month, isPastMonth]);

  const tabs: [Tab, string][] = [['vue', "Vue d'ensemble"], ['fiches', 'Fiches'], ...(canSeeProfit ? [['rentabilite', 'Rentabilité'] as [Tab, string]] : [])];

  return (
    <div className="min-h-screen bg-white text-slate-800 py-8 px-4 sm:px-6 lg:px-8">
      {/* EN-TÊTE */}
      <div className="photo-banner max-w-7xl mx-auto mb-6 p-6 md:pt-11 md:pb-6 md:pl-14 md:pr-10 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden">
        <PhotoBannerBg name="chantiers" pos="50% 45%" />
        <div className="relative z-10 w-full flex flex-col justify-between gap-6 md:min-h-[300px]">
          <div className="flex flex-col items-center text-center space-y-2.5 md:items-start md:text-left md:max-w-[620px]">
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            <h1 className="gold-title text-base sm:text-lg md:text-[30px] tracking-[0.06em] font-black leading-none">CREUSEMENTS DIVERS</h1>
            <div className="subtle-glow-line w-full opacity-80 md:w-[230px]" />
            <p className="uppercase tracking-[0.18em] text-[9px] md:text-[10px] font-black text-amber-900">
              DF, niches et recoupes — payés au devis, jamais comptés en mètres
            </p>
          </div>
          <div className="w-full flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-full md:w-auto" role="tablist" aria-label="Onglets">
              {tabs.map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  className={`flex-1 md:flex-none px-4 py-2 rounded-lg font-black text-[10px] uppercase tracking-wider cursor-pointer transition-all ${tab === id ? 'bg-gradient-to-r from-[#b8860b] to-[#ffd700] text-slate-950 shadow-sm' : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex flex-col items-center md:items-end gap-2.5">
              <button type="button" onClick={handlePdf} disabled={loading}
                className="px-4 py-2 bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white font-black rounded-xl border border-[#b8860b]/30 flex items-center gap-2 text-[10px] uppercase tracking-wider shadow-sm cursor-pointer disabled:opacity-50">
                <Download className="w-4 h-4" /> Récapitulatif PDF
              </button>
              {period.start && (
                <p className="text-[10px] font-bold text-slate-500">Période de clôture : du {dmy(period.start)} au {dmy(period.end)}</p>
              )}
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => mi < monthOptions.length - 1 && setMonthKey(monthOptions[mi + 1])} disabled={mi < 0 || mi >= monthOptions.length - 1}
                  className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center disabled:opacity-40 cursor-pointer" aria-label="Mois précédent" title="Mois précédent">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select value={monthKey} onChange={(e) => setMonthKey(e.target.value)} aria-label="Mois de clôture"
                  className="bg-white border border-slate-200 rounded-xl px-3 h-9 text-xs font-bold text-slate-800">
                  {monthOptions.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
                <button type="button" onClick={() => mi > 0 && setMonthKey(monthOptions[mi - 1])} disabled={mi <= 0}
                  className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 flex items-center justify-center disabled:opacity-40 cursor-pointer" aria-label="Mois suivant" title="Mois suivant">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div ref={printRef} className="max-w-7xl mx-auto space-y-6">
        {loading ? (
          <p className="text-center text-sm font-bold text-slate-500 py-16">Chargement des registres…</p>
        ) : tab === 'vue' ? (
          <>
            <h2 className="text-xl font-black text-slate-900">{monthLabel(monthKey)}</h2>
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Chiffres du mois">
              <KpiCard label="Postes partis en creusements divers" value={n0(t.postes)} icon={<Users className="w-5 h-5" />}
                note={month.chantiers.length ? `sur ${month.chantiers.length} chantier${month.chantiers.length > 1 ? 's' : ''}` : 'aucun ce mois'} />
              <KpiCard label="Volées tirées" value={n0(t.rounds)} icon={<Flame className="w-5 h-5" />} tone={t.failed > 0 ? 'warn' : 'neutral'}
                note={`+ ${n0(t.failed)} volée${t.failed > 1 ? 's' : ''} ratée${t.failed > 1 ? 's' : ''}${successRate !== null ? ` · réussite ${toFixedFr(successRate, 1)} %` : ''}`} />
              <KpiCard label="ANFO consommé" value={toFixedFr(t.anfo, 1)} unit="kg" icon={<Layers className="w-5 h-5" />}
                note={`Tovex ${kg(t.tovex)} · amorces ${n0(t.amorces)}`} />
              <KpiCard label="ANFO réel face au théorique" value={pct(monthEcart)} icon={<AlertTriangle className="w-5 h-5" />}
                tone={monthEcart !== null && monthEcart > 0 ? 'warn' : 'neutral'}
                note={t.theoAnfo > 0 ? `${kg(t.knownAnfo)} réels pour ${kg(t.theoAnfo)} théoriques${t.unknownRounds > 0 ? ` · ${n0(t.unknownRounds)} volée(s) sans théorique` : ''}` : 'pas de théorique connu'} />
            </section>

            {watch.length > 0 && (
              <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="À regarder">
                {watch.map((w, i) => {
                  const body = (
                    <>
                      <span aria-hidden="true" className={`flex-none w-9 h-9 rounded-xl flex items-center justify-center ${w.tone === 'bad' ? 'bg-red-50 text-[#8B0000]' : 'bg-amber-50 text-amber-700'}`}>
                        {w.tone === 'bad' ? <FileText className="w-4 h-4" /> : w.title.includes('mélangés') ? <Shuffle className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
                      </span>
                      <span className="flex flex-col gap-1 text-left">
                        <b className="text-sm text-slate-900">{w.title}</b>
                        <span className="text-xs text-slate-600">{w.text}</span>
                      </span>
                    </>
                  );
                  return w.key ? (
                    <button key={i} type="button" onClick={() => openFiche(w.key!)} className={`${cardCls} p-4 flex gap-3 items-start hover:border-[#b8860b] cursor-pointer`}>{body}</button>
                  ) : (
                    <div key={i} className={`${cardCls} p-4 flex gap-3 items-start`}>{body}</div>
                  );
                })}
              </section>
            )}

            <section className="space-y-3" aria-label="Les chantiers du mois">
              <h2 className={h2Cls}>Les creusements divers du mois</h2>
              {month.chantiers.length === 0 ? (
                <div className={`${cardCls} p-8 text-center text-sm text-slate-500`}>Aucun creusement divers dans les registres scellés de cette période.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[960px] border-separate border-spacing-0 bg-white border border-[#E4DFD0] rounded-2xl overflow-hidden text-xs">
                    <thead>
                      <tr className="bg-[#FAF8F1] text-slate-600">
                        {['Chantier', 'Secteur', 'Postes', 'Volées', 'Ratées', 'ANFO réel', 'ANFO théorique', 'Écart', 'Devis'].map((h, i) => (
                          <th key={h} scope="col" className={`px-3 py-3 font-black border-b border-[#EEE9DB] ${i >= 2 && i <= 7 ? 'text-right' : 'text-left'}`}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {month.chantiers.map((c) => {
                        const e = ecartPct(c.knownAnfo, c.theoAnfo);
                        return (
                          <tr key={c.key} className="hover:bg-[#FBF7EC]">
                            <th scope="row" className="px-3 py-3 text-left border-b border-[#EEE9DB]">
                              <button type="button" onClick={() => openFiche(c.key)} className="font-black text-[#7a5a06] hover:underline cursor-pointer">{c.name}</button>
                            </th>
                            <td className="px-3 py-3 border-b border-[#EEE9DB]">{c.sector}</td>
                            <td className="px-3 py-3 border-b border-[#EEE9DB] text-right tabular-nums">{n0(c.postes)}</td>
                            <td className="px-3 py-3 border-b border-[#EEE9DB] text-right tabular-nums">{n0(c.rounds)}</td>
                            <td className={`px-3 py-3 border-b border-[#EEE9DB] text-right tabular-nums ${c.failed > 0 ? 'text-[#8B0000] font-black' : ''}`}>{n0(c.failed)}</td>
                            <td className="px-3 py-3 border-b border-[#EEE9DB] text-right tabular-nums">{kg(c.anfo)}</td>
                            <td className="px-3 py-3 border-b border-[#EEE9DB] text-right tabular-nums">{c.theoAnfo > 0 ? kg(c.theoAnfo) : '—'}</td>
                            <td className={`px-3 py-3 border-b border-[#EEE9DB] text-right tabular-nums font-black ${e !== null && e > 0 ? 'text-[#9a3412]' : 'text-emerald-700'}`}>{pct(e)}</td>
                            <td className="px-3 py-3 border-b border-[#EEE9DB]"><span className="inline-block px-2.5 py-1 rounded-full bg-[#F3F1EA] text-slate-600 font-bold">À recevoir</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#FAF8F1] font-black">
                        <th scope="row" className="px-3 py-3 text-left">Total</th>
                        <td className="px-3 py-3" />
                        <td className="px-3 py-3 text-right tabular-nums">{n0(t.postes)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{n0(t.rounds)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{n0(t.failed)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{kg(t.anfo)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{t.theoAnfo > 0 ? kg(t.theoAnfo) : '—'}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{pct(monthEcart)}</td>
                        <td className="px-3 py-3" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                Théorique : réglages de l'Administration (type, section, barre), même calcul que l'Espace DT ; l'écart ne compare que les lignes qui ont un théorique.
                Seuls les registres scellés comptent.
              </p>
            </section>
          </>
        ) : tab === 'fiches' ? (
          month.chantiers.length === 0 ? (
            <div className={`${cardCls} p-8 text-center text-sm text-slate-500`}>Aucun creusement divers dans les registres scellés de {monthLabel(monthKey).toLowerCase()}.</div>
          ) : (
            <>
              <label className="flex items-center gap-3 text-xs font-black text-slate-600">
                Chantier
                <select value={selectedKey} onChange={(e) => setSelectedKey(e.target.value)}
                  className="bg-white border border-slate-200 rounded-xl px-3 h-10 text-sm font-bold text-slate-800">
                  {month.chantiers.map(c => <option key={c.key} value={c.key}>{c.name} — {c.sector}</option>)}
                </select>
              </label>
              {selected && <Fiche c={selected} start={period.start} end={period.end} monthKey={monthKey} />}
            </>
          )
        ) : canSeeProfit ? (
          <section className={`${cardCls} p-8 space-y-4`} aria-label="Rentabilité">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#FBF5E6] text-[#7a5a06] flex items-center justify-center" aria-hidden="true"><Lock className="w-5 h-5" /></span>
              <div>
                <h2 className={h2Cls}>Rentabilité des creusements divers</h2>
                <p className="text-xs text-slate-500">Réservé à la Direction et au Superadmin.</p>
              </div>
            </div>
            <p className="text-sm text-slate-700">
              Les devis arriveront fin janvier. Pour chaque chantier, cette page comparera alors le montant du devis au coût du mois :
              coût personnel (saisi à la main), engin ({ENGIN_RATE_DH} DH/h par défaut, réglable) et explosifs.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {['Montant des devis', 'Coût du mois', 'Marge (devis − coût)'].map(l => (
                <div key={l} className="rounded-xl border border-dashed border-[#C9B98A] p-4">
                  <span className="text-xs font-black text-slate-600">{l}</span>
                  <p className="text-lg font-black text-slate-400 mt-1">En attente des devis</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
};

const Fiche: React.FC<{ c: DfChantier; start: string; end: string; monthKey: string }> = ({ c, start, end, monthKey }) => {
  const e = ecartPct(c.knownAnfo, c.theoAnfo);
  const byDate = new Map<string, DfDay>(c.days.map(d => [d.date, d] as [string, DfDay]));
  const calendar = datesBetween(start, end);
  const per = (v: number) => (c.rounds > 0 ? v / c.rounds : null);
  const noShotDays = c.days.filter(d => d.rounds === 0 && d.failed === 0).map(d => dm(d.date));

  return (
    <article className="space-y-6" aria-label={`Fiche ${c.name}`}>
      <header className="border-b border-[#E4DFD0] pb-4">
        <span className="text-xs font-black text-[#7a5a06]">{c.sector} · {monthLabel(monthKey)}</span>
        <h2 className="text-3xl font-black text-slate-900 tracking-tight">{c.name}</h2>
        <p className="text-sm text-slate-600">
          Du {dmy(c.firstDate)} au {dmy(c.lastDate)} · {c.daysWorked} jour{c.daysWorked > 1 ? 's' : ''} travaillé{c.daysWorked > 1 ? 's' : ''} · {c.miners.length} mineur{c.miners.length > 1 ? 's' : ''} · {c.chiefs.length} chef{c.chiefs.length > 1 ? 's' : ''} de poste
        </p>
        {c.otherTypeRows > 0 && (
          <p className="mt-2 text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 inline-block">
            Ce chantier a aussi {c.otherTypeRows} ligne{c.otherTypeRows > 1 ? 's' : ''} d'un autre type ce mois (comptée{c.otherTypeRows > 1 ? 's' : ''} au mètre, pas ici).
          </p>
        )}
      </header>

      <div className="flex flex-wrap gap-6 items-start">
        <div className="flex-[999_1_560px] min-w-0 space-y-6">
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Chiffres du chantier">
            <KpiCard label="Postes" value={n0(c.postes)} />
            <KpiCard label="Volées tirées" value={n0(c.rounds)} tone={c.failed > 0 ? 'warn' : 'neutral'} note={`+ ${n0(c.failed)} ratée${c.failed > 1 ? 's' : ''}`} />
            <KpiCard label="ANFO réel" value={toFixedFr(c.anfo, 1)} unit="kg" />
            <KpiCard label="Face au théorique" value={pct(e)} tone={e !== null && e > 0 ? 'warn' : 'neutral'}
              note={c.theoAnfo > 0 ? `${kg(c.knownAnfo)} pour ${kg(c.theoAnfo)}${c.unknownRounds > 0 ? ` · ${n0(c.unknownRounds)} sans théorique` : ''}` : 'pas de théorique'} />
          </section>

          <section className={`${cardCls} p-5 space-y-3`} aria-label="Le mois jour par jour">
            <div className="flex flex-wrap justify-between gap-2 items-baseline">
              <h3 className={h2Cls}>Le mois jour par jour</h3>
              <span className="text-[11px] text-slate-500">Chiffre = volées tirées · pastille rouge = volées ratées</span>
            </div>
            <div className="grid grid-cols-7 sm:grid-cols-10 gap-1.5">
              {calendar.map((date) => {
                const d = byDate.get(date);
                const strong = d && d.rounds >= 3;
                return (
                  <div key={date} title={d ? `${dmy(date)} : ${d.postes.map(p => POSTE_LABEL[p] || p).join(', ')}` : dmy(date)}
                    className={`relative h-14 rounded-lg flex flex-col items-center justify-center border ${d ? (strong ? 'bg-[#F3E3B5] border-[#E0C77E]' : 'bg-[#FAF5E6] border-[#EADFC0]') : 'bg-[#F5F5F0] border-[#ECE8DC] text-slate-400'}`}>
                    <span className="text-[10px] text-slate-500">{dm(date)}</span>
                    <span className="text-base font-black tabular-nums">{d ? d.rounds : '·'}</span>
                    {d && d.failed > 0 && (
                      <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-[#8B0000] text-white text-[9px] font-black flex items-center justify-center" aria-label={`${d.failed} volée(s) ratée(s)`}>{d.failed}</span>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-600">
              Barres : {barText(c.bars) || '—'}.{noShotDays.length > 0 && ` Postes sans tir ni volée ratée : ${noShotDays.join(', ')}.`}
            </p>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3" aria-label="Explosifs">
            <KpiCard label="ANFO par volée tirée" value={per(c.anfo) === null ? '—' : toFixedFr(per(c.anfo) as number, 1)} unit={per(c.anfo) === null ? '' : 'kg'} />
            <KpiCard label="Tovex" value={toFixedFr(c.tovex, 1)} unit="kg" note={per(c.tovex) === null ? '' : `${toFixedFr(per(c.tovex) as number, 1)} kg par volée tirée`} />
            <KpiCard label="Amorces" value={n0(c.amorces)} note={per(c.amorces) === null ? '' : `${toFixedFr(per(c.amorces) as number, 1)} par volée tirée`} />
          </section>
        </div>

        <aside className="flex-[1_1_320px] min-w-0 space-y-4" aria-label="Devis, coût et équipes">
          <section className="bg-white border border-dashed border-[#C9B98A] rounded-2xl p-5 space-y-3">
            <h3 className={h2Cls}>Devis</h3>
            <p className="text-sm text-slate-600">Aucun devis attaché. Les devis arriveront fin janvier : la photo et le montant s'afficheront ici.</p>
            <button type="button" disabled className="w-full h-11 rounded-xl border border-[#b8860b]/40 bg-[#FBF5E6] text-[#6b4f05] text-xs font-black opacity-60 cursor-not-allowed">
              Attacher le devis — bientôt
            </button>
          </section>

          <section className={`${cardCls} p-5 space-y-2.5`}>
            <div className="flex justify-between items-center">
              <h3 className={h2Cls}>Coût du mois</h3>
              <span className="px-2.5 py-1 rounded-full bg-[#F3F1EA] text-[11px] font-bold text-slate-600">Coût partiel</span>
            </div>
            {[['Coût personnel', 'À saisir'], [`Engin (${ENGIN_RATE_DH} DH/h)`, 'Heures à saisir'], ['Explosifs', 'Prix à saisir']].map(([l, v]) => (
              <div key={l} className="flex justify-between text-sm border-b border-[#EEE9DB] pb-2"><span>{l}</span><span className="font-bold text-[#7a5a06]">{v}</span></div>
            ))}
            <p className="text-[11px] text-slate-500">Se remplira avec les devis (fin janvier).</p>
          </section>

          <section className={`${cardCls} p-5 space-y-2`}>
            <h3 className={`${h2Cls} flex items-center gap-2`}><Hammer className="w-4 h-4 text-[#b8860b]" aria-hidden="true" /> Équipes</h3>
            <table className="w-full text-sm">
              <thead><tr className="text-[11px] text-slate-500"><th scope="col" className="text-left font-bold pb-1">Mineur</th><th scope="col" className="text-right font-bold pb-1">Postes</th></tr></thead>
              <tbody>
                {c.miners.map(p => (
                  <tr key={p.matricule} className="border-t border-[#EEE9DB]">
                    <td className="py-1.5">{p.name}{p.name !== p.matricule && <span className="text-slate-400"> · {p.matricule}</span>}</td>
                    <td className="py-1.5 text-right tabular-nums font-bold">{p.postes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {c.chiefs.length > 0 && (
              <p className="text-xs text-slate-600 pt-1">Chefs de poste : {c.chiefs.map(p => `${p.name} (${p.postes})`).join(', ')}</p>
            )}
          </section>
        </aside>
      </div>
    </article>
  );
};

export default CreusementsDivers;
