import {
  AuthorizationError,
  configureOAuth,
  createAuthorizationUrl,
  deleteStoredSession,
  finalizeAuthorization,
  getSession,
  getStoredSession,
  OAuthUserAgent,
  signOut,
  TokenRefreshError,
  type ConfigureOAuthOptions,
} from "@atcute/oauth-browser-client";
import { DOCUMENT, PUBLICATION, publicationUri, recordKey, type AtRecord } from "../lib/post.ts";
import { Conflict, SignedOut, type Config, type Store } from "./store.ts";

type Identity = Awaited<ReturnType<ConfigureOAuthOptions["identityResolver"]["resolve"]>>;

export function openStore({ site, account, scope }: Config): Store {
  const owner = account as Identity;
  const { did, handle, pds } = owner;

  // atproto gives local development a built-in client, so nothing has to be hosted.
  const isLocal = location.hostname === "127.0.0.1";
  const redirect_uri = `${isLocal ? location.origin : site.url}/write`;
  configureOAuth({
    metadata: {
      redirect_uri,
      client_id: isLocal
        ? `http://localhost?${new URLSearchParams({ redirect_uri, scope })}`
        : `${site.url}/oauth-client-metadata.json`,
    },
    identityResolver: {
      // The library also resolves whoever comes back from sign-in, and revokes their tokens if this throws.
      async resolve(id) {
        if (id !== did) throw new Error(`only @${handle} can write here`);
        return owner;
      },
    },
  });

  async function parse(response: Response) {
    const result = await response.json().catch(() => ({}));
    if (response.ok) return result;
    if (result.error === "InvalidSwap") throw new Conflict();
    throw new Error(result.message ?? `your PDS answered with error ${response.status}`);
  }

  async function list(collection: string) {
    const records: AtRecord[] = [];
    let cursor = "";
    do {
      const query = new URLSearchParams({ repo: did, collection, limit: "100", cursor });
      const page = await parse(await fetch(`${pds}/xrpc/com.atproto.repo.listRecords?${query}`));
      records.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    return records;
  }

  function expired() {
    deleteStoredSession(did);
    return new SignedOut();
  }

  const currentSession = () =>
    getSession(did).catch((error) => {
      throw error instanceof TokenRefreshError ? expired() : error;
    });

  async function send(method: string, body: BodyInit, type: string) {
    const session = await currentSession();
    const response = await new OAuthUserAgent(session).handle(`/xrpc/com.atproto.repo.${method}`, {
      method: "POST",
      headers: { "content-type": type },
      body,
    });
    if (response.status === 401) throw expired();
    return parse(response);
  }

  const post = (method: string, body: Record<string, unknown>) =>
    send(method, JSON.stringify({ repo: did, ...body }), "application/json");

  async function savePublication() {
    const uri = publicationUri(did);
    const current = (await list(PUBLICATION)).find((record) => record.uri === uri);
    const { url, title: name, description } = site;
    await post("putRecord", {
      collection: PUBLICATION,
      rkey: recordKey(uri),
      record: { ...current?.value, $type: PUBLICATION, url, name, description },
      swapRecord: current?.cid ?? null,
    });
  }

  return {
    async resume() {
      const params = new URLSearchParams(location.hash.slice(1));
      if (params.has("state")) {
        history.replaceState(null, "", location.pathname);
        try {
          const { state } = await finalizeAuthorization(params);
          history.replaceState(null, "", `${location.pathname}${state}`);
        } catch (error) {
          const cancelled = error instanceof AuthorizationError && error.error === "access_denied";
          throw new Error(cancelled ? "Sign-in was cancelled." : `Sign-in failed: ${(error as Error).message}.`);
        }
      }
      if (!getStoredSession(did)) return false;
      await currentSession();
      return true;
    },
    async signIn() {
      if (!isLocal && location.origin !== site.url) throw new Error(`this copy is set up for ${site.url}`);
      const target = { type: "account", identifier: did } as const;
      location.assign(await createAuthorizationUrl({ target, scope, state: location.hash }));
      return new Promise(() => {});
    },
    signOut: () => signOut(did),
    list: () => list(DOCUMENT),
    async save(rkey, record, swapRecord) {
      await savePublication();
      const { uri, cid } = await post("putRecord", { collection: DOCUMENT, rkey, record, swapRecord });
      return { uri, cid, value: record };
    },
    async remove(rkey, swapRecord) {
      await post("deleteRecord", { collection: DOCUMENT, rkey, swapRecord });
    },
    upload: async (file) => (await send("uploadBlob", file, file.type)).blob,
  };
}
