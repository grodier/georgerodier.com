import { element, say, tidyUrl } from "./page.ts";
import { storage, type Config } from "./store.ts";

const HOOK = "write:hook";
const input = element<HTMLInputElement>("hook");

export const hasHook = () => Boolean(storage.getItem(HOOK));
export const showHook = () => (input.value = storage.getItem(HOOK) ?? "");

/** Asks the host to rebuild the site, and says how that went. */
export async function rebuild(done: string, { account }: Config) {
  if (!account) return `${done} in this browser only. The real site would now rebuild.`;
  const url = storage.getItem(HOOK);
  if (!url) return `${done} in your account, but not on the site yet. Add your rebuild address in Settings.`;
  try {
    await fetch(url, { method: "POST", mode: "no-cors" });
    return `${done}. The site was asked to rebuild, which usually takes about a minute.`;
  } catch {
    return `${done} in your account, but the rebuild address didn't answer, so the site hasn't changed yet.`;
  }
}

export function watchHook(config: Config) {
  input.onchange = async () => {
    tidyUrl(input);
    if (!input.reportValidity()) return;
    storage.setItem(HOOK, input.value);
    say(input.value ? await rebuild("Saved", config) : "Rebuild address removed.");
  };
}
