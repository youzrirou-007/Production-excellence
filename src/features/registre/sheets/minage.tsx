import { AlertTriangle, Plus, Trash2, Lock, Pencil } from 'lucide-react';
import { notify } from '../../../components/ToastHost';
import React from 'react';
import { EmployeeCell } from '../components/EmployeeCell';
import type { ExcelMinage } from '../types';
import { parseBar, parseSection, sectionChoices, NO_SECTION, sectionLabel, chantierAdvanceTypes, allowedBars, ALL_BARS, type AdvanceType, type BarType } from '../../../lib/operationTypes';
import { classifyYieldOrNull, barLabelOf } from '../../../lib/yieldClassification';
import { toFixedFr, fmtKg, fmtTovexKg } from '../../../lib/formatNumber';
import { isCreusementDivers } from '../../../lib/meterageGate';
import { plannedMetersOfRegisterRow, plannedRoundsOfRegisterRow } from '../../../lib/plannedReassignment';

export interface RenderMinageUnifiedTableDeps {
  addMinageRowForSector: any;
  chantierRealMeterageMap: any;
  chantiers: any;
  deleteMinageRow: any;
  employees: any;
  getPostState: any;
  handleKeyDown: any;
  handleToggleVoleeRatee: any;
  isReadOnly: any;
  nameOfMatricule: any;
  planEncadrementByPost: any;
  sectorBoutefeusByPost: any;
  sectorOfRow: any;
  setSectorBoutefeu: any;
  structureEditMode: any;
  updateMinageCell: any;
  updateSectorChief: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const renderMinageUnifiedTable = (deps: RenderMinageUnifiedTableDeps, postName: string) => {
  const { addMinageRowForSector, chantierRealMeterageMap, chantiers, deleteMinageRow, employees, getPostState, handleKeyDown, handleToggleVoleeRatee, isReadOnly, nameOfMatricule, planEncadrementByPost, sectorBoutefeusByPost, sectorOfRow, setSectorBoutefeu, structureEditMode, updateMinageCell, updateSectorChief } = deps;
  
    const { minageRows, sectorChefs } = getPostState(postName);
    const SECTORS = ['Imiter 2', 'Imiter 1', 'Imiter Est', 'Autres / Non Classés'];

    // Verify if there are any rows at all
    if (minageRows.length === 0) {
      return (
        <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-6 text-center max-w-xl mx-auto my-4 shadow-xs" id={`empty_minage_plan_${postName.replace(/\s+/g, '_')}`}>
          <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle className="w-6 h-6 text-amber-600" />
          </div>
          <h4 className="text-xs font-black uppercase text-amber-900 tracking-wider mb-2">
            Planification Non Saisie — {postName}
          </h4>
          <p className="text-[11px] text-amber-800 font-bold leading-relaxed">
            Aucune planification de forage ou de minage s'y rapportant n'a été enregistrée pour le <span className="underline">{postName}</span> à cette date.
            Veuillez d'abord saisir le chantier et l'équipe dans la <span className="underline">Planification</span> pour pouvoir ajouter le réalisé.
          </p>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-900 text-white select-none text-[9.5px] font-black tracking-wider uppercase sticky top-0 z-10">
              <th className="p-2 border-r border-slate-700/50 text-center w-8 sticky top-0 left-0 z-30 bg-slate-900">#</th>
              <th className="p-2 border-r border-slate-700/50 text-center w-10 sticky top-0 left-8 z-30 bg-slate-900">Act.</th>
              <th className="p-2 border-r border-[#ffd700]/30 min-w-[130px] bg-slate-800 text-sky-200 sticky top-0 left-[72px] z-30 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none">Chantier</th>
              <th className="p-2 border-r border-slate-700/50 w-14 text-center">Type</th>
              <th className="p-2 border-r border-slate-700/50 min-w-[155px] text-[#ffd700]">Mineur (nom / matricule)</th>
              <th className="p-2 border-r border-slate-700/50 min-w-[155px] text-sky-200">Aide-mineur</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center text-rose-200">Section</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">Trous (u)</th>
              <th className="p-2 border-r border-slate-700/50 w-20 text-center text-[#ffd700]">Trous chargés</th>
              <th className="p-2 border-r border-slate-700/50 w-24 text-center">Trous vides</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">Volées (u)</th>
              <th className="p-2 border-r border-slate-700/50 w-20 text-center text-amber-200">Métrage (m)</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">ANFO (kg)</th>
              <th className="p-2 border-r border-slate-700/50 w-16 text-center">Tovex (kg)</th>
              <th className="p-2 w-16 text-center text-rose-200">Amorces</th>
            </tr>
          </thead>
          <tbody>
            {SECTORS.map(secName => {
              const rows = minageRows
                .map((row, idx) => ({ row, idx }))
                .filter(item => {
                  const rowSec = sectorOfRow(item.row).toLowerCase();
                  const targetSec = secName.trim().toLowerCase();
                  if (targetSec === 'autres / non classés') {
                    return !['imiter 2', 'imiter 1', 'imiter est'].includes(rowSec);
                  }
                  return rowSec === targetSec;
                });

              if (rows.length === 0) return null;

              // Color styles for beautiful sector group header
              let headerStyle = {
                bg: 'bg-neutral-100 border-l-4 border-neutral-400',
                text: 'text-neutral-900',
                bullet: 'bg-neutral-500'
              };
              if (secName.toLowerCase() === 'imiter 2') {
                headerStyle = {
                  bg: 'bg-red-50/70 border-l-4 border-[#8B0000]',
                  text: 'text-[#8B0000]',
                  bullet: 'bg-[#8B0000]'
                };
              } else if (secName.toLowerCase() === 'imiter 1') {
                headerStyle = {
                  bg: 'bg-sky-50/70 border-l-4 border-[#00BFFF]',
                  text: 'text-sky-950',
                  bullet: 'bg-[#00BFFF]'
                };
              } else if (secName.toLowerCase() === 'imiter est') {
                headerStyle = {
                  bg: 'bg-teal-50/70 border-l-4 border-teal-600',
                  text: 'text-teal-950',
                  bullet: 'bg-teal-600'
                };
              }

              return (
                <React.Fragment key={secName}>
                  {/* Sector Header Row spanning all 15 columns */}
                  <tr className="bg-slate-100/90 border-y border-slate-200 select-none font-bold">
                    <td colSpan={15} className="py-2.5 px-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className={`w-3 h-3 ${headerStyle.bullet} rounded-sm shrink-0`}></span>
                          <span className={`${headerStyle.text} text-xs font-black uppercase tracking-wider`}>
                            Secteur : <strong>{secName}</strong>
                          </span>
                          {structureEditMode && (
                            <button
                              type="button"
                              onClick={() => addMinageRowForSector(postName, secName === 'Autres / Non Classés' ? '' : secName)}
                              className="bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-[9px] uppercase px-2.5 py-1.5 flex items-center gap-1 transition-all rounded shadow-sm cursor-pointer shrink-0"
                            >
                              <Plus className="w-3 h-3 text-[#00BFFF]" /> Ajouter une ligne
                            </button>
                          )}
                        </div>

                        {/* Supervisor / Assistant inputs inline */}
                        {secName !== 'Autres / Non Classés' && (
                          <div className="flex flex-wrap items-center gap-3 bg-white/95 p-1 rounded border border-slate-200">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-slate-800 font-extrabold uppercase shrink-0">{postName === 'Poste 1' ? 'Responsable de secteur' : 'Chef de poste'} :</span>
                              <div className="w-40 shrink-0">
                                <EmployeeCell
                                  disabled={isReadOnly}
                                  matricule={(sectorChefs || {})[secName]?.chiefMatricule || ''}
                                  name={(sectorChefs || {})[secName]?.chiefName || ''}
                                  onKeyDown={handleKeyDown}
                                  onChange={(mat, resName) => updateSectorChief(postName, secName, 'chief', mat, resName)}
                                  employees={employees}
                                  placeholder="Chef..."
                                  plannedMatricule={planEncadrementByPost[postName]?.sectorChiefs?.[secName] || ''}
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-amber-800 font-extrabold uppercase shrink-0">Boutefeu :</span>
                              <div className="w-40 shrink-0">
                                <EmployeeCell
                                  matricule={sectorBoutefeusByPost[postName]?.[secName]?.matricule || ''}
                                  name={sectorBoutefeusByPost[postName]?.[secName]?.name || ''}
                                  onKeyDown={handleKeyDown}
                                  onChange={(mat, resName) => setSectorBoutefeu(postName, secName, mat, resName)}
                                  employees={employees}
                                  placeholder="Boutefeu..."
                                  disabled={isReadOnly}
                                  plannedMatricule={planEncadrementByPost[postName]?.sectorBoutefeus?.[secName] || ''}
                                />
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-slate-500 font-bold uppercase shrink-0">Adjoint :</span>
                              <div className="w-40 shrink-0">
                                <EmployeeCell
                                  disabled={isReadOnly}
                                  matricule={(sectorChefs || {})[secName]?.secondChiefMatricule || ''}
                                  name={(sectorChefs || {})[secName]?.secondChiefName || ''}
                                  onKeyDown={handleKeyDown}
                                  onChange={(mat, resName) => updateSectorChief(postName, secName, 'second', mat, resName)}
                                  employees={employees}
                                  placeholder="Adjoint..."
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* Sector Rows */}
                  {rows.map(({ row: rowWrapper, idx }) => {
                    const row = rowWrapper.reel;
                    const plan = rowWrapper.plan || {} as ExcelMinage;


                    const realMeterageVal = (row.realMeterage === undefined || row.realMeterage === null) ? row.meterage : row.realMeterage;

                    const chantierObj = chantiers.find(c => c.id === row.chantierId);
                    const plannedTotalMeterage = Number(chantierObj?.plannedTotalMeterage) || 0;   // pas d'objectif inventé (avant : 100 m par défaut)
                    const currentMeterage = (chantierObj ? chantierRealMeterageMap[chantierObj.id] : 0) || 0;
                    const progressPct = plannedTotalMeterage > 0 ? Math.min(100, (currentMeterage / plannedTotalMeterage) * 100) : 0;

                    const isVoleeRatee = row.volee_ratee === true;
                    // Porte du métrage : un creusement divers est payé au devis (ni mètres ni rendement)
                    const isDF = isCreusementDivers(rowWrapper);

                    // Compute Performance Color based directly on the cell's real meterage
                    // rendement PAR VOLÉE (comme les explications de non-réalisation) : 2 volées de 1,2 m restent « faible »
                    const colorMeterage = (Number(realMeterageVal) || 0) / Math.max(1, Number(row.realRounds) || 1);

                    let valBg = "bg-teal-50/20";
                    let valText = "text-teal-950";
                    if (!isDF && colorMeterage !== undefined && colorMeterage !== null && colorMeterage !== 0) {
                      const rowBar = parseBar(row.barType);
                      // Barre sans seuil (cheminée sans seuil réglé) ou inconnue : couleur neutre, jamais rouge
                      const yieldLevel = rowBar ? classifyYieldOrNull(colorMeterage, rowBar) : null;
                      if (yieldLevel === null) {
                        valBg = "bg-slate-50";
                        valText = "text-slate-800";
                      } else if (yieldLevel === 'performant') {
                        valBg = "bg-emerald-100/50";
                        valText = "text-emerald-900";
                      } else if (yieldLevel === 'acceptable') {
                        valBg = "bg-amber-100/50";
                        valText = "text-amber-900";
                      } else {
                        valBg = "bg-rose-100/50";
                        valText = "text-rose-900";
                      }
                    }

                    const dataFadeClass = isVoleeRatee ? 'opacity-40 transition-opacity duration-300 select-none pointer-events-none' : '';

                    return (
                      <React.Fragment key={rowWrapper.rowId || idx}>
                        {/* FIRST ROW: Plan Values + spanned columns */}
                        <tr className={`border-t border-slate-200 transition-colors duration-200 ${isVoleeRatee ? 'bg-rose-50 border-l-4 border-l-rose-500 font-bold' : 'bg-slate-50/55 text-slate-600 font-bold'}`}>
                          {/* # (Spanned over 2 rows: Plan + Real) */}
                          <td rowSpan={2} className={`p-1 border-r border-slate-200 text-center font-black uppercase select-none align-middle w-8 sticky left-0 z-20 ${isVoleeRatee ? 'bg-rose-50 text-rose-700' : 'bg-slate-50 text-slate-700'}`}>
                            #{idx + 1}
                          </td>

                          {/* Actions (Spanned over 2 rows: Plan + Real) */}
                          <td rowSpan={2} className={`p-1 border-r border-slate-200 text-center align-middle w-10 sticky left-8 z-20 ${isVoleeRatee ? 'bg-rose-50' : 'bg-slate-50'}`}>
                            <div className="flex flex-col gap-1 items-center justify-center">
                              {row.chantierId && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleVoleeRatee(postName, idx)}
                                  className={`min-w-[38px] h-8 px-1.5 text-[11px] font-black uppercase rounded-md flex items-center justify-center cursor-pointer transition-all shadow-xs select-none ${
                                    isVoleeRatee
                                      ? 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 ring-2 ring-rose-300'
                                      : 'bg-white hover:bg-rose-50 text-rose-700 border-2 border-rose-300 hover:border-rose-500'
                                  }`}
                                  title={isVoleeRatee ? "Volée ratée : cliquer pour annuler (les valeurs saisies reviennent)" : "Déclarer une volée ratée (métrage, volées, trous chargés et explosifs à 0 ; les trous forés restent)"}
                                  aria-label="Volée Ratée"
                                >
                                  V.R
                                </button>
                              )}
                              {structureEditMode && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteMinageRow(postName, idx);
                                    // Règle n°17 (Yahya) : une ligne PRÉVUE n'est pas supprimée, elle est vidée (« Prévu non réalisé »)
                                    if (String(plan.chantierId || '').trim()) notify({
                                      type: 'info', title: 'Ligne prévue vidée',
                                      message: 'Une ligne prévue ne se supprime pas : elle reste affichée comme « prévue, non réalisée ». Son prévu ne compte pas, et une explication « Prévu non réalisé » sera demandée après le scellement.',
                                    });
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer select-none"
                                  title={String(plan.chantierId || '').trim() ? 'Vider cette ligne prévue (elle restera « prévue, non réalisée »)' : 'Supprimer ce chantier'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Chantier (Spanned over 2 rows: Plan + Real) */}
                          <td rowSpan={2} className={`p-2 border-r border-slate-300 min-w-[130px] align-middle font-bold sticky left-[72px] z-20 shadow-[4px_0_6px_-2px_rgba(0,0,0,0.15)] lg:shadow-none ${isVoleeRatee ? 'bg-rose-50' : 'bg-white'}`}>
                            <div className="space-y-1.5">
                              <select
                                value={row.chantierId}
                                disabled={isVoleeRatee}
                                onChange={e => updateMinageCell(postName, idx, 'chantierId', e.target.value)}
                                className="w-full text-xs font-black uppercase text-slate-800 border border-slate-200 rounded p-1 bg-transparent cursor-pointer focus:border-[#8B0000] focus:ring-0 outline-none disabled:cursor-not-allowed"
                              >
                                <option value="">(Choisir le chantier)</option>
                                {(() => {
                                  const rowSec = (row.sector || 'Imiter 1').trim().toLowerCase();
                                  const filteredChan = chantiers.filter(c => {
                                    const cSec = (c.sector || '').trim().toLowerCase();
                                    return cSec === rowSec || cSec.includes(rowSec) || rowSec.includes(cSec);
                                  });
                                  const displayedList = filteredChan.length > 0 ? filteredChan : chantiers;
                                  const missing = row.chantierId && !displayedList.some(c => c.id === row.chantierId)
                                    ? chantiers.find(c => c.id === row.chantierId) : null;
                                  return (<>
                                    {displayedList.map(c => (
                                      <option key={c.id} value={c.id}>{c.name || c.id}</option>
                                    ))}
                                    {/* chantier enregistré mais hors liste (autre secteur / archivé) : on le montre au lieu de « Choisir » */}
                                    {row.chantierId && !displayedList.some(c => c.id === row.chantierId) && (
                                      <option value={row.chantierId}>{missing?.name || row.chantierId}</option>
                                    )}
                                  </>);
                                })()}
                              </select>
                              
                              {/* Inline mini progress bar */}
                              {row.chantierId && (
                                <div className="space-y-0.5 select-none">
                                  <div className="flex justify-between text-[7px] font-black uppercase text-slate-500">
                                    <span>Progression</span>
                                    <span className="font-mono">{plannedTotalMeterage > 0 ? `${toFixedFr(currentMeterage, 1)}/${toFixedFr(plannedTotalMeterage, 1)}m` : `${toFixedFr(currentMeterage, 1)} m`}</span>
                                  </div>
                                  <div className="w-full bg-slate-100 h-1 rounded-full overflow-hidden">
                                    <div className="bg-[#00BFFF] h-full transition-all duration-300" style={{ width: `${progressPct}%` }}></div>
                                  </div>
                                </div>
                              )}

                              {isVoleeRatee && (
                                <div className="mt-1 flex items-center gap-1.5 px-2 py-0.5 bg-rose-100 border border-rose-300 rounded text-rose-800 select-none">
                                  <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
                                  <span className="text-[10px] font-black">Volée ratée</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Type (Plan) */}
                          <td className={`p-1 px-1.5 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-100 select-none border-b border-slate-100 ${dataFadeClass}`}>
                            <div className="flex items-center justify-center min-h-[28px]">
                              <Lock className="w-2.5 h-2.5 text-slate-400" /> Plan
                            </div>
                          </td>

                          {/* Plan Mineur */}
                          <td className={`p-1 px-2 border-r border-slate-200 font-mono text-[9.5px] text-slate-500 italic ${dataFadeClass}`}>
                            {plan.minerMatricule ? `${plan.minerName || nameOfMatricule(plan.minerMatricule) || '—'} (${plan.minerMatricule})` : '(Aucun)'}
                          </td>

                          {/* Plan Assistant */}
                          <td className={`p-1 px-2 border-r border-slate-200 font-mono text-[9.5px] text-slate-600 italic ${dataFadeClass}`}>
                            {plan.assistantMatricule ? `${plan.assistantName || nameOfMatricule(plan.assistantMatricule) || '—'} (${plan.assistantMatricule})` : '(Aucun)'}
                          </td>

                          {/* Plan : type d'avancement, section, barre */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 select-none ${dataFadeClass}`}>
                            <div className="text-[8.5px] font-sans font-black leading-tight">{plan.advanceType || '—'}</div>
                            <div>{sectionLabel(parseSection(plan.gallerySize)) === 'NS (sans section)' ? 'NS' : sectionLabel(parseSection(plan.gallerySize))}</div>
                            <div className="text-[9px]">{parseBar(plan.barType) ? barLabelOf(parseBar(plan.barType)!) : '—'}</div>
                          </td>

                          {/* Plan Trous */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 select-none ${dataFadeClass}`}>
                            {plan.plannedHoles || '—'}
                          </td>

                          {/* Plan Trous chargés */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 select-none bg-slate-100/30 ${dataFadeClass}`}>
                            -
                          </td>

                          {/* Plan Trous vides */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 select-none bg-slate-100/30 ${dataFadeClass}`}>
                            -
                          </td>

                          {/* Plan Volées */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 select-none ${dataFadeClass}`}>
                            {plannedRoundsOfRegisterRow(rowWrapper, Number(plan.plannedRounds) || 1)}
                          </td>

                          {/* Plan Métrage */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 font-bold select-none text-[10px] ${dataFadeClass}`}>
                            {isDF ? 'Au devis' : `${toFixedFr(plannedMetersOfRegisterRow(rowWrapper), 1)} m`}
                          </td>

                          {/* Plan ANFO */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 select-none bg-slate-50/30 ${dataFadeClass}`}>
                            {fmtKg(plan.anfo || 0)}
                          </td>

                          {/* Plan Tovex */}
                          <td className={`p-1 text-center border-r border-slate-200 font-mono text-slate-600 select-none bg-slate-50/30 ${dataFadeClass}`}>
                            {fmtTovexKg(plan.tovex || 0)}
                          </td>

                          {/* Plan Amorces */}
                          <td className={`p-1 text-center border-r border-slate-300 font-mono text-slate-600 select-none bg-slate-50/30 ${dataFadeClass}`}>
                            {plan.amorces || 0}
                          </td>

                                                  </tr>

                        {/* SECOND ROW: Editable Real Values */}
                        <tr className={`border-b border-slate-200 transition-colors duration-200 ${isVoleeRatee ? 'bg-rose-50 border-l-4 border-l-rose-500 font-bold' : 'bg-white'}`}>
                          {/* Type (Réel) */}
                          <td className={`p-1 px-1.5 border-r border-slate-200 text-[8px] font-black uppercase text-center bg-slate-50 select-none ${dataFadeClass}`}>
                            <div className="flex items-center justify-center min-h-[28px]">
                              <Pencil className="w-2.5 h-2.5 text-red-700" /> Réel
                            </div>
                          </td>

                          {/* Real Mineur EmployeeCell */}
                          <td className={`p-1 border-r border-slate-200 ${dataFadeClass}`}>
                            <EmployeeCell disabled={isVoleeRatee}
                              matricule={row.minerMatricule}
                              name={row.minerName}
                              onChange={(mat) => updateMinageCell(postName, idx, 'minerMatricule', mat)}
                              employees={employees}
                              placeholder="Mineur..."
                              plannedMatricule={plan.minerMatricule}
                              onKeyDown={handleKeyDown}
                            />
                          </td>

                          {/* Real Assistant EmployeeCell */}
                          <td className={`p-1 border-r border-slate-200 ${dataFadeClass}`}>
                            <EmployeeCell disabled={isVoleeRatee}
                              matricule={row.assistantMatricule}
                              name={row.assistantName}
                              onChange={(mat) => updateMinageCell(postName, idx, 'assistantMatricule', mat)}
                              employees={employees}
                              placeholder="Aide-mineur..."
                              plannedMatricule={plan.assistantMatricule}
                              onKeyDown={handleKeyDown}
                            />
                          </td>

                          {/* Réel : type d'avancement, section, barre réellement utilisés */}
                          <td className={`p-1 border-r border-slate-200 text-center ${dataFadeClass}`}>
                            {(() => {
                              const ch = chantiers.find(c => c.id === row.chantierId);
                              const types = ch ? chantierAdvanceTypes(ch) : [];
                              const typeList = row.advanceType && !types.includes(row.advanceType as AdvanceType) ? [row.advanceType as AdvanceType, ...types] : types;
                              const cur = parseBar(row.barType);
                              const bars: BarType[] = row.advanceType ? [...allowedBars(row.advanceType as AdvanceType)] : [...ALL_BARS];
                              if (cur && !bars.includes(cur)) bars.push(cur);
                              const sec = parseSection(row.gallerySize);
                              return (<>
                                <select disabled={isVoleeRatee}
                                  value={row.advanceType || ''}
                                  onChange={e => updateMinageCell(postName, idx, 'advanceType', e.target.value)}
                                  onKeyDown={handleKeyDown}
                                  title="Type d'avancement"
                                  className={`block mx-auto max-w-[92px] border p-0.5 text-center font-black bg-transparent rounded focus:ring-1 focus:ring-[#8B0000] text-[8.5px] ${row.chantierId && !row.advanceType ? 'border-red-400 text-red-700 bg-red-50' : 'border-slate-200'}`}
                                >
                                  <option value="">{row.chantierId ? 'Type ?' : '—'}</option>
                                  {typeList.map(t => <option key={t} value={t}>{t}</option>)}
                                </select>
                                <select disabled={isVoleeRatee}
                                  value={sec === null ? '' : String(sec)}
                                  onChange={e => updateMinageCell(postName, idx, 'gallerySize', e.target.value === '' ? null : Number(e.target.value))}
                                  onKeyDown={handleKeyDown}
                                  title="Section (m²)"
                                  className="mt-0.5 border border-slate-200 p-1 text-center font-bold font-mono bg-transparent rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000] text-[10px]"
                                >
                                  <option value="">—</option>
                                  {sectionChoices(row.advanceType, sec).map(s => <option key={s} value={String(s)}>{s === NO_SECTION ? 'NS' : String(s).replace('.', ',')}</option>)}
                                </select>
                                {/* barre réellement utilisée (le planning peut dire 1,8 m et le poste forer en 2,4 m) */}
                                <select disabled={isVoleeRatee}
                                  value={cur || ''}
                                  onChange={e => updateMinageCell(postName, idx, 'barType', e.target.value)}
                                  onKeyDown={handleKeyDown}
                                  title="Barre utilisée"
                                  className="mt-0.5 block mx-auto border border-slate-200 p-0.5 text-center font-bold font-mono bg-transparent rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000] text-[9px]"
                                >
                                  {!cur && <option value="">—</option>}
                                  {bars.map(b => <option key={b} value={b}>{barLabelOf(b)}</option>)}
                                </select>
                              </>);
                            })()}
                          </td>

                          {/* Real Trous input — reste saisissable sur une volée ratée : trous forés avant le raté (décision de Yahya) */}
                          <td className="p-1 border-r border-slate-200 text-center w-14" title={isVoleeRatee ? 'Volée ratée : nombre de trous forés avant le raté' : undefined}>
                            <input
                              type="number"
                              min={0}
                              value={row.realHoles}
                              onChange={e => updateMinageCell(postName, idx, 'realHoles', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full font-mono text-center border border-slate-200 p-1 text-[10px] rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000]"
                            />
                          </td>

                          {/* Real Trous chargés input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-20 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.chargedHoles === undefined ? '' : row.chargedHoles}
                              onChange={e => updateMinageCell(postName, idx, 'chargedHoles', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              placeholder="0"
                              className="w-full font-mono text-center border border-slate-200 p-1 text-[10px] rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000] font-bold"
                            />
                          </td>

                          {/* Real Trous vides display */}
                          <td className={`p-1 border-r border-slate-200 text-center w-24 bg-slate-50/10 text-[10px] font-bold ${dataFadeClass}`}>
                            {(() => {
                              const realH = Number(row.realHoles) || 0;
                              const chargedH = Number(row.chargedHoles) || 0;
                              const emptyH = Math.max(0, realH - chargedH);
                              if (realH === 0) {
                                return <span className="text-slate-500 font-medium">-</span>;
                              }
                              if (emptyH > 0) {
                                return (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-50 text-amber-800 border border-amber-200">
                                    <AlertTriangle className="w-3 h-3 inline-block mr-0.5 align-[-2px]" /> {emptyH} vides
                                  </span>
                                );
                              }
                              return (
                                <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  Tous chargés
                                </span>
                              );
                            })()}
                          </td>

                          {/* Real Volées input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-14 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              max={1}
                              title="Une seule volée par galerie et par poste"
                              value={row.realRounds}
                              onChange={e => updateMinageCell(postName, idx, 'realRounds', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full font-mono text-center border border-slate-200 p-1 font-bold text-[10px] rounded focus:ring-1 focus:ring-[#8B0000] focus:border-[#8B0000]"
                            />
                          </td>

                          {/* Real Meterage input with color based on performance */}
                          <td className={`p-1 border-r border-slate-200 text-center w-18 transition-colors duration-200 ${valBg} ${dataFadeClass}`}>
                            {isDF ? (
                              <span className="inline-block w-full text-center text-[9px] font-black uppercase text-slate-500" title="Creusement divers : payé au devis, jamais de mètres">Au devis</span>
                            ) : (
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              step="0.1"
                              value={row.realMeterage == null ? row.meterage : row.realMeterage}
                              onChange={e => updateMinageCell(postName, idx, 'realMeterage', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className={`w-full font-mono text-center font-black select-all bg-transparent focus:outline-none focus:ring-0 ${valText} text-[10px]`}
                            />
                            )}
                          </td>

                          {/* Real ANFO input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-14 bg-slate-50/10 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.anfo === 0 || row.anfo === undefined ? '' : row.anfo}
                              placeholder="AN"
                              onChange={e => updateMinageCell(postName, idx, 'anfo', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full text-center font-mono border border-slate-200 p-1 text-[10px] rounded select-all font-bold focus:ring-1 focus:ring-[#8B0000]"
                              title="ANFO (kg)"
                            />
                          </td>

                          {/* Real TOVEX input */}
                          <td className={`p-1 border-r border-slate-200 text-center w-14 bg-slate-50/10 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.tovex === 0 || row.tovex === undefined ? '' : row.tovex}
                              placeholder="TV"
                              onChange={e => updateMinageCell(postName, idx, 'tovex', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full text-center font-mono border border-slate-200 p-1 text-[10px] rounded select-all font-bold focus:ring-1 focus:ring-[#8B0000]"
                              title="Tovex (kg)"
                            />
                          </td>

                          {/* Real AMORCES input */}
                          <td className={`p-1 border-r border-slate-300 text-center w-14 bg-slate-50/10 ${dataFadeClass}`}>
                            <input disabled={isVoleeRatee}
                              type="number"
                              min={0}
                              value={row.amorces === 0 || row.amorces === undefined ? '' : row.amorces}
                              placeholder="AM"
                              onChange={e => updateMinageCell(postName, idx, 'amorces', Number(e.target.value))}
                              onKeyDown={handleKeyDown}
                              className="w-full text-center font-mono border border-slate-200 p-1 text-[10px] rounded select-all font-bold focus:ring-1 focus:ring-[#8B0000]"
                              title="Amorces"
                            />
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };
