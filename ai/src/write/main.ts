import { newPath, newRecordKey, parseTags, recordKey, toPosts, toRecord, type AtRecord, type Post } from "../lib/post.ts";
import { SignedOut, storage, type Config } from "./store.ts";

type Fields = { title: string; link: string; body: string; tags: string };
type Unsaved = { fields: Fields; cid?: string; key: string };

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const status = element("status");
const form = element<HTMLFormElement>("form");
const fieldset = element<HTMLFieldSetElement>("fields");
const preview = element<HTMLDetailsElement>("preview");
const confirmation = element<HTMLDialogElement>("confirm");
const hook = element<HTMLInputElement>("hook");
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;

const config: Config = JSON.parse(status.dataset.config!);
const { site, did } = config;
const { openStore } = await (config.account ? import("./repo.ts") : import("./demo.ts"));
const store = openStore(config);

let signedIn = false;
let records: AtRecord[] = [];
let editing: { slot: string; post?: Post; key: string; original: Fields };
let notice: [text: string, url?: string] = [""];

function say(text: string, url?: string) {
  status.textContent = text;
  if (!url) return;
  const link = document.createElement("a");
  link.href = link.textContent = url;
  status.append(" ", link);
}

// fetch() throws a TypeError when no answer arrives, which can happen after the change was saved.
const reason = (error: unknown) =>
  error instanceof TypeError ? "no answer came back. Check your connection and try again" : (error as Error).message;

// Views. The URL hash is empty for the list, "new", or the record key of the note being edited.

const slotInUrl = () => location.hash.slice(1);

function route() {
  confirmation.close();
  say(...notice);
  notice = [""];
  const slot = slotInUrl();
  element("signed-out").hidden = signedIn;
  element("list").hidden = !signedIn || slot !== "";
  element("editor").hidden = !signedIn || slot === "";
  if (!signedIn) return;
  if (slot) openEditor(slot);
  else showList();
}

function showList(text?: string, url?: string) {
  if (text) notice = [text, url];
  if (slotInUrl()) return location.replace("#"); // Calls route() again.
  if (text) return route();
  element("new").textContent = readUnsaved("new") ? "Continue your unsaved note" : "New note";
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: site.timeZone });
  element("posts").replaceChildren(
    ...toPosts(records, did).map((post) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = `#${recordKey(post.uri)}`;
      link.textContent = post.title;
      const unsaved = readUnsaved(recordKey(post.uri)) ? ", unsaved changes" : "";
      item.append(link, `, ${date.format(new Date(post.publishedAt))}${unsaved}`);
      return item;
    }),
  );
}

// Editor

const read = () => Object.fromEntries(new FormData(form)) as Fields;

function fill(fields: Fields) {
  for (const [name, value] of Object.entries(fields)) field(name).value = value;
  showPreview();
}

async function showPreview() {
  if (!preview.open) return;
  const { renderMarkdown } = await import("../lib/markdown.ts");
  preview.querySelector("div")!.innerHTML = renderMarkdown(field("body").value);
}

const unsavedKey = (slot: string) => `write:unsaved:${slot}`;
const readUnsaved = (slot: string): Unsaved | null => JSON.parse(storage.getItem(unsavedKey(slot)) ?? "null");

function openEditor(slot: string) {
  const post = toPosts(records, did).find(({ uri }) => recordKey(uri) === slot);
  const unsaved = readUnsaved(slot);
  if (!post && !unsaved && slot !== "new") return showList("That note no longer exists.");

  fill({
    title: post?.title ?? "",
    link: post?.link ?? "",
    body: post?.body ?? "",
    tags: post?.tags.join(", ") ?? "",
  });
  editing = { slot, post, key: post ? slot : (unsaved?.key ?? newRecordKey()), original: read() };
  if (unsaved) fill(unsaved.fields);

  element("restored").hidden = !unsaved;
  element("restored").querySelector("span")!.textContent =
    unsaved?.cid === post?.cid
      ? "Restored unsaved changes."
      : "Restored unsaved changes, but the published note has changed since. Updating replaces it.";
  element("save").textContent = post ? "Update" : "Publish";
  element("delete").hidden = !post;
  scrollTo(0, 0);
  if (!post) field("title").focus();
}

function autosave() {
  const { slot, post, key, original } = editing;
  const fields = read();
  if (JSON.stringify(fields) === JSON.stringify(original)) storage.removeItem(unsavedKey(slot));
  else storage.setItem(unsavedKey(slot), JSON.stringify({ fields, cid: post?.cid, key }));
}

/** Another tab may have replaced the unsaved text with its own. */
function forgetUnsaved() {
  if (readUnsaved(editing.slot)?.key === editing.key) storage.removeItem(unsavedKey(editing.slot));
}

function ask(question: string, action: string) {
  confirmation.querySelector("p")!.textContent = question;
  element("yes").textContent = action;
  confirmation.returnValue = "";
  confirmation.showModal();
  return new Promise<boolean>((resolve) => {
    confirmation.onclose = () => resolve(confirmation.returnValue === "yes");
  });
}

