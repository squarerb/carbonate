"use client";

import { useEffect, useState } from "react";

/**
 * A QR code of the current URL, shown only on printed receipts. It's built in
 * the browser because the URL of an encrypted slip includes its key in the
 * #fragment, which the server never sees.
 */
export function ReceiptQr() {
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("qrcode")
      .then((QRCode) =>
        QRCode.toString(window.location.href, {
          type: "svg",
          margin: 0,
          errorCorrectionLevel: "M",
          color: { dark: "#000000", light: "#ffffff" },
        })
      )
      .then((markup) => {
        if (!cancelled) setSvg(markup);
      })
      .catch(() => {
        // No QR on the printout is fine; never break the page over it.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!svg) return null;

  return (
    <div className="hidden print:flex flex-col items-center gap-1 mt-4">
      <div
        className="receipt-qr"
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <span className="text-[10px]">scan to view this slip online</span>
    </div>
  );
}
