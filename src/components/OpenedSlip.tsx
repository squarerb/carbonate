"use client";

import { useEffect, useState } from "react";
import { useUrlHash } from "@/lib/useUrlHash";
import type { RevealedPaste } from "@/app/p/[id]/actions";
import { decryptPayload, keyFromHash } from "@/lib/e2e";
import { highlightInBrowser } from "@/lib/highlightClient";
import { languageLabel } from "@/lib/languages";
import { MetaRow } from "@/components/MetaRow";
import { PasteBody } from "@/components/PasteBody";
import { DottedRule } from "@/components/ReceiptShell";

type Readable = {
  title: string | null;
  language: string | null;
  content: string;
  highlighted: string;
};

type State =
  | { kind: "decrypting" }
  | { kind: "ready"; slip: Readable }
  | { kind: "error"; message: string };

const MISSING_KEY =
  "This slip is end-to-end encrypted, and the link you opened is missing its key (the part after #). Ask the sender for the full link.";
const BAD_KEY =
  "Couldn't decrypt this slip. The key in the link is wrong or incomplete.";

/**
 * Shows a slip whose content is in hand: decrypting it in the browser first
 * if it's end-to-end encrypted. Title and language rows are shown here
 * because, for encrypted or sealed slips, the server-rendered header
 * couldn't show them.
 */
export function OpenedSlip({
  slip,
  rawUrl,
}: {
  slip: RevealedPaste;
  rawUrl?: string;
}) {
  const [state, setState] = useState<State>(() =>
    slip.encrypted
      ? { kind: "decrypting" }
      : {
          kind: "ready",
          slip: {
            title: slip.title,
            language: slip.language,
            content: slip.content,
            highlighted: slip.highlighted ?? "",
          },
        }
  );

  // Re-run decryption when the #key changes (e.g. someone fixes a mistyped
  // link in the address bar, which doesn't reload the page).
  const hash = useUrlHash();

  useEffect(() => {
    if (!slip.encrypted || hash === null) return;
    let cancelled = false;

    (async () => {
      const key = keyFromHash(hash);
      if (!key) {
        if (!cancelled) setState({ kind: "error", message: MISSING_KEY });
        return;
      }
      try {
        const payload = await decryptPayload(slip.content, key);
        const highlighted = await highlightInBrowser(payload.content, payload.language);
        if (!cancelled) setState({ kind: "ready", slip: { ...payload, highlighted } });
      } catch {
        if (!cancelled) setState({ kind: "error", message: BAD_KEY });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [slip.encrypted, slip.content, hash]);

  const linkAlive = slip.viewsLeft === null || slip.viewsLeft > 0;
  const readsNote =
    slip.viewsLeft === null ? null : slip.viewsLeft === 0 ? (
      <p className="text-xs text-[var(--stamp-red)] mb-3">
        That was the last read. This slip is now destroyed, so copy what you
        need before leaving the page.
      </p>
    ) : (
      <p className="text-xs text-[var(--ink-faint)] mb-3">
        {slip.viewsLeft} {slip.viewsLeft === 1 ? "read" : "reads"} left on this slip.
      </p>
    );

  if (state.kind === "decrypting") {
    return (
      <p className="text-sm text-center text-[var(--ink-faint)] py-4" role="status">
        Decrypting in your browser…
      </p>
    );
  }

  if (state.kind === "error") {
    return (
      <>
        {readsNote}
        <p className="text-sm text-center text-[var(--stamp-red)] py-4" role="alert">
          {state.message}
        </p>
      </>
    );
  }

  const showMeta = slip.encrypted || slip.viewsLeft !== null;

  return (
    <>
      {readsNote}
      {showMeta && (
        <>
          <div className="text-sm">
            {state.slip.title && <MetaRow label="label">{state.slip.title}</MetaRow>}
            <MetaRow label="lang">{languageLabel(state.slip.language)}</MetaRow>
          </div>
          <DottedRule />
        </>
      )}
      <PasteBody
        content={state.slip.content}
        highlighted={state.slip.highlighted}
        rawUrl={rawUrl}
        linkAlive={linkAlive}
      />
    </>
  );
}
