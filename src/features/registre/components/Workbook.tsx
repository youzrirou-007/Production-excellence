import { AlertTriangle, Hammer, Tractor, ShieldCheck, Train, Wrench } from 'lucide-react';
import { SheetTabs, SHEET_ACCENTS } from '../../../components/SheetTabs';
import { renderMinageTab as renderMinageTabImpl } from '../sheets/MinageTab';
import { renderDeblayageTab as renderDeblayageTabImpl } from '../sheets/DeblayageTab';
import { renderBoulonnageTab as renderBoulonnageTabImpl } from '../sheets/BoulonnageTab';
import { renderExtractionTab as renderExtractionTabImpl } from '../sheets/ExtractionTab';
import { renderMaintenanceTab as renderMaintenanceTabImpl } from '../sheets/MaintenanceTab';

export interface RenderWorkbookDeps {
  activeSheetTab: any;
  addBoulonnageRow: any;
  addDeblayageRow: any;
  addMaintenanceRow: any;
  allProductionDocs: any;
  annexTypeList: any;
  chantiers: any;
  deleteBoulonnageRow: any;
  deleteMaintenanceRow: any;
  employees: any;
  forceFreeEntryApproved: any;
  formatFrenchDate: any;
  getEmployeeName: any;
  getPostState: any;
  handleKeyDown: any;
  isReadOnly: any;
  p1DeblayageRows: any;
  p1ExtractionRows: any;
  p1MinageRows: any;
  p2DeblayageRows: any;
  p2ExtractionRows: any;
  p2MinageRows: any;
  p3DeblayageRows: any;
  p3ExtractionRows: any;
  p3MinageRows: any;
  planGateActive: any;
  plannedDeblayageVolume: any;
  platformSettings: any;
  renderDeblayageSectorCards: any;
  renderMinageUnifiedTable: any;
  sectorOfRow: any;
  selectedDate: any;
  setActiveSheetTab: any;
  setForceFreeEntryApproved: any;
  setStructureEditMode: any;
  standardizeHours: any;
  structureEditMode: any;
  updateBoulonnageCell: any;
  updateExtractionCell: any;
  updateMaintenanceCell: any;
  wagonsTargetOfRegisterDay: any;
}

