import { Trash2, AlertCircle, Check, Copy, ClipboardList, CheckCircle, BarChart3, Wrench, Train, Save } from 'lucide-react';
import { frDate } from '../../shared/workbook/dates';
import { isVoleeRow } from '../lib/rows';
import { countedStoredMeterage } from '../../../lib/meterageGate';
import { toFixedFr, fmtKg, fmtTovexKg } from '../../../lib/formatNumber';

export interface RenderPreSaveModalDeps {
  confirmSave: any;
  preSaveReport: any;
  selectedDate: any;
  setIsPreSaveModalOpen: any;
  setPreSaveReport: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 3358 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderPreSaveModal = (deps: RenderPreSaveModalDeps) => {
  const { confirmSave, preSaveReport, selectedDate, setIsPreSaveModalOpen, setPreSaveReport } = deps;
  return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-amber-300 shadow-2xl max-w-2xl w-full overflow-hidden transform transition-all">
            {/* Elegant Amber/Gold Header for Validation */}
            <div className="bg-gradient-to-r from-amber-600 to-[#b8860b] p-6 text-white flex items-center gap-4">
              <div className="bg-white/20 p-3 rounded-2xl border border-white/25">
                <ClipboardList className="w-8 h-8 text-white" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Contrôle avant gravure</h3>
                <p className="text-[9px] text-amber-200 font-black uppercase tracking-widest">
                  Fiche du {frDate(selectedDate)} — validation des totaux et de la cohérence
                </p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5 overflow-y-auto max-h-[60vh]">
              {/* Warnings / Alerts Section */}
              {preSaveReport.warnings.length > 0 ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-amber-800 font-extrabold text-[11px] uppercase tracking-wider">
                    <span className="inline-flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> Avertissements de cohérence ({preSaveReport.warnings.length}) :</span>
                  </div>
                  <ul className="space-y-1 text-[10px] text-amber-900 font-semibold max-h-36 overflow-y-auto">
                    {preSaveReport.warnings.map((warn, i) => (
                      <li key={i} className="flex gap-2 items-start bg-amber-100/50 p-1.5 rounded border border-amber-200/50">
                        <span className="text-amber-600 select-none">•</span>
                        <p className="flex-1 leading-relaxed">{warn}</p>
                      </li>
                    ))}
                  </ul>
                  <p className="text-[9px] text-slate-500 font-bold uppercase tracking-wider pt-1">
                    Vous pouvez enregistrer malgré ces avertissements, mais vérifiez la cohérence de la fiche.
                  </p>
                </div>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex gap-3 text-emerald-950 items-center">
                  <CheckCircle className="w-6 h-6 shrink-0 text-emerald-600" />
                  <div>
                    <h4 className="font-extrabold text-[11px] uppercase tracking-wider text-emerald-800">Aucune anomalie détectée</h4>
                    <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">Tous les agents et chantiers sont cohérents sur l'ensemble des trois postes.</p>
                  </div>
                </div>
              )}

              {/* Aggregated Totals Grid */}
              <div className="space-y-3">
                <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-1.5"><BarChart3 className="w-3.5 h-3.5" /> Résumé des activités planifiées</h4>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Minage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.minage}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Chantier(s)</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Déblayage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.deblayage}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Engin(s) LHD</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Boulonnage</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.boulonnage || 0}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Chantier(s)</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Extraction</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.extraction}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Poste(s) avec équipe</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-center">
                    <p className="text-[8px] font-black uppercase text-slate-500 tracking-wider">Maintenance</p>
                    <p className="stat-num text-lg font-black text-slate-800 mt-1">{preSaveReport.summary.maintenance}</p>
                    <p className="text-[8px] font-bold text-slate-400 uppercase">Intervention(s)</p>
                  </div>
                </div>
              </div>

