import React, { useState, useEffect } from 'react';
import { FormationSchemaViewer, FormationBlastStep } from './FormationSchemaViewer';
import { GabaritType } from './types';
import { Flame, ShieldAlert, BarChart3, Sparkles, Activity, Layers, Radio } from 'lucide-react';

export const LivingModulePreview: React.FC<{
  moduleId: string;
  category: 'schema' | 'explosifs' | 'securite' | 'diagnostic';
  schemaType?: GabaritType;
}> = ({ moduleId, category, schemaType }) => {
  const [activeStep, setActiveStep] = useState<FormationBlastStep>('bouchon');
  const [isHovered, setIsHovered] = useState(false);

  // Auto-cycle micro-delays for living schemas
  useEffect(() => {
    if (category !== 'schema') return;
    const steps: FormationBlastStep[] = ['bouchon', 'g1', 'g2', 'g3', 'g4', 'voute', 'tous'];
    let idx = 0;
    const interval = setInterval(() => {
      idx = (idx + 1) % steps.length;
      setActiveStep(steps[idx]);
    }, isHovered ? 800 : 1600);
    return () => clearInterval(interval);
  }, [category, isHovered]);

  if (category === 'schema' && schemaType) {
    const stepLabels: Record<FormationBlastStep, string> = {
      bouchon: 'D0 (0ms)',
      g1: 'G1 (25ms)',
      g2: 'G2 (50ms)',
      g3: 'G3 (100ms)',
      g4: 'G4 (200ms)',
      radier_parements: 'Sole',
      voute: 'Voûte',
      tous: 'Complet'
    };

    return (
      <div 
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="w-full h-full relative flex flex-col items-center justify-between"
      >
        <div className="w-full h-28 flex items-center justify-center">
          <FormationSchemaViewer
            gabarit={schemaType}
            highlightStep={activeStep}
            className="w-full h-full max-h-28"
          />
        </div>

        {/* Live micro-delay indicator pill */}
        <div className="absolute bottom-1 right-2 bg-slate-950/90 border border-amber-400/40 text-amber-300 text-[9px] font-black uppercase px-2 py-0.5 rounded-md flex items-center gap-1.5 shadow-sm font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping inline-block" />
          {stepLabels[activeStep]}
        </div>
      </div>
    );
  }

  if (category === 'explosifs') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-center p-2 relative overflow-hidden group">
        <div className="flex items-center gap-4 text-xs font-bold text-slate-700">
          <div className="flex flex-col items-center space-y-1">
            <div className="w-8 h-14 rounded-lg bg-gradient-to-t from-red-600 to-orange-500 border border-red-400 p-1 flex flex-col items-center justify-end text-[7px] text-white font-mono font-black shadow-md">
              <span className="animate-pulse">TOVEX</span>
              <span className="text-[6px] text-yellow-200">100g</span>
            </div>
            <span className="text-[8px] font-black text-rose-600">Amorce Fond</span>
          </div>

          <div className="h-10 w-0.5 bg-amber-400/80 border-dashed" />

          <div className="flex flex-col items-center space-y-1">
            <div className="w-8 h-14 rounded-lg bg-gradient-to-t from-amber-400 to-yellow-200 border border-amber-300 p-1 flex flex-col items-center justify-center text-[7px] text-slate-900 font-mono font-black shadow-md">
              <span>ANFO</span>
              <span className="text-[6px] text-slate-700">Pression</span>
            </div>
            <span className="text-[8px] font-black text-amber-700">Colonne</span>
          </div>

          <div className="h-10 w-0.5 bg-amber-400/80 border-dashed" />

          <div className="flex flex-col items-center space-y-1">
            <div className="w-8 h-14 rounded-lg bg-gradient-to-t from-slate-400 to-slate-200 border border-slate-400 p-1 flex flex-col items-center justify-center text-[7px] text-slate-900 font-mono font-black shadow-md">
              <span>76 cm</span>
              <span className="text-[6px] text-slate-600">Argile</span>
            </div>
            <span className="text-[8px] font-black text-slate-600">Bourrage</span>
          </div>
        </div>

        <div className="absolute bottom-1 right-2 bg-slate-950/90 border border-orange-400/40 text-orange-300 text-[9px] font-black uppercase px-2 py-0.5 rounded-md flex items-center gap-1 font-mono">
          <Flame className="w-3 h-3 text-orange-400 animate-pulse" /> VOD 4800 m/s
        </div>
      </div>
    );
  }

  if (category === 'securite') {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-2 relative">
        <div className="flex items-center justify-around w-full px-4">
          <div className="text-center space-y-1">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-300 flex items-center justify-center text-blue-600 mx-auto shadow-sm">
              <Radio className="w-4 h-4 animate-spin" />
            </div>
            <span className="text-[8px] font-black uppercase text-blue-800 block">Aérage ≥3m³/s</span>
          </div>

          <div className="text-center space-y-1">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-300 flex items-center justify-center text-emerald-600 mx-auto shadow-sm">
              <Activity className="w-4 h-4" />
            </div>
            <span className="text-[8px] font-black uppercase text-emerald-800 block">Purge Barre Alu</span>
          </div>

          <div className="text-center space-y-1">
            <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-400 flex items-center justify-center text-rose-600 mx-auto shadow-sm animate-pulse">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <span className="text-[8px] font-black uppercase text-rose-800 block">Culots &gt;20cm</span>
          </div>
        </div>

        <div className="absolute bottom-1 right-2 bg-slate-950/90 border border-rose-400/40 text-rose-300 text-[9px] font-black uppercase px-2 py-0.5 rounded-md flex items-center gap-1 font-mono">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping" />
          Zéro-Accident SMI
        </div>
      </div>
    );
  }

  // Diagnostic
  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-2 relative">
      <div className="w-full max-w-[220px] space-y-2">
        <div className="flex items-end justify-between gap-1.5 h-16 px-2 border-b border-slate-300 pb-1">
          <div className="w-full bg-indigo-200 rounded-t h-5 text-[8px] text-center font-bold text-indigo-900">&lt;50mm</div>
          <div className="w-full bg-indigo-600 rounded-t h-14 text-[8px] text-center font-bold text-white flex items-center justify-center shadow-sm">D50</div>
          <div className="w-full bg-indigo-300 rounded-t h-8 text-[8px] text-center font-bold text-indigo-900">&lt;300mm</div>
          <div className="w-full bg-indigo-100 rounded-t h-3 text-[8px] text-center font-bold text-indigo-900">Blocs</div>
        </div>
        <div className="flex items-center justify-between text-[8px] font-black uppercase text-slate-500 px-1">
          <span>Fines</span>
          <span className="text-indigo-600">Granulométrie Idéale LHD</span>
          <span>Hors-gabarit</span>
        </div>
      </div>

      <div className="absolute bottom-1 right-2 bg-slate-950/90 border border-indigo-400/40 text-indigo-300 text-[9px] font-black uppercase px-2 py-0.5 rounded-md flex items-center gap-1 font-mono">
        <BarChart3 className="w-3 h-3 text-indigo-400" />
        D50 = 120 mm
      </div>
    </div>
  );
};
