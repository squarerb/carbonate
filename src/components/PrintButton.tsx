"use client";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="border-2 border-[var(--ink)] px-3 py-1.5 text-sm hover:bg-[var(--ink)] hover:text-[var(--paper)] transition-colors"
    >
      Print
    </button>
  );
}
