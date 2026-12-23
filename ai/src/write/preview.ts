import { embedFor } from "../lib/embed.ts";
import { renderMarkdown } from "../lib/markdown.ts";
import type { Fields } from "./drafts.ts";
import { findImage } from "./images.ts";

const names = { youtube: "YouTube video", x: "X post", bluesky: "Bluesky post" };
const addresses = new Map<string, string>();

async function showImage(image: HTMLImageElement, id: string) {
  const file = await findImage(id);
  if (!file) return image.replaceWith("[This image isn't stored in this browser.]");
  if (!addresses.has(id)) addresses.set(id, URL.createObjectURL(file));
  image.src = addresses.get(id)!;
}

/** Roughly the published page, minus what only the site build can add. */
export function showPreview(container: HTMLElement, { title, link, body }: Fields) {
  const { content } = Object.assign(document.createElement("template"), { innerHTML: renderMarkdown(body) });

  if (URL.canParse(link)) {
    const line = document.createElement("p");
    const embed = embedFor(link);
    if (embed) line.dataset.embed = embed.type;
    else line.append(Object.assign(document.createElement("a"), { href: link, textContent: new URL(link).hostname }));
    content.prepend(line);
  }
  if (title) content.prepend(Object.assign(document.createElement("h2"), { textContent: title }));

  for (const line of content.querySelectorAll<HTMLElement>("[data-embed]"))
    line.textContent = `This ${names[line.dataset.embed as keyof typeof names]} will appear here in full.`;
  for (const image of content.querySelectorAll("img")) {
    const [, id] = image.getAttribute("src")!.match(/^image:(.+)/) ?? [];
    if (!id) continue;
    image.removeAttribute("src"); // Or the browser would try to load it.
    showImage(image, id);
  }
  for (const anchor of content.querySelectorAll("a")) anchor.target = "_blank"; // Stay in the editor.
  container.replaceChildren(content);
}
