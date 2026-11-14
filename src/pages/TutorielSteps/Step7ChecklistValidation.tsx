import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { ClipboardCheck, CheckCircle2, ShieldCheck, ShieldAlert, HelpCircle, UserCheck, AlertTriangle } from 'lucide-react';

type ChecklistKey = 'alignment' | 'depth' | 'tamping' | 'tovex' | 'sequence';

interface Step7Props {
  step7Checklist: {
    alignment: string;
    depth: string;
    tamping: string;
    tovex: string;
    sequence: string;
  };
  setStep7Checklist: React.Dispatch<React.SetStateAction<{
    alignment: string;
    depth: string;
    tamping: string;
    tovex: string;
    sequence: string;
  }>>;
  /** true tant que le report de la check-list ne correspond pas à ce que le chef a certifié. */
  step7Incoherence: boolean;
  setStep7Incoherence: (val: boolean) => void;
  /** Quiz 1 : qui certifie sur le terrain (bonne réponse : 'chef'). */
  step7Q: string;
  setStep7Q: (val: string) => void;
  /** Quiz 2 : que fait l'alerte anti-fraude (bonne réponse : 'bloque'). */
  step7Q2: string;
  setStep7Q2: (val: string) => void;
  handleStep7Toggle: (key: ChecklistKey, val: string) => void;
}

// Les cinq critères et leurs libellés sont ceux de la fenêtre « Check-list de Validation — Chef d'Équipe » du Registre Journalier.
const CHECKLIST_ITEMS: { key: ChecklistKey; label: string; desc: string }[] = [
  { key: 'alignment', label: '1. Alignement et parallélisme des trous', desc: 'Les lignes de forage sont droites et alignées parallèlement, minimisant tout risque de déviation.' },
  { key: 'depth', label: '2. Profondeur de forage conforme', desc: 'La profondeur des trous est uniforme selon le type de barre planifié (1,8 m ou 2,4 m).' },
  { key: 'tamping', label: '3. Bourrage correct (≥ 76 cm)', desc: 'Le bourrage est suffisant (≥ 76 cm de matériau inerte) pour contenir la force de détonation.' },
  { key: 'tovex', label: '4. Tovex au fond des trous', desc: "La cartouche de Tovex d'amorçage est insérée correctement au fond de chaque trou chargé." },
  { key: 'sequence', label: "5. Séquence d'amorçage stricte", desc: 'La séquence de micro-retards de tir est conforme au plan (0 → 25 → 50 → 75 → 100 → 125 → 150 ms).' },
];

