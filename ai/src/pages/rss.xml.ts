import rss from "@astrojs/rss";
import { site } from "../config.ts";
import { account, posts } from "../lib/pds.ts";
import type { Post } from "../lib/post.ts";
import { renderMarkdown } from "../lib/markdown.ts";

function content({ body, link, path }: Post) {
  const source = link && new URL(link);
  const html = renderMarkdown(
    source ? `Link: [${source.hostname}](<${source.href}>)\n\n${body}` : body,
  );
  // Feed readers have no base URL to resolve relative links and images against.
  return html.replace(
    /(href|src)="(?![a-z][a-z\d+.-]*:)([^"]*)"/gi,
    (original, name, value) => {
      const url = URL.parse(value, site.url + path);
      return url ? `${name}="${url}"` : original;
    },
  );
}

export const GET = () =>
  rss({
    title: site.title,
    description: account ? site.description : `Sample posts, not written by ${site.author.name}.`,
    site: site.url,
    trailingSlash: false,
    xmlns: { atom: "http://www.w3.org/2005/Atom" },
    customData: `<atom:link href="${site.url}/rss.xml" rel="self" type="application/rss+xml"/>`,
    items: posts.slice(0, 20).map((post) => ({
      title: post.title,
      link: post.path,
      pubDate: new Date(post.publishedAt),
      categories: post.tags,
      content: content(post),
    })),
  });
