import { X } from 'lucide-react';
import { getFreeWindowHours } from '../../../lib/operationalDelays';
import { formatDateTimeFr } from '../../../lib/approvals';
import { UNSEAL_REASON_MIN } from '../../../lib/registerSeal';

export interface RenderDialogsDeps {
  formatFrenchDate: any;
  isFieldRole: any;
  selectedDate: any;
  setUnsealDialog: any;
  submitUnsealDialog: any;
  unsealDialog: any;
  unsealWindowEnd: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 902 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderDialogs = (deps: RenderDialogsDeps) => {
  const { formatFrenchDate, isFieldRole, selectedDate, setUnsealDialog, submitUnsealDialog, unsealDialog, unsealWindowEnd } = deps;
  return (
      <>


        {unsealDialog && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50" id="unseal-dialog">
            <div className="bg-white border-t-4 border-amber-600 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
              <button
                type="button"
                disabled={unsealDialog.busy}
                onClick={() => setUnsealDialog(null)}
                className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
              <h3 className="text-sm font-black uppercase text-slate-900 tracking-wider mb-2">
                {unsealDialog.mode === 'direct'
                  ? `Desceller le registre du ${formatFrenchDate(selectedDate)}`
                  : `Demander le descellement du ${formatFrenchDate(selectedDate)}`}
              </h3>
              <p className="text-[11px] text-slate-700 font-bold leading-relaxed">
                {unsealDialog.mode === 'direct'
                  ? "Le registre redevient modifiable. Le motif et l'ancien état sont enregistrés dans le journal d'audit."
                  : unsealWindowEnd === null
                    ? "Ce registre a été scellé avant la règle du délai libre : la Direction doit approuver. Dès son approbation, le registre est descellé et vous pouvez le corriger. Le motif est transmis avec la demande."
                    : `Ce registre est scellé depuis plus de ${getFreeWindowHours()} h (délai libre réglé par l'administration) : la Direction doit approuver. Dès son approbation, le registre est descellé et vous pouvez le corriger. Le motif est transmis avec la demande.`}
              </p>
              {unsealDialog.mode === 'direct' && isFieldRole && unsealWindowEnd !== null && (
                <p className="text-[10px] text-amber-800 font-bold mt-2">
                  Descellement libre jusqu'au {formatDateTimeFr(unsealWindowEnd)}. Passé ce délai, il faudra l'accord de la Direction.
                </p>
              )}
              <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mt-4 mb-1" htmlFor="unseal-reason">
                Motif (obligatoire)
              </label>
              <textarea
                id="unseal-reason"
                value={unsealDialog.reason}
                onChange={(e) => setUnsealDialog({ ...unsealDialog, reason: e.target.value, error: '' })}
                rows={3}
                disabled={unsealDialog.busy}
                placeholder="Ex. : erreur de saisie sur le métrage du Poste 2"
                className="w-full text-[12px] font-semibold border border-slate-300 rounded-lg p-2 outline-none focus:border-amber-600 select-text"
              />
              {unsealDialog.error && (
                <p className="mt-2 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">{unsealDialog.error}</p>
              )}
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={unsealDialog.busy}
                  onClick={() => setUnsealDialog(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black uppercase text-[10px] tracking-wider rounded-lg transition-all cursor-pointer border border-slate-200 disabled:opacity-50"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={unsealDialog.busy || unsealDialog.reason.trim().length < UNSEAL_REASON_MIN}
                  onClick={submitUnsealDialog}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-black uppercase text-[10px] tracking-wider rounded-lg transition-all cursor-pointer shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {unsealDialog.busy ? 'En cours...' : unsealDialog.mode === 'direct' ? 'Desceller' : 'Envoyer la demande'}
                </button>
              </div>
            </div>
          </div>
        )}

      </>
  );
};
