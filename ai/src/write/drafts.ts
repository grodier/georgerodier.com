import { embedFor } from "../lib/embed.ts";
import { newRecordKey } from "../lib/post.ts";
import { storage } from "./store.ts";
import { asQuote, isUrl } from "./toolbar.ts";

export type Fields = { title: string; link: string; body: string; tags: string };

/** `cid` is the version of the published note these changes started from. */
type Unsaved = { fields: Fields; cid?: string };

// Unsaved text is stored under the key its record has or will have, so every note keeps its own.
const PREFIX = "write:draft:";

export const readUnsaved = (key: string): Unsaved | null => JSON.parse(storage.getItem(PREFIX + key) ?? "null");
export const keepUnsaved = (key: string, unsaved: Unsaved) => storage.setItem(PREFIX + key, JSON.stringify(unsaved));
export const forgetUnsaved = (key: string) => storage.removeItem(PREFIX + key);

/** Newest first, because the keys are timestamps. */
export const unsavedKeys = () =>
  Object.keys(storage)
    .filter((name) => name.startsWith(PREFIX))
    .map((name) => name.slice(PREFIX.length))
    .sort()
    .reverse();

export const setKeyInUrl = (key: string) => history.replaceState(null, "", `${location.pathname}#${key}`);

/** Turns /write?link=…&title=…&note=… into a draft. Any site can send these, so they only ever fill in fields. */
export function takeShared() {
  const params = new URLSearchParams(location.search);
  const get = (name: string) => params.get(name)?.trim() ?? "";
  const link = isUrl(get("link")) ? get("link") : "";
  const title = embedFor(link) ? "" : get("title"); // A social post's page title is mostly the post itself.
  const body = get("note") && `${asQuote(get("note"))}\n\n`;
  if (!link && !title && !body) return;
  const key = newRecordKey();
  keepUnsaved(key, { fields: { title, link, body, tags: "" } });
  setKeyInUrl(key);
}
