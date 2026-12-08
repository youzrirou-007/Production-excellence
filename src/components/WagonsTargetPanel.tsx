import React, { useEffect, useMemo, useState } from 'react';
import { doc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { serverIso } from '../lib/serverClock';
import { Info, TrainFront } from 'lucide-react';
import {
  WagonsTargetEntry,
  WagonsTargetSettings,
  WAGONS_TARGET_ORIGIN_DATE,
  addDaysStr,
  buildHistoryWithChange,
  buildHistoryWithoutScheduled,
  formatDateFr,
  getWagonsTargetForDate,
  normalizeWagonsHistory,
  todayStr,
} from '../lib/wagonsTarget';
import { confirmDialog } from './ConfirmHost';
import { planAuditOp } from './AuditLogsDrawer';

interface WagonsTargetPanelProps {
  settings: WagonsTargetSettings;
  operator: string;
  operatorUid?: string;
}

/**
 * Objectif de wagons PAR POSTE d'extraction (quand le poste est planifié).
 * Un changement est toujours daté : il ne s'applique qu'aux plannings à partir de sa date d'application.
 * Les plannings, registres et statistiques antérieurs gardent leur objectif d'origine.
 */
export const WagonsTargetPanel: React.FC<WagonsTargetPanelProps> = ({ settings, operator, operatorUid }) => {
  const today = todayStr();
  const history = useMemo(() => normalizeWagonsHistory(settings.wagonsTargetHistory), [settings.wagonsTargetHistory]);
  const currentValue = getWagonsTargetForDate(settings, today);
  const scheduled = history.filter(e => e.from > today);

  const [newValue, setNewValue] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(addDaysStr(today, 1));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Le message de résultat disparaît tout seul (6 s pour un succès, 9 s pour une erreur).
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), message.type === 'ok' ? 6000 : 9000);
    return () => clearTimeout(t);
  }, [message]);

  const save = async (nextHistory: WagonsTargetEntry[], auditDetails: string, auditAction: string) => {
    const defaultNow = getWagonsTargetForDate({ defaultWagonsTarget: settings.defaultWagonsTarget, wagonsTargetHistory: nextHistory }, todayStr());
    // merge : on n'écrit que ces deux champs, jamais le reste du document de réglages
    // Réglage et trace : un seul lot (tout ou rien)
    const wagAudit = planAuditOp(operator, auditAction, 'Configuration', todayStr(), auditDetails);
    const wagBatch = writeBatch(db);
    wagBatch.set(doc(db, 'settings', 'platform'), { wagonsTargetHistory: nextHistory, defaultWagonsTarget: defaultNow }, { merge: true });
    wagBatch.set(wagAudit.ref, wagAudit.data);
    await wagBatch.commit();
  };

  const handleSchedule = async () => {
    setMessage(null);
    const value = Number(newValue);
    let nextHistory: WagonsTargetEntry[];
    try {
      nextHistory = buildHistoryWithChange(settings, value, effectiveDate, { setAt: serverIso(), setBy: operator });
    } catch (e: any) {
      setMessage({ type: 'error', text: e?.message || 'Changement refusé.' });
      return;
    }
    const ok = await confirmDialog({
      title: "Changer l'objectif wagons ?",
      confirmLabel: 'Confirmer le changement',
      message:
      `À partir du ${formatDateFr(effectiveDate)}, les NOUVEAUX plannings utiliseront ${value} wagons par poste (au lieu de ${getWagonsTargetForDate(settings, effectiveDate)}).\n\n` +
      `Les plannings, registres et statistiques antérieurs à cette date gardent leur objectif d'origine.`
    });
    if (!ok) return;
    setBusy(true);
    try {
      await save(nextHistory, `Objectif wagons par poste : ${getWagonsTargetForDate(settings, effectiveDate)} ➔ ${value} à partir du ${formatDateFr(effectiveDate)}`, 'OBJECTIF_WAGONS_MODIFIE');
      setNewValue('');
      setMessage({ type: 'ok', text: `Changement enregistré : ${value} wagons par poste à partir du ${formatDateFr(effectiveDate)}.` });
    } catch (e: any) {
      console.error(e);
      setMessage({ type: 'error', text: "Enregistrement impossible (droits insuffisants ou connexion). Rien n'a été modifié." });
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (from: string) => {
    setMessage(null);
    if (!(await confirmDialog({ title: 'Annuler le changement programmé ?', message: `Le changement d'objectif programmé au ${formatDateFr(from)} sera annulé.`, tone: 'danger', confirmLabel: 'Annuler le changement', cancelLabel: 'Garder' }))) return;
    setBusy(true);
    try {
      await save(buildHistoryWithoutScheduled(settings, from), `Annulation du changement d'objectif wagons programmé au ${formatDateFr(from)}`, 'OBJECTIF_WAGONS_ANNULE');
      setMessage({ type: 'ok', text: 'Changement programmé annulé.' });
    } catch (e: any) {
      console.error(e);
      setMessage({ type: 'error', text: "Annulation impossible. Rien n'a été modifié." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-slate-100 pt-6 mt-5 space-y-3">
      <div className="border-b-2 border-slate-900 pb-3">
      <div className="text-[9.5px] font-black uppercase tracking-[.22em] text-[#B8860B]">Administration · Paramètres</div>
      <h4 className="text-[21px] font-black tracking-[-.015em] text-slate-900 mt-1 flex items-center gap-2">
        <TrainFront className="w-5 h-5 text-slate-600" /> Objectif de wagons par poste d'extraction
      </h4>
      <p className="text-[11.5px] text-slate-500 mt-1">
        Objectif d'un poste d'extraction planifié (équipe d'extraction affectée dans le Planning). Le total d'une journée dépend du nombre de postes d'extraction planifiés : 1, 2 ou 3.
      </p>
      </div>

      <div className="rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-18px_rgba(15,23,42,.35)] p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <p className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Objectif en vigueur aujourd'hui</p>
            <p className="text-2xl font-black text-slate-900">{currentValue} <span className="text-xs font-bold text-slate-400">wagons / poste</span></p>
          </div>
          {scheduled.map(e => (
            <div key={e.from} className="bg-amber-50 border border-amber-200 rounded px-3 py-2">
              <p className="text-[9px] font-bold uppercase tracking-wider text-amber-700">Changement programmé</p>
              <p className="text-sm font-black text-amber-900">{e.value} wagons / poste dès le {formatDateFr(e.from)}</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCancel(e.from)}
                className="mt-1 text-[10px] font-black uppercase text-rose-700 hover:underline cursor-pointer disabled:opacity-50"
              >
                Annuler ce changement
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-3">
          <div className="flex flex-col gap-1">
            <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">Nouvel objectif (wagons / poste)</label>
            <input
              type="number"
              min="1"
              step="1"
              value={newValue}
              onChange={e => setNewValue(e.target.value)}
              placeholder={String(currentValue)}
              className="w-40 text-xs border border-slate-300 p-2 font-black outline-none focus:border-[#8B0000] bg-white text-center rounded"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[9.5px] font-black uppercase tracking-[.1em] text-slate-400">À partir du (planning)</label>
            <input
              type="date"
              min={today}
              value={effectiveDate}
              onChange={e => setEffectiveDate(e.target.value)}
              className="w-44 text-xs border border-slate-300 p-2 font-black outline-none focus:border-[#8B0000] bg-white rounded"
            />
          </div>
          <button
            type="button"
            disabled={busy || !newValue}
            onClick={handleSchedule}
            className="bg-[#8B0000] hover:bg-[#6d0000] text-white text-[10px] font-black uppercase tracking-wider px-4 py-2.5 rounded disabled:opacity-40 cursor-pointer"
          >
            Appliquer à partir de cette date
          </button>
        </div>

        {message && (
          <p className={`text-[11px] font-bold ${message.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'}`}>{message.text}</p>
        )}

        <div className="text-[9.5px] text-slate-500 font-medium leading-relaxed">
          <Info className="w-3 h-3 inline-block align-[-2px] mr-1 text-slate-400" />Un changement ne modifie jamais le passé : les plannings, registres et statistiques antérieurs gardent leur objectif d'origine.
          Le registre journalier d'un jour reprend le planning de la veille.
        </div>

        {history.length > 0 && (
          <div className="border-t border-slate-200 pt-3">
            <p className="text-[9px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Historique des objectifs</p>
            <div className="space-y-1">
              {[...history].reverse().map(e => (
                <div key={e.from} className="flex items-center justify-between gap-3 bg-white border border-slate-200 rounded px-2.5 py-1.5 text-[10.5px]">
                  <span className="font-bold text-slate-700">
                    {e.from === WAGONS_TARGET_ORIGIN_DATE ? "Depuis l'origine" : `Dès le ${formatDateFr(e.from)}`}
                  </span>
                  <span className="font-mono font-black text-slate-900">{e.value} wagons / poste</span>
                  <span className={`text-[9px] font-black uppercase ${e.from > today ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {e.from > today ? 'Programmé' : 'Appliqué'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
