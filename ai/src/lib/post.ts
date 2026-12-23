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
      const link = [record.links].flat().find((l) => l?.$type === LINK)?.uri;
      return {
        uri,
        cid,
        path: record.path,
        title: withoutControls(record.title),
        body: withoutControls(body),
        link: isWebUrl(link) ? link : undefined,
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
  const base = `/notes/${slugify(title).slice(0, 80) || "note"}`;
  let path = base;
  for (let n = 2; taken.includes(path); n++) path = `${base}-${n}`;
  return path;
}

function shorten(text: string) {
  const characters = [...text];
  if (characters.length <= 200) return text;
  return `${characters.slice(0, 199).join("").replace(/\s+\S*$/, "")}…`;
}

/** Keeps fields other apps added to `existing`. */
export async function toRecord(
  draft: Draft,
  did: string,
  path: string,
  existing?: Record<string, unknown>,
) {
  const now = new Date().toISOString();
  const { plainText } = await import("./markdown.ts"); // Large, and /write needs it only here.
  const { links, ...kept } = existing ?? {};
  return {
    ...kept,
    $type: DOCUMENT,
    site: publicationUri(did),
    path,
    title: draft.title,
    description: shorten(plainText(draft.body, { code: false })),
    content: {
      $type: MARKDOWN,
      flavor: "gfm",
      text: { $type: "at.markpub.text", markdown: draft.body },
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
    ((BigInt(Date.now()) * 1000n) << 10n) |
    BigInt(Math.floor(Math.random() * 1024));
  let key = "";
  for (let i = 0; i < 13; i++, n >>= 5n)
    key = TID_ALPHABET[Number(n & 31n)] + key;
  return key;
}
