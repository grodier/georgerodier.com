import type { site } from "../config.ts";
import type { AtRecord, Blob as Uploaded } from "../lib/post.ts";

export type Config = {
  site: typeof site;
  account: { did: string; handle: string; pds: string } | null;
  did: string;
  scope: string;
};

/** Where posts live: George's repo (repo.ts) or, in sample mode, this browser (demo.ts). */
export type Store = {
  /** Finishes or restores a sign-in. False means signed out. */
  resume(): Promise<boolean>;
  /** Resolves once signed in. The real one leaves the page, so it never does. */
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  list(): Promise<AtRecord[]>;
  /** `cid` is the version being replaced, or null for a new record. */
  save(key: string, value: Record<string, unknown>, cid: string | null): Promise<AtRecord>;
  remove(key: string, cid: string): Promise<void>;
  /** Missing in sample mode, where published images also stay in this browser. */
  upload?(file: Blob): Promise<Uploaded>;
};

export class SignedOut extends Error {}

export class Conflict extends Error {
  message = "it was changed somewhere else after you opened it. Reload the page to choose which version to keep";
}

function browserStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> {
  try {
    localStorage.getItem("");
    return localStorage;
  } catch {
    // Sandboxed frames block localStorage. Like the real one, this lists its entries with Object.keys.
    const memory: Record<string, any> = Object.create({
      getItem: (key: string) => memory[key] ?? null,
      setItem: (key: string, value: string) => (memory[key] = value),
      removeItem: (key: string) => delete memory[key],
    });
    return memory as Storage;
  }
}

export const storage = browserStorage();
