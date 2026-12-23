import { formatDate } from "../components/date.ts";
import { embedFor, type Embed } from "./embed.ts";

// Everything fetched here was written by strangers. `html` escapes every value, and `link` and `web`
// let only http(s) addresses through.

class Html {
  text: string;
  constructor(text: string) {
    this.text = text;
  }
}

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

function escape(value: unknown): string {
  if (value instanceof Html) return value.text;
  if (Array.isArray(value)) return value.map(escape).join("");
  if (value === undefined || value === null || value === false) return "";
  return String(value)
    .toWellFormed()
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, "") // Not allowed in the RSS feed's XML
    .replace(/[&<>"]/g, (character) => entities[character]);
}

const html = (strings: TemplateStringsArray, ...values: unknown[]) =>
  new Html(String.raw({ raw: strings }, ...values.map(escape)));

const web = (url: unknown) => (/^https?:$/.test(URL.parse(String(url))?.protocol ?? "") ? String(url) : undefined);

const link = (url: unknown, text: unknown) => (web(url) ? html`<a href="${url}">${text}</a>` : html`${text}`);

const lines = (text: string) => text.split("\n").map((line, i) => html`${i > 0 && html`<br>`}${line}`);

const silent = new Set<string>();

/** Tries `work` twice. A host that didn't answer is skipped from then on, so it can't stall the whole build. */
export async function reach<T>(url: string, work: () => Promise<T>): Promise<T> {
  const { host } = new URL(url);
  if (silent.has(host)) throw new Error(`${host} isn't answering`);
  const once = () => {
    const { promise, reject } = Promise.withResolvers<never>();
    setTimeout(reject, 10_000, new Error("no answer within 10 seconds")).unref();
    return Promise.race([work(), promise]);
  };
  return once()
    .catch(once)
    .catch((error) => {
      if (!/^4\d\d /.test(error.message)) silent.add(host);
      throw error;
    });
}

const request = (url: string, options?: RequestInit) =>
  reach(url, async () => {
    const response = await fetch(url, options);
    if (!response.ok) throw new Error(`${response.status} from ${url}`);
    return options ? undefined : response.json();
  });

const getJson = (url: string): Promise<any> => request(url);

type Span = { from: number; to: number; url?: unknown; text?: string };

/** Turns parts of a text into links. Positions count in whatever units `slice` does. */
function withLinks(spans: Span[], from: number, to: number, slice: (from: number, to: number) => string) {
  const parts: unknown[] = [];
  for (const span of spans.sort((a, b) => a.from - b.from)) {
    if (!(span.from >= from && span.to > span.from && span.to <= to)) continue;
    parts.push(lines(slice(from, span.from)), link(span.url, span.text ?? slice(span.from, span.to)));
    from = span.to;
  }
  return [...parts, lines(slice(from, to).trimEnd())];
}

type Media = {
  image: string;
  full?: string;
  alt?: string;
  size?: { width: number; height: number };
  /** Makes it a video, with `image` as the still. */
  video?: { url?: string; type: string }[];
};

type SocialPost = {
  site: "Bluesky" | "X";
  url: string;
  name: string;
  handle: string;
  avatar?: string;
  date: string;
  text: unknown;
  media?: Media[];
  preview?: { url: string; title: string; description?: string; image?: string };
  quote?: SocialPost;
};

const logos = {
  Bluesky:
    "M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z",
  X: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z",
};

function mediaHtml({ image, full, alt, size, video }: Media) {
  const ratio = Math.min(Math.max(size ? size.width / size.height : 16 / 9, 0.5), 3) || 1;
  const width = Math.round(Math.min(512, 512 * ratio));
  const box = html`width="${width}" height="${Math.round(width / ratio)}"`;
  if (video)
    return html`<video controls playsinline preload="none" poster="${web(image)}" aria-label="${alt || "Video"}" ${box}>${video.map(
      ({ url, type }) => web(url) && html`<source src="${url}" type="${type}">`,
    )}</video>`;
  // A new tab, because a bare picture has no way back to the note.
  return html`<a href="${web(full)}" target="_blank"><img src="${web(image)}" alt="${alt || "Image"}" ${box} loading="lazy" referrerpolicy="no-referrer"></a>`;
}

function postHtml(post: SocialPost, isQuote = false): Html {
  const { site, url, name, handle, avatar, media, preview, quote } = post;
  const author = html`${
    web(avatar) && html`<img src="${avatar}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">`
  }<span><b>${name}</b> <span>@${handle}${isQuote && `, ${post.date}`}</span></span>`;
  return html`<blockquote class="card">
<p class="author">${isQuote ? html`<a href="${web(url)}">${author}</a>` : html`<span>${author}</span>`}${
    !isQuote && html`<svg viewBox="0 0 24 24" width="20" aria-hidden="true"><path d="${logos[site]}"/></svg>`
  }</p>
<p dir="auto">${post.text}</p>
${media && media.length > 0 && html`<div class="media">${media.map(mediaHtml)}</div>`}
${
  web(preview?.url) &&
  html`<a class="preview" href="${preview!.url}">${
    web(preview!.image) && html`<img src="${preview!.image}" alt="" loading="lazy" referrerpolicy="no-referrer">`
  }<b>${preview!.title}</b><span>${preview!.description}</span><span>${new URL(preview!.url).hostname.replace(/^www\./, "")}</span></a>`
}
${quote && postHtml(quote, true)}
${!isQuote && html`<p class="source"><a href="${web(url)}">View on ${site}</a> ${post.date}</p>`}
</blockquote>`;
}

/** The same post for feed readers, which drop CSS and often drop or break video. */
function postFeed({ site, url, name, handle, date, text, media = [], preview, quote }: SocialPost): Html {
  return html`<blockquote>
<p><b>${name}</b> (@${handle})</p>
<p>${text}</p>
${media.map(({ image, alt, video }) => html`<p>${link(url, html`<img src="${web(image)}" alt="${alt || (video ? "Video" : "Image")}">`)}</p>`)}
${preview && html`<p>${link(preview.url, preview.title)}<br>${preview.description}</p>`}
${quote && postFeed(quote)}
<p>${link(url, `View on ${site} ↗\ufe0e`)} ${date}</p>
</blockquote>`;
}

// Bluesky

const BLUESKY = "https://public.api.bsky.app/xrpc/";

async function pdsOf(did: string) {
  const { service } = await getJson(`https://plc.directory/${did}`);
  return service.find(({ id }: any) => id.endsWith("#atproto_pds")).serviceEndpoint;
}

/** `view` is a post, or a post quoted by one, whose record is in `value` and media in `embeds`. */
async function blueskyPost(view: any, isQuote = false): Promise<SocialPost> {
  const { uri, author } = view;
  if (author.labels?.some(({ val }: any) => val === "!no-unauthenticated"))
    throw new Error("its author shows posts only to people who are signed in");
  const record = view.value ?? view.record;
  const embed = view.embed ?? view.embeds?.[0] ?? {};
  const { images = [], external, playlist, thumbnail, alt, aspectRatio } = embed.media ?? embed;
  const quoted = embed.record?.record ?? embed.record;

  const media: Media[] = images.map((image: any) => ({
    image: images.length > 1 ? image.thumb : image.fullsize,
    full: image.fullsize,
    alt: image.alt,
    size: image.aspectRatio,
  }));
  if (playlist) {
    // Not every browser plays the playlist. The original file, from the author's own server, plays anywhere.
    const file = (record.embed.media ?? record.embed).video;
    const pds = await pdsOf(author.did).catch(() => undefined);
    const original = pds && `${pds}/xrpc/com.atproto.sync.getBlob?did=${author.did}&cid=${file.ref.$link}`;
    const video = [
      { url: playlist, type: "application/vnd.apple.mpegurl" },
      { url: original, type: file.mimeType },
    ];
    media.push({ image: thumbnail, alt, size: aspectRatio, video });
  }

  const bytes = Buffer.from(record.text);
  const spans = (record.facets ?? []).map(({ index, features: [feature] }: any) => ({
    from: index.byteStart,
    to: index.byteEnd,
    url:
      feature.uri ??
      (feature.did && `https://bsky.app/profile/${feature.did}`) ??
      (feature.tag && `https://bsky.app/hashtag/${encodeURIComponent(feature.tag)}`),
  }));
  const profile = `https://bsky.app/profile/${author.did}`;
  return {
    site: "Bluesky",
    url: `${profile}/post/${uri.split("/").at(-1)}`,
    name: author.displayName || author.handle,
    handle: author.handle,
    avatar: author.avatar,
    date: formatDate(record.createdAt),
    text: withLinks(spans, 0, bytes.length, (from, to) => bytes.toString("utf8", from, to)),
    media,
    preview: external && { ...external, url: external.uri, image: external.thumb },
    quote: !isQuote && quoted?.value && (await blueskyPost(quoted, true).catch(() => undefined)),
  };
}

async function loadBluesky({ actor, key }: Extract<Embed, { type: "bluesky" }>) {
  const did = actor.startsWith("did:")
    ? actor
    : (await getJson(`${BLUESKY}com.atproto.identity.resolveHandle?handle=${actor}`)).did;
  const uri = encodeURIComponent(`at://${did}/app.bsky.feed.post/${key}`);
  const [post] = (await getJson(`${BLUESKY}app.bsky.feed.getPosts?uris=${uri}`)).posts;
  if (!post) throw new Error("the post no longer exists");
  return blueskyPost(post);
}

// X offers no free way to read a whole post. FxTwitter, an open source service, publishes them as JSON.

const decode = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39);/g, (_, name) => ({ amp: "&", lt: "<", gt: ">", quot: '"' })[name as string] ?? "'");

