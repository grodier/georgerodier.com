import { site } from "../config.ts";
import { DOCUMENT, PUBLICATION } from "../lib/post.ts";

/** Served at `client_id`. The PDS fetches it to learn what this app may ask for. */
export const clientMetadata = {
  client_id: `${site.url}/oauth-client-metadata.json`,
  client_name: new URL(site.url).hostname,
  client_uri: site.url,
  redirect_uris: [`${site.url}/write`],
  scope: `atproto repo:${PUBLICATION} repo:${DOCUMENT} blob:image/*`,
  grant_types: ["authorization_code", "refresh_token"],
  response_types: ["code"],
  token_endpoint_auth_method: "none",
  application_type: "web",
  dpop_bound_access_tokens: true,
};
