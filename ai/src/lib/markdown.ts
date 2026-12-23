import MarkdownIt from "markdown-it";
import { embedFor } from "./embed.ts";

// Raw HTML stays off: /write shares an origin with these pages and holds a login session.
export const md = new MarkdownIt({ linkify: true });
const { escapeHtml } = md.utils;

/** The word after the opening fence. "prompt" marks text to give a model. */
export const languageOf = (info: string) => info.trim().split(/\s/)[0].toLowerCase();

/** The site build adds highlighted code as `meta.html`. The script in Post.astro reveals the button. */
md.renderer.rules.fence = md.renderer.rules.code_block = (tokens, index) => {
  const { info, content, meta } = tokens[index];
  const language = languageOf(info);
  const isPrompt = language === "prompt";
  const code = meta?.html ?? escapeHtml(content.replace(/\n$/, ""));
  return `<figure class="code">
<figcaption>${isPrompt ? "Prompt" : escapeHtml(language) || "Code"} <button type="button" hidden>Copy</button></figcaption>
<pre${isPrompt ? ' class="prompt"' : ""}><code>${code}</code></pre>
</figure>\n`;
};

/**
 * An image alone in a paragraph becomes a figure, with its title as the caption.
 * A YouTube, X or Bluesky address alone in a paragraph gets `data-embed`, and the site build swaps in a card.
 */
md.core.ruler.push("figures", ({ tokens, Token }) => {
  for (const [index, { type, children }] of tokens.entries()) {
    const [open, close] = [tokens[index - 1], tokens[index + 1]];
    if (type !== "inline" || !children || open.type !== "paragraph_open" || open.hidden) continue;
    const [first] = children;
    if (first?.type === "image" && children.length === 1) {
      open.tag = close.tag = "figure";
      const caption = first.attrGet("title");
      if (!caption) continue;
      first.attrs = first.attrs!.filter(([name]) => name !== "title");
      const html = new Token("html_inline", "", 0);
      html.content = `<figcaption>${escapeHtml(String(caption))}</figcaption>`;
      children.push(html);
    } else if (/^(linkify|autolink)$/.test(first?.markup) && children.length === 3) {
      const embed = embedFor(String(first.attrGet("href")));
      if (embed) open.attrSet("data-embed", embed.type);
    }
  }
});

export const renderMarkdown = (text: string) => md.render(text);

/** Without `code`, only the words meant to be read: no code, prompts or addresses of embedded posts. */
export function plainText(text: string, { code = true } = {}) {
  return md
    .parse(text, {})
    .filter(
      ({ type }, index, tokens) =>
        code || !(/^(fence|code_block)$/.test(type) || tokens[index - 1]?.attrGet("data-embed")),
    )
    .map(({ children, content }) =>
      children
        ? children
            .filter(({ type }) => type !== "html_inline")
            .map((c) => (c.type.endsWith("break") ? " " : c.content))
            .join("")
        : content,
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
