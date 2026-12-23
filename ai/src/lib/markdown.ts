import MarkdownIt from "markdown-it";

// Raw HTML stays off: /write shares an origin with these pages and holds a login session.
const md = new MarkdownIt({ linkify: true });

export const renderMarkdown = (text: string) => md.render(text);

export function plainText(text: string, { code = true } = {}) {
  return md
    .parse(text, {})
    .filter(({ type }) => code || !/^(fence|code_block)$/.test(type))
    .map(({ children, content }) =>
      children
        ? children.map((c) => (c.type.endsWith("break") ? " " : c.content)).join("")
        : content,
    )
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
