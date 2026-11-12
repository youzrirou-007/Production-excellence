import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { BookOpen, Compass, ChevronRight, ChevronLeft, Search, Info, Printer } from 'lucide-react';

import { HoleInfo } from './TechniqueMiniere/types';

import { PLATFORM_SECTIONS, TRADE_PLAIN_SECTIONS } from './TutorielSteps/GuidePlateforme';
import { Step1Welcome } from './TutorielSteps/Step1Welcome';
import { Step2StandardGabarit } from './TutorielSteps/Step2StandardGabarit';
import { Step3PrecisionForage } from './TutorielSteps/Step3PrecisionForage';
import { Step4ClayTamping } from './TutorielSteps/Step4ClayTamping';
import { Step5DetonationSequence } from './TutorielSteps/Step5DetonationSequence';
import { Step6KPIsReading } from './TutorielSteps/Step6KPIsReading';
import { Step7ChecklistValidation } from './TutorielSteps/Step7ChecklistValidation';
import { Step8FailedBlasts } from './TutorielSteps/Step8FailedBlasts';

import bannerExcellenceImg from '../assets/images/Banner excellence.jpg';

/** Leçons « métier » : le contenu interactif reste en accès libre, sans note ni certificat. */
const TRADE_LESSONS = [
  { id: 'cycle', title: 'Le métier en une page' },
  { id: 'gabarit', title: 'Le gabarit de 12 m²' },
  { id: 'forage', title: 'Forer correctement' },
  { id: 'bourrage', title: 'Bourrer correctement' },
  { id: 'sequence', title: 'La séquence de détonation' },
  { id: 'kpi', title: 'Lire un rendement' },
  { id: 'checklist', title: 'La check-list de validation' },
  { id: 'vr', title: 'Gérer les volées ratées' },
  ...TRADE_PLAIN_SECTIONS.map(s => ({ id: s.id, title: s.title }))
];

type NavItem = { id: string; title: string; essential?: boolean };
const PLATFORM_GROUPS = Array.from(new Set(PLATFORM_SECTIONS.map(s => s.group)));
const NAV: { group: string; items: NavItem[] }[] = [
  ...PLATFORM_GROUPS.map(g => ({
    group: g,
    items: PLATFORM_SECTIONS.filter(s => s.group === g).map(s => ({ id: s.id, title: s.title, essential: s.essential }))
  })),
  { group: 'Comprendre le métier', items: TRADE_LESSONS }
];
const FLAT = NAV.flatMap(g => g.items);

