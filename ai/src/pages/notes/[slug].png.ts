import type { APIRoute } from "astro";
import type { Post } from "../../lib/post.ts";
import { pngResponse, socialCard } from "../../lib/social-card.ts";

export { getStaticPaths } from "./[slug].astro";

export const GET: APIRoute<{ post: Post }> = async ({ props }) => pngResponse(await socialCard(props.post));
