import { account, SAMPLE_DID } from "../../lib/pds.ts";
import { publicationUri } from "../../lib/post.ts";

export const GET = () => new Response(publicationUri(account?.did ?? SAMPLE_DID));
