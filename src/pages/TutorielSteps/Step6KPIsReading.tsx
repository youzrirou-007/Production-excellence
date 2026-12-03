import React from 'react';
import { motion } from 'motion/react';
import { HelpCircle, AlertTriangle, Table, ShieldCheck } from 'lucide-react';
import { classifyYield, YIELD_LABELS } from '../../lib/yieldClassification';
import { lowYieldThreshold } from '../../lib/nonRealisation';

interface Step6Props {
  step6RowClicked: boolean;
  setStep6RowClicked: (val: boolean) => void;
  step6Q1: string;
  setStep6Q1: (val: string) => void;
  step6Q2: string;
  setStep6Q2: (val: string) => void;
}

export const Step6KPIsReading: React.FC<Step6Props> = ({
  step6RowClicked,
  setStep6RowClicked,
  step6Q1,
  setStep6Q1,
  step6Q2,
  setStep6Q2
}) => {

  const reportData = [
    { id: 1, sector: 'Imiter 2', shift: 'Poste 1', bar: '1.8m' as const, planned: 1.7, real: 1.7, comment: 'Rien à signaler.' },
    { id: 2, sector: 'Imiter 1', shift: 'Poste 2', bar: '1.8m' as const, planned: 1.7, real: 1.6, comment: 'Légers culots en voûte.' },
    { id: 3, sector: 'Imiter 1', shift: 'Poste 1', bar: '1.8m' as const, planned: 1.7, real: 0.6, comment: 'Taillant cassé en fond de trou.' },
    { id: 4, sector: 'Imiter Est', shift: 'Poste 1', bar: '2.4m' as const, planned: 2.3, real: 1.9, comment: 'Barre de 2,4 m, rendement bas.' }
  ].map(r => ({
    ...r,
    level: classifyYield(r.real, r.bar),
    toExplain: r.real <= lowYieldThreshold(r.bar)
  }));
  const fr = (n: number) => n.toFixed(1).replace('.', ',') + ' m';

  return (
    <div className="space-y-8" id="step6-workspace">
      <div>
        <p className="text-sm text-slate-600 leading-relaxed font-medium">
          Quand vous relisez un registre, repérez vite les lignes à problème : la colonne « Classement » donne le niveau du tir, et « À expliquer » indique si une explication sera demandée. <strong>Un tir peut être « Acceptable » et devoir quand même être expliqué.</strong>
        </p>
      </div>

      {/* Interactive Report Table Card */}
      <div className="border border-slate-200/80 rounded-2xl overflow-hidden shadow-md relative">
        <div className="bg-slate-900 p-3.5 text-white flex justify-between text-[11.5px] font-black font-mono">
          <span className="flex items-center gap-1.5"><Table className="w-4 h-4 text-[#b8860b]" /> Exemple de registre : cliquez sur la ligne anormale</span>
          <span className="text-[#b8860b]">HYDROMINES</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-black text-slate-500 font-mono">
                <th className="p-4">Secteur</th>
                <th className="p-4">Poste</th>
                <th className="p-4">Barre</th>
                <th className="p-4">Avancement cible</th>
                <th className="p-4 text-slate-900 font-black">Avancement réel</th>
                <th className="p-4">Classement</th>
                <th className="p-4">À expliquer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {reportData.map((row) => {
                const isCritical = row.id === 3;
                const isSelected = isCritical && step6RowClicked;

                let rowBg = 'bg-white hover:bg-slate-50/50';
                if (isCritical) {
                  rowBg = isSelected 
                    ? 'bg-rose-50/50 hover:bg-rose-100/50 border-y-2 border-rose-400 font-semibold' 
                    : 'bg-rose-50/20 hover:bg-rose-50/40 font-medium';
                }

                return (
                  <tr
                    key={row.id}
                    onClick={() => {
                      if (isCritical) setStep6RowClicked(true);
                    }}
                    className={`cursor-pointer transition-all duration-200 ${rowBg}`}
                  >
                    <td className="p-4 font-bold text-slate-900">{row.sector}</td>
                    <td className="p-4 text-slate-600 text-[12px] whitespace-nowrap">{row.shift}</td>
                    <td className="p-4 text-slate-600">{row.bar === '2.4m' ? '2,4 m' : '1,8 m'}</td>
                    <td className="p-4 text-slate-600">{fr(row.planned)}</td>
                    <td className={`p-4 font-bold ${row.level === 'faible' ? 'text-rose-600 text-[13px]' : 'text-slate-800'}`}>{fr(row.real)}</td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 text-[11px] font-bold rounded-md border ${
                        row.level === 'performant' ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : row.level === 'acceptable' ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : 'bg-rose-100 text-rose-800 border-rose-300'
                      }`}>{YIELD_LABELS[row.level]}</span>
                    </td>
                    <td className="p-4">
                      {row.toExplain ? (
                        <span className="inline-flex items-center gap-1 text-[12px] font-bold text-rose-700"><AlertTriangle className="w-3.5 h-3.5" /> Oui</span>
                      ) : (
                        <span className="text-[12px] font-medium text-slate-500">Non</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Diagnostic panel that reveals when clicked */}
      {step6RowClicked ? (
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-rose-50 border border-rose-200 rounded-3xl p-6 flex gap-4 items-start shadow-sm"
        >
          <div className="p-3 bg-rose-100 rounded-2xl text-rose-600 shrink-0">
            <AlertTriangle className="w-6 h-6 animate-pulse" />
          </div>
          <div className="space-y-1.5 flex-1">
            <span className="text-[11px] font-black bg-rose-600 text-white px-2 py-0.5 rounded-md">
              Diagnostic technique
            </span>
            <h5 className="text-xs font-black text-rose-900 mt-1.5">
              Anomalie détectée : volée ratée (ligne 3)
            </h5>
            <p className="text-[11.5px] text-rose-800 leading-relaxed font-semibold">
              Exact : c'est la ligne anormale. Le planifié de forage était de <strong className="text-slate-900">1,7 m</strong>, mais l'avancement réel s'est arrêté à <strong className="text-rose-700 text-[13px]">0,6 m</strong>. 
              Il s'agit d'une perte d'avancement de 1,1 m due à un taillant cassé. Marquez la ligne V.R dans le registre, puis indiquez la cause dans Explications. La ligne 4 (barre 2,4 m, 1,9 m) {reportData[3].toExplain ? `doit aussi être expliquée : elle est au seuil « Faible » de la barre 2,4 m (${fr(lowYieldThreshold('2.4m'))} ou moins).` : `n'a pas à être expliquée : elle est au-dessus du seuil « Faible » de la barre 2,4 m (${fr(lowYieldThreshold('2.4m'))}).`}
            </p>
          </div>
        </motion.div>
      ) : (
        <div className="bg-slate-50 border border-slate-200/60 p-4 rounded-2xl text-center text-slate-500 text-[10.5px] font-bold font-mono">
          Cliquez sur la ligne dont l'avancement réel est très inférieur à la cible pour continuer
        </div>
      )}

      {/* Quiz Section */}
      <div className={`bg-white border border-slate-200/85 rounded-3xl p-6 space-y-5 shadow-xs transition-all ${
        !step6RowClicked ? 'opacity-50 pointer-events-none' : ''
      }`}>
        <div className="border-b border-slate-100 pb-3 flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-[#b8860b]" />
          <h4 className="text-xs font-black text-slate-900">
            Exercice : lire un rendement
          </h4>
        </div>

        {/* Q1 */}
        <div className="space-y-3">
          <p className="text-[11.5px] font-black text-slate-700">
            Q1 : Quel est l'avancement cible planifié d'un tir en barre de 1,8 m ?
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {['0.6', '1.0', '1.7', '1.8'].map(val => (
              <button
                key={val}
                onClick={() => setStep6Q1(val)}
                className={`p-3.5 rounded-2xl text-xs font-black border transition-all cursor-pointer ${
                  step6Q1 === val 
                    ? 'bg-amber-50/50 border-[#b8860b] text-[#b8860b]' 
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {val.replace('.', ',')} m
              </button>
            ))}
          </div>
          {step6Q1 && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className={`p-3 rounded-xl text-[10.5px] font-bold ${
                step6Q1 === '1.7' 
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' 
                  : 'bg-rose-50 border border-rose-200 text-rose-800'
              }`}
            >
              {step6Q1 === '1.7' 
                ? "Correct. La norme prévoit un avancement planifié de 1,7 m pour une barre de 1,8 m." 
                : "Faux. L'avancement nominal planifié est de 1,7 m de progression horizontale par volée (barre de 1,8 m)."}
            </motion.div>
          )}
        </div>

        {/* Q2 */}
        <div className="space-y-3 pt-3 border-t border-slate-100">
          <p className="text-[11.5px] font-black text-slate-700">
            Q2 : Quelle est la charge d'ANFO (nitrate d'ammonium) théorique d'un tir de 12 m² conforme, en barre de 1,8 m ?
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {['15', '25', '40', '60'].map(val => (
              <button
                key={val}
                onClick={() => setStep6Q2(val)}
                className={`p-3.5 rounded-2xl text-xs font-black border transition-all cursor-pointer ${
                  step6Q2 === val 
                    ? 'bg-amber-50/50 border-[#b8860b] text-[#b8860b]' 
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {val} kg
              </button>
            ))}
          </div>
          {step6Q2 && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className={`p-3 rounded-xl text-[10.5px] font-bold ${
                step6Q2 === '25' 
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' 
                  : 'bg-rose-50 border border-rose-200 text-rose-800'
              }`}
            >
              {step6Q2 === '25' 
                ? "Correct. Pour un tir de 12 m² en barre de 1,8 m (35 trous chargés), la charge théorique est de 25,1 kg d'ANFO injectés pneumatiquement." 
                : "Faux. La charge théorique est de 25,1 kg d'ANFO (environ 0,72 kg par trou) pour un plan de tir de 12 m² à 35 trous chargés, en barre de 1,8 m."}
            </motion.div>
          )}
        </div>
      </div>

      {/* Step Validation Banner */}
      {step6RowClicked && step6Q1 === '1.7' && step6Q2 === '25' && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-5 rounded-3xl flex items-center gap-4 shadow-2xs"
        >
          <div className="p-2.5 bg-emerald-100 rounded-2xl text-emerald-600 shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h5 className="text-xs font-black ">Exercice sur les indicateurs réussi</h5>
            <p className="text-[11px] text-emerald-700 font-semibold mt-0.5 leading-relaxed">
              Bravo. Vous savez analyser les données journalières de forage et repérer l'anomalie d'avancement ainsi que les métriques d'ANFO correspondantes.
            </p>
          </div>
        </motion.div>
      )}
    </div>
  );
};