/** Where X sends a mention, hashtag or cashtag. */
const xSearch = (text: string) =>
  text.startsWith("@") ? `https://x.com/${text.slice(1)}` : `https://x.com/search?q=${encodeURIComponent(text)}`;

function xPost(tweet: any, isQuote = false): SocialPost {
  const { url, author, created_at, raw_text, media, card, article, poll, quote } = tweet;
  const characters = Array.from(raw_text.text as string);
  const slice = (from: number, to: number) => decode(characters.slice(from, to).join(""));
  const [start, end] = raw_text.display_text_range;
  const spans = raw_text.facets.flatMap(({ type, indices: [from, to], original, replacement, display }: any) => {
    const text = slice(from, to);
    if (type === "url") return text === original ? { from, to, url: replacement, text: display } : [];
    if (type === "media") return text === original ? { from, to, text: "" } : []; // Shown below the text instead.
    return /^[@#$]/.test(text) ? { from, to, url: xSearch(text) } : [];
  });
  // X hides an address at the end that only points to what is attached.
  const [leftover = ""] = spans.some(({ to }: Span) => to === end) ? [] : (slice(start, end).match(/\s*https:\/\/t\.co\/\w+$/) ?? []);
  const choices = poll?.choices?.map(({ label, percentage }: any) => html`<br>${label}: ${percentage}%`);
  const sized = (address: string, name: string) => `${address.split("?")[0]}?name=${name}`;
  return {
    site: "X",
    url,
    name: author.name,
    handle: author.screen_name,
    avatar: author.avatar_url,
    date: formatDate(created_at),
    text: [withLinks(spans, start, end - leftover.length, slice), choices],
    media: media?.all?.map(({ type, url, thumbnail_url, altText, width, height, formats = [] }: any, _: number, all: any[]) => {
      const alt = altText;
      const size = { width, height };
      if (type === "photo") return { image: sized(url, all.length > 1 ? "small" : "medium"), full: sized(url, "large"), alt, size };
      // The second best is plenty at this size.
      const files = formats.filter(({ container }: any) => container === "mp4").sort((a: any, b: any) => b.bitrate - a.bitrate);
      return { image: thumbnail_url, alt, size, video: [{ url: (files[1] ?? files[0])?.url ?? url, type: "video/mp4" }] };
    }),
    preview: article?.title
      ? { url, title: article.title, description: article.preview_text, image: article.cover_media?.media_info?.original_img_url }
      : card?.title && { ...card, image: card.image?.url },
    quote: !isQuote && quote?.raw_text && xPost(quote, true),
  };
}

/** X's official embed answers with a quote in HTML, without pictures or the end of a long post. */
async function xQuote(id: string): Promise<SocialPost> {
  const status = `https://x.com/i/status/${id}`;
  const answer = await getJson(
    `https://publish.x.com/oembed?omit_script=1&url=${encodeURIComponent(status)}`,
  );
  const [, quote] = answer.html.match(/<p[^>]*>(.*?)<\/p>/s);
  const text = quote
    .split(/(<a [^>]*>.*?<\/a>)/s)
    .map((part: string) => {
      const plain = decode(part.replace(/<br\s*\/?>\n?/g, "\n").replace(/<[^>]*>/g, ""));
      const address = part.match(/^<a [^>]*href="([^"]*)"/)?.[1];
      return address ? link(decode(address), plain) : lines(plain);
    });
  const handle = answer.author_url.split("/").at(-1);
  const date = answer.html.match(/>([^<]*)<\/a><\/blockquote>/)?.[1];
  return { site: "X", url: status, name: answer.author_name, handle, date, text };
}

