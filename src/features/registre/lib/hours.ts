export interface StandardizeHoursDeps {
  getPostState: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const standardizeHours = (deps: StandardizeHoursDeps, postName: string) => {
  const { getPostState } = deps;
  
    let start = '07:00';
    let end = '14:00';
    if (postName === 'Poste 1') { start = '07:00'; end = '14:00'; }
    else if (postName === 'Poste 2') { start = '15:00'; end = '22:00'; }
    else if (postName === 'Poste 3') { start = '23:00'; end = '06:00'; }

    const { setMinageRows, setDeblayageRows, setExtractionRows } = getPostState(postName);

    // Ne remplit QUE les heures vides : on ne doit jamais écraser des heures réelles déjà saisies
    // (en Déblayage ou Extraction notamment), même si le bouton n'est visible que dans l'onglet Minage.
    const fill = (row: any) => {
      const hasStart = String(row?.reel?.startTime || '').trim();
      const hasEnd = String(row?.reel?.endTime || '').trim();
      return { ...row, reel: { ...row.reel, startTime: hasStart ? row.reel.startTime : start, endTime: hasEnd ? row.reel.endTime : end } };
    };
    setMinageRows(prev => prev.map(fill));
    setDeblayageRows(prev => prev.map(fill));
    setExtractionRows(prev => prev.map(fill));
  };
