import { pngResponse, socialCard } from "../lib/social-card.ts";

export const GET = async () => pngResponse(await socialCard());
