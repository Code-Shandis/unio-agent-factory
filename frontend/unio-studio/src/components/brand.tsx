/** The mark is the product's subject: one agent delegating to two others. */
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" className="flex-none">
        <rect width="30" height="30" rx="8" fill="var(--accent)" />
        <path d="M9 15 L21 8.5 M9 15 L21 21.5" stroke="var(--accent-ink)" strokeWidth="2" fill="none" />
        <circle cx="9" cy="15" r="4" fill="var(--accent-ink)" />
        <circle cx="21" cy="8.5" r="2.8" fill="var(--accent-ink)" />
        <circle cx="21" cy="21.5" r="2.8" fill="var(--accent-ink)" />
      </svg>
      <span className={compact ? "max-lg:sr-only" : undefined}>
        <span className="font-bold tracking-tight">UNIO</span> <span className="muted">Agent Factory</span>
      </span>
    </span>
  );
}
