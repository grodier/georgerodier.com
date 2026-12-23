import { clientMetadata } from "../write/client.ts";

export const GET = () => Response.json(clientMetadata);
