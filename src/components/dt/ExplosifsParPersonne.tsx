import React, { useMemo, useState } from 'react';
import { toFixedFr, fmtNum } from '../../lib/formatNumber';

/* ──────────────────────────────────────────────────────────────────────────
   Consommation d'explosifs PAR PERSONNE (onglet Explosifs de l'Espace DT).
   Trois vues : par secteur (comparaison), par mineur, par aide-mineur.
   Déclaré (registres) ou Consommation certifiée (ANFO/Tovex/amorces corrigés par la
   consommation réelle du mois). Les trois produits sont montrés CÔTE À CÔTE,
   jamais additionnés : ANFO (kg · kg/m), Tovex (kg · kg/m), amorces (nombre · /volée).
   Classement par ÉCART AU THÉORIQUE du gabarit (le plus proche de 0 est le meilleur) ;
   les lignes sans gabarit connu sont hors classement et signalées. Les volées ne sont
   jamais corrigées. Aucun calcul métier ici : l'Espace DT fournit déjà les chiffres.
   ────────────────────────────────────────────────────────────────────────── */

const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;

// Chaque produit a sa couleur (jamais mélangés) : ANFO doré, Tovex bleu-vert, amorces ardoise.
const PRODUCT = {
  anfo: { label: 'ANFO', ring: 'border-[#E7CF86]', bg: 'bg-[#FFFBEF]', dot: 'bg-[#C99A2E]', text: 'text-[#8A6A18]' },
  tovex: { label: 'Tovex', ring: 'border-[#A9D6D2]', bg: 'bg-[#F0F9F8]', dot: 'bg-[#0E7C86]', text: 'text-[#0C6670]' },
  amorces: { label: 'Amorces', ring: 'border-[#C3D0D8]', bg: 'bg-[#F3F7F9]', dot: 'bg-[#5C7785]', text: 'text-[#425967]' },
} as const;

export interface SectorExplo {
  name: string;
  metersDecl: number; metersCert: number;
  anfoDecl: number; anfoCert: number;
  tovex: number; amorces: number; rounds: number; vr: number;
  theo: number; knownAnfoDecl: number; knownAnfoCert: number;
  /** ANFO (déclaré / certifié) et Tovex des seules lignes comptées au mètre (jamais un creusement divers) : ratios « kg/m ». */
  ratioAnfoDecl: number; ratioAnfoCert: number; ratioTovex: number;
}
export interface PersonExplo {
  matricule: string; name: string;
  postes: number; rounds: number; vr: number;
  metersDecl: number; metersCert: number;
  anfoDecl: number; anfoCert: number;
  tovex: number; amorces: number;
  /** Rendement par barre (jamais de moyenne entre 1,8 m et 2,4 m) : mètres certifiés et volées comptées. */
  m18: number; r18: number; m24: number; r24: number; m18Cert: number; m24Cert: number;
  theo: number; knownAnfoDecl: number; knownAnfoCert: number;
  ratioAnfoDecl: number; ratioAnfoCert: number; ratioTovex: number;
}

type Mode = 'sector' | 'miner' | 'aide';

const ecartPct = (known: number, theo: number): number | null => (theo > 0 ? ((known - theo) / theo) * 100 : null);
const ecartTone = (p: number | null, tol: number): 'ok' | 'warn' | 'bad' | 'none' =>
  p === null ? 'none' : Math.abs(p) <= tol ? 'ok' : Math.abs(p) <= tol * 2 ? 'warn' : 'bad';
