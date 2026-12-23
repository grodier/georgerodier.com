import type { site } from "../config.ts";
import type { AtRecord } from "../lib/post.ts";

export type Config = {
  site: typeof site;
  account: { did: string; handle: string; pds: string } | null;
  did: string;
  scope: string;
  sample: AtRecord[];
};

/** Where posts live: George's repo (repo.ts) or, in sample mode, this browser (demo.ts). */
export type Store = {
  /** Finishes or restores a sign-in. False means signed out. */
  resume(): Promise<boolean>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  list(): Promise<AtRecord[]>;
  /** `cid` is the version being replaced, or null for a new record. */
  save(key: string, value: Record<string, unknown>, cid: string | null): Promise<AtRecord>;
  remove(key: string, cid: string): Promise<void>;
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
    // Sandboxed frames block localStorage.
    const memory = new Map<string, string>();
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => memory.set(key, value),
      removeItem: (key) => memory.delete(key),
    };
  }
}

export const storage = browserStorage();