              {/* Quantified Resource Totals */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <h4 className="text-[10px] font-black uppercase text-slate-500 tracking-wider flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5" /> Estimation des explosifs et de l'avancement</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="border-r border-slate-300 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Métrage d'avancement</p>
                    <p className="stat-num text-md font-black text-slate-800 mt-1">+{toFixedFr(preSaveReport.summary.totalMeterageEstime, 1)} m</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Cumulé sur les tirs</p>
                  </div>
                  <div className="border-r border-slate-300 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Explosif ANFO</p>
                    <p className="stat-num text-md font-black text-amber-700 mt-1">{fmtKg(preSaveReport.summary.totalAnfo)} kg</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">ANFO estimé</p>
                  </div>
                  <div className="border-r border-slate-300 pr-2">
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Explosif Tovex</p>
                    <p className="stat-num text-md font-black text-indigo-700 mt-1">{fmtTovexKg(preSaveReport.summary.totalTovex)} kg</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Tovex estimé</p>
                  </div>
                  <div>
                    <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Amorces / Détonateurs</p>
                    <p className="stat-num text-md font-black text-sky-700 mt-1">{preSaveReport.summary.totalAmorces} u.</p>
                    <p className="text-[7.5px] text-slate-400 font-bold uppercase">Détonateurs estimés</p>
                  </div>
                </div>
              </div>

              {/* Wagons : prévus par une VRAIE équipe (treuilliste + au moins un équipier) vs cible cumulée des 3 postes */}
              {(
                <div className={`rounded-2xl p-4 border ${
                  preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-amber-50 border-amber-200'
                }`}>
                  <h4 className="text-[10px] font-black uppercase text-slate-500 tracking-wider mb-3 flex items-center gap-1.5"><Train className="w-3.5 h-3.5" /> Extraction — wagons des 3 postes</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Wagons planifiés</p>
                      <p className={`stat-num text-2xl font-black mt-1 ${
                        preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif ? 'text-emerald-700' : 'text-amber-700'
                      }`}>{preSaveReport.summary.wagonsPlanifies}</p>
                      <p className="text-[7.5px] text-slate-400 font-bold uppercase">Postes avec équipe complète</p>
                    </div>
                    <div>
                      <p className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Objectif wagons</p>
                      <p className="stat-num text-2xl font-black text-slate-800 mt-1">{preSaveReport.summary.wagonsObjectif}</p>
                      <p className="text-[7.5px] text-slate-400 font-bold uppercase">Cible cumulée des 3 postes</p>
                    </div>
                  </div>
                  <p className={`text-[9px] font-black uppercase tracking-wider mt-3 ${
                    preSaveReport.summary.wagonsPlanifies >= preSaveReport.summary.wagonsObjectif ? 'text-emerald-700' : 'text-amber-700'
                  }`}>
                    {(() => {
                      const { wagonsPlanifies: planned, wagonsObjectif: target, extraction: nbTreuillistes } = preSaveReport.summary;
                      const gap = Math.abs(planned - target);
                      const plural = gap > 1 ? 's' : '';
                      return (planned >= target
                        ? `Objectif couvert — écart de +${gap} wagon${plural}`
                        : `Sous l'objectif — il manque ${gap} wagon${plural}`)
                        + ` · ${nbTreuillistes} treuilliste${nbTreuillistes > 1 ? 's' : ''} affecté${nbTreuillistes > 1 ? 's' : ''}`;
                    })()}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Actions Footer */}
            <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setIsPreSaveModalOpen(false);
                  setPreSaveReport(null);
                }}
                className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
              >
                Retour à la grille
              </button>
              <button
                type="button"
                onClick={() => confirmSave(false)}
                className="px-5 py-2 bg-gradient-to-r from-amber-600 to-[#b8860b] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 hover:shadow-lg active:translate-y-px"
              >
                <Save className="w-3.5 h-3.5" /> Graver le planning
              </button>
            </div>
          </div>
        </div>
  );
};

