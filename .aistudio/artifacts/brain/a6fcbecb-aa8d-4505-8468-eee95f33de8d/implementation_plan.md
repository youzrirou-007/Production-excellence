# Plan d'implémentation : Correction et consolidation des heures Brigade Tech

## Problème identifié
Dans l'onglet **Brigade Tech** de la page Registre Journalier (`Production.tsx`), la formule calculant les totaux en bas de chaque tableau de poste tentait d'accéder à `r.hoursSpent` au lieu de `r.reel.hoursSpent` (les lignes étant encapsulées dans un objet `{ plan, reel }`). Par conséquent, la somme des heures affichait en permanence `0 h`, donnant l'illusion qu'aucune formule n'était présente.

---

## 1. Corrections des formules par poste (`src/pages/Production.tsx`)
- **Somme des heures réelles par poste** :
  - Remplacer le calcul erroné par :
    ```typescript
    const totalHours = maintenanceRows.reduce(
      (sum, r) => sum + (Number(r.reel?.hoursSpent ?? (r as any).hoursSpent) || 0),
      0
    );
    ```
- **Comptage des interventions réelles** :
  - Corriger la condition de comptage des interventions pour cibler les données réelles de la ligne (`r.reel?.workDescription || r.reel?.agentMatricule`).
- **Affichage du total** :
  - Présentation simple et épurée selon votre validation : **`{totalHours} h`** (ex : `18 h`).

---

## 2. Carte récapitulative consolidée de la journée (3 postes)
- Ajouter en tête de l'onglet **Brigade Tech** un panneau récapitulatif moderne et lisible :
  - **Total Heures Journée** : Somme combinée des heures des 3 postes (Poste 1 + Poste 2 + Poste 3).
  - **Nombre Total d'Interventions** : Total d'interventions enregistrées sur la journée.
  - **Détail rapide par poste** : P1 (Matin), P2 (Après-midi), P3 (Nuit) avec leurs heures respectives.
  - **Engins & Machines impactés** : Badge résumant les engins ayant fait l'objet d'un diagnostic ou d'une remise en route.

---

## 3. Plan de vérification
- **Vérification TypeScript & Linting** :
  - Exécuter `tsc --noEmit` pour garantir l'absence d'erreurs de typage.
- **Vérification de la réactivité** :
  - S'assurer que chaque modification de durée (input `Durée (h)`) réactualise instantanément le total du poste et le bloc consolidé sans latence.
