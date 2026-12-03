import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, HelpCircle, TrendingDown, XCircle } from 'lucide-react';
import { lowYieldThreshold } from '../../lib/nonRealisation';
import { toFixedFr } from '../../lib/formatNumber';

export type Step8Answer = 'volee_ratee' | 'rendement_faible' | 'aucune';

interface Step8Case {
  id: string;
  title: string;
  facts: string;
  answer: Step8Answer;
  why: string;
}

/**
 * Règle de l'application (page « Explications ») :
 *  - volée ratée : la ligne de minage est marquée V.R ;
 *  - rendement faible : volée réalisée dont le rendement (métrage ÷ nombre de volées) est ≤ au seuil « Faible »
 *    de sa barre, réglé dans l'Administration (lib/yieldClassification.ts) ;
 *  - un métrage de 0 m SANS V.R n'est pas signalé.
 * Les cas sont construits à partir des seuils ACTIFS : ils restent justes si l'Administration les change.
 */
export const getStep8Cases = (): Step8Case[] => {
  const t18 = lowYieldThreshold('1.8m');
  const t24 = lowYieldThreshold('2.4m');
  const m = (v: number) => `${toFixedFr(v, 1)} m`;
  const lowB = Math.max(0.1, Math.round((t18 - 0.4) * 10) / 10);   // nettement sous le seuil 1,8 m
  const highC = Math.round((t24 + 0.1) * 10) / 10;                 // juste au-dessus du seuil 2,4 m
  return [
    {
      id: 'a',
      title: 'Cas A',
      facts: 'Barre 1,8 m · ligne marquée V.R · 0 m',
      answer: 'volee_ratee',
      why: 'Une ligne marquée V.R est une volée ratée. Causes proposées : Barre conique cassée, Taillant cassé ou Autre.'
    },
    {
      id: 'b',
      title: 'Cas B',
      facts: `Barre 1,8 m · 1 volée · ${m(lowB)} réalisé`,
      answer: 'rendement_faible',
      why: `${m(lowB)} est inférieur au seuil de ${m(t18)} de la barre 1,8 m : rendement faible.`
    },
    {
      id: 'c',
      title: 'Cas C',
      facts: `Barre 2,4 m · 1 volée · ${m(highC)} réalisé`,
      answer: 'aucune',
      why: `${m(highC)} dépasse le seuil de ${m(t24)} de la barre 2,4 m : aucune explication demandée.`
    },
    {
      id: 'd',
      title: 'Cas D',
      facts: `Barre 1,8 m · 2 volées · ${m(t18 * 2)} réalisés`,
      answer: 'rendement_faible',
      why: `${m(t18 * 2)} ÷ 2 volées = ${m(t18)} par volée. Le seuil est inclus (≤ ${m(t18)}) : rendement faible.`
    },
    {
      id: 'e',
      title: 'Cas E',
      facts: 'Barre 1,8 m · 1 volée · 0 m · V.R non coché',
      answer: 'aucune',
      why: "0 m sans V.R n'est pas signalé : l'application croit à une volée non renseignée. Si la volée a vraiment raté, cochez V.R avant de sceller."
    }
  ];
};

const ANSWER_LABELS: { val: Step8Answer; label: string }[] = [
  { val: 'volee_ratee', label: 'Volée ratée' },
  { val: 'rendement_faible', label: 'Rendement faible' },
  { val: 'aucune', label: 'Aucune explication' }
];

/** Étape 8 réussie : V.R marqué, les cinq cas justes et la bonne réponse au quiz. */
export const isStep8Complete = (voleeRateeMarked: boolean, answers: Record<string, string>, quiz: string): boolean =>
  voleeRateeMarked && getStep8Cases().every(c => answers[c.id] === c.answer) && quiz === 'explications';

interface Step8Props {
  step8VR: boolean;
  setStep8VR: (val: boolean) => void;
  step8Answers: Record<string, string>;
  setStep8Answers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  step8Q: string;
  setStep8Q: (val: string) => void;
}

