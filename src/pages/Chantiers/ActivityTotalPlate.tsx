/**
 * Plaque « Total métrage » de la page Chantiers : le total de la période (minage + sondage T28, comme l'Espace DT),
 * puis une ligne par type d'activité et par barre. Tout est affiché : volées à 0 m et ratées comprises.
 */
import React from 'react';
import { toFixedFr } from '../../lib/formatNumber';
import { ACTIVITY_COLOR, type PeriodTotals } from '../../lib/chantierActivity';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const barLabel = (bar: string | null) => (bar ? `barre ${bar.replace('m', '').replace('.', ',')} m` : '');

export const ActivityTotalPlate: React.FC<{ totals: PeriodTotals; periodLabel: string }> = ({ totals, periodLabel }) => {
  const minage = totals.rows.filter(r => r.kind !== 'Sondage T28').reduce((s, r) => s + r.meters, 0);
  const sondage = totals.total.meters - minage;
  return (
    <div className="mb-8">
      <div className="dt-total-plate" role="group" aria-label="Métrage total de la période">
        <span className="dt-total-plate__label">Total métrage · {periodLabel}</span>
        <span className="dt-total-plate__value" style={{ fontFamily: MONO }}>
          {toFixedFr(totals.total.meters, 1)}<span className="dt-total-plate__unit">m</span>
        </span>
        {sondage > 0 && (
          <span className="dt-total-plate__split">
            Minage <b>{toFixedFr(minage, 1)}</b> m
            <span className="dt-total-plate__dot" aria-hidden="true">·</span>
            Sondage T28 <b>{toFixedFr(sondage, 1)}</b> m
          </span>
        )}
      </div>

      {totals.rows.length > 0 && (
        <div className="dt-act dt-act--wide mx-auto" role="table" aria-label="Activités de la période">
          <div className="dt-act__row dt-act__row--head" role="row">
            <span role="columnheader">Activité</span>
            <span role="columnheader" title="Volées réalisées (à 0 m comprises)">Volées</span>
            <span role="columnheader" title="Volées ratées">V.R</span>
            <span role="columnheader">Réalisé</span>
            <span role="columnheader">Prévu</span>
            <span role="columnheader" title="Mètres réalisés ÷ volées réalisées">Moyenne</span>
          </div>
          {totals.rows.map(r => (
            <div key={`${r.kind}|${r.bar}`} className="dt-act__row" role="row">
              <span className="dt-act__label" role="cell">
                <span className="dt-act__mark" style={{ background: ACTIVITY_COLOR[r.kind] }} />
                <span className="min-w-0">
                  <span className="dt-act__type">{r.kind}</span>
                  <span className="dt-act__bar">{r.kind === 'Sondage T28' ? 'non planifié' : barLabel(r.bar)}</span>
                </span>
              </span>
              <span className={`dt-act__num ${r.kind === 'Sondage T28' ? 'dt-act__num--mute' : ''}`} role="cell">{r.kind === 'Sondage T28' ? '—' : r.rounds}</span>
              <span className={`dt-act__num ${r.ratees > 0 ? 'dt-act__num--bad' : 'dt-act__num--mute'}`} role="cell">{r.ratees}</span>
              <span className={`dt-act__num ${r.meters === 0 ? 'dt-act__num--mute' : ''}`} role="cell">{toFixedFr(r.meters, 1)} m</span>
              <span className="dt-act__num dt-act__num--mute" role="cell">{r.planMeters > 0 ? `${toFixedFr(r.planMeters, 1)} m` : '—'}</span>
              <span className="dt-act__num dt-act__num--avg" role="cell">{r.avg !== null ? `${toFixedFr(r.avg, 2)} m/v` : '—'}</span>
            </div>
          ))}
          <div className="dt-act__row dt-act__row--total" role="row">
            <span role="cell">Total</span>
            <span className="dt-act__num" role="cell">{totals.total.rounds}</span>
            <span className="dt-act__num" role="cell">{totals.total.ratees}</span>
            <span className="dt-act__num" role="cell">{toFixedFr(totals.total.meters, 1)} m</span>
            <span className="dt-act__num" role="cell">{totals.total.planMeters > 0 ? `${toFixedFr(totals.total.planMeters, 1)} m` : '—'}</span>
            <span className="dt-act__num dt-act__num--avg" role="cell" title="Mètres de minage ÷ volées réalisées">{totals.total.rounds > 0 ? `${toFixedFr(minage / totals.total.rounds, 2)} m/v` : '—'}</span>
          </div>
        </div>
      )}
    </div>
  );
};
