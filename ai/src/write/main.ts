import { autoTitle, imageUrl, newPath, newRecordKey, parseTags, recordKey, toPosts, toRecord, type AtRecord, type Post } from "../lib/post.ts";
import { forgetUnsaved, keepUnsaved, readUnsaved, setKeyInUrl, takeShared, unsavedKeys, type Fields } from "./drafts.ts";
import { forgetImages, keepImage, uploadImages } from "./images.ts";
import { ask, element, reason, say, stopAsking, tidyUrl } from "./page.ts";
import { hasHook, rebuild, showHook, watchHook } from "./rebuild.ts";
import { Conflict, SignedOut, storage, type Config } from "./store.ts";
import { markUsedTags, showUsedTags } from "./tags.ts";
import { editText } from "./toolbar.ts";

const form = element<HTMLFormElement>("form");
const fieldset = element<HTMLFieldSetElement>("fields");
const preview = element<HTMLDetailsElement>("preview");
const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
const note = element<HTMLTextAreaElement>("body");
const insertBlock = editText(note, addImages);

const config: Config = JSON.parse(element("status").dataset.config!);
const { site, did } = config;
const { openStore } = await (config.account ? import("./repo.ts") : import("./demo.ts"));
const store = openStore(config);

let signedIn = false;
let tried = ""; // The new note that last went to the PDS from this tab
let records: AtRecord[] = [];
let editing: { key: string; post?: Post; original: Fields };
let notice: [text: string, url?: string] = [""];

const posts = () => toPosts(records, did);

// Views. The URL hash is empty for the list, "new", "settings", or the key of the note being edited.

const keyInUrl = () => location.hash.slice(1);

function route() {
  stopAsking();
  say(...notice);
  notice = [""];
  const key = keyInUrl();
  element("signed-out").hidden = signedIn;
  element("list").hidden = !signedIn || key !== "";
  element("settings").hidden = !signedIn || key !== "settings";
  element("editor").hidden = !signedIn || key === "" || key === "settings";
  if (!signedIn) emptyPage();
  else if (key === "settings") showHook();
  else if (key) openEditor(key);
  else showList();
}

/** Hiding isn't enough: nothing of George's stays in the page once he is signed out. */
function emptyPage() {
  records = [];
  form.reset();
  refresh();
  element<HTMLInputElement>("hook").value = "";
  for (const id of ["drafts", "posts", "used-tags", "preview-content", "question"]) element(id).replaceChildren();
}

function showList(text?: string, url?: string) {
  if (text) notice = [text, url];
  if (keyInUrl()) return location.replace("#"); // Calls route() again.
  if (text) return route();

  const item = (key: string, title: string, about = "") => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = `#${key}`;
    link.textContent = title;
    item.append(link, about);
    return item;
  };
  const published = posts();
  const isPublished = (key: string) => published.some(({ uri }) => recordKey(uri) === key);
  const drafts = unsavedKeys()
    .filter((key) => !isPublished(key))
    .map((key) => {
      const { title, body, link } = readUnsaved(key)!.fields;
      return item(key, title || autoTitle(body, link));
    });
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: site.timeZone });
  element("drafts").replaceChildren(...drafts);
  element("posts").replaceChildren(
    ...published.map(({ uri, title, publishedAt }) => {
      const key = recordKey(uri);
      return item(key, title, `, ${date.format(new Date(publishedAt))}${readUnsaved(key) ? ", unsaved changes" : ""}`);
    }),
  );
  for (const id of ["drafts", "posts"]) element(id).parentElement!.hidden = !element(id).childElementCount;

  forgetImages(JSON.stringify({ ...storage }));
  scrollTo(0, 0);
}

// Editor

// Not FormData, which leaves out fields that are disabled while saving.
const read = (): Fields => ({
  title: field("title").value,
  link: field("link").value,
  body: note.value,
  tags: field("tags").value,
});

function fill(fields: Fields) {
  for (const [name, value] of Object.entries(fields)) field(name).value = value;
  refresh();
}

/** Updates everything on the page that depends on the fields. */
async function refresh() {
  const { body, link, tags } = read();
  element("caption-help").hidden = !body.includes("![");
  field("title").placeholder = body || link ? autoTitle(body, link) : "";
  markUsedTags(tags);
  if (!preview.open) return;
  const { showPreview } = await import("./preview.ts");
  showPreview(element("preview-content"), read());
}

function openEditor(key: string) {
  const isNew = key === "new";
  if (isNew) key = newRecordKey();
  const post = posts().find(({ uri }) => recordKey(uri) === key);
  const unsaved = readUnsaved(key);
  if (!post && !unsaved && !isNew) return showList("That note no longer exists.");

  showUsedTags(posts(), field("tags"));
  fill({
    title: post && !post.untitled ? post.title : "",
    link: post?.link ?? "",
    body: post?.body ?? "",
    tags: post?.tags.join(", ") ?? "",
  });
  editing = { key, post, original: read() };
  if (unsaved) fill(unsaved.fields);

  // Nothing differs if an earlier try to publish did work, but its answer got lost.
  if (!isChanged()) forgetUnsaved(key);
  else if (post)
    say(
      unsaved?.cid === post.cid
        ? "These are your unsaved changes."
        : "These are your unsaved changes, but the published note has changed since. Updating replaces it.",
    );
  element("save").textContent = post ? "Update" : "Publish";
  element("discard").textContent = post ? "Discard changes" : "Discard draft";
  element("discard").hidden = !isChanged();
  element("delete").hidden = !post;
  scrollTo(0, 0);
  if (!post) note.focus({ preventScroll: true });
}

