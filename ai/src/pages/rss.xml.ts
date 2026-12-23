import rss from "@astrojs/rss";
import { site } from "../config.ts";
import { account, posts } from "../lib/pds.ts";
import { renderNote } from "../lib/render.ts";

export const GET = async () =>
  rss({
    title: site.title,
    description: account ? site.description : `Sample posts, not written by ${site.author.name}.`,
    site: site.url,
    trailingSlash: false,
    xmlns: { atom: "http://www.w3.org/2005/Atom" },
    customData: `<atom:link href="${site.url}/rss.xml" rel="self" type="application/rss+xml"/>`,
    items: await Promise.all(
      posts.slice(0, 20).map(async (post) => ({
        title: post.title,
        link: post.path,
        pubDate: new Date(post.publishedAt),
        categories: post.tags,
        content: await renderNote(post, { feed: true }),
      })),
    ),
  });
