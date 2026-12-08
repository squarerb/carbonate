"use client";

import { useState, useTransition } from "react";
import { useUrlHash } from "@/lib/useUrlHash";
import { revealPaste, type RevealedPaste } from "@/app/p/[id]/actions";
import { keyFromHash } from "@/lib/e2e";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { OpenedSlip } from "@/components/OpenedSlip";

type State =
  | { kind: "sealed" }
  | { kind: "revealed"; slip: RevealedPaste }
  | { kind: "gone" };

/**
 * The sealed state of a view-limited slip. Revealing uses up one read; the
 * content isn't in the page until then, so link previews can't use reads up.
 */
export function BurnReveal({
  id,
  viewsLeft,
  encrypted,
}: {
  id: string;
  viewsLeft: number;
  encrypted: boolean;
}) {
  const [state, setState] = useState<State>({ kind: "sealed" });
  const [pending, startTransition] = useTransition();
  // For encrypted slips, refuse to spend a read when the link has no key:
  // the read would be gone and the content still unreadable.
  const hash = useUrlHash();
  const keyMissing = encrypted && hash !== null && !keyFromHash(hash);

  function handleReveal() {
    startTransition(async () => {
      const slip = await revealPaste(id);
      setState(slip ? { kind: "revealed", slip } : { kind: "gone" });
    });
  }

  if (state.kind === "revealed") {
    return <OpenedSlip slip={state.slip} />;
  }

  if (state.kind === "gone") {
    return (
      <p className="text-sm text-center text-[var(--ink-faint)] py-4">
        Too late. This slip has used up its reads, or it expired.
      </p>
    );
  }

  const last = viewsLeft === 1;

  return (
    <div className="text-center py-4">
      <p className="text-sm text-[var(--ink-faint)] mb-4">
        {last
          ? "This slip is sealed. Once you reveal it, it's destroyed and nobody else can read it, including you if you reload."
          : `This slip is sealed. Revealing it uses up one of its ${viewsLeft} remaining reads.`}
      </p>
      {keyMissing ? (
        <p className="text-sm text-[var(--stamp-red)]" role="alert">
          This slip is end-to-end encrypted, and the link you opened is missing
          its key (the part after #). Ask the sender for the full link. No read
          was used.
        </p>
      ) : (
        <div className="flex gap-2 justify-center flex-wrap print:hidden">
          <button
            type="button"
            onClick={handleReveal}
            disabled={pending}
            className="border-2 border-[var(--stamp-red)] text-[var(--stamp-red)] px-4 py-2 text-sm hover:bg-[var(--stamp-red)] hover:text-[var(--paper)] transition-colors disabled:opacity-60"
          >
            {pending ? "Tearing it open…" : last ? "Reveal and destroy" : "Reveal"}
          </button>
          <CopyLinkButton />
        </div>
      )}
    </div>
  );
}
