/* Déplacé tel quel depuis src/pages/Production.tsx (découpage, étape 3) : aucun changement de logique. */
import React, { useState, useEffect, useRef } from 'react';

// ----------------------------------------------------
// SMART REUSABLE COMPONENT FOR EMPLOYEE SELECTION & ALERTS
// ----------------------------------------------------
export interface EmployeeCellProps {
  matricule: string;
  name?: string;
  onChange: (mat: string, resolvedName: string) => void;
  employees: any[];
  placeholder?: string;
  hideNameLabel?: boolean;
  /** Matricule PLANIFIÉ à cette place : s'il diffère du réalisé, la cellule affiche « Remplace : NOM (matricule) ». */
  plannedMatricule?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  disabled?: boolean;
}

export const EmployeeCell: React.FC<EmployeeCellProps> = ({ matricule, onChange, employees, placeholder = "Matricule...", onKeyDown, disabled = false, plannedMatricule }) => {
  const [typed, setTyped] = React.useState(matricule || '');
  // Hors saisie, la cellule affiche le NOM de la personne (le matricule reste visible à droite) ; au clic, on tape un nom ou un matricule.
  const [focused, setFocused] = React.useState(false);
  const [isOpen, setIsOpen] = React.useState(false);
  const [highlightIndex, setHighlightIndex] = React.useState(-1); // navigation clavier
  const [direction, setDirection] = React.useState<'up' | 'down'>('down');
  const containerRef = React.useRef<HTMLDivElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);

  const typedRef = React.useRef(typed);
  React.useEffect(() => {
    typedRef.current = typed;
  }, [typed]);

  const matriculeRef = React.useRef(matricule);
  React.useEffect(() => {
    matriculeRef.current = matricule;
  }, [matricule]);

  // Toujours la DERNIÈRE fonction onChange : le délai de 250 ms du blur ne doit jamais rappeler une version périmée
  // (ligne supprimée ou déplacée entre-temps).
  const onChangeRef = React.useRef(onChange);
  onChangeRef.current = onChange;

  React.useEffect(() => {
    setTyped(matricule || '');
  }, [matricule]);

  React.useEffect(() => {
    if (!isOpen) setHighlightIndex(-1);
  }, [isOpen]);

  // Ouvre le menu vers le HAUT quand l'espace sous le champ est insuffisant (lignes du bas).
  React.useEffect(() => {
    if (!isOpen) return;
    const update = () => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      const MENU_H = 180; // max-h-36 ≈ 144px + marge
      setDirection(spaceBelow < MENU_H && spaceAbove > spaceBelow ? 'up' : 'down');
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [isOpen]);

  // Only consider active employees for the search list!
  const activeEmps = React.useMemo(() => {
    return (employees || []).filter(e => e.status === 'actif');
  }, [employees]);

  // Try to find exact match in active list or by matching the typed value
  const exactEmp = React.useMemo(() => {
    const q = typed.trim().toUpperCase();
    if (!q) return null;
    // Toute la liste (actifs ET anciens) : un ancien registre où figure un salarié parti depuis reste valide.
    return (employees || []).find(
      e => (e.matricule || '').toUpperCase().trim() === q ||
           `${e.nom || ''} ${e.prenom || ''}`.toUpperCase().trim() === q ||
           `${e.prenom || ''} ${e.nom || ''}`.toUpperCase().trim() === q
    );
  }, [typed, employees]);

  const query = typed.trim().toLowerCase();

  // Filter active employees matching query
  const suggestions = React.useMemo(() => {
    if (!query || exactEmp) return [];
    return activeEmps.filter(emp => {
      const m = (emp.matricule || '').toLowerCase();
      const fullName = `${emp.nom || ''} ${emp.prenom || ''}`.toLowerCase();
      const reverseFullName = `${emp.prenom || ''} ${emp.nom || ''}`.toLowerCase();
      return m.includes(query) || fullName.includes(query) || reverseFullName.includes(query);
    });
  }, [query, exactEmp, activeEmps]);

  const [rejectedMsg, setRejectedMsg] = useState<string | null>(null);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current); }, []);
  const rejectUnknown = (raw: string) => {
    const t = (raw || '').trim().toUpperCase();
    setTyped(matriculeRef.current || '');
    setRejectedMsg(`« ${t} » refusé : matricule inconnu ou inactif`);
    if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
    rejectTimerRef.current = setTimeout(() => setRejectedMsg(null), 4000);
  };
  // inconnu de la base RH : signalé en permanence hors saisie (et pendant la saisie quand plus rien ne correspond)
  const isInvalid = typed.trim().length > 0 && !exactEmp && (!focused || suggestions.length === 0);

  const handleSelect = (emp: any) => {
    // refs mises à jour TOUT DE SUITE : Tab/Entrée déplace le focus avant le re-rendu, et le blur doit déjà voir le choix
    typedRef.current = emp.matricule;
    matriculeRef.current = emp.matricule;
    setTyped(emp.matricule);
    onChange(emp.matricule, `${emp.nom} ${emp.prenom}`);
    setIsOpen(false);
    setHighlightIndex(-1);
  };

  const visibleSuggestions = suggestions.slice(0, 10);

  // Fait défiler l'élément surligné dans la vue (navigation clavier).
  React.useEffect(() => {
    if (!isOpen || highlightIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-sugg-index="${highlightIndex}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, isOpen]);

  return (
    <div ref={containerRef} className="relative w-full min-w-[130px]">
      <div className={`flex items-center transition-all px-1 py-0.5 border rounded ${disabled ? 'bg-slate-50 border-slate-200 opacity-80 cursor-not-allowed' : isInvalid ? 'border-red-500 bg-red-50/70 border-2' : 'border-slate-200 focus-within:border-sky-400 focus-within:ring-1 focus-within:ring-sky-400'} has-[:disabled]:bg-slate-50 has-[:disabled]:border-slate-200 has-[:disabled]:opacity-80 has-[:disabled]:cursor-not-allowed`}>
        <input
          type="text"
          placeholder={placeholder}
          value={!focused && exactEmp ? `${exactEmp.nom || ''} ${exactEmp.prenom || ''}`.trim() || typed : typed}
          title={exactEmp ? `${exactEmp.nom || ''} ${exactEmp.prenom || ''} — ${exactEmp.matricule}${exactEmp.fonction ? ` (${exactEmp.fonction})` : ''}` : undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              if (visibleSuggestions.length > 0) {
                e.preventDefault();
                if (!isOpen) setIsOpen(true);
                setHighlightIndex(prev => (prev + 1) % visibleSuggestions.length);
              } else if (onKeyDown) {
                onKeyDown(e); // aucune suggestion : la flèche déplace vers la ligne suivante
              }
              return;
            }
            if (e.key === 'ArrowUp') {
              if (visibleSuggestions.length > 0) {
                e.preventDefault();
                if (!isOpen) setIsOpen(true);
                setHighlightIndex(prev => (prev <= 0 ? visibleSuggestions.length - 1 : prev - 1));
              } else if (onKeyDown) {
                onKeyDown(e); // aucune suggestion : la flèche déplace vers la ligne précédente
              }
              return;
            }
            if (e.key === 'Escape') {
              setIsOpen(false);
              setHighlightIndex(-1);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              const isTab = e.key === 'Tab';
              // Élément surligné au clavier prioritaire : on le choisit.
              // Tab garde son déplacement natif vers la case suivante (on ne bloque pas, on n'appelle pas la nav Excel).
              if (isOpen && highlightIndex >= 0 && highlightIndex < visibleSuggestions.length) {
                handleSelect(visibleSuggestions[highlightIndex]);
                if (!isTab) { e.preventDefault(); if (onKeyDown) onKeyDown(e); }
                return;
              }
              // inactif (statut ≠ « actif ») : accepté seulement s'il est DÉJÀ la valeur enregistrée de la case
              const exactOk = !!exactEmp && (exactEmp.status === 'actif' || (exactEmp.matricule || '').toUpperCase().trim() === (matriculeRef.current || '').trim().toUpperCase());
              if (exactEmp && exactOk) {
                handleSelect(exactEmp);
              } else if (exactEmp) {
                // inactif saisi : REFUSÉ (Entrée ici ; Tab est refusé par onBlur juste après)
                if (!isTab) rejectUnknown(typed);
                setIsOpen(false);
              } else if (typed.trim() === '') {
                onChange('', '');
                setIsOpen(false);
              } else if (e.key === 'Enter' && visibleSuggestions.length > 0) {
                // Seule la touche Entrée (ou le clic) choisit le 1er nom proposé ; Tab passe à la case suivante sans choisir.
                handleSelect(visibleSuggestions[0]);
              } else if (isTab) {
                setIsOpen(false);
              } else {
                // matricule inconnu : REFUSÉ, la case reprend sa valeur d'avant
                rejectUnknown(typed);
                setIsOpen(false);
              }
              // Tab : laisser le navigateur passer à la case suivante ; ne pas déclencher la nav clavier Excel
              if (isTab) return;
            }
            if (onKeyDown) onKeyDown(e);
          }}
          disabled={disabled}
          onChange={(e) => {
            if (disabled) return;
            const val = e.target.value;
            setTyped(val);
            setIsOpen(true);
            
            const matched = activeEmps.find(
              emp => (emp.matricule || '').toUpperCase().trim() === val.toUpperCase().trim() ||
                     `${emp.nom || ''} ${emp.prenom || ''}`.toUpperCase().trim() === val.toUpperCase().trim() ||
                     `${emp.prenom || ''} ${emp.nom || ''}`.toUpperCase().trim() === val.toUpperCase().trim()
            );
            if (matched) {
              onChange(matched.matricule, `${matched.nom} ${matched.prenom}`);
            }
          }}
          onFocus={(e) => {
            setFocused(true);
            const el = e.currentTarget;
            requestAnimationFrame(() => { try { el.select(); } catch { /* champ retiré */ } });
            if (!disabled) setIsOpen(true);
          }}
          onBlur={() => {
            setFocused(false);
            // traité tout de suite (plus de délai) : les propositions se choisissent au « mousedown » sans quitter la case
            (() => {
              setIsOpen(false);
              const q = typedRef.current.trim().toUpperCase();
              const current = (matriculeRef.current || '').trim().toUpperCase();
              const matched = (employees || []).find(
                emp => (emp.matricule || '').toUpperCase().trim() === q ||
                       `${emp.nom || ''} ${emp.prenom || ''}`.toUpperCase().trim() === q ||
                       `${emp.prenom || ''} ${emp.nom || ''}`.toUpperCase().trim() === q
              );
              // inactif (statut ≠ « actif ») : REFUSÉ à la saisie, comme en Planification. Seule exception : la valeur DÉJÀ enregistrée dans la case (ancien registre) reste telle quelle.
              const matchedOk = !!matched && (matched.status === 'actif' || (matched.matricule || '').toUpperCase().trim() === current);
              if (matched && matchedOk) {
                setTyped(matched.matricule);
                // rien ne change : on ne réécrit pas la ligne
                if ((matched.matricule || '').toUpperCase().trim() !== current) onChangeRef.current(matched.matricule, `${matched.nom} ${matched.prenom}`);
              } else {
                if (q === '') {
                  if (current !== '') onChangeRef.current('', '');
                } else if (q !== current) {
                  // matricule inconnu ou inactif : REFUSÉ, jamais écrit dans le registre
                  rejectUnknown(q);
                }
              }
            })();
          }}
          className={`w-full min-w-0 text-[10px] font-bold text-slate-800 bg-transparent py-0.5 px-1 outline-none placeholder-slate-500 truncate ${!focused && exactEmp ? '' : 'font-mono uppercase'}`}
        />
        {exactEmp && !focused && (
          <span className="text-[8.5px] font-mono font-black bg-slate-100 text-slate-500 px-1 rounded shrink-0">
            {exactEmp.matricule}
          </span>
        )}
      </div>

      {rejectedMsg && (
        <div role="alert" className="text-[8px] text-red-800 bg-red-50 border border-red-200 font-extrabold mt-0.5 truncate px-1 py-0.5 rounded" title={rejectedMsg}>
          {rejectedMsg}
        </div>
      )}
      {isInvalid && !rejectedMsg && (
        <div className="text-[8px] text-red-800 bg-red-50 border border-red-200 font-extrabold mt-0.5 truncate px-1 py-0.5 rounded flex items-center gap-1 select-none">
          <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0 inline-block"></span>
          <span className="truncate">Matricule inconnu</span>
        </div>
      )}
      {exactEmp && exactEmp.status !== 'actif' && !focused && (
        <div className="text-[8px] text-slate-600 bg-slate-100 border border-slate-200 font-bold mt-0.5 truncate px-1 py-0.5 rounded select-none" title="Ce salarié n'est plus dans l'effectif actif">
          Hors effectif actif
        </div>
      )}

      {isOpen && visibleSuggestions.length > 0 && (
        <div ref={listRef} className={`absolute left-0 right-0 max-h-36 overflow-y-auto bg-white border border-slate-200 shadow-xl rounded z-50 divide-y divide-slate-100 ${direction === 'up' ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
          {visibleSuggestions.map((emp, i) => {
            const empName = `${emp.nom} ${emp.prenom}`;
            return (
              <button
                key={emp.id || emp.matricule}
                type="button"
                data-sugg-index={i}
                onMouseEnter={() => setHighlightIndex(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(emp);
                }}
                className={`w-full text-left px-2 py-1 transition-colors flex items-center justify-between text-[10px] ${highlightIndex === i ? 'bg-amber-50 ring-2 ring-inset ring-[#b8860b]' : 'hover:bg-sky-50'}`}
              >
                <div className="font-bold flex flex-col truncate pr-1">
                  <span className="text-slate-800 uppercase truncate">{empName}</span>
                  <span className="text-[8px] text-slate-400 uppercase tracking-wider">{emp.fonction}</span>
                </div>
                <span className="font-mono text-[9px] font-black bg-slate-100 px-1 rounded text-slate-500 shrink-0">
                  {emp.matricule}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {(() => {
        const pm = (plannedMatricule || '').trim().toUpperCase();
        const cur = (matricule || '').trim().toUpperCase();
        if (!pm || pm === cur) return null;
        const pe = (employees || []).find(e => (e.matricule || '').trim().toUpperCase() === pm);
        const pName = pe ? `${pe.nom || ''} ${pe.prenom || ''}`.trim() : '';
        return (
          <div className="text-[8.5px] text-amber-800 bg-amber-50 border border-amber-200 font-bold mt-0.5 truncate px-1 py-px rounded" title={`Planifié : ${pName ? `${pName} ` : ''}(${pm})`}>
            {cur ? 'Remplace' : 'Planifié'} : {pName ? `${pName} ` : ''}({pm})
          </div>
        );
      })()}
    </div>
  );
};
