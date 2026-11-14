import React from 'react';

/**
 * Carte KPI unique de la plateforme (style « soleil de droite », voir index.css).
 * Tous les KPI des pages passent par ce composant : un seul endroit à modifier.
 *
 *  - tone   : couleur du chiffre et de l'icône (statut) ; 'neutral' = encre sombre + or
 *  - layout : 'row' (icône à droite) ou 'stack' (libellé + icône en haut, chiffre dessous)
 *  - onClick / active : carte cliquable (ex. onglets de Rapport Consolidé)
 */
export type KpiTone = 'neutral' | 'ok' | 'warn' | 'bad';

interface KpiCardProps {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Unité affichée à côté du chiffre (petit, grise). */
  unit?: React.ReactNode;
  /** Ligne de contexte sous le chiffre (objectif, taux, période…). */
  note?: React.ReactNode;
  icon?: React.ReactNode;
  /** Contenu libre sous le chiffre (lignes de détail, pastilles…). */
  children?: React.ReactNode;
  tone?: KpiTone;
  layout?: 'row' | 'stack';
  /** 'text' pour une valeur littérale (nom de cause, de secteur…) : police normale, une ligne. */
  valueKind?: 'number' | 'text';
  onClick?: () => void;
  active?: boolean;
  className?: string;
  title?: string;
  id?: string;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label, value, unit, note, icon, tone = 'neutral', layout = 'row', valueKind = 'number', children, onClick, active, className = '', title, id,
}) => {
  const valueCls = `kpi-card__value ${valueKind === 'text' ? 'kpi-card__value--text' : ''}`.trim();
  const cls = `kpi-card ${tone !== 'neutral' ? `kpi-card--${tone}` : ''} ${layout === 'stack' ? 'kpi-card--stack' : ''} ${className}`.trim();
  const text = (
    <div className="min-w-0">
      <span className="kpi-card__label">{label}</span>
      <span className={valueCls}>
        {value}
        {unit != null && unit !== '' && <small className="kpi-card__unit">{unit}</small>}
      </span>
      {note != null && note !== '' && <span className="kpi-card__note">{note}</span>}
      {children && <div className="mt-1.5 space-y-1">{children}</div>}
    </div>
  );
  const iconEl = icon ? <div className="kpi-card__icon" aria-hidden="true">{icon}</div> : null;

  const body = layout === 'stack' ? (
    <>
      <div className="kpi-card__top">
        <span className="kpi-card__label">{label}</span>
        {iconEl}
      </div>
      <div className="min-w-0">
        <span className={valueCls} style={{ marginTop: 0 }}>
          {value}
          {unit != null && unit !== '' && <small className="kpi-card__unit">{unit}</small>}
        </span>
        {note != null && note !== '' && <span className="kpi-card__note">{note}</span>}
        {children && <div className="mt-1.5 space-y-1">{children}</div>}
      </div>
    </>
  ) : (
    <>
      {text}
      {iconEl}
    </>
  );

  if (onClick) {
    return (
      <button type="button" id={id} title={title} className={cls} onClick={onClick} aria-pressed={!!active}>
        {body}
      </button>
    );
  }
  return <div id={id} title={title} className={cls}>{body}</div>;
};
