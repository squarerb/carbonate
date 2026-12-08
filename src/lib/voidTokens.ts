/**
 * Void tokens live only in the creator's browser (localStorage), so the
 * "Void this slip" button appears for whoever printed it and nobody else.
 */
const key = (id: string) => `carbonate:void:${id}`;

export function saveVoidToken(id: string, token: string) {
  try {
    localStorage.setItem(key(id), token);
  } catch {
    // Storage unavailable (private mode, quota): the slip just can't be voided here.
  }
}

export function loadVoidToken(id: string): string | null {
  try {
    return localStorage.getItem(key(id));
  } catch {
    return null;
  }
}

export function forgetVoidToken(id: string) {
  try {
    localStorage.removeItem(key(id));
  } catch {
    // ignore
  }
}
