import { site } from "../config.ts";
import { DOCUMENT, toPosts, type AtRecord } from "./post.ts";
import sample from "../sample/records.json";

const PLC = process.env.PLC_URL ?? "https://plc.directory";
const RESOLVER = "https://public.api.bsky.app";

async function getJson(url: string): Promise<any> {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`${response.status} from ${url}: ${await response.text()}`);
  return response.json();
}

async function findAccount() {
  const account = site.account.replace(/^@/, "");
  const did = account.startsWith("did:")
    ? account
    : (
        await getJson(
          `${RESOLVER}/xrpc/com.atproto.identity.resolveHandle?handle=${account}`,
        )
      ).did;
  const document = await getJson(
    did.startsWith("did:web:")
      ? `https://${did.slice(8)}/.well-known/did.json`
      : `${PLC}/${did}`,
  );
  const pds = document.service?.find((s: any) =>
    s.id.endsWith("#atproto_pds"),
  )?.serviceEndpoint;
  if (!pds) throw new Error(`No PDS listed for ${did}`);
  const handle = document.alsoKnownAs?.[0]?.replace("at://", "") ?? did;
  return { did: did as string, handle: handle as string, pds: pds as string };
}

async function listRecords(pds: string, did: string) {
  const records: AtRecord[] = [];
  let cursor: string | undefined;
  do {
    const query = new URLSearchParams({
      repo: did,
      collection: DOCUMENT,
      limit: "100",
      ...(cursor && { cursor }),
    });
    const page = await getJson(
      `${pds}/xrpc/com.atproto.repo.listRecords?${query}`,
    );
    records.push(...page.records);
    cursor = page.cursor;
  } while (cursor);
  return records;
}

/** Null when no account is set, which means sample mode. */
export const account = site.account ? await findAccount() : null;

export const SAMPLE_DID = "did:web:sample.invalid";

export const posts = toPosts(
  account ? await listRecords(account.pds, account.did) : sample.records,
  account?.did ?? SAMPLE_DID,
);
