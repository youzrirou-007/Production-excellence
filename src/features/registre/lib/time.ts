/* Déplacé tel quel depuis src/pages/Production.tsx (découpage, étape 3) : aucun changement de logique. */

export function calculateDuration(startTime: string, endTime: string): number {
  if (!startTime || !endTime) return 0;
  const s = startTime.trim();
  const e = endTime.trim();
  const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
  if (!timeRegex.test(s) || !timeRegex.test(e)) return 0;
  
  const [startH, startM] = s.split(':').map(Number);
  const [endH, endM] = e.split(':').map(Number);
  
  if (isNaN(startH) || isNaN(startM) || isNaN(endH) || isNaN(endM)) return 0;
  
  let startMinutes = startH * 60 + startM;
  let endMinutes = endH * 60 + endM;
  
  if (endMinutes < startMinutes) {
    endMinutes += 24 * 60;
  }
  
  const durationMinutes = endMinutes - startMinutes;
  return durationMinutes / 60;
}

