import { number } from '../format.ts';

type Props = {
  bars: { label: string; value: number }[];
  selected: number | null;
  onSelect: (index: number) => void;
};

export function BarChart({ bars, selected, onSelect }: Props) {
  const max = Math.max(...bars.map((bar) => bar.value), 1);
  return (
    <div className="chart">
      {bars.map((bar, i) => (
        <button
          key={bar.label}
          className="chart-bar"
          aria-pressed={i === selected}
          aria-label={`${bar.label}: ${number(bar.value)} shillings`}
          data-dimmed={selected !== null && i !== selected}
          onClick={() => onSelect(i)}
        >
          <span className="chart-value">{number(bar.value)}</span>
          <span className="chart-fill" style={{ height: (bar.value / max) * 90 }} />
          <span className="chart-label">{bar.label}</span>
        </button>
      ))}
    </div>
  );
}
