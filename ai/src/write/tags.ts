import { parseTags, type Post } from "../lib/post.ts";
import { element } from "./page.ts";

const list = element("used-tags");

/** Buttons that add George's most used tags to `field`, or remove them. */
export function showUsedTags(posts: Post[], field: HTMLInputElement) {
  const uses = new Map<string, number>();
  for (const tag of posts.flatMap(({ tags }) => tags)) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  const mostUsed = [...uses].sort(([, a], [, b]) => b - a).slice(0, 6);
  const buttons = mostUsed.map(([tag]) => Object.assign(document.createElement("button"), { type: "button", textContent: tag }));
  list.replaceChildren(...buttons);
  list.onclick = ({ target }) => {
    if (!(target instanceof HTMLButtonElement)) return;
    const tag = target.textContent;
    const tags = parseTags(field.value);
    field.value = (tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag]).join(", ");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
}

export function markUsedTags(tags: string) {
  for (const button of list.children) button.ariaPressed = String(parseTags(tags).includes(button.textContent));
}
