export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-lg border border-slate-200 bg-white p-4 shadow-sm ${className}`}>{children}</div>;
}

export function StatCard({
  label,
  value,
  onClick,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  onClick?: () => void;
  tone?: 'default' | 'amber' | 'red' | 'green';
}) {
  const toneClass = {
    default: 'text-slate-900',
    amber: 'text-amber-700',
    red: 'text-red-700',
    green: 'text-emerald-700',
  }[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-300 hover:shadow transition disabled:cursor-default"
      disabled={!onClick}
    >
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${toneClass}`}>{value}</div>
    </button>
  );
}