const isChanged = () => JSON.stringify(read()) !== JSON.stringify(editing.original);

function changed() {
  const { key, post } = editing;
  try {
    if (isChanged()) keepUnsaved(key, { fields: read(), cid: post?.cid });
    else forgetUnsaved(key);
  } catch {
    say("This browser's storage is full, so this text isn't being saved. Publish or copy it before you leave.");
  }
  if (!post) setKeyInUrl(isChanged() ? key : "new");
  element("discard").hidden = !isChanged();
  note.setCustomValidity("");
  refresh();
}

// Images

const DESCRIPTION = "Describe this image";

async function addImages(files: File[]) {
  const target = editing;
  let ids: string[] = [];
  await busy("Adding the image…", "Image not added", async () => {
    ids = await Promise.all(files.map(keepImage));
    say("");
  });
  if (!ids.length || editing !== target) return;
  const text = ids.map((id) => `![${DESCRIPTION}](image:${id})`).join("\n\n");
  insertBlock(text, [2, 2 + DESCRIPTION.length]);
}

/** Selects the first image description nobody wrote. */
function selectMissingDescription() {
  const start = note.value.indexOf(`![${DESCRIPTION}](`) + 2;
  note.focus();
  note.setSelectionRange(start, start + DESCRIPTION.length);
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

async function save() {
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
  note.setCustomValidity(draft.body || draft.link ? "" : "Write a note or add a link.");
  if (!form.reportValidity()) return;
  if (draft.body.includes(`![${DESCRIPTION}](`)) {
    const question = "An image has no description. People who can't see it will only know that something is there.";
    if (!(await ask(question, `${element("save").textContent} anyway`))) return selectMissingDescription();
    draft.body = draft.body.replaceAll(`![${DESCRIPTION}](`, "![](");
  }

  busy(post ? "Updating…" : "Publishing…", post ? "Not updated" : "Not published", async () => {
    const { body, uploads } = await uploadImages(draft.body, store, (image) => imageUrl(config.account!.pds, did, image), say);
    draft.body = body;
    // Another device may have taken the path, or an earlier try may have saved without us hearing back.
    if (!post) records = await store.list();
    const existing = records.find(({ uri }) => recordKey(uri) === key);
    if (!post && existing && tried !== key) throw new Conflict(); // Another tab published this draft.
    tried = key;
    const path = String(existing?.value.path ?? newPath(draft.title || autoTitle(body, draft.link), records.map(({ value }) => String(value.path))));
    // Every note lists its own images, or deleting one note would break another that reuses its picture.
    const known = records.flatMap(({ value }: any) => value.content?.blobs ?? []);
    const record = await toRecord(draft, did, path, existing?.value, [...uploads, ...known]);
    const saved = await store.save(key, record, existing?.cid ?? null);
    records = [saved, ...records.filter((record) => record !== existing)];
    forgetUnsaved(key);
    const willShow = config.account && hasHook();
    showList(await rebuild(post ? "Updated" : "Published", config), willShow ? site.url + path : undefined);
  });
}

element("save").onclick = save;
form.onkeydown = (event) => {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) save();
};
form.oninput = changed;
preview.ontoggle = refresh;

element("discard").onclick = async () => {
  const { key, post } = editing;
  if (!(await ask(post ? "Discard your unsaved changes?" : "Discard this draft?", "Discard"))) return;
  forgetUnsaved(key);
  if (post) route();
  else showList("Draft discarded.");
};

element("delete").onclick = async () => {
  const { key, post } = editing;
  if (!post || !(await ask(`Delete “${post.title}”?`, "Delete"))) return;
  busy("Deleting…", "Not deleted", async () => {
    await store.remove(key, post.cid);
    records = records.filter(({ uri }) => uri !== post.uri);
    forgetUnsaved(key);
    showList(await rebuild("Deleted", config));
  });
};

// Sign-in

function showSignedOut() {
  signedIn = false;
  notice = ["Your sign-in has expired. Unsaved text is kept in this browser and will be here after you sign in."];
  route();
}

element("sign-in").onclick = async () => {
  say("Opening the sign-in page…");
  try {
    await store.signIn();
    await start();
  } catch (error) {
    say(`Sign-in failed: ${reason(error)}.`);
  }
};

element("sign-out").onclick = async () => {
  signedIn = false;
  route();
  await store.signOut();
};

async function start() {
  try {
    say("Loading…");
    signedIn = await store.resume();
    if (signedIn) records = await store.list();
    route();
  } catch (error) {
    if (error instanceof SignedOut) return showSignedOut();
    // Still signed in means the list failed. An empty list would look like lost posts.
    if (!signedIn) route();
    say(signedIn ? `Couldn't load your notes: ${reason(error)}. Reload to try again.` : reason(error));
  }
}

watchHook(config);
addEventListener("hashchange", route);
takeShared();
start();
