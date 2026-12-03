import React, { useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, ArrowUpRight, Check, CheckCircle2, Info, Ruler } from 'lucide-react';
import { toFixedFr } from '../../lib/formatNumber';
import { severityOrder, type AlertItem } from '../../lib/operationalAlerts';

/* ──────────────────────────────────────────────────────────────────────────
   Trois blocs de contrôle de l'Espace DT, dans le même habit que le reste de la page :
   détection de gonflage, alertes, audit d'engagement.
   Aucun calcul métier ici : chaque bloc affiche ce que l'Espace DT lui donne.
   ────────────────────────────────────────────────────────────────────────── */

const MONO = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } as const;
const GOLD_BTN = 'inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-2 rounded-lg border border-[#E2C675] bg-white text-[#7C6A3E] hover:border-[#b8860b] transition-colors cursor-pointer';

const Tile: React.FC<{ label: string; value: React.ReactNode; note?: React.ReactNode }> = ({ label, value, note }) => (
  <div className="rounded-2xl border border-[#E8E4DA] bg-white p-4">
    <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2">{label}</p>
    <p className="text-[24px] font-extrabold leading-none text-[#0E2A38]" style={MONO}>{value}</p>
    {note && <p className="text-[10px] font-semibold text-slate-400 mt-2">{note}</p>}
  </div>
);

/* ═════════════ 1 · DÉTECTION DE GONFLAGE ═════════════ */

export interface GonflageRow {
  name: string;
  sector: string;
  /** Mètres déclarés sur la plateforme (registres scellés du mois). */
  declare: number;
  /** Mètres signés par le géomètre ; `null` tant qu'il n'a pas saisi ce chantier. */
  geo: number | null;
  /** Écart déclaré / géomètre en % (règle des Attachements) ; `null` sans géomètre. */
  ecartPct: number | null;
  suspect: boolean;
}

