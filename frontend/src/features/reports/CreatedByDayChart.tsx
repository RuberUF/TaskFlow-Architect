import { useState } from 'react';
import type { Report } from '../../api/types';
import { formatDay } from './format';

export function CreatedByDayChart({ days }: { days: Report['createdByDay'] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...days.map(({ count }) => count), 1);
  const total = days.reduce((sum, { count }) => sum + count, 0);
  const activeDay = active === null ? undefined : days[active];
  const first = days[0];
  const last = days.at(-1);

  return (
    <figure className="chart">
      <figcaption>
        <strong>Tareas creadas por día</strong>
        <span>{activeDay ? `${formatDay(activeDay.date)}: ${activeDay.count}` : `Total: ${total}`}</span>
      </figcaption>
      <div
        className={`bars ${days.length > 45 ? 'bars-dense' : ''}`}
        role="img"
        aria-label={`${total} tareas creadas en ${days.length} días. Máximo diario: ${Math.max(...days.map((d) => d.count))}`}
        onPointerLeave={() => setActive(null)}
      >
        {days.map(({ date, count }, index) => (
          <div key={date} className={`bar ${index === active ? 'bar-active' : ''}`} onPointerEnter={() => setActive(index)}>
            <span style={{ height: `${(count / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="chart-axis" aria-hidden="true">
        <span>{first && formatDay(first.date)}</span>
        <span>{last && formatDay(last.date)}</span>
      </div>
      <details>
        <summary>Ver como tabla</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Día (UTC)</th>
              <th scope="col">Tareas</th>
            </tr>
          </thead>
          <tbody>
            {days
              .filter(({ count }) => count > 0)
              .map(({ date, count }) => (
                <tr key={date}>
                  <td>{formatDay(date)}</td>
                  <td>{count}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