export const Step7ChecklistValidation: React.FC<Step7Props> = ({
  step7Checklist,
  step7Incoherence,
  setStep7Incoherence,
  step7Q,
  setStep7Q,
  step7Q2,
  setStep7Q2,
  handleStep7Toggle
}) => {

  // Ce que le chef d'équipe a certifié : seul le bourrage est non conforme (40 cm au lieu de 76 cm).
  useEffect(() => {
    const isMatched =
      step7Checklist.alignment === 'CONFORME' &&
      step7Checklist.depth === 'CONFORME' &&
      step7Checklist.tamping === 'NON CONFORME' &&
      step7Checklist.tovex === 'CONFORME' &&
      step7Checklist.sequence === 'CONFORME';

    setStep7Incoherence(!isMatched);
  }, [step7Checklist, setStep7Incoherence]);

  const wrongExtra = CHECKLIST_ITEMS.filter(i => i.key !== 'tamping' && step7Checklist[i.key] !== 'CONFORME');
  const tampingMissing = step7Checklist.tamping !== 'NON CONFORME';

  return (
    <div className="space-y-8" id="step7-workspace">
      <div className="space-y-3">
        <p className="text-sm text-slate-600 leading-relaxed font-medium">
          Avant de sceller le registre, une <strong>check-list de 5 critères</strong> doit être renseignée. Sur le terrain, c'est le <strong>chef d'équipe</strong> qui
          vérifie et <strong>certifie verbalement</strong> chaque critère. Le <strong>secrétaire se contente de reporter</strong> fidèlement ce que le chef lui dit,
          dans la fenêtre « Check-list de Validation — Chef d'Équipe » qui s'ouvre quand vous cliquez sur « Graver au Registre SMI ».
        </p>
        <div className="flex items-start gap-2.5 bg-amber-50/60 border border-amber-200 rounded-2xl p-3.5 text-[11px] font-semibold text-amber-900 leading-relaxed">
          <UserCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#b8860b]" />
          <span>Le bouton « Confirmer et Sceller la Feuille » reste grisé tant que les 5 critères ne sont pas tous renseignés.</span>
        </div>
      </div>

      {/* Exercice 1 : reporter fidèlement la déclaration du chef */}
      <div className="bg-slate-50 border border-slate-200/85 rounded-3xl p-6 space-y-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <span className="text-xs font-black text-[#b8860b] flex items-center gap-1.5">
            <ClipboardCheck className="w-5 h-5" />
            Exercice 1 — Reportez la déclaration du chef
          </span>
          <span className="text-[11.5px] bg-slate-900 text-white font-mono font-black px-2.5 py-1 rounded-md">
            Poste 1 (Matin) · Imiter 1
          </span>
        </div>

        <blockquote className="bg-white border-l-4 border-[#b8860b] rounded-r-2xl px-4 py-3 text-[12px] text-slate-700 font-medium leading-relaxed italic">
          « Les trous sont bien alignés, la profondeur est bonne, le Tovex est au fond de chaque trou chargé et la séquence a été respectée.
          Par contre, le bourrage était trop court : 40 cm seulement. »
          <span className="block not-italic text-[11.5px] font-black text-slate-400 mt-1.5">— le chef d'équipe</span>
        </blockquote>

        <div className="space-y-3.5">
          {CHECKLIST_ITEMS.map((item) => {
            const isConforme = step7Checklist[item.key] === 'CONFORME';

            return (
              <div
                key={item.key}
                className={`p-4 rounded-2xl border transition-all duration-300 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 shadow-3xs ${
                  isConforme
                    ? 'bg-white border-slate-200 hover:border-slate-200'
                    : 'bg-rose-50/50 border-rose-300'
                }`}
              >
                <div>
                  <h5 className="text-xs font-black text-slate-800">{item.label}</h5>
                  <p className="text-[10.5px] text-slate-400 font-bold mt-0.5">{item.desc}</p>
                </div>

                <div className="flex bg-slate-100 rounded-xl p-1 shrink-0 select-none">
                  <button
                    onClick={() => handleStep7Toggle(item.key, 'CONFORME')}
                    className={`px-4 py-2 rounded-lg text-[11.5px] font-black transition-all cursor-pointer ${
                      isConforme
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Conforme
                  </button>
                  <button
                    onClick={() => handleStep7Toggle(item.key, 'NON CONFORME')}
                    className={`px-4 py-2 rounded-lg text-[11.5px] font-black transition-all cursor-pointer ${
                      !isConforme
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Non conforme
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {!step7Incoherence ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-emerald-50 border border-emerald-200 p-5 rounded-2xl flex items-start gap-4"
          >
            <div className="p-2.5 bg-emerald-100 rounded-xl text-emerald-600 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11.5px] font-black text-emerald-800 block">Report fidèle à la déclaration du chef</span>
              <p className="text-[11px] text-emerald-700 font-semibold mt-1 leading-relaxed">
                Seul le critère « Bourrage correct (≥ 76 cm) » est non conforme : 40 cm au lieu des 76 cm exigés. Les quatre autres sont conformes.
              </p>
            </div>
          </motion.div>
        ) : (
          <div className="bg-amber-500/5 border border-amber-500/15 p-4 rounded-2xl text-[11px] font-bold text-[#b8860b] flex items-start gap-2 leading-relaxed">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {wrongExtra.length > 0
                ? `Le chef n'a signalé aucune anomalie sur « ${wrongExtra.map(i => i.label.replace(/^\d\.\s/, '')).join(' », « ')} » : ne reportez que ce qu'il certifie.`
                : tampingMissing
                  ? 'Relisez la déclaration du chef : le bourrage mesuré (40 cm) est inférieur à la norme de 76 cm. Quel statut faut-il reporter ?'
                  : 'Ajustez les boutons pour que la check-list corresponde exactement à la déclaration du chef.'}
            </span>
          </div>
        )}
      </div>

      {/* Quiz 1 : qui certifie */}
      <div className={`bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-xs transition-all ${
        step7Incoherence ? 'opacity-50 pointer-events-none' : ''
      }`}>
        <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
          <HelpCircle className="w-5 h-5 text-[#b8860b]" />
          <p className="text-xs font-black text-slate-900 ">
            Quiz 1 — Qui certifie la check-list ?
          </p>
        </div>
        <p className="text-[11.5px] font-black text-slate-700 ">
          Sur le terrain, qui vérifie les 5 critères et en répond ?
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { val: 'forg', label: 'Le mineur-perforateur au front de taille' },
            { val: 'chef', label: "Le chef d'équipe (le secrétaire reporte ce qu'il certifie)" },
            { val: 'sec', label: 'Le secrétaire, seul, sans interroger personne' }
          ].map(item => (
            <label
              key={item.val}
              className={`p-4 border rounded-2xl flex items-center gap-3 cursor-pointer text-xs font-black transition-all ${
                step7Q === item.val
                  ? 'bg-amber-50/50 border-[#b8860b] text-[#b8860b] ring-1 ring-[#b8860b]/10'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name="step7Q"
                value={item.val}
                checked={step7Q === item.val}
                onChange={(e) => setStep7Q(e.target.value)}
                className="accent-[#b8860b] w-4 h-4 shrink-0"
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>
        {step7Q && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className={`p-3 rounded-xl text-xs font-bold ${
              step7Q === 'chef'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {step7Q === 'chef'
              ? "Correct. Le chef d'équipe contrôle et certifie verbalement ; le secrétaire reporte ses réponses dans la check-list avant le scellement."
              : "Non. La vérification physique et la certification reviennent au chef d'équipe. Le secrétaire ne coche rien de sa propre initiative : il reporte."}
          </motion.div>
        )}
      </div>

      {/* Quiz 2 : alerte anti-fraude */}
      <div className={`bg-white border border-slate-200 rounded-3xl p-6 space-y-4 shadow-xs transition-all ${
        step7Incoherence || step7Q !== 'chef' ? 'opacity-50 pointer-events-none' : ''
      }`}>
        <div className="flex items-center gap-1.5 border-b border-slate-100 pb-2">
          <AlertTriangle className="w-5 h-5 text-rose-600" />
          <p className="text-xs font-black text-slate-900 ">
            Quiz 2 — L'alerte anti-fraude
          </p>
        </div>
        <p className="text-[11.5px] font-black text-slate-700 leading-relaxed">
          Autre journée : le chef certifie que les 5 critères sont « Conforme », mais le métrage réel cumulé du jour n'est que de 2,0 m pour 3,4 m planifiés
          (58,8 %, soit moins de 80 %). Que se passe-t-il quand vous voulez sceller ?
        </p>
        <div className="space-y-2.5">
          {[
            { val: 'scelle', label: 'Le registre est scellé normalement.' },
            { val: 'bloque', label: "Le scellement est bloqué (« Scellement bloqué (Incohérence) ») et une alerte anti-fraude s'affiche." },
            { val: 'msg', label: 'Le registre est scellé, puis un message part automatiquement à la Direction.' }
          ].map(opt => (
            <button
              key={opt.val}
              onClick={() => setStep7Q2(opt.val)}
              className={`w-full p-3.5 rounded-xl text-left text-xs font-bold border transition-all cursor-pointer ${
                step7Q2 === opt.val
                  ? 'bg-amber-50/50 border-[#b8860b] text-[#b8860b]'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {step7Q2 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            className={`p-3 rounded-xl text-xs font-bold leading-relaxed ${
              step7Q2 === 'bloque'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border border-rose-200 text-rose-800'
            }`}
          >
            {step7Q2 === 'bloque'
              ? "Exact. Tout conforme avec moins de 80 % du métrage planifié est jugé physiquement incohérent : le scellement est verrouillé. Il faut corriger le métrage réel, ou déclarer « Non conforme » le critère réellement en cause, ou annuler."
              : "Non. Dans ce cas l'application ne scelle pas : le bouton reste bloqué tant que l'incohérence n'est pas corrigée."}
          </motion.div>
        )}
      </div>

      {!step7Incoherence && step7Q === 'chef' && step7Q2 === 'bloque' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-5 rounded-3xl flex items-center gap-4 shadow-2xs"
        >
          <div className="p-2.5 bg-emerald-100 rounded-2xl text-emerald-600 shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <h5 className="text-xs font-black ">Check-list maîtrisée</h5>
            <p className="text-[11px] text-emerald-700 font-semibold mt-0.5 leading-relaxed">
              Vous savez reporter fidèlement la certification du chef d'équipe et vous connaissez le garde-fou qui bloque un scellement incohérent.
            </p>
          </div>
        </motion.div>
      )}
    </div>
  );
};