async function loadX({ id }: Extract<Embed, { type: "x" }>) {
  try {
    return xPost((await getJson(`https://api.fxtwitter.com/i/status/${id}`)).tweet);
  } catch {
    return xQuote(id);
  }
}

// YouTube

async function loadYoutube({ id, start }: Extract<Embed, { type: "youtube" }>) {
  const url = `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ""}`;
  const player = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${start ? `&start=${start}` : ""}`;
  const about = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
  const thumbnail = (name: string) => `https://i.ytimg.com/vi/${id}/${name}.jpg`;
  const [{ title, author_name }, isSharp] = await Promise.all([
    getJson(about).catch(() => ({})),
    // Older videos lack the large thumbnail.
    request(thumbnail("maxresdefault"), { method: "HEAD" }).then(() => true, () => false),
  ]);
  const image = thumbnail(isSharp ? "maxresdefault" : "hqdefault");
  const name = title ?? "Watch on YouTube";
  const by = author_name && `${author_name}, `;
  return {
    page: html`<figure class="youtube">
<a href="${url}" data-player="${player}"><img src="${image}" alt="Play ${title ?? "video"}" width="1280" height="720" loading="lazy" referrerpolicy="no-referrer"></a>
<figcaption><a href="${url}">${name}</a><br>${by}YouTube</figcaption>
</figure>`,
    feed: html`<p><a href="${url}"><img src="${image}" alt=""><br>${name} ↗\ufe0e</a><br>${by}YouTube</p>`,
  };
}

type Card = { page: Html; feed: Html };

async function load(embed: Embed): Promise<Card> {
  if (embed.type === "youtube") return loadYoutube(embed);
  const post = await (embed.type === "x" ? loadX(embed) : loadBluesky(embed));
  return { page: postHtml(post), feed: postFeed(post) };
}

const cards = new Map<string, Promise<Card | void>>();

/** The post or video at `url` as HTML, fetched once per build. Nothing if it isn't one or can't be read. */
export async function embedCard(url: string, target: keyof Card) {
  const embed = embedFor(url);
  if (!embed) return;
  const key = JSON.stringify(embed);
  if (!cards.has(key))
    cards.set(
      key,
      load(embed).catch((error) => console.warn(`Showing ${url} as a plain link: ${error.message}`)),
    );
  return (await cards.get(key)!)?.[target].text;
}
