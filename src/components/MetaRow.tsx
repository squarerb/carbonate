export function MetaRow({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-[var(--ink-faint)]">{label}</span>
      <span className={`text-right ${className ?? ""}`}>{children}</span>
    </div>
  );
}
