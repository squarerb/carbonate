"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { forgetVoidToken, loadVoidToken } from "@/lib/voidTokens";

/** Lets a slip's creator destroy it early. Renders nothing for anyone else. */
export function VoidButton({ id }: { id: string }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // localStorage only exists in the browser, so this can't happen during render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(loadVoidToken(id));
  }, [id]);

  if (!token) return null;

  async function handleVoid() {
    if (!window.confirm("Void this slip? Nobody will be able to read it again.")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/pastes/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 204 || res.status === 404) {
        forgetVoidToken(id);
        router.refresh();
        return;
      }
      const body = await res.json().catch(() => ({}));
      setError(body.error || "Couldn't void this slip.");
    } catch {
      setError("Couldn't void this slip.");
    }
    setBusy(false);
  }

  return (
    <div className="mt-3 flex items-center justify-end gap-3 text-xs print:hidden">
      {error && <span className="text-[var(--stamp-red)]">{error}</span>}
      <button
        type="button"
        onClick={handleVoid}
        disabled={busy}
        className="underline underline-offset-2 text-[var(--stamp-red)] disabled:opacity-60"
      >
        {busy ? "Voiding…" : "Void this slip"}
      </button>
    </div>
  );
}
