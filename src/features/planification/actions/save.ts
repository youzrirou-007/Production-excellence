import { parseSection, NO_SECTION } from '../../../lib/operationTypes';
import { frDate } from '../../shared/workbook/dates';
import { isVoleeRow, isFilledBoulonnage, isFilledMaintenance, buildContentSignature, displayLineNumbers } from '../lib/rows';
import { isMinageRowActive } from '../lib/explosives';
import { duplicateMinageLines } from '../../../lib/minageDuplicates';
import { doc, getDoc, collection, getDocs, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { getDocId } from '../../../lib/siteHelpers';
import { formatDateTimeFr } from '../../../lib/approvals';
import { serverIso } from '../../../lib/serverClock';
import { commitPlanOps, type PlanOp } from '../lib/planOps';
import { cleanForStore, diffPostes, summarizeChanges } from '../../../lib/changeTrace';
import { planAuditOp } from '../../../components/AuditLogsDrawer';

export interface SavePlanningWorkbookDeps {
  chantiers: any;
  duplicatedFromDayData: any;
  getPlanningValidationReport: any;
  isEcartAccepted: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  loadError: any;
  loading: any;
  minageRowsByPost: any;
  safeAlert: any;
  setIsPreSaveModalOpen: any;
  setPreSaveReport: any;
  setSaveStatus: any;
  yesterdayDateStr: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const savePlanningWorkbook = async (deps: SavePlanningWorkbookDeps) => {
  const { chantiers, duplicatedFromDayData, getPlanningValidationReport, isEcartAccepted, isLockedByNiveau2, isMonthClosedForPlanning, loadError, loading, minageRowsByPost, safeAlert, setIsPreSaveModalOpen, setPreSaveReport, setSaveStatus, yesterdayDateStr } = deps;
  
    if (loading || loadError) return;
    if (isMonthClosedForPlanning) {
      safeAlert("Ce mois est clôturé. Aucune modification n'est permise sur cette planification.", "Planification SMI", "error");
      return;
    }
    if (isLockedByNiveau2) {
      safeAlert("Cette planification est verrouillée : elle a été validée il y a plus de 24 h. Faites une demande de modification à la Direction.", "Planification SMI", "error");
      return;
    }
    if (duplicatedFromDayData && !isEcartAccepted) {
      safeAlert(`Écarts non validés : vous avez dupliqué la planification d'hier (${frDate(yesterdayDateStr)}) mais vous n'avez pas encore validé les écarts.\n\nVérifiez l'analyse des écarts en bas de page, puis cliquez sur « Valider les écarts de planification J-1 » pour autoriser l'enregistrement.`, "Planification SMI", "info");
      setSaveStatus('idle');
      return;
    }

    // Type d'avancement OBLIGATOIRE sur chaque ligne de minage active (le chantier et le poste sont cités).
    const missingType: string[] = [];
    (['Poste 1', 'Poste 2', 'Poste 3'] as const).forEach(p => {
      (minageRowsByPost[p] || []).forEach(row => {
        if (isVoleeRow(row) || !isMinageRowActive(row) || row.advanceType) return;
        missingType.push(`${p} — ${chantiers.find(c => c.id === row.chantierId)?.name || row.chantierId}`);
      });
    });
    if (missingType.length > 0) {
      safeAlert(`Type d'avancement manquant : choisissez-le sur chaque ligne de minage avant d'enregistrer.\n\n${missingType.join('\n')}`, "Planification SMI", "error");
      setSaveStatus('idle');
      return;
    }

    // Un chantier = une seule ligne de minage par poste (décision de Yahya)
    const duplicates: string[] = [];
    (['Poste 1', 'Poste 2', 'Poste 3'] as const).forEach(p => {
      const rowsP = minageRowsByPost[p] || [];
      const shown = displayLineNumbers(rowsP); // numéros tels qu'affichés à l'écran (secteur par secteur)
      duplicateMinageLines(rowsP).forEach(d => {
        const a = shown.get(d.firstIndex) ?? d.firstIndex + 1, b = shown.get(d.index) ?? d.index + 1;
        duplicates.push(`${p} — ${chantiers.find(c => c.id === d.chantierId)?.name || d.chantierId} : lignes ${Math.min(a, b)} et ${Math.max(a, b)}`);
      });
    });
    if (duplicates.length > 0) {
      safeAlert(`Chantier en double : une galerie n'a qu'une seule ligne de minage par poste. Supprimez ou changez la ligne en trop avant d'enregistrer.\n\n${duplicates.join('\n')}`, "Planification SMI", "error");
      setSaveStatus('idle');
      return;
    }

    // Nouveau : calculer le rapport de validation et ouvrir la modale de pré-enregistrement
    const report = getPlanningValidationReport();
    setPreSaveReport(report);
    setIsPreSaveModalOpen(true);
  };

export interface ConfirmSaveDeps {
  activeSiteId: any;
  boulonnageRowsByPost: any;
  chantiers: any;
  confirmSave: any;
  deblayageRowsByPost: any;
  employees: any;
  extractionRowsByPost: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  loadError: any;
  loadedModRef: any;
  maintenanceRowsByPost: any;
  minageRowsByPost: any;
  planningMonthKey: any;
  profile: any;
  safeAlert: any;
  safeConfirm: any;
  savedContentRef: any;
  sectorBoutefeus: any;
  sectorChiefs: any;
  selectedDate: any;
  setDraftAvailable: any;
  setIsPlanningSavedInDb: any;
  setIsPreSaveModalOpen: any;
  setPreSaveReport: any;
  setSaveStatus: any;
  setSignatureInfo: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const confirmSave = async (deps: ConfirmSaveDeps, force: boolean = false) => {
  const { activeSiteId, boulonnageRowsByPost, chantiers, confirmSave, deblayageRowsByPost, employees, extractionRowsByPost, isLockedByNiveau2, isMonthClosedForPlanning, loadError, loadedModRef, maintenanceRowsByPost, minageRowsByPost, planningMonthKey, profile, safeAlert, safeConfirm, savedContentRef, sectorBoutefeus, sectorChiefs, selectedDate, setDraftAvailable, setIsPlanningSavedInDb, setIsPreSaveModalOpen, setPreSaveReport, setSaveStatus, setSignatureInfo, user } = deps;
  
    // Le mois a pu être clôturé pendant que la modale de pré-validation était ouverte.
    if (isMonthClosedForPlanning) {
      setIsPreSaveModalOpen(false);
      setPreSaveReport(null);
      setSaveStatus('idle');
      safeAlert("Ce mois vient d'être clôturé. L'enregistrement a été annulé : aucune modification n'a été écrite.", "Planification SMI", "error");
      return;
    }
    if (isLockedByNiveau2 || loadError) {
      setIsPreSaveModalOpen(false);
      setPreSaveReport(null);
      setSaveStatus('idle');
      return;
    }
    setIsPreSaveModalOpen(false);
    setPreSaveReport(null);
    setSaveStatus('saving');
    try {
      const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate));
      
      const docSnap = await getDoc(docRef);
      const docData = docSnap.exists() ? docSnap.data() : {};
      const existingPostes = docData.postes || {};

      // Un collègue a modifié la fiche depuis son ouverture : on ne l'écrase jamais sans le dire.
      const remoteMod = String(docData.lastModifiedAt || docData.timestamp || '');
      if (!force && docSnap.exists() && remoteMod !== loadedModRef.current) {
        setSaveStatus('idle');
        safeConfirm(
          `Cette fiche a été modifiée par ${docData.lastModifiedBy || docData.operator || 'un autre utilisateur'} (${formatDateTimeFr(remoteMod)}) depuis que vous l'avez ouverte.\n\nSi vous continuez, ses modifications seront remplacées par les vôtres. Pour les consulter d'abord, annulez puis cliquez sur « Recharger ».`,
          () => { confirmSave(true); }
        );
        return;
      }

      const posts: ('Poste 1' | 'Poste 2' | 'Poste 3')[] = ['Poste 1', 'Poste 2', 'Poste 3'];
      const newPostesObj = { ...existingPostes };

      posts.forEach(p => {
        const pk = p === 'Poste 1' ? 'poste1' : p === 'Poste 2' ? 'poste2' : 'poste3';
        const chiefMat = sectorChiefs[p] || { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' };
        const bfMat = sectorBoutefeus[p] || { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' };
        
        // Synthesize and attach chiefs & boutefeus row-by-row for backward-compatibility with downstream pipelines
        const pMinageObj = minageRowsByPost[p].map(r => {
          const sec = r.sectorGroup || 'Imiter 2';
          const chiefM = chiefMat[sec] || '';
          const emp = employees.find(e => e.matricule?.toUpperCase() === chiefM.trim().toUpperCase());
          const bfM = bfMat[sec] || '';
          const bfEmp = employees.find(e => e.matricule?.toUpperCase() === bfM.trim().toUpperCase());
          return {
            ...r,
            chiefMatricule: chiefM,
            chiefName: emp ? `${emp.nom} ${emp.prenom}` : '',
            boutefeuMatricule: bfM,
            boutefeuName: bfEmp ? `${bfEmp.nom} ${bfEmp.prenom}` : ''
          };
        });

        const pMinage = pMinageObj.filter(r => r.chantierId && (r.minerMatricule?.trim() || r.assistantMatricule?.trim()));
        const pDeblayage = deblayageRowsByPost[p].filter(r => r.chantierId && (r.driverMatricule?.trim() || r.driverName?.trim() || r.engineId || (Number(r.godets) > 0)));
        const pBoulonnage = (boulonnageRowsByPost[p] || []).filter(isFilledBoulonnage);
        
        if (!newPostesObj[pk]) {
          newPostesObj[pk] = {
            chiefMatricule: '',
            chiefName: '',
            secondChiefMatricule: '',
            secondChiefName: '',
            status: 'planifie',
            minage: [],
            deblayage: [],
            boulonnage: [],
            extraction: [],
            maintenance: []
          };
        }

        // retire la clé React interne _rk avant l'enregistrement (elle ne doit pas partir en base)
        const stripRk = (arr: any[]) => (arr || []).map(({ _rk, ...rest }: any) => rest);
        newPostesObj[pk] = {
          ...newPostesObj[pk],
          status: 'planifie',
          minage: stripRk(pMinage),
          deblayage: stripRk(pDeblayage),
          boulonnage: stripRk(pBoulonnage),
          extraction: stripRk(extractionRowsByPost[p] || []),
          // une ligne « engin + travaux » sans mécanicien encore désigné est gardée (comme à l'impression et dans Excel)
          maintenance: stripRk((maintenanceRowsByPost[p] || []).filter(isFilledMaintenance)),
          sectorChiefs: sectorChiefs[p] || {},
          sectorBoutefeus: sectorBoutefeus[p] || {}
        };
      });

      const operatorName = profile?.name || user?.email || 'Planificateur de Direction SMI';
      const nowStr = serverIso();

      const savedByVal = docData.savedBy || operatorName;
      const savedAtVal = docData.savedAt || nowStr;
      
      const savedStatus = docData.status === 'valide' ? 'valide' : 'planifie';
      const validatedByVal = docData.validatedBy || null;
      const validatedByUidVal = docData.validatedByUid || null;
      const validatedAtVal = docData.validatedAt || null;

      const updateData = {
        date: selectedDate,
        status: savedStatus,
        operator: operatorName,
        timestamp: nowStr,
        sectorChiefs: sectorChiefs,
        sectorBoutefeus: sectorBoutefeus,
        postes: newPostesObj,
        savedBy: savedByVal,
        savedAt: savedAtVal,
        lastModifiedBy: operatorName,
        lastModifiedAt: nowStr,
        validatedBy: validatedByVal,
        validatedByUid: validatedByUidVal,
        validatedAt: validatedAtVal,
        // mois de clôture de la fiche : la base refuse toute modification du terrain une fois ce mois clôturé
        monthKey: planningMonthKey
      };

      // Collection « planning » (une ligne par activité) : les anciennes lignes de la date sont supprimées
      // et les nouvelles écrites dans le MÊME lot que la fiche (tout ou rien, jamais une moitié).
      const planColl = collection(db, 'planning');
      const existSnap = await getDocs(query(planColl, where('date', '==', selectedDate)));
      const planOps: PlanOp[] = existSnap.docs.map(d => ({ kind: 'delete', ref: d.ref }) as PlanOp);
      const addBatch = { set: (ref: any, data: any) => { planOps.push({ kind: 'set', ref, data }); } };
      for (const p of posts) {
        const pk = p === 'Poste 1' ? 'poste1' : p === 'Poste 2' ? 'poste2' : 'poste3';
        const pDataObj = newPostesObj[pk];

        if (pDataObj?.minage) {
          for (const row of pDataObj.minage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            addBatch.set(doc(planColl), {
              date: selectedDate,
              post: p,
              type: 'minage',
              chantierId: row.chantierId,
              chantierName: chantierObj?.name || 'Chantier inconnu',
              chiefMatricule: row.chiefMatricule,
              chiefName: row.chiefName,
              minerMatricule: row.minerMatricule,
              minerName: row.minerName,
              assistantMatricule: row.assistantMatricule,
              assistantName: row.assistantName,
              galleryType: parseSection(row.gallerySize) === null ? null : parseSection(row.gallerySize) === NO_SECTION ? 'NS' : `${parseSection(row.gallerySize)}m2`,
              section: row.gallerySize ?? null,
              advanceType: row.advanceType || null,
              barType: row.barType || null,
              plannedHoles: row.plannedHoles,
              sector: row.sectorGroup || '',
              explosives: {
                anfo: row.anfo,
                tovex: row.tovex,
                amorces: row.amorces
              }
            });
          }
        }

        if (pDataObj?.deblayage) {
          for (const row of pDataObj.deblayage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            addBatch.set(doc(planColl), {
              date: selectedDate,
              post: p,
              type: 'deblayage',
              chantierId: row.chantierId,
              chantierName: chantierObj?.name || 'Chantier inconnu',
              driverMatricule: row.driverMatricule,
              driverName: row.driverName,
              engineId: row.engineId,
              engineCode: row.engineCode,
              engineName: row.engineCode || row.engineId || '',
              sector: row.sectorGroup || ''
            });
          }
        }

        if (pDataObj?.boulonnage) {
          const chiefMat = sectorChiefs[p] || { 'Imiter 2': '', 'Imiter 1': '', 'Imiter Est': '' };
          for (const row of pDataObj.boulonnage) {
            const chantierObj = chantiers.find(c => c.id === row.chantierId);
            const sec = row.sectorGroup || 'Imiter 2';
            const chiefM = chiefMat[sec] || '';
            const emp = employees.find(e => e.matricule?.toUpperCase() === chiefM.trim().toUpperCase());
            addBatch.set(doc(planColl), {
              date: selectedDate,
              post: p,
              type: 'boulonnage',
              chantierId: row.chantierId,
              chantierName: chantierObj?.name || 'Chantier inconnu',
              chiefMatricule: chiefM,
              chiefName: emp ? `${emp.nom} ${emp.prenom}` : '',
              minerMatricule: row.minerMatricule,
              minerName: row.minerName,
              assistantMatricule: row.assistantMatricule,
              assistantName: row.assistantName,
              boulonnageType: row.type, // type de travail annexe (officiel ou ajouté dans l'Administration)
              plannedBolts: row.plannedBolts,
              realBolts: row.realBolts || 0,
              hasGrillage: row.hasGrillage,
              grillageQuantity: row.grillageQuantity,
              sondageId: row.sondageId ?? null,
              sondageName: row.sondageName ?? null,
              plannedMeters: row.plannedMeters ?? null,
              anchorHoles: row.anchorHoles ?? null,
              anchorBar: row.anchorBar ?? null,
              anchorLengthM: row.anchorLengthM ?? null,
              madObject: row.madObject || '',
              hours: row.hours ?? null,
              petards: row.petards ?? null,
              annexRemark: row.annexRemark || '',
              sector: row.sectorGroup || ''
            });
          }
        }

        if (pDataObj?.extraction) {
          for (const row of pDataObj.extraction) {
            if ([row.treuilliste, row.equipier1, row.equipier2, row.equipier3, row.equipier4].some(m => (m || '').trim())) {
              addBatch.set(doc(planColl), {
                date: selectedDate,
                post: p,
                type: 'extraction',
                chantierName: row.chantierName,
                treuilliste: row.treuilliste,
                equipier1: row.equipier1,
                equipier2: row.equipier2,
                equipier3: row.equipier3,
                equipier4: row.equipier4,
                wagonsTarget: row.wagonsTarget,
                sterileBureImiterEst: Number(row.wagonsTarget) || 0, // miroir de la cible wagons (champ historique)
                startTime: row.startTime,
                endTime: row.endTime
              });
            }
          }
        }

        if (pDataObj?.maintenance) {
          for (const row of pDataObj.maintenance) {
            addBatch.set(doc(planColl), {
              date: selectedDate,
              post: p,
              type: 'maintenance',
              agentMatricule: row.agentMatricule,
              agentName: row.agentName,
              agentFonction: row.roleLabel,
              engineId: row.engineId,
              engineCode: row.engineCode,
              engineName: row.engineCode || row.engineId || '',
              visitType: 'preventive',
              description: row.workDescription
            });
          }
        }
      }
      // Trace préparée AVANT l'écriture et enregistrée dans le même lot que la fiche (tout ou rien).
      // Fiche déjà enregistrée puis modifiée : chaque différence est tracée (avant → après).
      const planChanges = docData.savedAt ? cleanForStore(diffPostes(docData.postes || {}, newPostesObj)) : [];
      const saveAudit = planChanges.length
        ? planAuditOp(
            user?.email || 'Planificateur SMI',
            'MODIFICATION PLAN',
            'TOUS LES POSTES',
            selectedDate,
            `Fiche de planification du ${frDate(selectedDate)} modifiée : ${summarizeChanges(planChanges)}.`,
            { targetDate: selectedDate, userName: operatorName, changes: planChanges, changesCount: planChanges.length }
          )
        : planAuditOp(
            user?.email || 'Planificateur SMI',
            'SAUVEGARDE PLAN',
            'TOUS LES POSTES',
            selectedDate,
            "Gravure et enregistrement définitif de la planification journalière dans la base de données SMI."
          );
      await commitPlanOps([{ kind: 'merge', ref: docRef, data: updateData }, { kind: 'set', ref: saveAudit.ref, data: saveAudit.data }, ...planOps]);

      loadedModRef.current = nowStr;
      setSignatureInfo({
        savedBy: savedByVal,
        savedAt: savedAtVal,
        lastModifiedBy: operatorName,
        lastModifiedAt: nowStr
      });
      setIsPlanningSavedInDb(true);
      setSaveStatus('saved');
      
      // Clean local draft on successful save
      try {
        localStorage.removeItem(`planning_draft_${selectedDate}`);
      } catch (draftErr) {
        console.warn("Error cleaning local draft:", draftErr);
      }
      setDraftAvailable(null); // la fiche vient d'être gravée : la bannière « brouillon » n'a plus de sens

      // Le contenu actuel devient la référence « enregistré » : plus d'avertissement injustifié
      savedContentRef.current = buildContentSignature(
        minageRowsByPost, deblayageRowsByPost, boulonnageRowsByPost,
        extractionRowsByPost, maintenanceRowsByPost,
        sectorChiefs, sectorBoutefeus
      );

      setTimeout(() => setSaveStatus('idle'), 2500);
    } catch (err) {
      console.error("Erreur de sauvegarde de planification :", err);
      setSaveStatus('error');
      safeAlert("L'enregistrement a échoué : rien n'a été écrit. Vérifiez la connexion puis recommencez ; vos saisies sont toujours à l'écran.", "Planification SMI", "error");
    }
  };

export interface ValidatePlanningWorkbookDeps {
  activeSiteId: any;
  hasUnsavedChanges: any;
  isLockedByNiveau2: any;
  isMonthClosedForPlanning: any;
  isPlanningSavedInDb: any;
  loadError: any;
  loading: any;
  profile: any;
  safeAlert: any;
  safeConfirm: any;
  selectedDate: any;
  setSaveStatus: any;
  setValidationInfo: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const validatePlanningWorkbook = async (deps: ValidatePlanningWorkbookDeps) => {
  const { activeSiteId, hasUnsavedChanges, isLockedByNiveau2, isMonthClosedForPlanning, isPlanningSavedInDb, loadError, loading, profile, safeAlert, safeConfirm, selectedDate, setSaveStatus, setValidationInfo, user } = deps;
  
    if (loading || loadError) return;
    if (isLockedByNiveau2) {
      safeAlert("Cette fiche est verrouillée (validée depuis plus de 24 h). Une demande de réouverture est nécessaire.", "Planification SMI", "error");
      return;
    }
    if (isMonthClosedForPlanning) {
      safeAlert("Ce mois est clôturé. Aucune validation n'est permise.", "Planification SMI", "error");
      return;
    }
    if (!isPlanningSavedInDb) {
      safeAlert("Veuillez d'abord enregistrer la planification avant de la valider.", "Planification SMI", "info");
      return;
    }
    if (hasUnsavedChanges()) {
      safeAlert("Des modifications ne sont pas encore gravées. Gravez la fiche avant de la valider : c'est la version enregistrée qui serait validée.", "Planification SMI", "info");
      return;
    }
    safeConfirm(
      "Voulez-vous vraiment valider cette planification ?\n\nAprès validation, une fenêtre d'édition libre de 24 heures sera ouverte. Au-delà, toute modification demandera une approbation.",
      async () => {
        try {
          setSaveStatus('saving');
          const docRef = doc(db, 'daily_planning_sheets', getDocId(activeSiteId, selectedDate));
          const validatorName = profile?.name || user?.displayName || user?.email || 'Planificateur de Direction SMI';
          const validatorUid = user?.uid || '';
          const nowStr = serverIso();

          const updateValData = {
            status: 'valide',
            validatedBy: validatorName,
            validatedByUid: validatorUid,
            validatedAt: nowStr,
            validatedAtTs: serverTimestamp()
          };

          // Validation et sa trace : un seul lot (tout ou rien).
          const valAudit = planAuditOp(
            user?.email || 'Planificateur SMI',
            'VALIDATION PLAN',
            'TOUS LES POSTES',
            selectedDate,
            `Validation officielle de la planification du ${frDate(selectedDate)} par ${validatorName}.`
          );
          await commitPlanOps([{ kind: 'merge', ref: docRef, data: updateValData }, { kind: 'set', ref: valAudit.ref, data: valAudit.data }]);

          setValidationInfo({
            validatedBy: validatorName,
            validatedByUid: validatorUid,
            validatedAt: nowStr,
            status: 'valide'
          });
          setSaveStatus('saved');
          

          setTimeout(() => setSaveStatus('idle'), 2500);
        } catch (err: any) {
          console.error("Erreur de validation : ", err);
          safeAlert(`Erreur de validation : ${err.message}`, "Planification SMI", "error");
          setSaveStatus('error');
        }
      }
    );
    return;
  };
