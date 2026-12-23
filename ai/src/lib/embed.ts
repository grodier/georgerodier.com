export type Embed =
  | { type: "youtube"; id: string; start: number }
  | { type: "x"; id: string }
  | { type: "bluesky"; actor: string; key: string };

/** Which video or post a URL points to, if it is one the site can show in place. */
export function embedFor(address: string): Embed | undefined {
  if (!/^https?:/i.test(address) || !URL.canParse(address)) return;
  const url = new URL(address);
  const host = url.hostname.replace(/^(www|m|mobile|music)\./, "");
  const path = url.pathname;

  if (/^(youtube(-nocookie)?\.com|youtu\.be)$/.test(host)) {
    const id =
      path === "/watch"
        ? url.searchParams.get("v")
        : path.match(host === "youtu.be" ? /^\/([^/]+)/ : /^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
    const time = url.searchParams.get("t") ?? url.searchParams.get("start") ?? "";
    const [, h = 0, m = 0, s = 0] = time.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/) ?? [];
    if (/^[\w-]{11}$/.test(id ?? "")) return { type: "youtube", id: id!, start: +h * 3600 + +m * 60 + +s };
  }
  if (host === "x.com" || host === "twitter.com") {
    const id = path.match(/^\/\w+(?:\/web)?\/status\/(\d{1,20})(?:\/|$)/)?.[1];
    if (id) return { type: "x", id };
  }
  if (host === "bsky.app") {
    const [, actor, key] = path.match(/^\/profile\/([\w.:-]+)\/post\/(\w+)\/?$/) ?? [];
    if (key) return { type: "bluesky", actor, key };
  }
}
