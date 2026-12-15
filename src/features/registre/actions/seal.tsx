import { rendementOverBar, advanceTypeOfRow, sectionOfRow as sectionOfMinageRow, barOfRow, theoreticalExplosives } from '../../../lib/operationTypes';
import { toFixedFr } from '../../../lib/formatNumber';
import { annexRowsMissingDone, sondageRowsWithoutSondage, finalizeAnnexRowAtSeal } from '../../../lib/annexRegisterRow';
import type { SectorPerson } from '../types';
import { actorFromAuth, buildAuditEntry } from '../../../lib/auditTrail';
import { serverIso } from '../../../lib/serverClock';
import { deleteField, doc, getDocs, query, collection, where, runTransaction, serverTimestamp } from 'firebase/firestore';
import { getDocId } from '../../../lib/siteHelpers';
import { db } from '../../../lib/firebase';
import { sealDocRef, isDateInClosedMonth } from '../../../lib/registerSeal';
import { isSealedRegister } from '../../../lib/registerStatus';
import { cleanForStore, diffPostes, summarizeChanges } from '../../../lib/changeTrace';
import { notify } from '../../../components/ToastHost';
import { isCreusementDivers } from '../../../lib/meterageGate';

export interface SaveWorkbookDeps {
  loadError: any;
  chantiers: any;
  commitSealAndSave: any;
  getPostState: any;
  isMonthClosed: any;
  readOnlyRef: any;
  safeAlert: any;
  validateEnteredMatricules: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const saveWorkbook = async (deps: SaveWorkbookDeps) => {
  const { chantiers, commitSealAndSave, getPostState, isMonthClosed, loadError, readOnlyRef, safeAlert, validateEnteredMatricules } = deps;
  
    if (loadError) {
      safeAlert("Le registre n'a pas pu être chargé : cliquez sur « Réessayer » avant de graver. Rien n'a été enregistré.", "Chargement impossible", "error");
      return;
    }
    if (isMonthClosed) {
      safeAlert("ERREUR : Ce mois est clôturé et verrouillé. Aucune modification n'est permise.", "Mois Clôturé", "error");
      return;
    }

    if (readOnlyRef.current) {
      safeAlert("Ce registre est scellé. Pour le modifier, il faut d'abord le desceller.", "Registre scellé", "info");
      return;
    }
    if (!validateEnteredMatricules()) {
      return;
    }

    // Minage : type d'avancement ; travaux annexes : Fait ou Non fait, et le sondage
    const annexIssues: string[] = [];
    ['Poste 1', 'Poste 2', 'Poste 3'].forEach(pName => {
      const { boulonnageRows, minageRows } = getPostState(pName);
      // Minage : type d'avancement obligatoire sur chaque ligne avec un chantier (comme à la Planification)
      (minageRows || []).forEach((r, i) => {
        if ((r.reel?.chantierId) && !r.reel?.advanceType) {
          annexIssues.push(`${pName}, minage ligne ${i + 1} (${chantiers.find(c => c.id === r.reel.chantierId)?.name || 'chantier'}) : choisissez le type d'avancement`);
        }
        // Un rendement ne peut pas dépasser la longueur de la barre (physiquement impossible)
        if (r.reel?.chantierId && !r.reel?.volee_ratee && rendementOverBar(r.reel?.realMeterage, r.reel?.barType)) {
          annexIssues.push(`${pName}, minage ligne ${i + 1} (${chantiers.find(c => c.id === r.reel.chantierId)?.name || 'chantier'}) : le rendement ${toFixedFr(Number(r.reel.realMeterage), 2)} m dépasse la barre de ${r.reel.barType} — corrigez le rendement ou la barre`);
        }
      });
      const chName = (i: number) => chantiers.find(c => c.id === (boulonnageRows[i]?.reel?.chantierId || boulonnageRows[i]?.plan?.chantierId))?.name || 'chantier';
      annexRowsMissingDone(boulonnageRows).forEach(i => annexIssues.push(`${pName}, ligne ${i + 1} (${chName(i)}, ${boulonnageRows[i]?.reel?.type}) : indiquez Fait ou Non fait`));
      sondageRowsWithoutSondage(boulonnageRows).forEach(i => annexIssues.push(`${pName}, ligne ${i + 1} (${chName(i)}) : choisissez le sondage`));
    });
    if (annexIssues.length > 0) {
      safeAlert(`Registre incomplet :\n- ${annexIssues.join('\n- ')}`, 'Registre', 'error');
      return;
    }

    await commitSealAndSave();
  };

export interface ValidateEnteredMatriculesDeps {
  employees: any;
  getPostState: any;
  safeAlert: any;
  sectorBoutefeusByPost: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const validateEnteredMatricules = (deps: ValidateEnteredMatriculesDeps): boolean => {
  const { employees, getPostState, safeAlert, sectorBoutefeusByPost } = deps;
  
    if (!employees || employees.length === 0) {
      // liste RH pas encore chargée : on ne laisse rien passer sans contrôle
      safeAlert("La liste du personnel n'est pas encore chargée. Patientez quelques secondes puis réessayez.", "Contrôle des matricules", "info");
      return false;
    }
    const activeAndRhMats = new Set(employees.map(e => (e.matricule || '').toUpperCase().trim()).filter(Boolean));
    const invalidSet = new Set<string>();

    const checkMat = (mat?: string) => {
      if (!mat) return;
      const clean = mat.toUpperCase().trim();
      if (clean && !activeAndRhMats.has(clean)) {
        invalidSet.add(clean);
      }
    };

    const postsListCheck = ['Poste 1', 'Poste 2', 'Poste 3'];
    for (const pName of postsListCheck) {
      const {
        minageRows, deblayageRows, boulonnageRows, extractionRows, maintenanceRows,
        chiefMatricule, secondChiefMatricule, sectorChefs
      } = getPostState(pName);

      checkMat(chiefMatricule);
      checkMat(secondChiefMatricule);

      if (sectorChefs) {
        Object.values(sectorChefs).forEach((sc: any) => {
          checkMat(sc?.chiefMatricule);
          checkMat(sc?.secondChiefMatricule);
        });
      }

      if (Array.isArray(minageRows)) {
        minageRows.forEach(r => {
          if (r.reel?.chantierId || r.reel?.minerMatricule || r.reel?.assistantMatricule) {
            checkMat(r.reel?.minerMatricule);
            checkMat(r.reel?.assistantMatricule);
          }
        });
      }

      if (Array.isArray(deblayageRows)) {
        deblayageRows.forEach(r => {
          if (r.reel?.engineId || r.reel?.driverMatricule || r.reel?.godets) {
            checkMat(r.reel?.driverMatricule);
          }
        });
      }

      if (Array.isArray(boulonnageRows)) {
        boulonnageRows.forEach(r => {
          if (r.reel?.chantierId || r.reel?.minerMatricule || r.reel?.assistantMatricule) {
            checkMat(r.reel?.minerMatricule);
            checkMat(r.reel?.assistantMatricule);
          }
        });
      }

      if (Array.isArray(extractionRows)) {
        // chaque case remplie est contrôlée, même si le treuilliste et l'équipier 1 sont vides
        extractionRows.forEach(r => {
          checkMat(r.reel?.treuilliste);
          checkMat(r.reel?.equipier1);
          checkMat(r.reel?.equipier2);
          checkMat(r.reel?.equipier3);
          checkMat(r.reel?.equipier4);
        });
      }

      // boutefeux de chaque secteur
      Object.values((sectorBoutefeusByPost || {})[pName] || {}).forEach((bf: any) => checkMat(typeof bf === 'string' ? bf : bf?.matricule));

      if (Array.isArray(maintenanceRows)) {
        maintenanceRows.forEach(r => {
          if (r.reel?.agentMatricule || r.reel?.engineId) {
            checkMat(r.reel?.agentMatricule);
          }
        });
      }
    }

    if (invalidSet.size > 0) {
      const listStr = Array.from(invalidSet).join(', ');
      safeAlert(
        `Validation RH Impossible :\nLe(s) matricule(s) suivant(s) ne correspondent à aucun employé enregistré dans la base RH :\n- ${listStr}\n\nVeuillez vérifier la saisie ou sélectionner un employé valide avant de sceller le registre.`,
        "Matricule Inconnu",
        "error"
      );
      return false;
    }
    return true;
  };

export interface CommitSealAndSaveDeps {
  EMPTY_ENCADREMENT_PLAN: any;
  activeSiteId: any;
  draftBaselineRef: any;
  formatFrenchDate: any;
  getEmployeeName: any;
  getPostState: any;
  planEncadrementByPost: any;
  profile: any;
  safeAlert: any;
  safeConfirm: any;
  sectorBoutefeusByPost: any;
  sectorOfRow: any;
  selectedDate: any;
  setDraftAvailable: any;
  setIsTemplateLoaded: any;
  setSaveStatus: any;
  setTemplateDateHint: any;
  user: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const commitSealAndSave = async (deps: CommitSealAndSaveDeps) => {
  const { EMPTY_ENCADREMENT_PLAN, activeSiteId, draftBaselineRef, formatFrenchDate, getEmployeeName, getPostState, planEncadrementByPost, profile, safeAlert, safeConfirm, sectorBoutefeusByPost, sectorOfRow, selectedDate, setDraftAvailable, setIsTemplateLoaded, setSaveStatus, setTemplateDateHint, user } = deps;
  
    // Confirmation professionnelle : volée sans aucun explosif, et compteur de lignes dont le
    // réel n'a subi AUCUN ajustement par rapport au plan pré-rempli (trous + explosifs).
    let unadjustedRowsCount = 0;
    let anyBlastWithoutExplosives = false;
    const postsListCheck = ['Poste 1', 'Poste 2', 'Poste 3'];
    
    for (const pName of postsListCheck) {
      const { minageRows } = getPostState(pName);
      if (Array.isArray(minageRows)) {
        for (const row of minageRows) {
          const isFilled = !!(row.reel?.chantierId || row.reel?.minerMatricule || row.reel?.assistantMatricule);
          if (isFilled) {
            const planAnfo = Number(row.plan?.anfo) || 0;
            const planTovex = Number(row.plan?.tovex) || 0;
            const planAmmorces = Number(row.plan?.amorces) || 0;

            const reelAnfo = Number(row.reel?.anfo) || 0;
            const reelTovex = Number(row.reel?.tovex) || 0;
            const reelAmmorces = Number(row.reel?.amorces) || 0;
            // un 0 saisi est un vrai 0 (pas d'avancement) : on ne retombe sur le prévu que si le réel n'est pas saisi
            const rRaw = row.reel?.realMeterage;
            const rMeterage = Number(rRaw !== undefined && rRaw !== null && (rRaw as any) !== '' ? rRaw : row.reel?.meterage) || 0;
            
            // Un creusement divers n'a jamais de mètres (payé au devis) : pour lui, c'est la volée saisie qui compte
            const dfShot = isCreusementDivers(row) && Number(row.reel?.realRounds) > 0;
            if ((rMeterage > 0 || dfShot) && !row.reel?.volee_ratee && (reelAnfo === 0 && reelTovex === 0)) {
              anyBlastWithoutExplosives = true;
            }

            const typeCheck = advanceTypeOfRow(row);
            const secCheck = sectionOfMinageRow(row);
            const barCheck = barOfRow(row);
            const expectedCheck = secCheck && barCheck ? theoreticalExplosives(typeCheck, secCheck, barCheck) : null;
            const planHolesCheck = Number(row.plan?.plannedHoles) || expectedCheck?.trous || 0;
            const reelHoles = Number(row.reel?.realHoles) || 0;
            const reelChargedHoles = Number(row.reel?.chargedHoles) || 0;

            const isRowUnadjusted =
              !!expectedCheck &&
              reelHoles === planHolesCheck &&
              reelChargedHoles === expectedCheck.amorces &&
              reelAnfo === planAnfo &&
              reelTovex === planTovex &&
              reelAmmorces === planAmmorces;

            if (isRowUnadjusted) {
              unadjustedRowsCount++;
            }
          }
        }
      }
    }

    // Même principe pour Déblayage : godets/volumeEstimated pré-remplis depuis le plan,
    // on compte les lignes laissées exactement identiques, sans aucun ajustement.
    let anyActiveDeblayage = false;
    let deblayageUnadjustedCount = 0;

    for (const pName of postsListCheck) {
      const { deblayageRows } = getPostState(pName);
      if (Array.isArray(deblayageRows)) {
        for (const row of deblayageRows) {
          const isFilled = !!(row.reel?.chantierId || row.reel?.driverMatricule);
          if (isFilled) {
            anyActiveDeblayage = true;
            const planGodets = Number(row.plan?.godets) || 0;
            const planVolume = Number(row.plan?.volumeEstimated) || 0;
            const reelGodets = Number(row.reel?.godets) || 0;
            const reelVolume = Number(row.reel?.volumeEstimated) || 0;

            if (reelGodets === planGodets && reelVolume === planVolume) {
              deblayageUnadjustedCount++;
            }
          }
        }
      }
    }

    const allIdentical = unadjustedRowsCount >= 5;
    const deblayageIdentical = anyActiveDeblayage && deblayageUnadjustedCount >= 5;

    const proceedSave = async () => {
      setSaveStatus('saving');
      try {
        const postsList = ['Poste 1', 'Poste 2', 'Poste 3'];
        const postesObj: any = {};

        for (const pName of postsList) {
          const pKey = pName === 'Poste 1' ? 'poste1' : pName === 'Poste 2' ? 'poste2' : 'poste3';
          const {
            minageRows, deblayageRows, boulonnageRows, extractionRows, maintenanceRows,
            chiefMatricule, chiefName, secondChiefMatricule, secondChiefName,
            sectorChefs
          } = getPostState(pName);

          // Inject the sector-specific chef(s) into each individual minage row for compatibility
          const finalMinageRows = minageRows.map(row => {
            const rowSecName = row.reel.sector || sectorOfRow(row) || 'Autres / Non Classés';
            const secChief = sectorChefs[rowSecName] || { chiefMatricule: '', chiefName: '', secondChiefMatricule: '', secondChiefName: '' };
            const finalChiefMatricule = secChief.chiefMatricule;
            const clean = (m: string) => (m ? getEmployeeName(m).replace(/\s*\(([^()]*)\)\s*$/, '') : '');
            const chiefNm = secChief.chiefName || clean(secChief.chiefMatricule);
            const secondNm = secChief.secondChiefName || clean(secChief.secondChiefMatricule);
            const finalChiefName = secondNm ? `${chiefNm} / ${secondNm}` : chiefNm;
            return {
              ...row,
              reel: {
                ...row.reel,
                chiefMatricule: finalChiefMatricule,
                chiefName: finalChiefName,
                volee_ratee: row.reel?.volee_ratee ?? false
              }
            };
          });

          postesObj[pKey] = {
            chiefMatricule: chiefMatricule || '',
            chiefName: chiefName || '',
            secondChiefMatricule: secondChiefMatricule || '',
            secondChiefName: secondChiefName || '',
            status: 'scelle',
            minage: finalMinageRows,
            // Secteur toujours renseigné sur chaque ligne de déblayage (planification ou chantier).
            deblayage: deblayageRows.map(r => {
              const sec = sectorOfRow(r);
              return sec && !r.reel?.sector ? { ...r, reel: { ...r.reel, sector: sec } } : r;
            }),
            // FAIT / NON FAIT des travaux annexes écrit au scellement (boulonnage : au moins un boulon ou du grillage)
            boulonnage: (boulonnageRows || []).map(r => finalizeAnnexRowAtSeal(r)),
            extraction: extractionRows,
            maintenance: maintenanceRows,
            sectorChefs: Object.fromEntries(Object.entries(sectorChefs || {}).map(([sec, c]: [string, any]) => [sec, {
              ...c,
              // Nom complété depuis le personnel quand il manque (chef prérempli avant le chargement de l'effectif).
              chiefName: c?.chiefName || (c?.chiefMatricule ? getEmployeeName(c.chiefMatricule).replace(/\s*\(([^()]*)\)\s*$/, '') : ''),
              secondChiefName: c?.secondChiefName || (c?.secondChiefMatricule ? getEmployeeName(c.secondChiefMatricule).replace(/\s*\(([^()]*)\)\s*$/, '') : ''),
            }])),
            // Boutefeu réel par secteur, et encadrement planifié (pour le suivi des absences).
            sectorBoutefeus: Object.fromEntries(Object.entries((sectorBoutefeusByPost[pName] || {}) as Record<string, SectorPerson>)
              .filter(([, v]) => !!v?.matricule)
              .map(([sec, v]) => [sec, { matricule: v.matricule, name: v.name || getEmployeeName(v.matricule).replace(/\s*\(([^()]*)\)\s*$/, '') }])),
            planEncadrement: planEncadrementByPost[pName] || EMPTY_ENCADREMENT_PLAN
          };
        }

        // Heure SERVEUR (jamais l'horloge du PC) pour tout ce qui date le scellement.
        const actor = actorFromAuth(user, profile);
        const nowIso = serverIso();
        const payload = {
          date: selectedDate,
          siteId: activeSiteId,
          status: 'scelle',
          operator: user?.email || 'Secrétaire de Direction SMI',
          sealedByName: actor.name,
          timestamp: nowIso,
          postes: postesObj,
          // Re-scellement après un descellement : les traces du descellement précédent quittent le registre
          // (elles restent, avec le motif, dans le journal d'audit).
          unsealedAt: deleteField(),
          unsealedBy: deleteField(),
          unsealedByName: deleteField(),
          unsealReason: deleteField()
        };

        const prodDocId = getDocId(activeSiteId, selectedDate);
        const prodDocRef = doc(db, 'production', prodDocId);
        const closuresDocRef = doc(db, 'settings', 'closures');
        const sealRef = sealDocRef(prodDocId);

        // Traçage avant / après : copie du registre gardée au DERNIER descellement de ce jour (journal d'audit).
        // Lue avant la transaction (requête) ; comparée au registre rescellé dans la transaction.
        let lastUnseal: any = null;
        try {
          const unsealSnap = await getDocs(query(collection(db, 'audit_logs'), where('targetDate', '==', selectedDate)));
          lastUnseal = unsealSnap.docs.map(d => d.data()).filter((d: any) => d.action === 'DESCELLAGE')
            .sort((x: any, y: any) => String(y.timestamp || '').localeCompare(String(x.timestamp || '')))[0] || null;
        } catch (traceErr) {
          console.warn('Traçage : journal du descellement illisible', traceErr);
        }

        await runTransaction(db, async (transaction) => {
          const closureSnap = await transaction.get(closuresDocRef);
          if (closureSnap.exists() && isDateInClosedMonth(selectedDate, closureSnap.data())) {
            throw new Error("CE_MOIS_EST_CLOTURE");
          }
          // Un registre déjà scellé (par un collègue ou dans un autre onglet) ne se re-scelle pas par-dessus.
          const existingSnap = await transaction.get(prodDocRef);
          if (existingSnap.exists() && isSealedRegister(existingSnap.data())) {
            throw new Error("REGISTRE_DEJA_SCELLE");
          }
          const sealSnap = await transaction.get(sealRef);
          const isFirstSeal = !sealSnap.exists();

          // La trace du scellement est créée dans la même transaction ; le registre porte son identifiant (lastAuditId).
          const sealAuditRef = doc(collection(db, 'audit_logs'));
          transaction.set(prodDocRef, { ...payload, lastAuditId: sealAuditRef.id }, { merge: true });

          // Premier scellement : date SERVEUR figée (création seule) = début de la fenêtre de descellement libre de 48 h.
          if (isFirstSeal) {
            transaction.set(sealRef, {
              date: selectedDate,
              siteId: activeSiteId,
              firstSealedAtTs: serverTimestamp(),
              firstSealedBy: actor.email,
              firstSealedByName: actor.name
            });
          }

          // Rescellement : chaque différence avec le registre tel qu'il était scellé (avant → après), avec le motif du descellement.
          let trace: Record<string, any> = {};
          let traceText = '';
          if (!isFirstSeal) {
            const unsealReason = existingSnap.exists() ? (existingSnap.data() as any)?.unsealReason : null;
            if (lastUnseal?.sealedPostes) {
              const changes = cleanForStore(diffPostes(lastUnseal.sealedPostes, postesObj));
              trace = { changes, changesCount: changes.length, unsealReason: unsealReason || lastUnseal.reason || null, unsealedByName: lastUnseal.userName || null };
              traceText = ` ${changes.length ? `Modifications : ${summarizeChanges(changes)}.` : 'Aucune différence avec le registre scellé.'}`;
            } else {
              trace = { changesUnavailable: true, unsealReason: unsealReason || null };
              traceText = ' Changements non disponibles (descellement antérieur au traçage).';
            }
          }
          transaction.set(
            sealAuditRef,
            buildAuditEntry(
              actor,
              isFirstSeal ? 'SCELLEMENT' : 'RESCELLEMENT',
              `Registre du ${formatFrenchDate(selectedDate)} ${isFirstSeal ? 'scellé' : 're-scellé'} par ${actor.name}.${traceText}`,
              { targetDate: selectedDate, ...trace }
            )
          );
        });

        // Clear draft on successful save
        localStorage.removeItem(`draft_production_${selectedDate}`);
        draftBaselineRef.current = null;   // la version gravée devient la nouvelle référence
        setDraftAvailable(false);

        setIsTemplateLoaded(false);
        setTemplateDateHint('');
        setSaveStatus('saved');
        
        // Show the beautiful Hydromines success toast
        notify({ type: 'success', title: 'Enregistrement confirmé', message: `Le registre journalier du ${formatFrenchDate(selectedDate)} a été enregistré avec succès et gravé au Registre SMI.` });

        setTimeout(() => setSaveStatus('idle'), 2500);
      } catch (err: any) {
        console.error("Error saving workbook: ", err);
        setSaveStatus('error');
        if (err?.message === "CE_MOIS_EST_CLOTURE") {
          safeAlert("Ce mois est actuellement clôturé. Les modifications ne peuvent pas être enregistrées.", "Mois Clôturé", "error");
        } else if (err?.message === "REGISTRE_DEJA_SCELLE") {
          safeAlert("Ce registre vient d'être scellé (par un collègue ou dans un autre onglet). Rien n'a été écrasé. Rechargez la page avant toute nouvelle saisie.", "Registre déjà scellé", "error");
        } else if (err?.code === 'permission-denied') {
          safeAlert("Enregistrement refusé par les règles de sécurité. Rien n'a été modifié. Si les règles viennent d'être mises à jour, rechargez la page ; sinon prévenez l'administrateur.", "Accès Refusé", "error");
        } else {
          safeAlert("Une erreur est survenue lors de l'enregistrement. Veuillez réessayer.", "Erreur d'enregistrement", "error");
        }
      }
    };

    const minageMsgPart = allIdentical
      ? `${unadjustedRowsCount} lignes de minage (trous réels, trous chargés, ANFO, Tovex, amorces exactement identiques au plan)`
      : '';
    const deblayageMsgPart = deblayageIdentical
      ? `${deblayageUnadjustedCount} lignes de déblayage (godets et volume exactement identiques au plan)`
      : '';
    const combinedUnadjustedMsg = [minageMsgPart, deblayageMsgPart].filter(Boolean).join(' ET ');
    const unadjustedWarningMsg = `${combinedUnadjustedMsg} n'ont reçu AUCUN ajustement par rapport à ce qui était planifié. Êtes-vous sûr que le résultat réel correspond vraiment, chiffre par chiffre, à ce qui était prévu ? Si non, veuillez corriger avant d'enregistrer.`;
    const anyUnadjustedAlert = allIdentical || deblayageIdentical;

    if (anyBlastWithoutExplosives) {
      safeConfirm(
        "Attention : Au moins une volée réelle présente un métrage creusé sans aucune consommation d'explosifs (0 kg ANFO et 0 kg Tovex). Souhaitez-vous quand même sceller ce registre ?",
        async () => {
          if (anyUnadjustedAlert) {
            safeConfirm(
              unadjustedWarningMsg,
              async () => {
                await proceedSave();
              }
            );
          } else {
            await proceedSave();
          }
        }
      );
    } else if (anyUnadjustedAlert) {
      safeConfirm(
        unadjustedWarningMsg,
        async () => {
          await proceedSave();
        }
      );
    } else {
      await proceedSave();
    }
  };
