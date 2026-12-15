import React from 'react';

/** Déplacé tel quel depuis src/pages/Planning.tsx (composant Planning, découpage étape 4) : corps identique mot pour mot. */
export const handleKeyDown = (e: React.KeyboardEvent<any>) => {
    const isEnter = e.key === 'Enter';
    const isTab = e.key === 'Tab';
    const isArrowUp = e.key === 'ArrowUp';
    const isArrowDown = e.key === 'ArrowDown';
    const isArrowLeft = e.key === 'ArrowLeft';
    const isArrowRight = e.key === 'ArrowRight';

    if (!isEnter && !isTab && !isArrowUp && !isArrowDown && !isArrowLeft && !isArrowRight) {
      return; 
    }
    // Tab / Maj+Tab : déplacement natif du navigateur (comme dans le Registre). L'ancien code les enfermait
    // dans le <tbody> courant : impossible de sortir vers les boutons ou le poste suivant.
    if (isTab) return;

    // En-tête de secteur (Chef / Boutefeu) : une grande cellule (colSpan) → Entrée et flèches passent d'un champ à l'autre
    {
      const hdrInput = e.target as HTMLElement;
      const hdrTd = hdrInput?.closest?.('td') as HTMLTableCellElement | null;
      if (hdrTd && hdrTd.colSpan > 1 && !(hdrInput instanceof HTMLTextAreaElement)) {
        const fields = Array.from(hdrTd.querySelectorAll('input:not([disabled]), select:not([disabled])')) as HTMLElement[];
        const at = fields.indexOf(hdrInput);
        if (at !== -1) {
          const forward = isEnter || isArrowDown || isArrowRight;
          if ((isArrowLeft || isArrowRight) && hdrInput instanceof HTMLInputElement && hdrInput.value &&
              hdrInput.selectionStart !== (isArrowRight ? hdrInput.value.length : 0)) return;
          const nxt = fields[at + (forward ? 1 : -1)];
          if (nxt) {
            e.preventDefault();
            nxt.focus();
            if (nxt instanceof HTMLInputElement) nxt.select();
          }
          return;
        }
      }
    }

    const currentInput = e.target as HTMLInputElement | HTMLSelectElement;
    if (!currentInput) return;

    // Support number increments with arrow keys ONLY if it's a number type, unless we explicitly want Row navigation
    const isNumberInput = currentInput instanceof HTMLInputElement && currentInput.type === 'number';
    if (isNumberInput && (isArrowUp || isArrowDown)) {
      if (!e.shiftKey) {
        return;
      }
    }

    // Fast coordinate table grid resolution
    const currentTd = currentInput.closest('td');
    const currentTr = currentInput.closest('tr');
    const table = currentTr?.closest('table');

    if (currentTd && currentTr && table) {
      // Arrow keys/Enter/Tab grid cell navigation
      const trList = Array.from(table.querySelectorAll('tbody tr')) as HTMLTableRowElement[];
      const rowIndex = trList.indexOf(currentTr);
      const colCells = Array.from(currentTr.querySelectorAll('td')) as HTMLTableCellElement[];
      const colIndex = colCells.indexOf(currentTd);

      if (isArrowDown || isEnter) {
        e.preventDefault();
        let nextRowIndex = rowIndex + 1;
        while (nextRowIndex < trList.length) {
          const nextTr = trList[nextRowIndex];
          const nextTdList = Array.from(nextTr.querySelectorAll('td')) as HTMLTableCellElement[];
          const nextTd = nextTdList[colIndex];
          if (nextTd) {
            const tgt = nextTd.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              break;
            }
          }
          nextRowIndex++;
        }
        return;
      } else if (isArrowUp) {
        e.preventDefault();
        let prevRowIndex = rowIndex - 1;
        while (prevRowIndex >= 0) {
          const prevTr = trList[prevRowIndex];
          const prevTdList = Array.from(prevTr.querySelectorAll('td')) as HTMLTableCellElement[];
          const prevTd = prevTdList[colIndex];
          if (prevTd) {
            const tgt = prevTd.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              break;
            }
          }
          prevRowIndex--;
        }
        return;
      } else if (isArrowRight) {
        const shouldMove = currentInput instanceof HTMLSelectElement || isNumberInput ||
                           (currentInput instanceof HTMLInputElement && 
                            (!currentInput.value || currentInput.selectionStart === currentInput.value.length));
        if (shouldMove) {
          e.preventDefault();
          let nextColIndex = colIndex + 1;
          while (nextColIndex < colCells.length) {
            const nextTd = colCells[nextColIndex];
            const tgt = nextTd?.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              break;
            }
            nextColIndex++;
          }
        }
        return;
      } else if (isArrowLeft) {
        const shouldMove = currentInput instanceof HTMLSelectElement || isNumberInput ||
                           (currentInput instanceof HTMLInputElement && 
                            (!currentInput.value || currentInput.selectionStart === 0));
        if (shouldMove) {
          e.preventDefault();
          let prevColIndex = colIndex - 1;
          while (prevColIndex >= 0) {
            const prevTd = colCells[prevColIndex];
            const tgt = prevTd?.querySelector('input:not([disabled]), select:not([disabled])') as HTMLInputElement | HTMLSelectElement;
            if (tgt) {
              tgt.focus();
              if (tgt instanceof HTMLInputElement) tgt.select();
              break;
            }
            prevColIndex--;
          }
        }
        return;
      }
    }

    // Standard linear sequential input transition if not in structure or for Tab / Shift+Tab keys
    if (isTab || isEnter || isArrowDown || isArrowUp) {
      e.preventDefault();
      const container = currentInput.closest('[data-card-container="true"]') || currentInput.closest('tbody') || currentInput.closest('table') || document.body;
      const inputs = Array.from(
        container.querySelectorAll('input:not([disabled]), select:not([disabled])')
      ) as HTMLElement[];
      const idx = inputs.indexOf(currentInput);
      if (idx !== -1) {
        const isReverse = e.shiftKey || isArrowUp;
        const nextIdx = isReverse ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < inputs.length) {
          inputs[nextIdx].focus();
          if (inputs[nextIdx] instanceof HTMLInputElement) {
            (inputs[nextIdx] as HTMLInputElement).select();
          }
        }
      }
    }
  };
