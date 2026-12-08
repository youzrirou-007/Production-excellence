import React, { useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { FAMILY_LABEL, POSTE_LABEL, formatTraceValue, summarizeChanges, type TraceChange } from '../lib/changeTrace';

const KIND: Record<TraceChange['kind'], { label: string; cls: string }> = {
  modified: { label: 'Modifiée', cls: 'bg-[#FFF5DA] text-[#8A6A12] border-[#E9D49A]' },
  added: { label: 'Ajoutée', cls: 'bg-[#EEF7F0] text-[#2F7A4A] border-[#BFE0C9]' },
  removed: { label: 'Supprimée', cls: 'bg-[#FDF1F0] text-[#B3261E] border-[#F2C9C5]' },
};

/** Liste des différences d'un rescellement ou d'une fiche modifiée : avant → après, ligne par ligne. */
export const TraceChanges: React.FC<{ changes: TraceChange[]; chantierName?: (id: string) => string }> = ({ changes, chantierName }) => (
  <div className="space-y-2">
    {changes.map((c, i) => {
      const where = [
        POSTE_LABEL[c.poste] || c.poste,
        FAMILY_LABEL[c.family] || c.family,
        c.chantierId ? (chantierName?.(c.chantierId) || c.chantierId) : null,
        c.who,
        c.smiLine ? `ligne SMI ${c.smiLine}` : null,
      ].filter(Boolean).join(' · ');
      return (
        <div key={i} className="rounded-xl border border-[#EFE5CC] bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border ${KIND[c.kind].cls}`}>{KIND[c.kind].label}</span>
            <span className="text-[11px] font-bold text-[#3A3226]">{where}</span>
          </div>
          {c.kind === 'modified' ? (
            <table className="mt-1.5 w-full text-[11px]">
              <tbody>
                {c.fields.map(f => (
                  <tr key={f.field} className="border-t border-[#F6EEDA] first:border-t-0">
                    <td className="py-1 pr-3 font-semibold text-[#7C6A3E] w-[38%]">{f.label}</td>
                    <td className="py-1 pr-2 font-mono text-slate-500 line-through decoration-[#C9A44A]/60">{formatTraceValue(f.before)}</td>
                    <td className="py-1 pr-2 text-[#B8860B] font-black">→</td>
                    <td className="py-1 font-mono font-black text-slate-900">{formatTraceValue(f.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={`mt-1 text-[11px] font-mono ${c.kind === 'removed' ? 'text-[#B3261E]' : 'text-[#2F7A4A]'}`}>
              {c.summary.length ? c.summary.map(s => `${s.label} ${formatTraceValue(s.value)}`).join(' · ') : 'Ligne sans valeur chiffrée'}
            </p>
          )}
        </div>
      );
    })}
  </div>
);

const ACTION_LABEL: Record<string, string> = {
  DESCELLAGE: 'Descellement', RESCELLEMENT: 'Rescellement', SCELLEMENT: 'Scellement', 'MODIFICATION PLAN': 'Fiche de planification modifiée',
  MODIFICATION_EXPLICATION: 'Explication modifiée', SUPPRESSION_TIR_RATE: 'Tir raté supprimé', REOUVERTURE_MOIS: 'Mois rouvert',
  CLOTURE_MOIS: 'Mois clôturé', REFUS_DEMANDE: 'Demande refusée', APPROBATION_MODIFICATION: 'Planification déverrouillée',
};
const ROLE_LABEL: Record<string, string> = { secretary: 'Secrétaire SMI', responsible: 'Responsable de chantier SMI', direction: 'Direction', admin: 'Superadministrateur' };
const EXPL_LABEL: Record<string, string> = { status: 'Statut', cause: 'Cause (code)', causeLabel: 'Cause', remarks: 'Remarque', reportedBy: 'Saisie par', reportedAt: 'Saisie le' };
const when = (ts?: string) => {
  if (!ts) return '';
  const d = new Date(ts);
  return isNaN(d.getTime()) ? ts : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Une entrée du journal avec, quand elle en porte, ses changements dépliables (avant → après). */
export const TraceEntry: React.FC<{ log: any; chantierName?: (id: string) => string; defaultOpen?: boolean }> = ({ log, chantierName, defaultOpen }) => {
  const [open, setOpen] = useState(!!defaultOpen);
  const changes: TraceChange[] = Array.isArray(log.changes) ? log.changes : [];
  const explBefore = log.before && typeof log.before === 'object' ? log.before : null;
  const explAfter = log.after && typeof log.after === 'object' ? log.after : null;
  const hasDetail = changes.length > 0 || (explBefore && explAfter);
  const motif = log.unsealReason || log.reason || null;
  return (
    <div className="rounded-2xl border border-[#EBDDB2] bg-[#FFFDF6] px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] font-black text-[#3A3226] flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#B8860B]" />
            {ACTION_LABEL[log.action] || String(log.action || 'Action').replace(/_/g, ' ').toLowerCase()}
            {log.targetDate && <span className="font-mono text-[#9C7A2B]">· {String(log.targetDate).split('-').reverse().join('/')}</span>}
          </p>
          <p className="text-[10.5px] font-semibold text-slate-500 mt-0.5">
            {log.userName || log.user}{log.userRole ? ` · ${ROLE_LABEL[log.userRole] || log.userRole}` : ''} · {when(log.timestamp)}
          </p>
          {log.action === 'DESCELLAGE' && log.approvalRequestId && typeof log.details === 'string' && (
            <p className="text-[11px] text-[#5B4A24] mt-1">{log.details.split(' Motif :')[0].replace(/^Registre du [^ ]+ /, 'Registre ').replace(/\.$/, '')}.</p>
          )}
          {motif && <p className="text-[11px] text-[#5B4A24] mt-1"><span className="font-black text-[#9C7A2B]">Motif :</span> {motif}</p>}
          {log.changesUnavailable && <p className="text-[10.5px] font-semibold text-slate-400 mt-1">Changements non disponibles : descellement antérieur au traçage.</p>}
          {log.action === 'RESCELLEMENT' && Array.isArray(log.changes) && log.changes.length === 0 && (
            <p className="text-[10.5px] font-semibold text-slate-500 mt-1">Aucune différence avec le registre scellé.</p>
          )}
        </div>
        {hasDetail && (
          <button
            type="button"
            onClick={() => setOpen(v => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#b8860b] to-[#e0b83a] text-white shadow-sm cursor-pointer"
          >
            {open ? 'Masquer' : `Voir les changements${changes.length ? ` (${changes.length})` : ''}`}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
      {open && changes.length > 0 && (
        <div className="mt-2.5">
          <p className="text-[10px] font-bold text-[#9C8552] mb-1.5">{summarizeChanges(changes)}</p>
          <TraceChanges changes={changes} chantierName={chantierName} />
        </div>
      )}
      {open && !changes.length && explBefore && explAfter && (
        <table className="mt-2.5 w-full text-[11px] bg-white rounded-xl border border-[#EFE5CC]">
          <tbody>
            {Array.from(new Set([...Object.keys(explBefore), ...Object.keys(explAfter)]))
              .filter(k => JSON.stringify(explBefore[k] ?? null) !== JSON.stringify(explAfter[k] ?? null))
              .map(k => (
                <tr key={k} className="border-t border-[#F6EEDA] first:border-t-0">
                  <td className="px-3 py-1 font-semibold text-[#7C6A3E]">{EXPL_LABEL[k] || k}</td>
                  <td className="px-2 py-1 font-mono text-slate-500 line-through">{formatTraceValue(explBefore[k])}</td>
                  <td className="px-2 py-1 font-mono font-black text-slate-900">→ {formatTraceValue(explAfter[k])}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

/** Actions dont le détail sert à suivre une correction de bout en bout. */
export const TRACED_ACTIONS = new Set(['DESCELLAGE', 'RESCELLEMENT', 'MODIFICATION PLAN', 'MODIFICATION_EXPLICATION', 'SUPPRESSION_TIR_RATE', 'REOUVERTURE_MOIS', 'REFUS_DEMANDE', 'APPROBATION_MODIFICATION']);
