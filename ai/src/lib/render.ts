import { getImage, inferRemoteSize } from "astro:assets";
import { bundledLanguages, codeToHtml } from "shiki";
import { site } from "../config.ts";
import { embedCard, reach } from "./embed-card.ts";
import { languageOf, md } from "./markdown.ts";
import { account } from "./pds.ts";
import type { Post } from "./post.ts";

const { escapeHtml } = md.utils;

type Options = {
  /** Feed readers have no CSS, no script and no base URL to resolve relative links against. */
  feed?: boolean;
  /** The level the note's highest heading gets. */
  heading?: number;
  /** The first image is at the top of the page, so it shouldn't wait to be scrolled to. */
  eager?: boolean;
};

/** A note's link and body as HTML: code highlighted, images optimised, posts and videos shown in place. */
export async function renderNote({ body, link }: Post, { feed = false, heading = 3, eager = false }: Options = {}) {
  const target = feed ? "feed" : "page";
  const tokens = md.parse(body, {});
  const shift = heading - Math.min(...tokens.map(({ type, tag }) => (type === "heading_open" ? +tag[1] : 6)));

  for (const [index, token] of tokens.entries()) {
    if (token.type.startsWith("heading")) token.tag = `h${Math.min(+token.tag[1] + shift, 6)}`;

    if (/^(fence|code_block)$/.test(token.type)) {
      if (feed) Object.assign(token, { type: "html_block", content: feedCode(token) });
      else token.meta = { html: await highlight(token) };
    }

    let isLinked = false;
    for (const child of token.children ?? []) {
      if (child.type === "link_open") {
        const href = String(child.attrGet("href"));
        if (href.startsWith(`${site.url}/`)) child.attrSet("href", href.slice(site.url.length));
        isLinked = true;
      }
      if (child.type === "link_close") isLinked = false;
      if (child.type === "image") {
        const attributes = Object.fromEntries(child.attrs!);
        const content = await image({ ...attributes, alt: child.content }, { feed, eager, isLinked });
        Object.assign(child, { type: "html_inline", content });
        eager = false;
      }
    }

    if (token.attrGet("data-embed")) {
      const url = String(tokens[index + 1].children![0].attrGet("href"));
      const card = await embedCard(url, target);
      if (card) {
        Object.assign(token, { type: "html_block", content: card });
        tokens.splice(index + 1, 2);
      }
    }
  }

  const about =
    link &&
    ((await embedCard(link, target)) ??
      `<p><a href="${escapeHtml(link)}">${escapeHtml(new URL(link).hostname.replace(/^www\./, ""))}${feed ? " ↗\ufe0e" : ""}</a></p>\n`);
  const html = (about ?? "") + md.renderer.render(tokens, md.options, {});
  if (!feed) return html;
  return html.replace(/(href|src)="(?![a-z][a-z\d+.-]*:)([^"]*)"/gi, (original, name, value) => {
    const url = URL.parse(value, site.url);
    return url ? `${name}="${url}"` : original;
  });
}

type Code = { info: string; content: string };

async function highlight({ info, content }: Code) {
  const lang = languageOf(info);
  if (!Object.hasOwn(bundledLanguages, lang)) return;
  const html = await codeToHtml(content.replace(/\n$/, ""), {
    lang,
    themes: { light: "github-light-default", dark: "github-dark-default" },
    defaultColor: "light-dark()",
  });
  return html.slice(html.indexOf("<code>") + 6, html.lastIndexOf("</code>"));
}

/** Without CSS a `<pre>` doesn't wrap, which makes a prompt hard to read. */
function feedCode({ info, content }: Code) {
  const text = escapeHtml(content.trimEnd());
  return languageOf(info) === "prompt"
    ? `<p><b>Prompt</b></p>\n<blockquote><p>${text.replaceAll("\n", "<br>")}</p></blockquote>\n`
    : `<pre><code>${text}</code></pre>\n`;
}

const sizes = new Map<string, ReturnType<typeof inferRemoteSize>>();

type Shown = { feed: boolean; eager: boolean; isLinked: boolean };

async function image({ src, alt, title }: Record<string, string>, { feed, eager, isLinked }: Shown) {
  // The note keeps the address its image had when it was written. The account may have moved since.
  const blob = "/xrpc/com.atproto.sync.getBlob?";
  const query = src.split(blob)[1];
  const ours = account && new URLSearchParams(query).get("did") === account.did && account.pds + blob + query;
  src = ours || src;

  const attributes = `alt="${escapeHtml(alt)}"${title ? ` title="${escapeHtml(title)}"` : ""}`;
  const loading = eager ? "" : ' loading="lazy"';
  const asIs = (size = "") => `<img src="${escapeHtml(src)}" ${attributes}${size}${loading} referrerpolicy="no-referrer">`;
  if (src.startsWith("/")) return asIs(); // Already one of the site's own files
  try {
    if (!sizes.has(src)) sizes.set(src, reach(src, () => inferRemoteSize(src)));
    const { width, height, format } = await sizes.get(src)!;
    // Astro fetches an image again after rendering, when a failure can no longer be caught, so only George's are
    // copied. Not SVGs, which can hold a script, because this origin holds the login session.
    if (!ours || format === "svg") return asIs(` width="${width}" height="${height}"`);
    const make = (to: number) =>
      getImage({ src, width: to, height: Math.round((to * height) / width), format: "webp" });
    // As wide as the column, unless that makes it taller than most screens.
    const shown = Math.round(Math.min(width, 544, (560 * width) / height));
    const [small, large, full] = await Promise.all([shown, Math.min(shown * 2, width), Math.min(width, 2400)].map(make));
    if (feed) return `<img src="${large.src}" ${attributes}>`;
    const box = `width="${small.attributes.width}" height="${small.attributes.height}"`;
    const html = `<img src="${small.src}" srcset="${large.src} 2x" ${box} ${attributes}${loading}>`;
    return isLinked || width <= shown ? html : `<a href="${full.src}">${html}</a>`;
  } catch (error) {
    if (ours) throw new Error(`Couldn't read the image ${src}`, { cause: error });
    console.warn(`Couldn't read the image ${src}, so the page loads it from there.`);
    return asIs();
  }
}
