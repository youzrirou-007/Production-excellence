import React, { useState, useEffect, useRef, createContext, useContext } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Check, User, ChevronDown } from 'lucide-react';

// Libellés au pluriel pour l'en-tête « Autres … (recherche globale) ».
const FONCTION_PLURIEL: Record<string, string> = {
  MINEUR: 'mineurs',
  AIDE_MINEUR: 'aides-mineurs',
  BOUTEFEU: 'boutefeux',
  CHEF: 'chefs',
  CONDUCTEUR_ENGIN: "conducteurs d'engin",
  OUVRIER: 'ouvriers',
  TREUILLISTE: 'treuillistes',
};

// Matricules déjà planifiés ailleurs dans la feuille en cours (fourni par la page Planning).
// Dans les suggestions, ces personnes passent en DERNIER : les profils pas encore affectés sont proposés en premier.
export const MobilisedMatriculesContext = createContext<Set<string> | null>(null);

interface MatriculeAutocompleteProps {
  value: string;            // matricule actuel
  onChange: (matricule: string, employee: any | null) => void;
  employees: any[];         // liste personnel
  sector?: string;          // secteur attendu (ex: "Imiter 2")
  fonctions?: string[];     // fonctions attendues (ex: ["CHEF"])
  alternativeFonctions?: string[]; // alternative roles allowed to avoid blockages
  post?: 'Poste 1' | 'Poste 2' | 'Poste 3'; // poste attendu
  placeholder?: string;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  disabled?: boolean;
}

