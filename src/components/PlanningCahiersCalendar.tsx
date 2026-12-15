import React, { useMemo, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, ClipboardList, Eye, Trash2 } from 'lucide-react';
import { toFixedFr } from '../lib/formatNumber';
import { productionDateForPlanningId } from '../lib/plannedMeterage';
import { countedStoredMeterage } from '../lib/meterageGate';

/* ──────────────────────────────────────────────────────────────────────────
   Cahiers de planification en calendrier (page Planification › Cahiers).
   Un jour = la fiche datée de ce jour (elle prépare le registre du lendemain).
   Pastille : registre du lendemain scellé ou non. Un clic ouvre le détail à droite.
   ────────────────────────────────────────────────────────────────────────── */

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DOW = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const frDate = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? d.slice(0, 10).split('-').reverse().join('/') : d || '');
const longDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d.getTime())) return iso;
  const s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const pad = (n: number) => String(n).padStart(2, '0');
const isVoleeRow = (r: any): boolean => !!(r && typeof r.remarks === 'string' && r.remarks.includes('(Volée'));

export const PlanningCahiersCalendar: React.FC<{
  records: any[];
  sealedRegisterDates: Set<string>;
  today: string;
  canDelete: boolean;
  onOpen: (date: string) => void;
  onOpenRegister: (registreDate: string) => void;
  onDelete: (record: any) => void;
}> = ({ records, sealedRegisterDates, today, canDelete, onOpen, onOpenRegister, onDelete }) => {
  const byDate = useMemo(() => {
    const m = new Map<string, any>();
    records.forEach(r => { if (r?.date && !m.has(r.date)) m.set(r.date, r); });
    return m;
  }, [records]);
  // les cahiers peuvent arriver dans n'importe quel ordre : on prend le plus récent, pas le 1er de la liste
  const latestDate = useMemo(() => records.reduce((mx: string, r: any) => (r?.date && r.date > mx ? r.date : mx), ''), [records]);
  const oldestDate = useMemo(() => records.reduce((mn: string, r: any) => (r?.date && (!mn || r.date < mn) ? r.date : mn), ''), [records]);
  const [month, setMonth] = useState(() => (latestDate || today).slice(0, 7));
  // la liste était vide au 1er affichage : on se cale sur le cahier le plus récent dès qu'il arrive
  const [touched, setTouched] = useState(false);
  React.useEffect(() => { if (!touched && latestDate) setMonth(latestDate.slice(0, 7)); }, [latestDate, touched]);
  const [selected, setSelected] = useState<string | null>(null);

  const stats = (r: any) => {
    const main = (r?.minageRows || []).filter((x: any) => !isVoleeRow(x));
    // Porte du métrage : un creusement divers est payé au devis (jamais de mètres prévus)
    return { chantiers: main.length, metres: main.reduce((t: number, x: any) => t + countedStoredMeterage(x), 0) };
  };

  const [y, mo] = month.split('-').map(Number);
  const first = new Date(y, mo - 1, 1);
  const daysInMonth = new Date(y, mo, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // lundi = 0
  const shift = (n: number) => { const d = new Date(y, mo - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); setSelected(null); setTouched(true); };
  const oldest = oldestDate ? oldestDate.slice(0, 7) : month;
  // on peut aller jusqu'au mois suivant le mois en cours (planning du 1er du mois préparé d'avance)
  const maxMonth = (() => { const [ty, tm] = today.slice(0, 7).split('-').map(Number); const d = new Date(ty, tm, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; })();
  const monthDays = Array.from({ length: daysInMonth }, (_, i) => `${month}-${pad(i + 1)}`);
  const inMonth = monthDays.map(d => byDate.get(d)).filter(Boolean);
  const nbSealed = inMonth.filter((r: any) => sealedRegisterDates.has(productionDateForPlanningId(r.date))).length;
  const sel = selected ? byDate.get(selected) : null;
  const selStats = sel ? stats(sel) : null;
  const selRegistre = sel ? productionDateForPlanningId(sel.date) : '';
  const selSealed = sel ? sealedRegisterDates.has(selRegistre) : false;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-md p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-wider text-[#8C6A1F] inline-flex items-center gap-1.5"><BookOpen className="w-3.5 h-3.5" /> Cahiers de planification</p>
          <p className="text-[18px] font-extrabold text-slate-900 capitalize">{MONTHS[mo - 1]} {y}</p>
          <p className="text-[11px] font-semibold text-slate-500">
            {inMonth.length} cahier{inMonth.length > 1 ? 's' : ''} enregistré{inMonth.length > 1 ? 's' : ''} · {nbSealed} registre{nbSealed > 1 ? 's' : ''} scellé{nbSealed > 1 ? 's' : ''} · {inMonth.length - nbSealed} non scellé{inMonth.length - nbSealed > 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => shift(-1)} disabled={month <= oldest}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-amber-50 text-slate-700 border border-slate-200 rounded-lg font-extrabold text-[10px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            <ChevronLeft className="w-3.5 h-3.5" /> {MONTHS[(mo + 10) % 12]}
          </button>
          <button type="button" onClick={() => shift(1)} disabled={month >= maxMonth}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white hover:bg-amber-50 text-slate-700 border border-slate-200 rounded-lg font-extrabold text-[10px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            {MONTHS[mo % 12]} <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] gap-4 items-start">
        <div>
          <div className="grid grid-cols-7 gap-1.5 mb-1.5">
            {DOW.map(d => <span key={d} className="px-1 text-[9px] font-black uppercase tracking-wider text-slate-500">{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
            {monthDays.map(d => {
              const r = byDate.get(d);
              const isToday = d === today;
              if (!r) {
                return (
                  <div key={d} className={`min-h-[54px] sm:min-h-[78px] rounded-xl border border-dashed p-1.5 sm:p-2 ${isToday ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/40'}`}>
                    <span className={`text-[12px] font-extrabold ${isToday ? 'text-amber-800' : 'text-slate-500'}`}>{Number(d.slice(8))}</span>
                    {isToday && <span className="hidden sm:block text-[9px] font-bold text-amber-700 mt-1">Aujourd'hui</span>}
                  </div>
                );
              }
              const st = stats(r);
              const sealed = sealedRegisterDates.has(productionDateForPlanningId(d));
              const on = selected === d;
              return (
                <button key={d} type="button" onClick={() => setSelected(d)} aria-pressed={on}
                  className={`relative min-h-[54px] sm:min-h-[78px] rounded-xl border p-1.5 sm:p-2 text-left cursor-pointer transition-colors ${on ? 'border-[#b8860b] bg-amber-50 ring-2 ring-[#b8860b]/30' : isToday ? 'border-amber-300 bg-amber-50/40 hover:border-[#b8860b]' : 'border-slate-200 bg-white hover:border-amber-300'}`}>
                  <span className="text-[12px] font-extrabold text-slate-900">{Number(d.slice(8))}</span>
                  <span className={`absolute right-1.5 top-1.5 w-2 h-2 rounded-full ${sealed ? 'bg-emerald-500' : 'bg-amber-500'}`} title={sealed ? 'Registre scellé' : 'Registre non scellé'} />
                  <span className="hidden sm:block mt-1 text-[10px] font-semibold text-slate-600 font-mono leading-tight">{st.chantiers} ch. · {toFixedFr(st.metres, 1)} m</span>
                  <span className={`hidden sm:block mt-0.5 text-[9px] font-black uppercase ${r.status === 'valide' ? 'text-emerald-700' : 'text-slate-500'}`}>{r.status === 'valide' ? 'Validée' : 'Enregistrée'}</span>
                  <span className="sm:hidden block mt-1 text-[9px] font-bold text-slate-600 font-mono leading-tight">{toFixedFr(st.metres, 0)} m</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-emerald-500" />Registre du lendemain scellé</span>
            <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-amber-500" />Registre non scellé</span>
            <span>Une case = la fiche datée de ce jour (elle prépare le registre du lendemain).</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 lg:sticky lg:top-4">
          {!sel ? (
            <p className="text-[11px] font-semibold text-slate-500">Cliquez sur un jour pour voir son cahier.</p>
          ) : (
            <>
              <p className="text-[10px] font-black uppercase tracking-wider text-[#8C6A1F]">{longDate(sel.date)}</p>
              <p className="text-[11px] font-semibold text-slate-500">Prépare le registre du {frDate(selRegistre)}</p>
              <div className="mt-3 space-y-1.5 text-[11px]">
                <p className="flex justify-between gap-2"><span className="text-slate-500 font-semibold">Chantiers de tir</span><span className="font-extrabold text-slate-900">{selStats!.chantiers}</span></p>
                <p className="flex justify-between gap-2"><span className="text-slate-500 font-semibold">Avancement ciblé</span><span className="font-extrabold text-blue-700 font-mono">{toFixedFr(selStats!.metres, 1)} m</span></p>
                <p className="flex justify-between gap-2"><span className="text-slate-500 font-semibold">Enregistrée par</span><span className="font-bold text-slate-700">{String(sel.operator || '—').split('@')[0]}</span></p>
                <p className="flex justify-between gap-2"><span className="text-slate-500 font-semibold">État</span><span className={`font-black ${sel.status === 'valide' ? 'text-emerald-700' : 'text-slate-700'}`}>{sel.status === 'valide' ? 'Validée' : 'Enregistrée'}</span></p>
                <p className="flex justify-between gap-2"><span className="text-slate-500 font-semibold">Registre du {frDate(selRegistre)}</span><span className={`font-black ${selSealed ? 'text-emerald-700' : 'text-amber-700'}`}>{selSealed ? 'Scellé' : 'Non scellé'}</span></p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => onOpen(sel.date)}
                  className="bg-sky-50 hover:bg-sterile/20 text-sterile border border-sterile/30 px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold transition-all inline-flex items-center gap-1 cursor-pointer">
                  <Eye className="w-3.5 h-3.5" /> Ouvrir la grille
                </button>
                <button type="button" onClick={() => onOpenRegister(selRegistre)}
                  className="bg-white hover:bg-amber-50 text-slate-700 border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold transition-all inline-flex items-center gap-1 cursor-pointer">
                  <ClipboardList className="w-3.5 h-3.5" /> Ouvrir le registre
                </button>
              </div>
              {canDelete && (
                <div className="mt-4 pt-3 border-t border-slate-200">
                  <button type="button" onClick={() => onDelete(sel)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-red-600 cursor-pointer">
                    <Trash2 className="w-3 h-3" /> Supprimer ce cahier…
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