export const Step8FailedBlasts: React.FC<Step8Props> = ({
  step8VR,
  setStep8VR,
  step8Answers,
  setStep8Answers,
  step8Q,
  setStep8Q
}) => {

  const STEP8_CASES = getStep8Cases();
  const allCasesCorrect = STEP8_CASES.every(c => step8Answers[c.id] === c.answer);
  // Valeurs de la ligne d'exemple : « avant » le marquage V.R, puis remises à zéro par l'application.
  const cells = step8VR
    ? { rounds: '0', holes: '0', meters: '0,0', anfo: '0,0', tovex: '0,0', primers: '0' }
    : { rounds: '1', holes: '36', meters: '0,0', anfo: '28,0', tovex: '1,1', primers: '8' };

  return (
    <div className="space-y-8" id="step8-workspace">
      <div className="space-y-3">
        <p className="text-sm text-slate-600 leading-relaxed font-medium">
          Une volée qui n'avance pas — ou trop peu — doit être expliquée. Cela se fait en <strong>deux temps</strong> :
        </p>
        <ol className="space-y-2 text-[12px] text-slate-700 font-semibold leading-relaxed">
          <li className="flex gap-2.5"><span className="font-black text-[#b8860b]">1.</span><span>Avant de sceller, dans le <strong>Registre Journalier</strong>, vous cochez <strong>V.R</strong> sur la ligne de la volée ratée.</span></li>
          <li className="flex gap-2.5"><span className="font-black text-[#b8860b]">2.</span><span>Après le scellement, la volée apparaît dans le menu <strong>Explications</strong> : on y choisit la cause.</span></li>
        </ol>
        <p className="text-[11px] text-slate-500 font-semibold leading-relaxed">
          Il n'existe pas de formulaire séparé de « fiche de volée ratée » : une volée ratée se déclare à un seul endroit, la ligne de minage du registre.
        </p>
      </div>

      {/* Exercice 1 : marquer V.R */}
      <div className="bg-slate-50 border border-slate-200/85 rounded-3xl p-6 space-y-4 shadow-2xs">
        <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
          <TrendingDown className="w-5 h-5 text-rose-500" />
          <h4 className="text-xs font-black text-slate-800">
            Exercice 1 — Marquez la volée ratée
          </h4>
        </div>
        <p className="text-[11.5px] text-slate-600 font-medium leading-relaxed">
          Le tir a été déclenché, mais la face n'a pas avancé (0 m). Dans la ligne ci-dessous, cliquez sur le bouton <strong>V.R</strong>.
        </p>

        <div className="overflow-x-auto bg-white border border-slate-200 rounded-2xl">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-50 text-[11px] font-black text-slate-500 border-b border-slate-200">
                <th className="p-2.5 text-center w-14">V.R</th>
                <th className="p-2.5">Chantier</th>
                <th className="p-2.5 text-center">Barre</th>
                <th className="p-2.5 text-center">Volées</th>
                <th className="p-2.5 text-center">Trous</th>
                <th className="p-2.5 text-center">Métrage (m)</th>
                <th className="p-2.5 text-center">ANFO (kg)</th>
                <th className="p-2.5 text-center">Tovex (kg)</th>
                <th className="p-2.5 text-center">Amorces</th>
              </tr>
            </thead>
            <tbody>
              <tr className={`font-mono font-bold transition-colors ${step8VR ? 'bg-rose-50 text-rose-700' : 'text-slate-700'}`}>
                <td className="p-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => setStep8VR(!step8VR)}
                    title={step8VR ? 'Annuler le marquage de volée ratée' : 'Marquer comme volée ratée (V.R)'}
                    aria-label="Volée Ratée"
                    className={`w-8 h-8 text-[11px] font-black rounded flex items-center justify-center mx-auto cursor-pointer transition-all shadow-xs select-none ${
                      step8VR
                        ? 'bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 ring-2 ring-rose-400'
                        : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 hover:border-rose-400'
                    }`}
                  >
                    V.R
                  </button>
                </td>
                <td className="p-2.5 font-sans">Galerie exemple · Imiter 1</td>
                <td className="p-2.5 text-center whitespace-nowrap">1,8 m</td>
                <td className="p-2.5 text-center">{cells.rounds}</td>
                <td className="p-2.5 text-center">{cells.holes}</td>
                <td className="p-2.5 text-center">{cells.meters}</td>
                <td className="p-2.5 text-center">{cells.anfo}</td>
                <td className="p-2.5 text-center">{cells.tovex}</td>
                <td className="p-2.5 text-center">{cells.primers}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {step8VR ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3.5 rounded-xl text-[11px] font-bold leading-relaxed"
          >
            La ligne passe à zéro : volées, trous, métrage et explosifs. Une volée ratée n'entre ni dans le métrage ni dans le rendement moyen.
            Après le scellement, elle sera à expliquer dans « Explications ».
          </motion.div>
        ) : (
          <p className="text-[10.5px] text-slate-400 font-semibold">
            Dans l'application, le bouton V.R n'est proposé que sur une ligne qui a un métrage planifié.
          </p>
        )}
      </div>

      {/* Exercice 2 : classer les cas */}
      <div className="space-y-4">
        <div className="bg-slate-900 text-slate-200 rounded-3xl p-5 space-y-2.5">
          <h5 className="text-[11.5px] font-black text-amber-400">Ce que la page « Explications » exige</h5>
          <ul className="space-y-2 text-[11.5px] font-semibold leading-relaxed">
            <li><strong className="text-rose-300">Volée ratée</strong> : la ligne est marquée V.R. Causes proposées : Barre conique cassée · Taillant cassé · Autre.</li>
            <li><strong className="text-amber-300">Rendement faible</strong> : volée réalisée dont le rendement (métrage ÷ nombre de volées) est inférieur ou égal à <strong>1,3 m</strong> pour la barre 1,8 m, ou à <strong>1,9 m</strong> pour la barre 2,4 m. Causes proposées : Non-respect de l'alignement des trous · Non-respect des méthodes de forage · Autre.</li>
            <li><strong className="text-slate-300">Autre</strong> : la précision dans les remarques est obligatoire. Si aucune cause n'est identifiée, on clique sur « Non justifié ».</li>
          </ul>
        </div>

        <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
          <HelpCircle className="w-5 h-5 text-[#b8860b]" />
          <h4 className="text-xs font-black text-slate-800">
            Exercice 2 — Que signale l'application ?
          </h4>
        </div>

        <div className="space-y-3">
          {STEP8_CASES.map(c => {
            const chosen = step8Answers[c.id];
            const isRight = chosen === c.answer;
            return (
              <div key={c.id} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-3xs">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-[11.5px] font-black text-[#b8860b]">{c.title}</span>
                  <span className="text-[12px] font-mono font-bold text-slate-800">{c.facts}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {ANSWER_LABELS.map(a => (
                    <button
                      key={a.val}
                      onClick={() => setStep8Answers(prev => ({ ...prev, [c.id]: a.val }))}
                      className={`px-3 py-2.5 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${
                        chosen === a.val
                          ? 'bg-amber-50/50 border-[#b8860b] text-[#b8860b]'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                {chosen && (
                  <div className={`flex items-start gap-2 p-3 rounded-xl text-[11px] font-bold leading-relaxed ${
                    isRight
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border border-rose-200 text-rose-800'
                  }`}>
                    {isRight ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                    <span>{isRight ? c.why : 'Pas tout à fait. Relisez la règle ci-dessus et recalculez le rendement (métrage ÷ nombre de volées).'}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Quiz */}
      <div className={`bg-white border border-slate-200 rounded-3xl p-5 space-y-4 shadow-xs transition-all ${
        !step8VR || !allCasesCorrect ? 'opacity-50 pointer-events-none' : ''
      }`}>
        <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
          <HelpCircle className="w-4 h-4 text-[#b8860b]" />
          <p className="text-[11px] font-black text-slate-900 ">
            Quiz — Où choisit-on la cause ?
          </p>
        </div>
        <p className="text-xs font-black text-slate-700 ">
          Une volée ratée est scellée dans le registre. Dans quel menu choisissez-vous sa cause (Taillant cassé, Barre conique cassée…) ?
        </p>
        <div className="space-y-2.5">
          {[
            { val: 'explications', label: 'Le menu « Explications »' },
            { val: 'volees', label: 'Le menu « Volées Ratées »' },
            { val: 'checklist', label: 'La check-list du chef, au moment du scellement' }
          ].map(opt => (
            <button
              key={opt.val}
              onClick={() => setStep8Q(opt.val)}
              className={`w-full p-3.5 rounded-xl text-left text-xs font-bold border transition-all cursor-pointer ${
                step8Q === opt.val
                  ? 'bg-amber-50/50 border-[#b8860b] text-[#b8860b]'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {step8Q && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className={`p-3 rounded-xl text-[11px] font-bold leading-relaxed ${
              step8Q === 'explications'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {step8Q === 'explications'
              ? "Exact. La cause se saisit une seule fois, dans « Explications ». Le menu « Volées Ratées » (rubrique Analyse) liste ensuite ces volées avec leur statut : À justifier, Justifiée ou Non justifiée."
              : step8Q === 'volees'
                ? "Non. Le menu « Volées Ratées » liste et analyse les volées, mais n'enregistre pas la cause : elle vient de la page « Explications »."
                : "Non. La check-list du chef certifie les 5 critères de tir ; elle ne sert pas à expliquer une volée ratée."}
          </motion.div>
        )}
      </div>

      {isStep8Complete(step8VR, step8Answers, step8Q) && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-5 rounded-3xl flex items-center gap-4 shadow-2xs"
        >
          <div className="p-2.5 bg-emerald-100 rounded-2xl text-emerald-600 shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h5 className="text-xs font-black ">Volées ratées maîtrisées</h5>
            <p className="text-[11px] text-emerald-700 font-semibold mt-0.5 leading-relaxed">
              Vous savez marquer une volée ratée, distinguer volée ratée et rendement faible, et retrouver où en saisir la cause.
            </p>
          </div>
        </motion.div>
      )}
    </div>
  );
};