export const MatriculeAutocomplete: React.FC<MatriculeAutocompleteProps> = ({
  value,
  onChange,
  employees,
  sector,
  fonctions,
  alternativeFonctions,
  post,
  placeholder = "Matricule ou nom…",
  onKeyDown,
  disabled = false
}) => {
  const [typed, setTyped] = useState(value || '');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1); // élément surligné pour la navigation clavier
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const mobilised = useContext(MobilisedMatriculesContext);
  // Position fixe du menu (rendu dans <body>) : jamais rogné par un conteneur à défilement, même sur la dernière ligne.
  const [menuPos, setMenuPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxH: number } | null>(null);

  // Toujours appeler la DERNIÈRE version du onChange du parent (le blur retardé gardait une version périmée
  // qui réécrivait d'anciennes lignes et annulait un clic juste fait sur « Ajouter une ligne »).
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const typedRef = useRef(typed);
  useEffect(() => {
    typedRef.current = typed;
  }, [typed]);

  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    setTyped(value || '');
  }, [value]);

  // Réinitialise l'élément surligné à chaque fermeture (évite un index périmé à la réouverture).
  useEffect(() => {
    if (!isOpen) { setHighlightIndex(-1); setMenuPos(null); }
  }, [isOpen]);

  // Adjust direction dynamically depending on proximity to bottom
  useEffect(() => {
    if (!isOpen) return;

    const updateDirection = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const margin = 8;
        const spaceBelow = window.innerHeight - rect.bottom - margin;
        const spaceAbove = rect.top - margin;
        const MENU_H = 240;
        // En bas par défaut ; en haut dès que l'espace en bas ne suffit pas et qu'il y en a plus au-dessus.
        const up = spaceBelow < MENU_H && spaceAbove > spaceBelow;
        const maxH = Math.max(140, Math.min(MENU_H, up ? spaceAbove : spaceBelow));
        const width = Math.max(rect.width, 280);
        const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
        setMenuPos(up
          ? { left, width, bottom: window.innerHeight - rect.top + 4, maxH }
          : { left, width, top: rect.bottom + 4, maxH });
      }
    };

    updateDirection();

    // Listen to scroll events on window & any parent scrollable elements
    window.addEventListener('scroll', updateDirection, true);
    window.addEventListener('resize', updateDirection);

    return () => {
      window.removeEventListener('scroll', updateDirection, true);
      window.removeEventListener('resize', updateDirection);
    };
  }, [isOpen]);

  // Handle outside clicks
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (listRef.current && listRef.current.contains(e.target as Node)) return;
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        // If they click on the scrollbar track of the parent scrollable container,
        // let's avoid closing the dropdown immediately, which gives a horrible UX.
        const target = e.target as HTMLElement;
        if (target && target.closest('.overflow-x-auto')) {
          if (target.classList.contains('overflow-x-auto') || (target.tagName === 'DIV' && target.scrollWidth > target.clientWidth)) {
            // It's a scrollbar click, don't close!
            return;
          }
        }
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Check exact employee match
  const exactEmp = employees.find(
    e => (e.matricule || '').toUpperCase().trim() === typed.toUpperCase().trim()
  );

  const query = typed.trim().toLowerCase();

  // Helper function to check if candidate matches query text
  const matchesText = (emp: any) => {
    if (!query) return true;
    const m = (emp.matricule || '').toLowerCase();
    const nomcomplet = `${emp.nom || ''} ${emp.prenom || ''}`.toLowerCase();
    const prenomnom = `${emp.prenom || ''} ${emp.nom || ''}`.toLowerCase();
    return m.includes(query) || nomcomplet.includes(query) || prenomnom.includes(query);
  };

  // Helper checks for levels of filters
  const matchesFunction = (emp: any) => !fonctions || fonctions.includes(emp.fonction);
  const matchesAlternativeFunction = (emp: any) => !!alternativeFonctions && alternativeFonctions.includes(emp.fonction);
  const matchesAllowedFonctions = (emp: any) => {
    if (!fonctions && !alternativeFonctions) return true;
    return (fonctions?.includes(emp.fonction) || alternativeFonctions?.includes(emp.fonction));
  };
  const matchesSector = (emp: any) => !sector || emp.sector === sector;
  const matchesPost = (emp: any) => !post || emp.currentPost === post;
  const isActive = (emp: any) => emp.status === 'actif';

  // Sort and partition logic
  // 1. Group A (Primary): active, matches function, matches sector, matches post
  const groupA0 = employees.filter(emp => 
    isActive(emp) && matchesFunction(emp) && matchesSector(emp) && matchesPost(emp) && matchesText(emp)
  );

  // 2. Group B: other posts (active, function, sector, but not post)
  const groupB0 = employees.filter(emp => 
    isActive(emp) && matchesFunction(emp) && matchesSector(emp) && !matchesPost(emp) && matchesText(emp)
  );

  // 3. Group C: other sectors & posts (active, function, but not sector)
  const groupC0 = employees.filter(emp => 
    isActive(emp) && matchesFunction(emp) && !matchesSector(emp) && matchesText(emp)
  );

  // 3b. Group Alt: alternative roles (active, matches alternative function)
  const groupAlt0 = employees.filter(emp =>
    isActive(emp) && matchesAlternativeFunction(emp) && matchesText(emp)
  );

  // 4. Group D: other registered workers that match our text query and are inside allowed functions (but not in A, B, C, Alt)
  const groupD = query ? employees.filter(emp => 
    isActive(emp) &&
    matchesText(emp) && 
    matchesAllowedFonctions(emp) &&
    !groupA0.some(x => x.id === emp.id) &&
    !groupB0.some(x => x.id === emp.id) &&
    !groupC0.some(x => x.id === emp.id) &&
    !groupAlt0.some(x => x.id === emp.id)
  ) : [];

  // 5. Groupe E : tous les AUTRES agents actifs dont le nom correspond, quelle que soit leur fonction
  //    (un chef ou un boutefeu fait parfois le travail d'un mineur) — toujours proposés EN DERNIER, jamais bloqués.
  const groupE = query.length >= 2 ? employees.filter(emp =>
    isActive(emp) &&
    matchesText(emp) &&
    !matchesAllowedFonctions(emp)
  ) : [];

  // Déjà planifié ailleurs (hors cette cellule) ? Ces profils passent en dernier dans chaque groupe.
  const isUsedElsewhere = (emp: any) =>
    !!mobilised && mobilised.has((emp.matricule || '').toUpperCase().trim()) &&
    (emp.matricule || '').toUpperCase().trim() !== (value || '').toUpperCase().trim();
  const unusedFirst = (list: any[]) => [...list.filter(e => !isUsedElsewhere(e)), ...list.filter(e => isUsedElsewhere(e))];
  const groupA = unusedFirst(groupA0);
  const groupB = unusedFirst(groupB0);
  const groupC = unusedFirst(groupC0);
  const groupAlt = unusedFirst(groupAlt0);

  // Determine if typed matricule is invalid/absent or inactive
  const hasTypedSomething = typed.trim().length > 0;
  const [rejectedMsg, setRejectedMsg] = useState<string | null>(null);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current); }, []);
  const rejectUnknown = (raw: string) => {
    const t = (raw || '').trim().toUpperCase();
    setTyped(valueRef.current || '');          // retour à la dernière valeur valide
    setRejectedMsg(`« ${t} » refusé : matricule inconnu ou inactif`);
    if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
    rejectTimerRef.current = setTimeout(() => setRejectedMsg(null), 4000);
  };
  const isInvalid = hasTypedSomething && (!exactEmp || exactEmp.status !== 'actif');
  const isValidAndActive = hasTypedSomething && exactEmp && exactEmp.status === 'actif';

  // Selection handler
  const handleSelect = (emp: any) => {
    // refs mises à jour TOUT DE SUITE : Tab/Entrée déplace le focus avant le re-rendu, et le blur doit déjà voir le choix
    typedRef.current = emp.matricule;
    valueRef.current = emp.matricule;
    setTyped(emp.matricule);
    onChange(emp.matricule, emp);
    setIsOpen(false);
    setHighlightIndex(-1);
  };

  // Fait défiler l'élément surligné dans la vue du menu (navigation clavier).
  useEffect(() => {
    if (!isOpen || highlightIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-sugg-index="${highlightIndex}"]`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, isOpen]);

  // Build combined suggestions tree for the dropdown
  // We limit the total suggestions rendered to keep dropdown quick
  const hasPrimarySuggestions = groupA.length > 0;
  const hasOtherRolesGlobal = groupB.length > 0 || groupC.length > 0;
  const hasAlternativeSuggestions = groupAlt.length > 0;
  const hasSecondarySuggestions = hasOtherRolesGlobal || groupD.length > 0 || hasAlternativeSuggestions || groupE.length > 0;

  // Index global (dans suggestionsList) du 1er élément de chaque groupe, pour la navigation clavier.
  // Ordre identique à suggestionsList() : [groupA, groupB, groupC, groupAlt, groupD].
  const countA = Math.min(groupA.length, 8);
  const countBC = Math.min(groupB.length + groupC.length, 10);
  const countAlt = Math.min(groupAlt.length, 6);
  const offsetA = 0;
  const offsetBC = countA;                 // [groupB, groupC] affichés ensemble (slice 10)
  const offsetAlt = countA + countBC;
  const offsetD = offsetAlt + countAlt;
  const offsetE = offsetD + Math.min(groupD.length, 10);
  const hlClass = (globalIdx: number, base: string) =>
    highlightIndex === globalIdx ? `${base} ring-2 ring-inset ring-[#b8860b] bg-amber-50` : base;

  return (
    <div ref={containerRef} className="relative w-full min-w-[140px]">
      <div 
        className={`flex items-center transition-all px-2 py-1 border shadow-xs ${
          disabled 
            ? 'bg-gray-100/80 border-gray-200 text-gray-400 cursor-not-allowed select-none'
            : isInvalid 
              ? 'bg-red-50/50 border-red-400 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-200 bg-white' 
              : isValidAndActive
                ? 'border-emerald-400 focus-within:border-emerald-500 focus-within:ring-1 focus-within:ring-emerald-105 bg-white'
                : 'border-slate-300 focus-within:border-[#8B0000] focus-within:ring-1 focus-within:ring-[#8B0000]/15 bg-white'
        }`}
      >
        <input
          type="text"
          placeholder={placeholder}
          value={typed}
          disabled={disabled}
          onKeyDown={(e) => {
            if (disabled) return;
            const list = suggestionsList();

            // Navigation clavier dans les suggestions (flèches haut/bas + Échap).
            if (e.key === 'ArrowDown') {
              if (list.length > 0) {
                e.preventDefault();
                if (!isOpen) setIsOpen(true);
                setHighlightIndex(prev => (prev + 1) % list.length);
              }
              return;
            }
            if (e.key === 'ArrowUp') {
              if (list.length > 0) {
                e.preventDefault();
                if (!isOpen) setIsOpen(true);
                setHighlightIndex(prev => (prev <= 0 ? list.length - 1 : prev - 1));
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
              // Si un élément est surligné au clavier, on le sélectionne en priorité.
              // Tab garde son déplacement natif vers la case suivante (pas de preventDefault, pas de nav Excel).
              if (isOpen && highlightIndex >= 0 && highlightIndex < list.length) {
                handleSelect(list[highlightIndex]);
                if (!isTab) { e.preventDefault(); if (onKeyDown) onKeyDown(e); }
                return;
              }
              const activeEmps = (employees || []).filter(e => e.status === 'actif');
              const q = typed.trim().toUpperCase();
              const matched = activeEmps.find(
                emp => (emp.matricule || '').toUpperCase().trim() === q ||
                       `${emp.nom || ''} ${emp.prenom || ''}`.toUpperCase().trim() === q ||
                       `${emp.prenom || ''} ${emp.nom || ''}`.toUpperCase().trim() === q
              );
              if (matched) {
                setTyped(matched.matricule);
                onChange(matched.matricule, matched);
                setIsOpen(false);
              } else if (typed.trim() === '') {
                onChange('', null);
                setIsOpen(false);
              } else if (e.key === 'Enter' && list.length > 0) {
                // seule la touche Entrée (ou le clic) choisit le 1er nom proposé ; Tab passe à la case suivante sans choisir
                e.preventDefault();
                handleSelect(list[0]);
              } else if (isTab) {
                setIsOpen(false);
              } else {
                // matricule inconnu : REFUSÉ par la plateforme ; la case reprend sa valeur d'avant et un message l'explique
                rejectUnknown(typed);
                setIsOpen(false);
              }
              // Tab : laisser le navigateur passer à la case suivante ; ne pas déclencher la nav clavier Excel
              if (isTab) return;
            }
            if (onKeyDown) onKeyDown(e);
          }}
          onChange={(e) => {
            if (disabled) return;
            const val = e.target.value;
            setTyped(val);
            setIsOpen(true);

            const activeEmps = (employees || []).filter(e => e.status === 'actif');
            const matched = activeEmps.find(
              emp => (emp.matricule || '').toUpperCase().trim() === val.toUpperCase().trim() ||
                     `${emp.nom || ''} ${emp.prenom || ''}`.toUpperCase().trim() === val.toUpperCase().trim() ||
                     `${emp.prenom || ''} ${emp.nom || ''}`.toUpperCase().trim() === val.toUpperCase().trim()
            );
            if (matched) {
              onChange(matched.matricule, matched);
            }
          }}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onBlur={() => {
            // traité tout de suite (plus de délai de 250 ms) : les propositions se choisissent au « mousedown » sans
            // quitter la case, et un délai pouvait écrire dans la ligne du dessous si une ligne était supprimée entre-temps
            (() => {
              setIsOpen(false);
              const activeEmps = (employees || []).filter(e => e.status === 'actif');
              const q = typedRef.current.trim().toUpperCase();
              const current = (valueRef.current || '').trim().toUpperCase();
              const matched = activeEmps.find(
                emp => (emp.matricule || '').toUpperCase().trim() === q ||
                       `${emp.nom || ''} ${emp.prenom || ''}`.toUpperCase().trim() === q ||
                       `${emp.prenom || ''} ${emp.nom || ''}`.toUpperCase().trim() === q
              );
              if (matched) {
                setTyped(matched.matricule);
                // On ne notifie le parent que si la valeur a RÉELLEMENT changé : un blur sans changement ne doit rien réécrire.
                if ((matched.matricule || '').toUpperCase().trim() !== current) onChangeRef.current(matched.matricule, matched);
              } else {
                if (q === '') {
                  if (current !== '') onChangeRef.current('', null);
                } else if (q !== current) {
                  // matricule inconnu ou inactif : REFUSÉ, jamais enregistré dans la planification
                  rejectUnknown(typedRef.current);
                }
              }
            })();
          }}
          className="w-full font-mono text-[11px] font-bold text-slate-800 bg-transparent outline-none uppercase placeholder-slate-400 py-0.5 disabled:text-gray-400 disabled:cursor-not-allowed"
        />

        {/* Status Indicator Icon */}
        <div className="shrink-0 ml-1 flex items-center gap-1">
          {isInvalid && (
            <AlertCircle className="w-3.5 h-3.5 text-red-500 animate-pulse" title="Absent de l'effectif actif" />
          )}
          {isValidAndActive && (
            <Check className="w-3.5 h-3.5 text-emerald-500" title="Matricule validé actif" />
          )}
          <ChevronDown className="w-3 h-3 text-slate-400" />
        </div>
      </div>

      {rejectedMsg && (
        <span role="alert" className="text-[8.5px] text-red-700 bg-red-50 border border-red-200 rounded px-1 py-0.5 font-extrabold mt-0.5 block">
          {rejectedMsg}
        </span>
      )}
      {isInvalid && !rejectedMsg && (
        <span className="text-[8.5px] text-red-600 font-extrabold tracking-tight mt-0.5 block pl-0.5">
          <AlertCircle className="w-3 h-3 inline-block align-[-2px] mr-0.5" /> Matricule non reconnu ou inactif
        </span>
      )}

      {isOpen && menuPos && (hasPrimarySuggestions || hasSecondarySuggestions) && createPortal(
        <div
          ref={listRef}
          style={{ position: 'fixed', left: menuPos.left, width: menuPos.width, top: menuPos.top, bottom: menuPos.bottom, maxHeight: menuPos.maxH }}
          className="overflow-y-auto bg-white border-2 border-slate-900 shadow-[4px_4px_0px_0px_rgba(20,20,20,1)] z-[9999] divide-y divide-slate-100"
        >
          
          {/* PRIMARY SUGGESTIONS SECTION */}
          {hasPrimarySuggestions && (
            <div>
              <div className="bg-slate-50 px-2 py-1 text-[8.5px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-100 flex justify-between items-center">
                <span>Suggestions prioritaires</span>
                {sector && <span className="text-slate-400 text-[8px]">Secteur: {sector}</span>}
              </div>
              {groupA.slice(0, 8).map((emp, i) => (
                <button
                  key={`prim-${emp.id}`}
                  type="button"
                  data-sugg-index={offsetA + i}
                  onMouseEnter={() => setHighlightIndex(offsetA + i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(emp);
                  }}
                  className={hlClass(offsetA + i, "w-full text-left px-2.5 py-1.5 hover:bg-emerald-50 transition-colors flex items-center justify-between text-[11px] group")}
                >
                  <div className="truncate pr-2">
                    <div className="font-bold text-slate-900 uppercase truncate flex items-center gap-1.5">
                      <User className="w-3 h-3 text-emerald-600 shrink-0" />
                      {emp.nom} {emp.prenom}
                    </div>
                    <div className="text-[9px] text-slate-500 font-medium">
                      {emp.fonction} • {emp.sector} • <span className="text-emerald-700 font-bold">{emp.currentPost}</span>{isUsedElsewhere(emp) && <span className="ml-1.5 text-[8px] font-black text-amber-700 bg-amber-100 border border-amber-200 px-1 rounded uppercase">déjà planifié</span>}
                    </div>
                  </div>
                  <span className="font-mono text-[10px] font-black bg-slate-100 group-hover:bg-emerald-100 text-slate-600 group-hover:text-emerald-800 px-1.5 py-0.5 rounded shrink-0">
                    {emp.matricule}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* OTHER PRIMARY ROLE EMPLOYEES (Global search before alternative functions) */}
          {hasOtherRolesGlobal && (
            <div>
              <div className="bg-slate-100/90 px-2 py-1 text-[8.5px] font-black text-slate-600 uppercase tracking-wider border-b border-slate-100">
                <span>Autres {fonctions ? fonctions.map(f => FONCTION_PLURIEL[f] ?? f.toLowerCase()).join(' / ') : 'profils'} (recherche globale)</span>
              </div>
              {unusedFirst([...groupB, ...groupC]).slice(0, 10).map((emp, i) => (
                <button
                  key={`other-prim-${emp.id}`}
                  type="button"
                  data-sugg-index={offsetBC + i}
                  onMouseEnter={() => setHighlightIndex(offsetBC + i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(emp);
                  }}
                  className={hlClass(offsetBC + i, "w-full text-left px-2.5 py-1.5 hover:bg-slate-100 transition-colors flex items-center justify-between text-[11px] group")}
                >
                  <div className="truncate pr-2 opacity-90 group-hover:opacity-100">
                    <div className="font-bold text-slate-700 group-hover:text-slate-900 uppercase truncate">
                      {emp.nom} {emp.prenom} {emp.status !== 'actif' && ' (INACTIF)'}
                    </div>
                    <div className="text-[9px] text-slate-500 font-medium">
                      {emp.fonction} • {emp.sector || 'Sans Secteur'} • <span className="text-slate-500">{emp.currentPost || 'Pas de poste'}</span>{isUsedElsewhere(emp) && <span className="ml-1.5 text-[8px] font-black text-amber-700 bg-amber-100 border border-amber-200 px-1 rounded uppercase">déjà planifié</span>}
                    </div>
                  </div>
                  <span className="font-mono text-[9.5px] font-black bg-slate-50 group-hover:bg-slate-200 text-slate-500 px-1.5 py-0.5 rounded shrink-0">
                    {emp.matricule}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* ALTERNATIVE SUGGESTIONS SECTION (Lower priority) */}
          {hasAlternativeSuggestions && (
            <div>
              <div className="bg-amber-50 px-2 py-1 text-[8.5px] font-black text-amber-800 uppercase tracking-wider border-b border-amber-100 flex justify-between items-center">
                <span>Alternatives acceptées ({alternativeFonctions ? alternativeFonctions.join('/') : 'Aide-Mineur'})</span>
              </div>
              {groupAlt.slice(0, 6).map((emp, i) => (
                <button
                  key={`alt-${emp.id}`}
                  type="button"
                  data-sugg-index={offsetAlt + i}
                  onMouseEnter={() => setHighlightIndex(offsetAlt + i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(emp);
                  }}
                  className={hlClass(offsetAlt + i, "w-full text-left px-2.5 py-1.5 hover:bg-amber-50/50 transition-colors flex items-center justify-between text-[11px] group")}
                >
                  <div className="truncate pr-2">
                    <div className="font-bold text-amber-900 uppercase truncate flex items-center gap-1.5">
                      <User className="w-3 h-3 text-amber-600 shrink-0" />
                      {emp.nom} {emp.prenom}
                    </div>
                    <div className="text-[9px] text-amber-700/80 font-medium">
                      {emp.fonction} • {emp.sector || 'SMI'} • <span className="text-slate-500">{emp.currentPost || 'Libre'}</span>{isUsedElsewhere(emp) && <span className="ml-1.5 text-[8px] font-black text-amber-700 bg-amber-100 border border-amber-200 px-1 rounded uppercase">déjà planifié</span>}
                    </div>
                  </div>
                  <span className="font-mono text-[9.5px] font-black bg-amber-100 group-hover:bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded shrink-0">
                    {emp.matricule}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* OTHER DEVIANT/REGISTERED SUPPORT WORKERS */}
          {groupD.length > 0 && (
            <div>
              <div className="bg-slate-50 px-2 py-1 text-[8.5px] font-black text-slate-400 uppercase tracking-wider border-b border-slate-100">
                <span>Autres profils d'appui enregistrés</span>
              </div>
              {groupD.slice(0, 10).map((emp, i) => (
                <button
                  key={`sec-${emp.id}`}
                  type="button"
                  data-sugg-index={offsetD + i}
                  onMouseEnter={() => setHighlightIndex(offsetD + i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(emp);
                  }}
                  className={hlClass(offsetD + i, "w-full text-left px-2.5 py-1.5 hover:bg-slate-50 transition-colors flex items-center justify-between text-[11px] group")}
                >
                  <div className="truncate pr-2 opacity-75 group-hover:opacity-100">
                    <div className="font-bold text-slate-600 group-hover:text-slate-800 uppercase truncate">
                      {emp.nom} {emp.prenom}
                    </div>
                    <div className="text-[9px] text-slate-400 font-medium">
                      {emp.fonction}
                    </div>
                  </div>
                  <span className="font-mono text-[9.5px] font-black bg-slate-50 group-hover:bg-slate-200 text-slate-500 px-1.5 py-0.5 rounded shrink-0">
                    {emp.matricule}
                  </span>
                </button>
              ))}
            </div>
          )}
          {/* AUTRES AGENTS, toutes fonctions (chef, boutefeu…) : en dernier */}
          {groupE.length > 0 && (
            <div>
              <div className="bg-slate-50 px-2 py-1 text-[8.5px] font-black text-slate-500 uppercase tracking-wider border-b border-slate-100">
                <span>Autres agents (toutes fonctions)</span>
              </div>
              {groupE.slice(0, 8).map((emp, i) => (
                <button
                  key={`all-${emp.id}`}
                  type="button"
                  data-sugg-index={offsetE + i}
                  onMouseEnter={() => setHighlightIndex(offsetE + i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(emp);
                  }}
                  className={hlClass(offsetE + i, "w-full text-left px-2.5 py-1.5 hover:bg-slate-50 transition-colors flex items-center justify-between text-[11px] group")}
                >
                  <div className="truncate pr-2 opacity-80 group-hover:opacity-100">
                    <div className="font-bold text-slate-600 group-hover:text-slate-800 uppercase truncate">
                      {emp.nom} {emp.prenom}
                    </div>
                    <div className="text-[9px] text-slate-400 font-medium">
                      {emp.fonction} • {emp.sector || 'Sans secteur'}{isUsedElsewhere(emp) && <span className="ml-1.5 text-[8px] font-black text-amber-700 bg-amber-100 border border-amber-200 px-1 rounded uppercase">déjà planifié</span>}
                    </div>
                  </div>
                  <span className="font-mono text-[9.5px] font-black bg-slate-50 group-hover:bg-slate-200 text-slate-500 px-1.5 py-0.5 rounded shrink-0">
                    {emp.matricule}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );

  // Liste aplatie EXACTEMENT dans l'ordre et les limites affichés à l'écran, pour que la navigation
  // clavier (highlightIndex) pointe toujours sur une suggestion réellement visible.
  function suggestionsList() {
    return [
      ...groupA.slice(0, 8),
      ...unusedFirst([...groupB, ...groupC]).slice(0, 10),
      ...groupAlt.slice(0, 6),
      ...groupD.slice(0, 10),
      ...groupE.slice(0, 8),
    ];
  }
};