/** Blocks the form while `work` runs, and leaves the text in place if it fails. */
async function busy(progress: string, failure: string, work: () => Promise<void>) {
  const focused = document.activeElement as HTMLElement | null;
  fieldset.disabled = true;
  say(progress);
  try {
    await work();
  } catch (error) {
    if (error instanceof SignedOut) return showSignedOut();
    say(`${failure}: ${reason(error)}. Your text is still here.`);
  } finally {
    fieldset.disabled = false;
    focused?.focus();
  }
}

async function rebuild(done: string) {
  if (!config.account) return `${done} in this browser only. The real site would now rebuild.`;
  const url = storage.getItem("write:hook");
  if (!url) return `${done} in your account, but not on the site yet. Add your rebuild address in Settings.`;
  try {
    await fetch(url, { method: "POST", mode: "no-cors" });
    return `${done}. The site was asked to rebuild, which usually takes about a minute.`;
  } catch {
    return `${done} in your account, but the rebuild address didn't answer, so the site hasn't changed yet.`;
  }
}

function tidyUrl(input: HTMLInputElement) {
  const url = input.value.trim();
  input.value = url && !/^[a-z]+:/i.test(url) ? `https://${url}` : url;
}

function save() {
  if (fieldset.disabled) return;
  const { post, key } = editing;
  tidyUrl(field("link"));
  const fields = read();
  const draft = {
    title: fields.title.trim(),
    link: fields.link || undefined,
    body: fields.body.trim(),
    tags: parseTags(fields.tags),
  };
  field("title").setCustomValidity(draft.title ? "" : "Add a title.");
  field("body").setCustomValidity(draft.body || draft.link ? "" : "Write a note or add a link.");
  if (!form.reportValidity()) return;

  busy(post ? "Updating…" : "Publishing…", post ? "Not updated" : "Not published", async () => {
    // Another device may have taken the path, or an earlier try may have saved without us hearing back.
    if (!post) records = await store.list();
    const existing = records.find(({ uri }) => recordKey(uri) === key);
    const path = String(existing?.value.path ?? newPath(draft.title, records.map(({ value }) => String(value.path))));
    const record = await toRecord(draft, did, path, existing?.value);
    const saved = await store.save(key, record, existing?.cid ?? null);
    records = [saved, ...records.filter((record) => record !== existing)];
    forgetUnsaved();
    const willShow = config.account && storage.getItem("write:hook");
    showList(await rebuild(post ? "Updated" : "Published"), willShow ? site.url + path : undefined);
  });
}

element("save").onclick = save;
form.onkeydown = (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) save();
};
form.oninput = () => {
  for (const name of ["title", "body"]) field(name).setCustomValidity("");
  autosave();
  showPreview();
};
preview.ontoggle = showPreview;
element("yes").onclick = () => confirmation.close("yes");
element("no").onclick = () => confirmation.close();

element("discard").onclick = async () => {
  if (!(await ask("Discard your unsaved changes?", "Discard"))) return;
  storage.removeItem(unsavedKey(editing.slot));
  openEditor(editing.slot);
};

element("delete").onclick = async () => {
  const { slot, post } = editing;
  if (!post || !(await ask(`Delete “${post.title}”?`, "Delete"))) return;
  busy("Deleting…", "Not deleted", async () => {
    await store.remove(slot, post.cid);
    records = records.filter(({ uri }) => uri !== post.uri);
    forgetUnsaved();
    showList(await rebuild("Deleted"));
  });
};

// Settings and sign-in

hook.value = storage.getItem("write:hook") ?? "";
hook.onchange = async () => {
  tidyUrl(hook);
  if (!hook.reportValidity()) return;
  storage.setItem("write:hook", hook.value);
  say(hook.value ? await rebuild("Saved") : "Rebuild address removed.");
};

function showSignedOut() {
  signedIn = false;
  notice = ["Your sign-in has expired. Unsaved text is kept in this browser and will be here after you sign in."];
  route();
}

element("sign-in").onclick = () => {
  say("Opening the sign-in page…");
  store.signIn().catch((error) => say(`Sign-in failed: ${reason(error)}.`));
};

const signOutButton = document.getElementById("sign-out");
if (signOutButton)
  signOutButton.onclick = async () => {
    signedIn = false;
    route();
    await store.signOut();
  };

addEventListener("hashchange", route);

try {
  say("Loading…");
  signedIn = await store.resume();
  if (signedIn) records = await store.list();
  route();
} catch (error) {
  if (error instanceof SignedOut) showSignedOut();
  else {
    // Still signed in means the list failed. An empty list would look like lost posts.
    if (!signedIn) route();
    say(signedIn ? `Couldn't load your notes: ${reason(error)}. Reload to try again.` : reason(error));
  }
}