export interface RenderModificationRequestModalDeps {
  requestReason: any;
  selectedDate: any;
  setIsRequestModalOpen: any;
  setRequestReason: any;
  submitModificationRequest: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 1692 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderModificationRequestModal = (deps: RenderModificationRequestModalDeps) => {
  const { requestReason, selectedDate, setIsRequestModalOpen, setRequestReason, submitModificationRequest } = deps;
  return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/75 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-red-200 shadow-2xl max-w-lg w-full overflow-hidden transform transition-all">
            {/* Header branding */}
            <div className="bg-gradient-to-r from-red-600 to-[#8B0000] p-6 text-white flex items-center gap-4">
              <div className="bg-white/20 p-3 rounded-2xl border border-white/25">
                <AlertCircle className="w-8 h-8 text-white animate-pulse" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Demande de déverrouillage exceptionnel</h3>
                <p className="text-[9px] text-red-200 font-bold uppercase tracking-widest">Planification {frDate(selectedDate)}</p>
              </div>
            </div>

            {/* Modal Body */}
            <form onSubmit={(e) => { e.preventDefault(); submitModificationRequest(); }}>
              <div className="p-6 space-y-4">
                <div className="bg-red-50/50 p-4 rounded-2xl border border-red-100 flex gap-3 text-[11px] text-red-950 font-semibold leading-relaxed">
                  <AlertCircle className="w-6 h-6 shrink-0 text-red-600" />
                  <p>
                    Cette planification a été verrouillée car <strong>plus de 24 heures</strong> se sont écoulées depuis sa validation officielle. Toute modification ultérieure doit faire l'objet d'un motif motivé et être approuvée par un administrateur.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[9.5px] font-black text-slate-400 uppercase tracking-wider">
                    Raison obligatoire de la modification <span className="text-red-600 font-extrabold">*</span>
                  </label>
                  <textarea
                    required
                    value={requestReason}
                    onChange={(e) => setRequestReason(e.target.value)}
                    placeholder="Ex: Rectification de l'affectation du boutefeu pour le Poste 2 suite à un congé de dernière minute..."
                    className="w-full text-[11px] p-3 border-2 border-slate-200 rounded-xl focus:border-verrou focus:ring-1 focus:ring-[#8B0000]/10 h-28 resize-none font-medium outline-none text-slate-800 placeholder-slate-400 bg-white"
                  />
                  <p className="text-[8.5px] text-slate-400 italic">
                    Une notification instantanée sera transmise à la Direction et au Superadmin. Une fois approuvée, une fenêtre d'édition libre de 24 heures vous sera accordée, avec l'heure exacte d'expiration.
                  </p>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsRequestModalOpen(false);
                    setRequestReason('');
                  }}
                  className="order-2 sm:order-1 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="order-1 sm:order-2 px-5 py-2 bg-gradient-to-r from-red-600 to-[#8B0000] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5 hover:shadow-lg active:translate-y-px"
                >
                  <Check className="w-3.5 h-3.5" /> Transmettre la Demande
                </button>
              </div>
            </form>
          </div>
        </div>
  );
};

export interface RenderDuplicationWarningModalDeps {
  confirmDuplicateYesterday: any;
  selectedDate: any;
  setIsDuplicationWarningModalOpen: any;
  yesterdayDateStr: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 1618 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderDuplicationWarningModal = (deps: RenderDuplicationWarningModalDeps) => {
  const { confirmDuplicateYesterday, selectedDate, setIsDuplicationWarningModalOpen, yesterdayDateStr } = deps;
  return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in font-sans">
          <div className="bg-white rounded-3xl border border-sky-300 shadow-2xl max-w-lg w-full overflow-hidden transform transition-all">
            {/* Elegant Sky Blue / Water Head */}
            <div className="bg-gradient-to-r from-sky-600 to-[#00BFFF] p-6 text-white flex items-center gap-4">
              <div className="bg-white/20 p-3 rounded-2xl border border-white/25">
                <Copy className="w-8 h-8 text-white" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Duplication de la veille (J-1)</h3>
                <p className="text-[9px] text-sterile font-black uppercase tracking-widest">Ajustements à faire sur le réel</p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              <div className="bg-sterile/5 p-4 rounded-2xl border border-sky-100 flex gap-3 text-[11px] text-sky-950 font-semibold leading-relaxed">
                <ClipboardList className="w-6 h-6 shrink-0 text-sky-700" />
                <p>
                  Vous copiez la planification complète du <strong className="text-sky-800 underline font-black">{frDate(yesterdayDateStr)}</strong> vers la fiche du <strong className="text-sterile font-black">{frDate(selectedDate)}</strong>. Le contenu actuellement affiché sera remplacé.
                </p>
              </div>

              <div className="space-y-2.5 text-[10px] text-slate-700 leading-relaxed font-medium">
                <p className="uppercase text-[9px] font-black tracking-wider text-slate-400">Règles SMI :</p>
                <div className="flex items-start gap-2">
                  <span className="text-sky-500 font-bold">1.</span>
                  <p>
                    Le secrétaire de permanence <strong>doit s'assurer</strong> que la planification d'aujourd'hui est réellement identique à celle d'hier.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-sky-500 font-bold">2.</span>
                  <p>
                    Si non, le secrétaire <strong>doit impérativement ajuster la planification</strong> en écrivant les affectations réelles sur la grille.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-sky-500 font-bold">3.</span>
                  <p>
                    Le panneau d'analyse en bas de page résumera <strong>tous les écarts</strong> par rapport à hier pour validation avant enregistrement.
                  </p>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl text-amber-900 text-[9.5px] font-bold flex gap-2.5 items-start animate-pulse">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed font-extrabold uppercase">
                  Après la duplication, ces écarts doivent être validés avant que l'enregistrement final ne soit autorisé.
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
              <button
                onClick={() => {
                  setIsDuplicationWarningModalOpen(false);
                }}
                className="order-2 sm:order-1 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={confirmDuplicateYesterday}
                className="order-1 sm:order-2 px-5 py-2 bg-gradient-to-r from-sky-600 to-[#00BFFF] text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" /> Oui, Je Valide & Duplique
              </button>
            </div>
          </div>
        </div>
  );
};

