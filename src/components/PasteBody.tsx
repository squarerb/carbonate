import { DottedRule } from "@/components/ReceiptShell";
import { CopyButton } from "@/components/CopyButton";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { PasteViewShortcuts } from "@/components/PasteViewShortcuts";
import { PrintButton } from "@/components/PrintButton";
import { ReceiptQr } from "@/components/ReceiptQr";

/**
 * The paste content plus its action row. Shared by the normal view (rendered
 * on the server) and the reveal/decrypt views (rendered in the browser).
 *
 * - `rawUrl` is omitted when there's no server-side raw copy to open
 *   (view-limited or encrypted slips).
 * - `linkAlive` is false once this read destroyed the slip, which hides
 *   "Copy link" and the printed QR code, since both would lead to VOID.
 */
export function PasteBody({
  content,
  highlighted,
  rawUrl,
  linkAlive = true,
}: {
  content: string;
  highlighted: string;
  rawUrl?: string;
  linkAlive?: boolean;
}) {
  const lineCount = content.split("\n").length;

  return (
    <>
      <PasteViewShortcuts content={content} rawUrl={rawUrl} linkAlive={linkAlive} />

      <pre
        tabIndex={0}
        aria-label="Paste content"
        className="paste-content overflow-x-auto text-xs sm:text-sm leading-relaxed bg-[var(--paper-dim)] p-3 border border-[var(--ink)]/20"
      >
        <code
          className="hljs"
          dangerouslySetInnerHTML={{ __html: highlighted }}
        />
      </pre>

      <DottedRule />

      <div className="flex items-center justify-between gap-3 text-xs text-[var(--ink-faint)] flex-wrap">
        <span>{lineCount} lines</span>
        <div className="flex gap-2 flex-wrap print:hidden">
          {linkAlive && <CopyLinkButton />}
          <CopyButton text={content} />
          <PrintButton />
          {rawUrl && (
            <a
              href={rawUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="border-2 border-[var(--ink)] px-3 py-1.5 text-sm hover:bg-[var(--ink)] hover:text-[var(--paper)] transition-colors"
            >
              Raw
            </a>
          )}
        </div>
      </div>

      {linkAlive && <ReceiptQr />}
    </>
  );
}