export const Tutoriel: React.FC = () => {
  // Une page du registre peut ouvrir directement la bonne leçon (clé posée juste avant la navigation).
  const [currentId, setCurrentId] = useState<string>(() => {
    try {
      const wanted = sessionStorage.getItem('guide-open');
      if (wanted) {
        sessionStorage.removeItem('guide-open');
        if (FLAT.some(i => i.id === wanted)) return wanted;
      }
    } catch { /* stockage indisponible : on démarre à la première leçon */ }
    return FLAT[0].id;
  });
  // Leçons ouvertes pendant cette visite (non enregistré).
  const [visited, setVisited] = useState<string[]>([]);
  const index = FLAT.findIndex(i => i.id === currentId);
  const current = FLAT[index];
  const [query, setQuery] = useState('');
  const norm = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const platformSection = PLATFORM_SECTIONS.find(s => s.id === currentId);
  const lessonBody = platformSection || TRADE_PLAIN_SECTIONS.find(s => s.id === currentId);

  // Step 2
  const [hoveredHole, setHoveredHole] = useState<HoleInfo | null>(null);
  const [gasExpanded, setGasExpanded] = useState(false);
  const [step2Quiz, setStep2Quiz] = useState({ q1: '', q2: '', q3: '' });
  const [step2Submitted, setStep2Submitted] = useState(false);
  const [step2Passed, setStep2Passed] = useState(false);
  // Step 3
  const [step3Ex1, setStep3Ex1] = useState<'none' | 'success' | 'fail'>('none');
  const [step3Ex2, setStep3Ex2] = useState<'none' | 'success' | 'fail'>('none');
  const [step3Ex3, setStep3Ex3] = useState('');
  const [step3ClickedHoleId, setStep3ClickedHoleId] = useState<string | null>(null);
  // Step 4
  const [draggedSlots, setDraggedSlots] = useState<{ fond: string; colonne: string; bourrage: string }>({
    fond: '',
    colonne: '',
    bourrage: ''
  });
  const [step4OrderError, setStep4OrderError] = useState(false);
  const [step4OrderSuccess, setStep4OrderSuccess] = useState(false);
  const [step4SliderVal, setStep4SliderVal] = useState(60); // 60cm
  const [step4Formula, setStep4Formula] = useState('');
  // Step 5
  const [step5Sequence, setStep5Sequence] = useState<string[]>([
    "Groupe d'Élargissement 2 (50 ms)",
    "Voûte (150 ms)",
    "Bouchon central (0 ms)",
    "Groupe d'Élargissement 4 (100 ms)",
    "Parements et radier (125 ms)",
    "Groupe d'Élargissement 1 (25 ms)",
    "Groupe d'Élargissement 3 (75 ms)"
  ]);
  const [step5SequenceSuccess, setStep5SequenceSuccess] = useState(false);
  const [step5SequenceSubmitted, setStep5SequenceSubmitted] = useState(false);
  const [step5Q, setStep5Q] = useState('');
  // Step 6
  const [step6RowClicked, setStep6RowClicked] = useState(false);
  const [step6Q1, setStep6Q1] = useState('');
  const [step6Q2, setStep6Q2] = useState('');
  // Step 7
  const [step7Checklist, setStep7Checklist] = useState({
    alignment: 'CONFORME',
    depth: 'CONFORME',
    tamping: 'CONFORME',
    tovex: 'CONFORME',
    sequence: 'CONFORME'
  });
  const [step7Incoherence, setStep7Incoherence] = useState(true);
  const [step7Q, setStep7Q] = useState('');
  const [step7Q2, setStep7Q2] = useState('');
  // Step 8
  const [step8VR, setStep8VR] = useState(false);
  const [step8Answers, setStep8Answers] = useState<Record<string, string>>({});
  const [step8Q, setStep8Q] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setVisited(v => (v.includes(currentId) ? v : [...v, currentId]));
  }, [currentId]);

  // Check Step 2 Quiz Answers
  const handleStep2Submit = () => {
    setStep2Submitted(true);
    const correct1 = step2Quiz.q1 === '38';
    const correct2 = step2Quiz.q2 === 'expansion';
    const correct3 = step2Quiz.q3 === '38';
    const allCorrect = correct1 && correct2 && correct3;
    setStep2Passed(allCorrect);
  };

  const handleStep2Reset = () => {
    setStep2Quiz({ q1: '', q2: '', q3: '' });
    setStep2Submitted(false);
    setStep2Passed(false);
  };

  // Step 4 drag-and-drop / click handler
  const assignSlot = (slot: 'fond' | 'colonne' | 'bourrage', value: string) => {
    setDraggedSlots(prev => ({ ...prev, [slot]: value }));
  };

  const handleStep4VerifyOrder = () => {
    setStep4OrderError(false);
    setStep4OrderSuccess(false);
    if (draggedSlots.fond === 'Tovex' && draggedSlots.colonne === 'ANFO' && draggedSlots.bourrage === "Bourrage d'argile") {
      setStep4OrderSuccess(true);
    } else {
      setStep4OrderError(true);
    }
  };

  // Step 5 Reorder actions
  const moveSequenceItem = (index: number, direction: 'up' | 'down') => {
    const newSeq = [...step5Sequence];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx >= 0 && targetIdx < newSeq.length) {
      const temp = newSeq[index];
      newSeq[index] = newSeq[targetIdx];
      newSeq[targetIdx] = temp;
      setStep5Sequence(newSeq);
    }
  };

  const handleStep5VerifyOrder = () => {
    setStep5SequenceSubmitted(true);
    const correctOrder = [
      "Bouchon central (0 ms)",
      "Groupe d'Élargissement 1 (25 ms)",
      "Groupe d'Élargissement 2 (50 ms)",
      "Groupe d'Élargissement 3 (75 ms)",
      "Groupe d'Élargissement 4 (100 ms)",
      "Parements et radier (125 ms)",
      "Voûte (150 ms)"
    ];
    const isMatched = step5Sequence.every((val, idx) => val === correctOrder[idx]);
    setStep5SequenceSuccess(isMatched);
  };

  // Step 7 checklist handler
  const handleStep7Toggle = (key: keyof typeof step7Checklist, val: string) => {
    const updated = { ...step7Checklist, [key]: val };
    setStep7Checklist(updated);
  };

  // Helper colors for holes
  const getHoleColor = (type: string) => {
    switch (type) {
      case 'vide': return '#94a3b8'; // gray
      case 'charge': return '#eab308'; // yellow
      case 'g1': return '#3b82f6'; // blue
      case 'g2': return '#ef4444'; // red
      case 'g3': return '#06b6d4'; // cyan
      case 'g4': return '#f97316'; // orange
      case 'radier': return '#a855f7'; // purple
      case 'parement': return '#14b8a6'; // teal
      case 'voute': return '#ec4899'; // pink
      default: return '#cccccc';
    }
  };


  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 py-10 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-6xl mx-auto space-y-8">

        {/* En-tête */}
        <div className="print:hidden p-6 md:p-10 rounded-3xl shadow-xl border border-amber-500/30 relative overflow-hidden flex flex-col items-center text-center gap-2">
          <div
            className="absolute inset-0 bg-cover bg-center bg-no-repeat pointer-events-none"
            style={{ backgroundImage: `url(${bannerExcellenceImg})` }}
          />
          <div className="relative z-10 space-y-2 max-w-3xl">
            <h1 className="gold-title my-1 select-none text-2xl sm:text-3xl md:text-4xl font-black uppercase tracking-tight leading-tight">
              Guide du Secrétaire
            </h1>
            <p className="text-xs text-slate-700 font-bold uppercase tracking-wider">
              HYDROMINES • Utiliser la plateforme et comprendre le métier
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sommaire */}
          <div className="lg:hidden print:hidden">
            <label className="block text-[12px] font-bold text-slate-600 mb-1.5" htmlFor="guide-select">Leçon</label>
            <select
              id="guide-select"
              value={currentId}
              onChange={e => setCurrentId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-[13px] font-semibold text-slate-800"
            >
              {FLAT.map((i, n) => <option key={i.id} value={i.id}>{n + 1}. {i.title}</option>)}
            </select>
          </div>
          <nav className="hidden lg:block print:hidden lg:col-span-4 bg-white border border-slate-200/80 rounded-3xl p-5 shadow-xs lg:sticky lg:top-6 space-y-5" aria-label="Sommaire du guide">
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-1.5">
                <span>Leçons ouvertes</span>
                <span>{visited.length} sur {FLAT.length}</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-[#b8860b] transition-all" style={{ width: `${Math.round((visited.length / FLAT.length) * 100)}%` }} />
              </div>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Rechercher dans le guide"
                aria-label="Rechercher dans le guide"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-[13px] font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-[#b8860b]"
              />
            </div>
            {NAV.map(g => ({ ...g, items: g.items.filter(i => norm(i.title).includes(norm(query.trim()))) })).filter(g => g.items.length > 0).map(group => (
              <div key={group.group} className="space-y-1.5">
                <p className="px-2 text-[11px] font-black uppercase tracking-wider text-[#b8860b] flex items-center gap-1.5">
                  {group.group === 'Comprendre le métier' ? <BookOpen className="w-3.5 h-3.5" /> : <Compass className="w-3.5 h-3.5" />}
                  {group.group}
                </p>
                {group.items.map(item => {
                  const n = FLAT.findIndex(i => i.id === item.id) + 1;
                  const active = item.id === currentId;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setCurrentId(item.id)}
                      className={`w-full text-left flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer ${
                        active ? 'bg-slate-900 text-amber-200' : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span className={`w-6 h-6 shrink-0 rounded-full text-[11px] font-black flex items-center justify-center ${active ? 'bg-amber-400 text-slate-900' : 'bg-slate-100 text-slate-500'}`}>
                        {n}
                      </span>
                      <span className="truncate">{item.title}</span>
                      {item.essential && (
                        <span className={`ml-auto shrink-0 text-[10px] font-black px-1.5 py-0.5 rounded-md ${active ? 'bg-amber-400/20 text-amber-200' : 'bg-amber-50 text-[#b8860b]'}`}>Essentiel</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Contenu */}
          <div className="lg:col-span-8 print:col-span-12">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentId}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2 }}
                className="bg-white border border-slate-200/80 rounded-3xl p-6 sm:p-8 shadow-xs space-y-6 print:border-0 print:shadow-none print:p-0"
              >
                <div className="border-b border-slate-100 pb-5">
                  <span className="text-[11px] font-bold text-[#b8860b]">
                    {NAV.find(g => g.items.some(i => i.id === currentId))?.group} · {index + 1} sur {FLAT.length}
                  </span>
                  <div className="flex items-start justify-between gap-4">
                    <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-1">{current.title}</h2>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="print:hidden shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-[12px] font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Imprimer
                    </button>
                  </div>
                </div>

                {lessonBody && lessonBody.render()}

                {current.id === 'cycle' && <Step1Welcome />}

                {current.id === 'gabarit' && (
                  <div className="flex gap-2 items-start bg-slate-50 border border-slate-200 rounded-2xl p-4 text-[12.5px] text-slate-700 font-medium leading-relaxed">
                    <Info className="w-4 h-4 text-[#b8860b] shrink-0 mt-0.5" />
                    <span>Cette leçon prend l'exemple du gabarit de 12 m² (38 trous, dont 3 vides). Le gabarit de 9 m² suit le même principe : 28 trous, dont 1 vide.</span>
                  </div>
                )}

                {current.id === 'gabarit' && (
                  <Step2StandardGabarit 
                    hoveredHole={hoveredHole}
                    setHoveredHole={setHoveredHole}
                    gasExpanded={gasExpanded}
                    setGasExpanded={setGasExpanded}
                    step2Quiz={step2Quiz}
                    setStep2Quiz={setStep2Quiz}
                    step2Submitted={step2Submitted}
                    step2Passed={step2Passed}
                    handleStep2Submit={handleStep2Submit}
                    handleStep2Reset={handleStep2Reset}
                    getHoleColor={getHoleColor}
                  />
                )}

                {current.id === 'forage' && (
                  <Step3PrecisionForage 
                    step3Ex1={step3Ex1}
                    setStep3Ex1={setStep3Ex1}
                    step3Ex2={step3Ex2}
                    setStep3Ex2={setStep3Ex2}
                    step3Ex3={step3Ex3}
                    setStep3Ex3={setStep3Ex3}
                    step3ClickedHoleId={step3ClickedHoleId}
                    setStep3ClickedHoleId={setStep3ClickedHoleId}
                    getHoleColor={getHoleColor}
                  />
                )}

                {current.id === 'bourrage' && (
                  <Step4ClayTamping 
                    draggedSlots={draggedSlots}
                    setDraggedSlots={setDraggedSlots}
                    step4OrderError={step4OrderError}
                    step4OrderSuccess={step4OrderSuccess}
                    step4SliderVal={step4SliderVal}
                    setStep4SliderVal={setStep4SliderVal}
                    step4Formula={step4Formula}
                    setStep4Formula={setStep4Formula}
                    assignSlot={assignSlot}
                    handleStep4VerifyOrder={handleStep4VerifyOrder}
                  />
                )}

                {current.id === 'sequence' && (
                  <Step5DetonationSequence 
                    step5Sequence={step5Sequence}
                    setStep5Sequence={setStep5Sequence}
                    step5SequenceSuccess={step5SequenceSuccess}
                    step5SequenceSubmitted={step5SequenceSubmitted}
                    step5Q={step5Q}
                    setStep5Q={setStep5Q}
                    moveSequenceItem={moveSequenceItem}
                    handleStep5VerifyOrder={handleStep5VerifyOrder}
                  />
                )}

                {current.id === 'kpi' && (
                  <Step6KPIsReading 
                    step6RowClicked={step6RowClicked}
                    setStep6RowClicked={setStep6RowClicked}
                    step6Q1={step6Q1}
                    setStep6Q1={setStep6Q1}
                    step6Q2={step6Q2}
                    setStep6Q2={setStep6Q2}
                  />
                )}

                {current.id === 'checklist' && (
                  <Step7ChecklistValidation 
                    step7Checklist={step7Checklist}
                    setStep7Checklist={setStep7Checklist}
                    step7Incoherence={step7Incoherence}
                    setStep7Incoherence={setStep7Incoherence}
                    step7Q={step7Q}
                    setStep7Q={setStep7Q}
                    step7Q2={step7Q2}
                    setStep7Q2={setStep7Q2}
                    handleStep7Toggle={handleStep7Toggle}
                  />
                )}

                {current.id === 'vr' && (
                  <Step8FailedBlasts 
                    step8VR={step8VR}
                    setStep8VR={setStep8VR}
                    step8Answers={step8Answers}
                    setStep8Answers={setStep8Answers}
                    step8Q={step8Q}
                    setStep8Q={setStep8Q}
                  />
                )}


                <div className="print:hidden border-t border-slate-100 pt-6 mt-4 flex items-center justify-between gap-4">
                  {index > 0 ? (
                    <button
                      onClick={() => setCurrentId(FLAT[index - 1].id)}
                      className="px-5 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Précédent
                    </button>
                  ) : <div />}
                  {index < FLAT.length - 1 && (
                    <button
                      onClick={() => setCurrentId(FLAT[index + 1].id)}
                      className="px-5 py-2.5 bg-slate-900 hover:bg-black text-amber-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1 cursor-pointer"
                    >
                      Suivant : {FLAT[index + 1].title} <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Tutoriel;
