const UNITS: [seconds: number, label: string][] = [
  [86_400, 'd'],
  [3_600, 'h'],
  [60, 'min'],
];

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return 'Sin datos';
  if (seconds < 1) return '< 1 s';
  const unit = UNITS.find(([size]) => seconds >= size);
  if (!unit) return `${Math.round(seconds)} s`;
  const [size, label] = unit;
  return `${(seconds / size).toLocaleString('es', { maximumFractionDigits: 1 })} ${label}`;
}

const dayFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function formatDay(date: string): string {
  return dayFormat.format(new Date(`${date}T00:00:00Z`));
}