const TONE_CHIP: Record<string, string> = {
  ok: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warn: 'bg-amber-50 text-amber-700 border-amber-200',
  bad: 'bg-rose-50 text-rose-700 border-rose-200',
  none: 'bg-slate-50 text-slate-400 border-slate-200',
};
const signed = (v: number | null, n = 0) => (v === null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${toFixedFr(Math.abs(v), n)} %`);

/** Pod d'un produit : total en gros, ratio dessous. Jamais additionné à un autre produit. */
const Pod: React.FC<{ kind: keyof typeof PRODUCT; total: string; ratio: string; subDecl?: string }> = ({ kind, total, ratio, subDecl }) => {
  const c = PRODUCT[kind];
  return (
    <div className={`flex-1 min-w-[108px] rounded-xl border ${c.ring} ${c.bg} px-3 py-2`}>
      <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-wider text-slate-500">
        <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} />{c.label}
      </p>
      <p className={`text-[15px] font-extrabold leading-tight ${c.text}`} style={MONO}>{total}</p>
      <p className="text-[10px] font-bold text-slate-500" style={MONO}>{ratio}</p>
      {subDecl && <p className="text-[9px] font-semibold text-slate-400" style={MONO}>{subDecl}</p>}
    </div>
  );
};

/** Trois pods côte à côte (ANFO, Tovex, amorces) pour une personne ou un secteur. */
const ProductPods: React.FC<{
  meters: number; anfo: number; tovex: number; amorces: number; rounds: number; anfoDeclForSub?: number;
  /** Explosifs des seules lignes comptées au mètre (porte du métrage) : base des ratios « kg/m ». */
  ratioAnfo: number; ratioTovex: number;
}> = ({ meters, anfo, tovex, amorces, rounds, anfoDeclForSub, ratioAnfo, ratioTovex }) => (
  <div className="flex flex-wrap gap-2">
    <Pod kind="anfo" total={`${fmtNum(anfo, 1)} kg`} ratio={meters > 0 ? `${toFixedFr(ratioAnfo / meters, 2)} kg/m` : '—'}
      subDecl={anfoDeclForSub !== undefined ? `déclaré ${fmtNum(anfoDeclForSub, 0)} kg` : undefined} />
    <Pod kind="tovex" total={`${fmtNum(tovex, 1)} kg`} ratio={meters > 0 ? `${toFixedFr(ratioTovex / meters, 2)} kg/m` : '—'} />
    <Pod kind="amorces" total={fmtNum(amorces, 0)} ratio={rounds > 0 ? `${toFixedFr(amorces / rounds, 1)} /volée` : '—'} />
  </div>
);

export const ExplosifsParPersonne: React.FC<{
  monthLabel: string;
  tolerancePct: number;
  certified: boolean;
  onCertified: (v: boolean) => void;
  hasCert: boolean;
  sectors: SectorExplo[];
  miners: PersonExplo[];
  aides: PersonExplo[];
  onOpenPerson?: (matricule: string) => void;
}> = (p) => {
  const [mode, setMode] = useState<Mode>('sector');
  const cert = p.certified;
  const list = mode === 'miner' ? p.miners : mode === 'aide' ? p.aides : [];

  // Classement : d'abord ceux qui ont un théorique (par |écart| croissant), puis ceux sans gabarit connu.
  const ranked = useMemo(() => {
    const withTheo = list.filter(x => x.theo > 0);
    const noTheo = list.filter(x => x.theo <= 0 && ((cert ? x.metersCert : x.metersDecl) > 0 || x.postes > 0 || x.vr > 0));
    withTheo.sort((a, b) => {
      const ea = Math.abs(ecartPct(cert ? a.knownAnfoCert : a.knownAnfoDecl, a.theo) ?? 999);
      const eb = Math.abs(ecartPct(cert ? b.knownAnfoCert : b.knownAnfoDecl, b.theo) ?? 999);
      return ea - eb;
    });
    noTheo.sort((a, b) => (cert ? b.metersCert - a.metersCert : b.metersDecl - a.metersDecl));
    return { withTheo, noTheo };
  }, [list, cert]);

  const seg = (m: Mode, label: string) => (
    <button type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
      className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${mode === m ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{label}</button>
  );

  const PersonCard: React.FC<{ x: PersonExplo; rank?: number }> = ({ x, rank }) => {
    const met = cert ? x.metersCert : x.metersDecl;
    const anfo = cert ? x.anfoCert : x.anfoDecl;
    const known = cert ? x.knownAnfoCert : x.knownAnfoDecl;
    const ec = ecartPct(known, x.theo);
    const tone = ecartTone(ec, p.tolerancePct);
    // Avancement par volée sur la base choisie (comme le Dossier RH certifié).
    const a18 = cert ? x.m18Cert : x.m18, a24 = cert ? x.m24Cert : x.m24;
    const v18 = x.r18 > 0 ? a18 / x.r18 : null;
    const v24 = x.r24 > 0 ? a24 / x.r24 : null;
    return (
      <button type="button" onClick={() => p.onOpenPerson?.(x.matricule)}
        className="w-full text-left rounded-2xl border border-[#EEEAE0] bg-white p-3 hover:border-[#D9B45A] hover:shadow-sm transition-all cursor-pointer">
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            {rank && <span className="shrink-0 w-6 h-6 grid place-items-center rounded-lg bg-[#F4EFE1] text-[11px] font-black text-[#7C6A3E]" style={MONO}>{rank}</span>}
            <div className="min-w-0">
              <p className="truncate text-[13px] font-extrabold text-[#0E2A38]">{x.name}</p>
              <p className="text-[10px] font-semibold text-slate-400" style={MONO}>
                {x.matricule} · {fmtNum(met, 1)} m · {x.postes} poste{x.postes > 1 ? 's' : ''} · {x.rounds} volée{x.rounds > 1 ? 's' : ''}{x.vr > 0 ? ` · ${x.vr} V.R` : ''}
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <span className={`inline-block px-2 py-1 rounded-lg border text-[12px] font-black ${TONE_CHIP[tone]}`} style={MONO}
              title={x.theo > 0 ? `ANFO réel ${fmtNum(known, 1)} kg pour ${fmtNum(x.theo, 1)} kg théoriques` : 'gabarit inconnu : hors comparaison'}>
              {ec === null ? 'n/d' : signed(ec, 0)}
            </span>
            <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400 mt-0.5">écart ANFO théo.</p>
          </div>
        </div>
        <ProductPods meters={met} anfo={anfo} tovex={x.tovex} amorces={x.amorces} rounds={x.rounds + x.vr} anfoDeclForSub={cert ? x.anfoDecl : undefined}
          ratioAnfo={cert ? x.ratioAnfoCert : x.ratioAnfoDecl} ratioTovex={x.ratioTovex} />
        {(v18 !== null || v24 !== null) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-bold text-slate-500" style={MONO}>
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">Avancement</span>
            {v18 !== null && <span>Barre 1,8 m : {toFixedFr(v18, 2)} m/volée</span>}
            {v24 !== null && <span>Barre 2,4 m : {toFixedFr(v24, 2)} m/volée</span>}
          </p>
        )}
      </button>
    );
  };

  return (
    <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Consommation par personne · {p.monthLabel}</p>
          <p className="text-[10px] font-semibold text-slate-400 mt-0.5">ANFO, Tovex et amorces côte à côte, jamais additionnés. Classement par écart ANFO au théorique du gabarit — le plus proche de 0 % est le meilleur.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {p.hasCert && (
            <div className="flex gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Base">
              <button type="button" aria-pressed={!cert} onClick={() => p.onCertified(false)} className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg cursor-pointer ${!cert ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500'}`}>Déclaré</button>
              <button type="button" aria-pressed={cert} onClick={() => p.onCertified(true)} className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg cursor-pointer ${cert ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500'}`}>Consommation certifiée</button>
            </div>
          )}
          <div className="flex gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Vue">
            {seg('sector', 'Secteurs')}{seg('miner', 'Mineurs')}{seg('aide', 'Aide-mineurs')}
          </div>
        </div>
      </div>

      {mode === 'sector' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {p.sectors.map((s) => {
            const met = cert ? s.metersCert : s.metersDecl;
            const anfo = cert ? s.anfoCert : s.anfoDecl;
            const known = cert ? s.knownAnfoCert : s.knownAnfoDecl;
            const ec = ecartPct(known, s.theo);
            const tone = ecartTone(ec, p.tolerancePct);
            return (
              <div key={s.name} className="rounded-2xl border border-[#EEEAE0] bg-white p-3">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <p className="text-[13px] font-extrabold text-[#0E2A38]">{s.name}</p>
                    <p className="text-[10px] font-semibold text-slate-400" style={MONO}>{fmtNum(met, 1)} m · {s.rounds} volée{s.rounds > 1 ? 's' : ''}{s.vr > 0 ? ` · ${s.vr} V.R` : ''}</p>
                  </div>
                  <div className="text-right">
                    <span className={`inline-block px-2 py-1 rounded-lg border text-[12px] font-black ${TONE_CHIP[tone]}`} style={MONO}
                      title={s.theo > 0 ? `ANFO réel ${fmtNum(known, 1)} kg pour ${fmtNum(s.theo, 1)} kg théoriques` : 'gabarit inconnu'}>{ec === null ? 'n/d' : signed(ec, 0)}</span>
                    <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400 mt-0.5">écart ANFO théo.</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <ProductPods meters={met} anfo={anfo} tovex={s.tovex} amorces={s.amorces} rounds={s.rounds + s.vr}
                    ratioAnfo={cert ? s.ratioAnfoCert : s.ratioAnfoDecl} ratioTovex={s.ratioTovex} />
                </div>
              </div>
            );
          })}
          <p className="lg:col-span-3 text-[10px] font-semibold text-slate-400">Tovex et amorces ne sont jamais ajoutés à l'ANFO. L'écart compare l'ANFO réel des lignes au gabarit connu à son théorique (tolérance ± {p.tolerancePct} %).</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {ranked.withTheo.length === 0 && ranked.noTheo.length === 0 && (
            <p className="xl:col-span-2 text-[11px] font-semibold text-slate-400 text-center py-6">Aucune ligne de forage pour ce mois.</p>
          )}
          {ranked.withTheo.map((x, i) => <PersonCard key={x.matricule} x={x} rank={i + 1} />)}
          {ranked.noTheo.length > 0 && (
            <>
              <p className="xl:col-span-2 text-[10px] font-black uppercase tracking-wide text-slate-400 pt-1">Hors classement · gabarit inconnu</p>
              {ranked.noTheo.map((x) => <PersonCard key={x.matricule} x={x} />)}
            </>
          )}
        </div>
      )}
    </div>
  );
};