/** Bloc JSX déplacé tel quel depuis src/pages/Production.tsx (composant Production, ligne 1107 à l'extraction) : texte identique mot pour mot ; les variables lues sont passées dans `deps`, sous le même nom. */
export const renderWorkbook = (deps: RenderWorkbookDeps) => {
  const { activeSheetTab, addBoulonnageRow, addDeblayageRow, addMaintenanceRow, allProductionDocs, annexTypeList, chantiers, deleteBoulonnageRow, deleteMaintenanceRow, employees, forceFreeEntryApproved, formatFrenchDate, getEmployeeName, getPostState, handleKeyDown, isReadOnly, p1DeblayageRows, p1ExtractionRows, p1MinageRows, p2DeblayageRows, p2ExtractionRows, p2MinageRows, p3DeblayageRows, p3ExtractionRows, p3MinageRows, planGateActive, plannedDeblayageVolume, platformSettings, renderDeblayageSectorCards, renderMinageUnifiedTable, sectorOfRow, selectedDate, setActiveSheetTab, setForceFreeEntryApproved, setStructureEditMode, standardizeHours, structureEditMode, updateBoulonnageCell, updateExtractionCell, updateMaintenanceCell, wagonsTargetOfRegisterDay } = deps;
  return (
          <div className="relative">
            {planGateActive && !forceFreeEntryApproved && (
              <div className="absolute inset-x-0 top-0 bottom-0 bg-slate-900/30 backdrop-blur-xs rounded-2xl z-40 flex flex-col items-center justify-center p-4 text-center" id="free_entry_blocker_overlay" style={{ minHeight: '260px' }}>
                <div className="bg-white p-5 rounded-2xl shadow-xl max-w-sm w-full border border-slate-100 flex flex-col items-center">
                  <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center mb-3">
                    <AlertTriangle className="w-5 h-5 text-red-600" />
                  </div>
                  <h3 className="text-xs font-black text-slate-950 uppercase tracking-wider mb-1.5">Aucun plan de référence</h3>
                  <p className="text-[11px] text-slate-600 font-bold mb-4 leading-relaxed">
                    Saisie libre sans planification pour la journée du {formatFrenchDate(selectedDate)}.
                  </p>
                  <button
                    type="button"
                    onClick={() => setForceFreeEntryApproved(true)}
                    className="w-full bg-red-600 hover:bg-red-700 text-white font-extrabold uppercase text-[10px] tracking-wider py-2 px-4 rounded-xl transition-colors cursor-pointer shadow-md"
                    id="btn_confirm_free_entry_overlay"
                  >
                    Confirmer la saisie libre
                  </button>
                </div>
              </div>
            )}

            {/* SPREADSHEET TABS - Redesigned matching Planning.tsx rounded-2xl style */}
            <div className={`bg-white border border-slate-200 rounded-2xl p-5 md:p-6 shadow-sm space-y-5 transition-all duration-300 ${planGateActive && !forceFreeEntryApproved ? 'pointer-events-none select-none blur-[1px]' : ''}`}>
            {/* Les 5 onglets centrés ; l'interrupteur « Ajustements exceptionnels » (rarement utilisé) passe sur sa propre ligne, à droite */}
            <div className="flex flex-col justify-between border-b border-slate-100 pb-3 gap-4 md:items-center md:gap-3">
              <SheetTabs
                wrapOnMobile
                active={activeSheetTab}
                onChange={id => setActiveSheetTab(id as any)}
                items={[
                  { id: 'minage', label: '1 · Forage et minage', icon: Hammer, accent: SHEET_ACCENTS.minage },
                  { id: 'deblayage', label: '2 · Déblayage LHD', icon: Tractor, accent: SHEET_ACCENTS.deblayage },
                  { id: 'boulonnage', label: '3 · Travaux annexes', icon: ShieldCheck, accent: SHEET_ACCENTS.boulonnage },
                  { id: 'extraction', label: '4 · Extraction', icon: Train, accent: SHEET_ACCENTS.extraction },
                  { id: 'maintenance', label: '5 · Maintenance', icon: Wrench, accent: SHEET_ACCENTS.maintenance },
                ]}
              />

              {/* Mode d'Ajustement Structurel Optionnel */}
              <div className={`flex items-center gap-2 bg-slate-50 px-3.5 py-1.5 border border-slate-100 rounded-xl shadow-xs self-start md:self-end ${isReadOnly ? 'opacity-50' : ''}`}>
                <span className="text-[10px] font-black uppercase text-slate-600 tracking-wider">Ajustements exceptionnels :</span>
                <label className={`relative inline-flex items-center select-none ${isReadOnly ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
                  <input 
                    type="checkbox" 
                    checked={structureEditMode} 
                    disabled={isReadOnly}
                    onChange={e => setStructureEditMode(e.target.checked)}
                    className="sr-only peer" 
                  />
                  <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#00BFFF]"></div>
                  <span className="ml-2 text-[10px] font-black text-slate-700 uppercase tracking-wide">
                    {structureEditMode ? 'Actif' : 'Inactif'}
                  </span>
                </label>
              </div>
            </div>

            <fieldset disabled={isReadOnly} className="contents">

            {/* TAB CONTENT: MINAGE */}
            {activeSheetTab === 'minage' && (
              renderMinageTabImpl({ p1MinageRows, p2MinageRows, p3MinageRows, renderMinageUnifiedTable, standardizeHours })
            )}

            {/* TAB CONTENT: DEBLAYAGE */}
            {activeSheetTab === 'deblayage' && (
              renderDeblayageTabImpl({ addDeblayageRow, getPostState, p1DeblayageRows, p2DeblayageRows, p3DeblayageRows, plannedDeblayageVolume, renderDeblayageSectorCards, sectorOfRow, structureEditMode })
            )}

            {/* TAB CONTENT: BOULONNAGE */}
            {activeSheetTab === 'boulonnage' && (
              renderBoulonnageTabImpl({ addBoulonnageRow, allProductionDocs, annexTypeList, chantiers, deleteBoulonnageRow, employees, getPostState, handleKeyDown, selectedDate, structureEditMode, updateBoulonnageCell })
            )}

            {/* TAB CONTENT: EXTRACTION */}
            {activeSheetTab === 'extraction' && (
              renderExtractionTabImpl({ employees, getEmployeeName, getPostState, handleKeyDown, p1ExtractionRows, p2ExtractionRows, p3ExtractionRows, updateExtractionCell, wagonsTargetOfRegisterDay })
            )}

            {/* TAB CONTENT: MAINTENANCE */}
            {activeSheetTab === 'maintenance' && (
              renderMaintenanceTabImpl({ addMaintenanceRow, deleteMaintenanceRow, employees, getEmployeeName, getPostState, handleKeyDown, platformSettings, structureEditMode, updateMaintenanceCell })
            )}
            </fieldset>
          </div>
        </div>
  );
};
