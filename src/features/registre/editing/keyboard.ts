import React from 'react';


export interface FocusCellDeps {
  FOCUSABLE: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const focusCell = (deps: FocusCellDeps, el: Element | null | undefined) => {
  const { FOCUSABLE } = deps;
  
    const tgt = el?.querySelector(FOCUSABLE) as HTMLInputElement | HTMLSelectElement | null;
    if (!tgt) return false;
    tgt.focus();
    if (tgt instanceof HTMLInputElement) tgt.select();
    return true;
  };

export interface HandleKeyDownDeps {
  FOCUSABLE: any;
  focusCell: any;
}

/** Déplacé tel quel depuis src/pages/Production.tsx (composant Production, découpage étape 4) : corps identique mot pour mot ; les variables du composant qu'il lit sont passées dans `deps`, sous le même nom. */
export const handleKeyDown = (deps: HandleKeyDownDeps, e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
  const { FOCUSABLE, focusCell } = deps;
  
    const isEnter = e.key === 'Enter';
    const isUp = e.key === 'ArrowUp';
    const isDown = e.key === 'ArrowDown';
    const isLeft = e.key === 'ArrowLeft';
    const isRight = e.key === 'ArrowRight';
    if (!isEnter && !isUp && !isDown && !isLeft && !isRight) return;

    const input = e.target as HTMLElement;
    if (!input || input instanceof HTMLTextAreaElement) return; // zone de texte : les flèches restent au texte

    const isNumber = input instanceof HTMLInputElement && input.type === 'number';
    if (isNumber && (isUp || isDown) && !e.shiftKey) return; // la flèche change la valeur du nombre

    const td = input.closest('td');
    const tr = input.closest('tr');
    const table = tr?.closest('table');

    // En-tête de secteur (Chef / Boutefeu / Adjoint) : une seule grande cellule (colSpan) → on passe d'un champ à l'autre
    // à l'intérieur de cette cellule, sinon Entrée et les flèches restaient bloquées.
    if (td && (td as HTMLTableCellElement).colSpan > 1) {
      const fields = Array.from(td.querySelectorAll(FOCUSABLE)) as HTMLElement[];
      const at = fields.indexOf(input);
      if (at === -1) return;
      const forward = isEnter || isDown || isRight;
      if (!forward && !(isUp || isLeft)) return;
      if ((isLeft || isRight) && input instanceof HTMLInputElement && input.value &&
          input.selectionStart !== (isRight ? input.value.length : 0)) return; // curseur encore dans le texte
      const nxt = fields[at + (forward ? 1 : -1)];
      if (nxt) {
        e.preventDefault();
        nxt.focus();
        if (nxt instanceof HTMLInputElement) nxt.select();
      }
      return;
    }

    if (td && tr && table) {
      const rows = Array.from(table.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
      const rowIndex = rows.indexOf(tr as HTMLTableRowElement);
      const cells = Array.from(tr.querySelectorAll('td')) as HTMLTableCellElement[];
      const colIndex = cells.indexOf(td as HTMLTableCellElement);

      if (isDown || isEnter || isUp) {
        e.preventDefault();
        const step = isUp ? -1 : 1;
        for (let r = rowIndex + step; r >= 0 && r < rows.length; r += step) {
          const cell = Array.from(rows[r].querySelectorAll('td'))[colIndex];
          if (focusCell(cell)) break;
        }
        return;
      }

      // Gauche / droite : seulement quand le curseur est au bout du texte (ou dans une liste / un nombre).
      const atEdge = input instanceof HTMLSelectElement || isNumber ||
        (input instanceof HTMLInputElement && (!input.value || input.selectionStart === (isRight ? input.value.length : 0)));
      if (!atEdge) return;
      e.preventDefault();
      const step = isRight ? 1 : -1;
      for (let c = colIndex + step; c >= 0 && c < cells.length; c += step) {
        if (focusCell(cells[c])) break;
      }
      return;
    }

    // Fiches (hors tableau) : Entrée passe au champ suivant.
    if (isEnter) {
      e.preventDefault();
      const cardElement = input.closest('[data-card-container]');
      if (cardElement) {
        const focusables = Array.from(cardElement.querySelectorAll('input, select, button')) as HTMLElement[];
        const currentIndex = focusables.indexOf(input);
        if (currentIndex !== -1) {
          for (let nextIndex = currentIndex + 1; nextIndex < focusables.length; nextIndex++) {
            const nextEl = focusables[nextIndex];
            if ((nextEl.tagName === 'INPUT' || nextEl.tagName === 'SELECT') && !(nextEl as any).disabled && !(nextEl as any).readOnly) {
              nextEl.focus();
              if (nextEl.tagName === 'INPUT') (nextEl as HTMLInputElement).select?.();
              break;
            }
          }
        }
      }
    }
  };
