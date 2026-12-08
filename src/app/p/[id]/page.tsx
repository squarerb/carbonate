import type { Metadata } from "next";
import Link from "next/link";
import { peekPaste, viewsLeft } from "@/lib/db";
import { highlight } from "@/lib/highlight";
import { languageLabel } from "@/lib/languages";
import { ReceiptShell, DottedRule } from "@/components/ReceiptShell";
import { MetaRow } from "@/components/MetaRow";
import { PasteBody } from "@/components/PasteBody";
import { BurnReveal } from "@/components/BurnReveal";
import { OpenedSlip } from "@/components/OpenedSlip";
import { VoidButton } from "@/components/VoidButton";

// Slips are shared by link, not meant to be found by search engines.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function PastePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Never use up a view here: a GET can come from a link-preview bot or a
  // prefetch. View-limited slips are opened only by the Reveal button's action.
  const paste = peekPaste(id);

  if (!paste) {
    return (
      <ReceiptShell>
        <div className="text-center py-6">
          <p
            className="text-2xl -rotate-6 inline-block border-4 border-[var(--stamp-red)] text-[var(--stamp-red)] px-4 py-1 mb-4"
            style={{ fontFamily: "var(--font-stamp)" }}
          >
            VOID
          </p>
          <p className="text-sm text-[var(--ink-faint)]">
            This slip doesn&apos;t exist anymore. It expired, used up its
            reads, or was voided by whoever printed it.
          </p>
          <Link
            href="/"
            className="inline-block mt-5 border-2 border-[var(--ink)] px-4 py-2 text-sm hover:bg-[var(--ink)] hover:text-[var(--paper)] transition-colors print:hidden"
          >
            Print a new one
          </Link>
        </div>
      </ReceiptShell>
    );
  }

  const left = viewsLeft(paste);
  const sealed = left !== null;
  // Title and language are shown up here only when the server can see them
  // and the slip isn't sealed (a sealed slip's title stays hidden from
  // link-preview bots until it's revealed).
  const showMetaHere = !sealed && !paste.encrypted;

  const statusLine =
    left === null
      ? paste.expiresAt
        ? `valid until ${formatTimestamp(paste.expiresAt)}`
        : "does not expire"
      : left === 1
        ? paste.maxViews === 1
          ? "single read — destroyed once revealed"
          : "1 read left — destroyed once revealed"
        : `${left} of ${paste.maxViews} reads left`;

  return (
    <ReceiptShell
      footer={
        <Link href="/" className="underline underline-offset-2">
          Print a new one
        </Link>
      }
    >
      <div className="text-sm">
        <MetaRow label="No." className="font-bold tracking-wide">
          {paste.id}
        </MetaRow>
        {showMetaHere && paste.title && <MetaRow label="label">{paste.title}</MetaRow>}
        <MetaRow label="printed">{formatTimestamp(paste.createdAt)}</MetaRow>
        {showMetaHere && (
          <MetaRow label="lang">{languageLabel(paste.language)}</MetaRow>
        )}
        {paste.encrypted && (
          <MetaRow label="sealed" className="text-[var(--carbon-blue)]">
            end-to-end encrypted
          </MetaRow>
        )}
        <MetaRow
          label="status"
          className={sealed ? "text-[var(--stamp-red)]" : undefined}
        >
          {statusLine}
        </MetaRow>
        {sealed && paste.expiresAt && (
          <MetaRow label="expires">{formatTimestamp(paste.expiresAt)}</MetaRow>
        )}
      </div>

      <VoidButton id={paste.id} />

      <DottedRule />

      {sealed ? (
        // The content is deliberately not in this HTML: only the reveal
        // action sends it, and that uses up a read.
        <BurnReveal id={paste.id} viewsLeft={left} encrypted={paste.encrypted} />
      ) : paste.encrypted ? (
        <OpenedSlip
          slip={{
            title: null,
            language: null,
            content: paste.content,
            highlighted: null,
            encrypted: true,
            viewsLeft: null,
          }}
        />
      ) : (
        <PasteBody
          content={paste.content}
          highlighted={highlight(paste.content, paste.language)}
          rawUrl={`/api/pastes/${paste.id}/raw`}
        />
      )}
    </ReceiptShell>
  );
}
