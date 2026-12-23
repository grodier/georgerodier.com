export const DOCUMENT = "site.standard.document";
export const PUBLICATION = "site.standard.publication";
const LINK = "com.georgerodier.ai.link";
const MARKDOWN = "at.markpub.markdown";

// A fixed key, so the publication's address is known before its record exists and survives a domain change.
const PUBLICATION_KEY = "3mhwzaiblog22";

export type AtRecord = {
  uri: string;
  cid: string;
  value: Record<string, unknown>;
};

export type Post = {
  uri: string;
  cid: string;
  path: string;
  title: string;
  /** George left the title empty, so `title` came from `autoTitle` and mostly repeats the body. */
  untitled: boolean;
  body: string;
  link?: string;
  tags: string[];
  publishedAt: string;
  updatedAt?: string;
  description: string;
};

export type Draft = Pick<Post, "title" | "body" | "link" | "tags">;

export const publicationUri = (did: string) =>
  `at://${did}/${PUBLICATION}/${PUBLICATION_KEY}`;

export const recordKey = (uri: string) => uri.split("/").at(-1)!;

// Characters XML forbids would make the RSS feed unreadable.
const withoutControls = (text: string) =>
  text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");

const isDate = (value: unknown): value is string =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));

const isWebUrl = (value: unknown): value is string =>
  typeof value === "string" && /^https?:/i.test(value) && URL.canParse(value);

/** Skips records this site did not write, so an odd one can never break a build. */
export function toPosts(records: AtRecord[], did: string): Post[] {
  return records
    .flatMap(({ uri, cid, value }) => {
      const record = value as any;
      const body = record.content?.text?.markdown;
      const isOurs =
        record.site === publicationUri(did) &&
        record.content?.$type === MARKDOWN &&
        typeof body === "string" &&
        typeof record.title === "string" &&
        isDate(record.publishedAt) &&
        /^\/notes\/[a-z0-9-]{1,100}$/.test(record.path);
      if (!isOurs) return [];
      const about = [record.links].flat().find((l) => l?.$type === LINK)?.uri;
      const link = isWebUrl(about) ? about : undefined;
      return {
        uri,
        cid,
        path: record.path,
        title: withoutControls(record.title),
        untitled: record.content.untitled === true,
        body: withoutControls(body),
        link,
        tags: parseTags([record.tags ?? []].flat().join(",")),
        publishedAt: record.publishedAt,
        updatedAt: isDate(record.updatedAt) ? record.updatedAt : undefined,
        description: String(record.description ?? ""),
      };
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

const slugify = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const parseTags = (text: string) => [
  ...new Set(text.split(",").map(slugify).filter(Boolean)),
];

export function newPath(title: string, taken: string[]) {
  const slug = slugify(title);
  const short = slug.length > 60 ? slug.slice(0, 61).replace(/-[^-]*$/, "") : slug;
  const base = `/notes/${short.slice(0, 60) || "note"}`;
  let path = base;
  for (let n = 2; taken.includes(path); n++) path = `${base}-${n}`;
  return path;
}

export function shorten(text: string, limit: number) {
  const characters = [...text];
  if (characters.length <= limit) return text;
  return `${characters.slice(0, limit - 1).join("").replace(/\s+\S*$/, "")}…`;
}

/** The first sentence of the note, or failing that, whatever best says what it holds. */
export function autoTitle(body: string, link?: string) {
  const firstSentence = (text: string) => {
    const [line = ""] = text
      .split("\n")
      .map((part) => part.replace(/^[\s>#*+-]+|^\s*\d+\.\s|[*`~]|(?<!\w)_+(?=\S)|(?<=\S)_+(?!\w)/g, "").trim())
      .filter((part) => /^[^|].*[\p{L}\p{N}]|^[\p{L}\p{N}]/u.test(part)); // Not a table or a lone symbol
    const [sentence] = line.match(/^.*?(?<!\b(?:e\.g|i\.e|etc|vs))[.!?](?=\s+[^\sa-z]|$)/) ?? [line];
    return shorten(sentence.replace(/[.:]$/, ""), 80);
  };
  const text = body
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1.*$/gm, "") // Code blocks
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // Images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // Links
    .replace(/https?:\/\/\S+/g, "");
  const quote = firstSentence(text);
  const [, description = ""] = body.match(/!\[([^\]]+)\]/) ?? [];
  const [, block = ""] = body.match(/^(?:`{3,}|~{3,})[^\n]*\n([\s\S]+)/m) ?? [];
  const url = link ?? body.match(/https?:\/\/[^\s)>]+/)?.[0];
  return (
    firstSentence(text.replace(/^\s*>.*$/gm, "")) ||
    (quote && `“${quote}”`) ||
    firstSentence(description) ||
    firstSentence(block) ||
    (url && URL.canParse(url) && new URL(url).hostname.replace(/^www\./, "")) ||
    "Note"
  );
}

/** What a PDS returns for an uploaded file. */
export type Blob = { $type: "blob"; ref: { $link: string }; mimeType: string; size: number };

export const imageUrl = (pds: string, did: string, blob: Blob) =>
  `${pds}/xrpc/com.atproto.sync.getBlob?did=${did}&cid=${blob.ref.$link}`;

/** Keeps fields other apps added to `existing`. `images` may hold more than the note shows. */
export async function toRecord(
  draft: Draft,
  did: string,
  path: string,
  existing?: Record<string, any>,
  images: Blob[] = [],
) {
  const now = new Date().toISOString();
  const { plainText } = await import("./markdown.ts"); // Large, and /write needs it only here.
  const { links, ...kept } = existing ?? {};
  // A PDS deletes files that no record mentions, so the note lists the images it shows.
  const blobs = [...(existing?.content?.blobs ?? []), ...images].filter(
    ({ ref }: Blob, index, all) =>
      draft.body.includes(ref.$link) &&
      index === all.findIndex((other) => other.ref.$link === ref.$link),
  );
  return {
    ...kept,
    $type: DOCUMENT,
    site: publicationUri(did),
    path,
    title: draft.title || autoTitle(draft.body, draft.link),
    description: shorten(plainText(draft.body, { code: false }), 200),
    content: {
      $type: MARKDOWN,
      flavor: "gfm",
      text: { $type: "at.markpub.text", markdown: draft.body },
      ...(!draft.title && { untitled: true }),
      ...(blobs.length && { blobs }),
    },
    textContent: plainText(draft.body),
    ...(draft.link && { links: { $type: LINK, uri: draft.link } }),
    tags: draft.tags,
    ...(existing ? { updatedAt: now } : { publishedAt: now }),
  };
}

const TID_ALPHABET = "234567abcdefghijklmnopqrstuvwxyz";

/** A timestamp ID, the record key format atproto requires here. */
export function newRecordKey() {
  let n =
    ((BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000))) << 10n) |
    BigInt(Math.floor(Math.random() * 1024));
  let key = "";
  for (let i = 0; i < 13; i++, n >>= 5n)
    key = TID_ALPHABET[Number(n & 31n)] + key;
  return key;
}