export interface RenderDeleteWarningModalDeps {
  confirmDeleteRecord: any;
  recordToDelete: any;
  setIsDeleteModalOpen: any;
  setRecordToDelete: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, ligne 1544 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderDeleteWarningModal = (deps: RenderDeleteWarningModalDeps) => {
  const { confirmDeleteRecord, recordToDelete, setIsDeleteModalOpen, setRecordToDelete } = deps;
  return (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl border border-red-200 shadow-2xl max-w-md w-full overflow-hidden transform transition-all">
            {/* Warning Header featuring Hydromines Accent */}
            <div className="bg-gradient-to-r from-red-600 to-[#00BFFF] p-5 text-white flex items-center gap-4">
              <div className="bg-white/20 p-2.5 rounded-xl border border-white/20">
                <Trash2 className="w-8 h-8 text-white animate-pulse" />
              </div>
              <div>
                <h3 className="font-extrabold uppercase tracking-wider text-[12px] text-white">Suppression d'une planification</h3>
                <p className="text-[9px] text-sterile font-black uppercase tracking-widest">SMI · HYDROMINES — Planification</p>
              </div>
            </div>

            {/* Modal Contents */}
            <div className="p-6 space-y-4">
              <p className="text-[11.5px] text-slate-700 leading-relaxed font-semibold">
                Voulez-vous vraiment supprimer définitivement la planification complète du <strong className="text-red-600 font-black underline">{frDate(recordToDelete.date)}</strong> ?
              </p>

              <div className="bg-slate-50 border border-slate-100 p-3.5 rounded-xl space-y-2 text-[10.5px]">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Chantiers de tir :</span>
                  <span className="text-slate-900 font-black">
                    {recordToDelete.minageRows ? recordToDelete.minageRows.filter((r: any) => !isVoleeRow(r)).length : 0}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Avancement prévu :</span>
                  <span className="text-sterile font-black">
                    {toFixedFr(recordToDelete.minageRows
                      ? recordToDelete.minageRows.filter((r: any) => !isVoleeRow(r)).reduce((acc: number, r: any) => acc + countedStoredMeterage(r), 0)
                      : 0, 1)} m
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 font-bold uppercase text-[9px]">Enregistrée par :</span>
                  <span className="text-slate-700 font-black uppercase text-[9px]">
                    {recordToDelete.operator ? recordToDelete.operator.split('@')[0] : 'SMI USER'}
                  </span>
                </div>
              </div>

              <div className="bg-red-50 border border-red-100 p-3.5 rounded-xl text-[10px] text-red-700 flex gap-2.5 items-start">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="font-extrabold uppercase tracking-wide leading-relaxed">
                  Cette action est définitive et supprimera tous les postes associés. Elle sera également consignée dans le journal de suppressions.
                </p>
              </div>
            </div>

            {/* Modal Controls */}
            <div className="bg-slate-50 border-t border-slate-100 px-6 py-4 flex flex-col sm:flex-row gap-2 justify-end">
              <button
                onClick={() => {
                  setIsDeleteModalOpen(false);
                  setRecordToDelete(null);
                }}
                className="order-2 sm:order-1 px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={confirmDeleteRecord}
                className="order-1 sm:order-2 px-5 py-2 bg-gradient-to-r from-red-600 to-red-500 hover:from-red-700 hover:to-red-600 text-white font-extrabold uppercase rounded-lg text-[9px] tracking-wider transition-all cursor-pointer shadow-md flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" /> Oui, Supprimer
              </button>
            </div>
          </div>
        </div>
  );
};