export const GonflagePanel: React.FC<{
  etat: 'attente' | 'alerte' | 'conforme';
  monthLabel: string;
  rows: GonflageRow[];
  seuilPct: number;
  /** Chantiers « à surveiller » (+10 à +15 %) et « sous-déclarés » (< −10 %) : ni verts, ni gonflage. */
  nbSurveiller?: number;
  nbSous?: number;
  onOpen: () => void;
}> = ({ etat, monthLabel, rows, seuilPct, nbSurveiller = 0, nbSous = 0, onOpen }) => {
  const measured = rows.filter((r) => r.geo !== null);
  const declareTotal = rows.reduce((s, r) => s + r.declare, 0);
  const declareMeasured = measured.reduce((s, r) => s + r.declare, 0);
  const geoTotal = measured.reduce((s, r) => s + (r.geo || 0), 0);
  const ecart = declareMeasured - geoTotal;
  const sorted = [...measured].sort((a, b) => (b.declare - (b.geo || 0)) - (a.declare - (a.geo || 0)));
  const maxM = Math.max(1, ...measured.map((r) => Math.max(r.declare, r.geo || 0)));
  const suspects = measured.filter((r) => r.suspect).length;

  if (etat === 'attente') {
    const steps: Array<[string, string, boolean]> = [
      ['Registres scellés', `${toFixedFr(declareTotal, 1)} m déclarés à ce jour`, true],
      ['Attachements du géomètre', 'Signés et saisis en fin de mois', false],
      ['Contrôle de fiabilité', 'Automatique dès la saisie', false],
    ];
    return (
      <div className="rounded-2xl border border-[#E8E4DA] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-[#FFF7DC] border border-[#E2C675] grid place-items-center shrink-0"><Ruler className="w-5 h-5 text-[#B8860B]" /></span>
            <div className="min-w-0">
              <p className="text-[15px] font-extrabold text-[#0E2A38]">En attente du réalisé des attachements</p>
              <p className="text-[11px] font-semibold text-slate-500 mt-1 max-w-xl">
                Les métrages officiels de {monthLabel} sont signés et saisis par le géomètre en fin de mois. Aucune alerte n'est émise d'ici là.
              </p>
            </div>
          </div>
          <button type="button" onClick={onOpen} className={GOLD_BTN}>Ouvrir les attachements<ArrowUpRight className="w-3.5 h-3.5" /></button>
        </div>
        <ol className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2">
          {steps.map(([title, note, done], i) => (
            <li key={title} className={`rounded-xl border px-3 py-2.5 ${done ? 'border-[#D9B45A] bg-[#FFF9E3]' : 'border-dashed border-slate-200 bg-white'}`}>
              <p className="flex items-center gap-2 text-[11px] font-bold text-slate-700">
                <span className={`w-5 h-5 rounded-full grid place-items-center text-[10px] font-black ${done ? 'bg-[#B8860B] text-white' : 'bg-slate-100 text-slate-400'}`}>{done ? <Check className="w-3 h-3" /> : i + 1}</span>
                {title}
              </p>
              <p className="text-[10px] font-semibold text-slate-400 mt-1 pl-7">{note}</p>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Tile label="Déclaré sur la plateforme" value={<>{toFixedFr(declareMeasured, 1)}<span className="text-[12px] font-bold text-slate-400"> m</span></>} note={`${measured.length} chantier${measured.length > 1 ? 's' : ''} mesuré${measured.length > 1 ? 's' : ''} par le géomètre`} />
        <Tile label="Signé par le géomètre" value={<>{toFixedFr(geoTotal, 1)}<span className="text-[12px] font-bold text-slate-400"> m</span></>} note={rows.length > measured.length ? `${rows.length - measured.length} chantier${rows.length - measured.length > 1 ? 's' : ''} en attente de mesure` : 'Tous les chantiers sont mesurés'} />
        <Tile label="Écart" value={<span className={suspects > 0 ? 'text-rose-700' : nbSurveiller + nbSous > 0 ? 'text-amber-700' : 'text-emerald-700'}>{ecart > 0 ? '+' : ecart < 0 ? '−' : ''}{toFixedFr(Math.abs(ecart), 1)}<span className="text-[12px] font-bold text-slate-400"> m</span></span>}
          note={(suspects > 0 ? `${suspects} chantier${suspects > 1 ? 's' : ''} au-delà du seuil de ${seuilPct} %` : `Aucun chantier au-delà du seuil de ${seuilPct} %`) + (nbSurveiller > 0 ? ` · ${nbSurveiller} à surveiller` : '') + (nbSous > 0 ? ` · ${nbSous} sous-déclaré${nbSous > 1 ? 's' : ''}` : '')} />
      </div>
      <div className="mt-4 rounded-2xl border border-[#E8E4DA] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E]">Déclaré et géomètre, chantier par chantier</p>
          <p className="flex items-center gap-3 text-[10px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1"><i className="w-3 h-1.5 rounded-full bg-[#5C7785]" />Déclaré</span>
            <span className="inline-flex items-center gap-1"><i className="w-3 h-1.5 rounded-full bg-[#B8860B]" />Géomètre</span>
          </p>
        </div>
        <div className="space-y-2">
          {sorted.map((r, i) => (
            <div key={`${r.name}-${i}`} className={`grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[170px_minmax(0,1fr)_200px] items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 ${r.suspect ? 'border-rose-200 bg-rose-50/40' : 'border-[#EEEAE0]'}`}>
              <p className="min-w-0"><span className="block truncate text-[12px] font-bold text-slate-800">{r.name}</span><span className="text-[10px] font-semibold text-slate-400">{r.sector}</span></p>
              <div className="col-span-2 sm:col-span-1 order-3 sm:order-none space-y-1">
                <div className="h-1.5 rounded-full bg-[#F3EFE4] overflow-hidden"><div className="h-full rounded-full bg-[#5C7785]" style={{ width: `${(r.declare / maxM) * 100}%` }} /></div>
                <div className="h-1.5 rounded-full bg-[#F3EFE4] overflow-hidden"><div className="h-full rounded-full bg-[#B8860B]" style={{ width: `${((r.geo || 0) / maxM) * 100}%` }} /></div>
              </div>
              <p className="text-right" style={MONO}>
                <span className={`block text-[12px] font-black ${r.suspect ? 'text-rose-700' : 'text-slate-700'}`}>{r.declare - (r.geo || 0) > 0 ? '+' : r.declare - (r.geo || 0) < 0 ? '−' : ''}{toFixedFr(Math.abs(r.declare - (r.geo || 0)), 1)} m</span>
                <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">{toFixedFr(r.declare, 1)} / {toFixedFr(r.geo || 0, 1)} m{r.ecartPct !== null ? ` · ${r.ecartPct > 0 ? '+' : r.ecartPct < 0 ? '−' : ''}${toFixedFr(Math.abs(r.ecartPct), 0)} %` : ''}</span>
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
          <p className="text-[10px] font-semibold text-slate-400">Un chantier est signalé quand le déclaré dépasse le géomètre de plus de {seuilPct} %.</p>
          <button type="button" onClick={onOpen} className={GOLD_BTN}>Voir le détail dans les attachements<ArrowUpRight className="w-3.5 h-3.5" /></button>
        </div>
      </div>
    </div>
  );
};

/* ═════════════ 2 · ALERTES ═════════════ */

export interface AlertPoint { type: 'critique' | 'attention'; text: string; onOpen: () => void }

type Sev = 'red' | 'amber' | 'blue';
const SEV: Record<Sev, { label: string; stripe: string; icon: React.ReactNode; chipOn: string }> = {
  red: { label: 'Critiques', stripe: 'bg-rose-500', icon: <AlertOctagon className="w-4 h-4 text-rose-600" />, chipOn: 'bg-rose-600 text-white' },
  amber: { label: 'À surveiller', stripe: 'bg-amber-500', icon: <AlertTriangle className="w-4 h-4 text-amber-600" />, chipOn: 'bg-amber-500 text-white' },
  blue: { label: 'Informations', stripe: 'bg-sky-500', icon: <Info className="w-4 h-4 text-sky-600" />, chipOn: 'bg-sky-600 text-white' },
};

export const AlertsBoard: React.FC<{
  /** Points d'attention du jour et du mois (écarts sans explication, registres manquants, géomètre, ANFO). */
  points: AlertPoint[];
  /** Alertes opérationnelles du moteur commun avec l'Analyse. */
  alerts: AlertItem[];
  scope: 'month' | 'all';
  onScope: (s: 'month' | 'all') => void;
  monthLabel: string;
}> = ({ points, alerts, scope, onScope, monthLabel }) => {
  const [filter, setFilter] = useState<'all' | Sev>('all');
  const [showAll, setShowAll] = useState(false);
  const sortedAlerts = useMemo(() => [...alerts].sort((a, b) => severityOrder[a.type] - severityOrder[b.type]), [alerts]);
  const sevOfPoint = (p: AlertPoint): Sev => (p.type === 'critique' ? 'red' : 'amber');
  const count = (s: Sev) => points.filter((p) => sevOfPoint(p) === s).length + alerts.filter((a) => a.type === s).length;
  const total = points.length + alerts.length;
  const fPoints = points.filter((p) => filter === 'all' || sevOfPoint(p) === filter);
  const fAlerts = sortedAlerts.filter((a) => filter === 'all' || a.type === filter);
  const LIMIT = 6;
  const shownAlerts = showAll ? fAlerts : fAlerts.slice(0, LIMIT);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Gravité">
          <button type="button" onClick={() => setFilter('all')} aria-pressed={filter === 'all'}
            className={`text-[10px] font-bold px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${filter === 'all' ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>Toutes ({total})</button>
          {(['red', 'amber', 'blue'] as const).map((s) => (
            <button key={s} type="button" onClick={() => setFilter(s)} aria-pressed={filter === s}
              className={`text-[10px] font-bold px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${filter === s ? SEV[s].chipOn : 'text-slate-500 hover:text-slate-700'}`}>{SEV[s].label} ({count(s)})</button>
          ))}
        </div>
        <div className="flex gap-1 rounded-xl bg-[#F4EFE1] p-1" role="group" aria-label="Période des alertes opérationnelles">
          {([['month', monthLabel], ['all', "Tout l'historique"]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => onScope(k)} aria-pressed={scope === k}
              className={`text-[10px] font-bold px-3 py-1.5 rounded-lg cursor-pointer transition-colors first-letter:uppercase ${scope === k ? 'bg-white text-[#0E2A38] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{label}</button>
          ))}
        </div>
      </div>

      {total === 0 ? (
        <div className="rounded-2xl border border-[#E8E4DA] bg-white p-8 text-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
          <p className="text-[13px] font-bold text-slate-700">Aucune alerte : tout est nominal.</p>
          <p className="text-[11px] text-slate-400 mt-1">Aucun écart détecté dans les registres scellés.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {fPoints.length > 0 && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2">À traiter · un clic ouvre la page concernée</p>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                {fPoints.map((p, i) => {
                  const s = SEV[sevOfPoint(p)];
                  return (
                    <button key={i} type="button" onClick={p.onOpen} className="group relative overflow-hidden text-left rounded-xl border border-[#E8E4DA] bg-white pl-4 pr-3 py-2.5 flex items-center gap-2.5 hover:border-[#D9B45A] transition-colors cursor-pointer">
                      <span className={`absolute left-0 inset-y-0 w-1 ${s.stripe}`} />
                      <span className="shrink-0">{s.icon}</span>
                      <span className="flex-1 text-[11px] font-semibold text-slate-700">{p.text}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-slate-300 group-hover:text-[#B8860B]" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {fAlerts.length > 0 && (
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-2">Alertes opérationnelles · {scope === 'all' ? "tout l'historique" : `${monthLabel}, période de clôture`}</p>
              <div className="space-y-2">
                {shownAlerts.map((a) => {
                  const s = SEV[a.type];
                  return (
                    <div key={a.id} className="relative overflow-hidden rounded-xl border border-[#E8E4DA] bg-white pl-4 pr-3 py-2.5 grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto] gap-x-2.5 gap-y-1 items-start">
                      <span className={`absolute left-0 inset-y-0 w-1 ${s.stripe}`} />
                      <span className="mt-0.5">{s.icon}</span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="text-[12px] font-bold text-slate-800">{a.title}</span>
                          <span className="text-[9px] font-bold uppercase tracking-wide text-slate-500 bg-[#F4EFE1] px-1.5 py-0.5 rounded">{a.category}</span>
                        </p>
                        <p className="text-[11px] text-slate-600 leading-relaxed mt-0.5">{a.message}</p>
                      </div>
                      <p className="col-start-2 sm:col-start-3 sm:text-right" style={MONO}>
                        <span className="block text-[12px] font-black text-[#0E2A38]">{a.metric}</span>
                        {a.deviation && <span className="text-[10px] font-bold text-slate-500">{a.deviation}</span>}
                      </p>
                    </div>
                  );
                })}
              </div>
              {fAlerts.length > LIMIT && (
                <button type="button" onClick={() => setShowAll(!showAll)} className="text-[10px] font-bold text-[#7C6A3E] hover:underline cursor-pointer mt-2">
                  {showAll ? 'Réduire la liste' : `Afficher les ${fAlerts.length - LIMIT} autres`}
                </button>
              )}
            </div>
          )}
          {fPoints.length + fAlerts.length === 0 && <p className="text-[11px] text-slate-400 py-4">Aucune alerte de cette gravité.</p>}
        </div>
      )}
    </div>
  );
};

/* ═════════════ 3 · AUDIT D'ENGAGEMENT ═════════════ */

export interface EngagementUser { user: string; count: number; lastTimestamp: string; lastAction: string; actions: Record<string, number> }

const actionFr = (a: string) => { const s = (a || 'Action').replace(/_/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
const initials = (u: string) => {
  const base = u.includes('@') ? u.split('@')[0] : u;
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || '?';
};
const whenFr = (ts: string) => {
  const d = new Date(ts);
  return !ts || isNaN(d.getTime()) ? '' : `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};

export const EngagementAudit: React.FC<{
  users: EngagementUser[];
  monthLabel: string;
  /** Vrai quand le journal chargé est plafonné : les mois anciens peuvent être incomplets. */
  truncated: boolean;
  logLimit: number;
}> = ({ users, monthLabel, truncated, logLimit }) => {
  const total = users.reduce((s, u) => s + u.count, 0);
  const max = Math.max(1, ...users.map((u) => u.count));
  let last: EngagementUser | null = null;
  for (const u of users) if (!last || u.lastTimestamp > last.lastTimestamp) last = u;

  if (users.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E8E4DA] bg-white p-8 text-center">
        <p className="text-[13px] font-bold text-slate-700">Aucune action enregistrée sur {monthLabel}.</p>
        <p className="text-[11px] text-slate-400 mt-1">Les saisies, validations, clôtures et suppressions apparaissent ici dès qu'elles sont faites sur la plateforme.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Tile label="Utilisateurs actifs" value={users.length} note={<span className="capitalize">{monthLabel}</span>} />
        <Tile label="Actions enregistrées" value={total} note="Saisies, validations, clôtures, suppressions" />
        <Tile label="Dernière action" value={<span className="text-[15px]">{last ? actionFr(last.lastAction) : '—'}</span>} note={last ? `${last.user}${whenFr(last.lastTimestamp) ? ` · ${whenFr(last.lastTimestamp)}` : ''}` : undefined} />
      </div>
      <div className="mt-4 rounded-2xl border border-[#E8E4DA] bg-white p-4">
        <p className="text-[10px] font-black uppercase tracking-widest text-[#7C6A3E] mb-3">Qui fait vivre la plateforme</p>
        <div className="space-y-2">
          {users.map((u, i) => {
            const top = (Object.entries(u.actions) as Array<[string, number]>).sort((a, b) => b[1] - a[1]).slice(0, 3);
            return (
              <div key={u.user} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-[#EEEAE0] px-3 py-2">
                <span className={`w-9 h-9 rounded-full grid place-items-center text-[11px] font-black ${i === 0 ? 'bg-[#B8860B] text-white' : 'bg-[#F4EFE1] text-[#7C6A3E]'}`}>{initials(u.user)}</span>
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-bold text-slate-800">{u.user}</p>
                  <div className="mt-1 h-1.5 rounded-full bg-[#F3EFE4] overflow-hidden"><div className="h-full rounded-full bg-[#B8860B]" style={{ width: `${(u.count / max) * 100}%` }} /></div>
                  <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] font-semibold text-slate-500">
                    {top.map(([a, n]) => <span key={a} className="whitespace-nowrap">{actionFr(a)} <span className="font-black text-slate-700" style={MONO}>{n}</span></span>)}
                    {whenFr(u.lastTimestamp) && <span className="text-slate-400 whitespace-nowrap">· dernière le {whenFr(u.lastTimestamp)}</span>}
                  </p>
                </div>
                <p className="text-right" style={MONO}><span className="block text-[16px] font-extrabold text-[#0E2A38]">{u.count}</span><span className="text-[9px] font-bold text-slate-400">action{u.count > 1 ? 's' : ''}</span></p>
              </div>
            );
          })}
        </div>
        {truncated && <p className="text-[10px] font-semibold text-slate-400 mt-3">Le journal chargé est limité aux {logLimit} dernières entrées : un mois ancien peut être incomplet.</p>}
      </div>
    </div>
  );
};
