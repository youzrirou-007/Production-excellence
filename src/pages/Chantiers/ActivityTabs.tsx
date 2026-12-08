/** Boutons de type au-dessus de la courbe : Tout · Avancement · Cheminée · Creusement divers · Sondage T28. */
import React from 'react';
import { toFixedFr } from '../../lib/formatNumber';
import { ACTIVITY_COLOR, ACTIVITY_FILTERS, ACTIVITY_LABEL, type ActivityFilter } from '../../lib/chantierActivity';

export const ActivityTabs: React.FC<{
  value: ActivityFilter;
  onChange: (f: ActivityFilter) => void;
  /** Mètres réalisés de la période pour chaque filtre. */
  meters: Record<ActivityFilter, number>;
}> = ({ value, onChange, meters }) => (
  <div className="ch-tabs" role="tablist" aria-label="Type d'activité">
    {ACTIVITY_FILTERS.map(f => {
      const on = f === value;
      return (
        <button key={f} type="button" role="tab" aria-selected={on} onClick={() => onChange(f)}
          className={`ch-tab ${on ? 'ch-tab--on' : ''}`}>
          {f !== 'all' && <span className="ch-tab__dot" style={{ background: ACTIVITY_COLOR[f] }} />}
          <span className="ch-tab__label">{ACTIVITY_LABEL[f]}</span>
          <span className="ch-tab__m">{toFixedFr(meters[f] || 0, 1)} m</span>
        </button>
      );
    })}
  </div>
);
