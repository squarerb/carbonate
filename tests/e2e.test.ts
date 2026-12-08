import { describe, expect, it } from "vitest";
import {
  decryptPayload,
  encryptPayload,
  generateKey,
  isEncryptedBlob,
  keyFromHash,
} from "@/lib/e2e";

describe("end-to-end encryption", () => {
  it("round-trips title, language and content", async () => {
    const key = generateKey();
    const payload = {
      title: "deploy notes ✓",
      language: "bash",
      content: 'echo "hi"\n\n  indented\nüñíçødé 🚀\n',
    };
    const blob = await encryptPayload(payload, key);

    expect(isEncryptedBlob(blob)).toBe(true);
    expect(blob).not.toContain("deploy");
    expect(blob).not.toContain("echo");
    expect(await decryptPayload(blob, key)).toEqual(payload);
  });

  it("fails with the wrong key", async () => {
    const blob = await encryptPayload(
      { title: null, language: null, content: "secret" },
      generateKey()
    );
    await expect(decryptPayload(blob, generateKey())).rejects.toThrow();
  });

  it("fails if the ciphertext was tampered with", async () => {
    const key = generateKey();
    const blob = await encryptPayload({ title: null, language: null, content: "secret" }, key);
    const last = blob.at(-1) === "A" ? "B" : "A";
    await expect(decryptPayload(blob.slice(0, -1) + last, key)).rejects.toThrow();
  });

  it("uses a fresh IV each time", async () => {
    const key = generateKey();
    const p = { title: null, language: null, content: "same" };
    expect(await encryptPayload(p, key)).not.toBe(await encryptPayload(p, key));
  });

  it("reads keys only from a well-formed fragment", () => {
    const key = generateKey();
    expect(keyFromHash(`#${key}`)).toBe(key);
    expect(keyFromHash("")).toBeNull();
    expect(keyFromHash("#short")).toBeNull();
  });

  it("rejects things that aren't blobs", () => {
    expect(isEncryptedBlob("hello")).toBe(false);
    expect(isEncryptedBlob("v1.abc.def")).toBe(false);
  });
});
