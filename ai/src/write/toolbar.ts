import { element } from "./page.ts";

type Range = [start: number, end: number];

/** Sets up everything that edits the note's text for George. Returns `insertBlock`. */
export function editText(note: HTMLTextAreaElement, addImages: (files: File[]) => void) {
  const selection = (): Range => [note.selectionStart, note.selectionEnd];

  /** `select` counts from the start of `text`. */
  function replace([start, end]: Range, text: string, select: Range) {
    note.focus();
    note.setSelectionRange(start, end);
    // Deprecated, but the only way to edit that the browser's own undo knows about.
    if (!document.execCommand("insertText", false, text)) {
      note.setRangeText(text);
      note.dispatchEvent(new Event("input", { bubbles: true }));
    }
    note.setSelectionRange(start + select[0], start + select[1]);
  }

  /** Puts blank lines around `text`, where there aren't any. */
  function insertBlock(text: string, select: Range, range = selection()) {
    const before = note.value.slice(0, range[0]);
    const after = note.value.slice(range[1]);
    const missing = (newlines: RegExpMatchArray | null) => "\n".repeat(2 - newlines![0].length);
    const lead = before && missing(before.match(/\n{0,2}$/));
    const trail = after && missing(after.match(/^\n{0,2}/));
    replace(range, lead + text + trail, [lead.length + select[0], lead.length + select[1]]);
  }

  function fence(language: string) {
    const code = note.value.slice(...selection()).replace(/^\n+|\s+$/g, "");
    // A fence must be longer than any inside it.
    const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((ticks) => ticks.length));
    const ticks = "`".repeat(longest + 1);
    const opening = ticks + language;
    const cursor = language ? opening.length + 1 + code.length : opening.length;
    insertBlock(`${opening}\n${code}\n${ticks}`, [cursor, cursor]);
  }

  function quote() {
    const [start, end] = selection();
    const lineStart = note.value.lastIndexOf("\n", start - 1) + 1;
    const lineEnd = (note.value + "\n").indexOf("\n", end);
    const text = asQuote(note.value.slice(lineStart, lineEnd));
    insertBlock(text, [text.length, text.length], [lineStart, lineEnd]);
  }

  function link(url = "") {
    const text = note.value.slice(...selection());
    if (!url && isUrl(text)) replace(selection(), `[](${text})`, [1, 1]);
    else {
      const cursor = url ? text.length + url.length + 4 : text ? text.length + 3 : 1;
      replace(selection(), `[${text}](${url})`, [cursor, cursor]);
    }
  }

  const chooser = element<HTMLInputElement>("chooser");
  chooser.onchange = () => {
    addImages([...chooser.files!]);
    chooser.value = "";
  };

  const actions: Record<string, () => void> = {
    prompt: () => fence("prompt"),
    code: () => fence(""),
    quote,
    link: () => link(),
    image: () => chooser.click(),
  };
  const toolbar = element("toolbar");
  toolbar.onclick = ({ target }) => actions[(target as HTMLElement).dataset.action!]?.();
  toolbar.onmousedown = (event) => event.preventDefault(); // Keeps the phone keyboard open.

  note.onpaste = (event) => {
    const { files } = event.clipboardData!;
    const text = event.clipboardData!.getData("text/plain").trim();
    const selected = note.value.slice(...selection());
    if (files.length && !text) addImages([...files]);
    else if (isUrl(text) && selected && !isUrl(selected) && !selected.includes("\n")) link(text);
    else return;
    event.preventDefault();
  };

  // Anywhere on the form, because a browser opens a file that misses in place of the page.
  const form = note.form!;
  form.ondragover = form.ondrop = (event) => {
    const { files, types } = event.dataTransfer!;
    if (!types.includes("Files")) return;
    event.preventDefault();
    if (event.type === "drop" && !note.matches(":disabled")) addImages([...files]);
  };

  return insertBlock;
}

export const isUrl = (text: string) => /^https?:\/\/\S+$/i.test(text);

export const asQuote = (text: string) => text.replace(/^/gm, "> ");
