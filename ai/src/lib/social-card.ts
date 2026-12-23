import { resolve } from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { site } from "../config.ts";
import { formatDate } from "../components/date.ts";
import { md } from "./markdown.ts";
import { shorten, type Post } from "./post.ts";

// Draws the picture that social sites show for a link: the note as it looks on the site, but larger.
// The fonts are files here because the machine that builds the site may have none. Compressed ones don't load.

const WIDTH = 1200;
const HEIGHT = 630;
const MARGIN = 80;
const FOOTER = HEIGHT - MARGIN - 40;

type Style = { size: number; color: string; bold?: boolean; attributes?: string };

async function draw(text: string, { size, color, bold, attributes = "" }: Style) {
  const words = md.utils.escapeHtml(text.replace(/\p{Extended_Pictographic}\uFE0F?/gu, "").trim());
  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${color}" ${attributes}>${words || " "}</span>`,
      font: `Inter ${bold ? "Bold " : ""}${size}`,
      fontfile: resolve(`src/fonts/Inter-${bold ? "Bold" : "Regular"}.otf`),
      width: WIDTH - 2 * MARGIN,
      dpi: 72,
      rgba: true,
      wrap: "word-char",
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { input: data, width: info.width, height: info.height };
}

/** The first of `attempts` that is no taller than `room`, or failing that, the last. */
async function fit(room: number, attempts: (() => ReturnType<typeof draw>)[]) {
  for (const attempt of attempts.slice(0, -1)) {
    const drawing = await attempt();
    if (drawing.height <= room) return drawing;
  }
  return attempts.at(-1)!();
}

/** Without a `post`, the card for the site itself. */
export async function socialCard(post?: Post) {
  const quiet = "#595959";
  const text = post ? post.description : site.description;
  const layers: OverlayOptions[] = [];
  let top = MARGIN;

  if (!post?.untitled || !text) {
    const link = { bold: true, color: post ? "#0000ee" : "#000000", attributes: `line_height="0.95" ${post ? 'underline="single"' : ""}` };
    const title = shorten(post?.title ?? site.title, 160);
    const heading = await fit(300, (post ? [88, 76, 64, 50] : [96]).map((size) => () => draw(title, { ...link, size })));
    layers.push({ input: heading.input, left: MARGIN, top });
    top += heading.height + 36;
  }

  if (text) {
    const room = FOOTER - top - 30;
    const isNote = post?.untitled;
    const body = await fit(
      room,
      (isNote ? [200, 140, 90] : [120, 70]).map((length) => () => draw(shorten(text, length), { size: isNote ? 54 : 40, color: isNote ? "#000000" : quiet })),
    );
    if (body.height <= room) layers.push({ input: body.input, left: MARGIN, top });
  }

  const name = await draw(post ? site.title : new URL(site.url).host, { size: 32, bold: true, color: "#000000" });
  layers.push({ input: name.input, left: MARGIN, top: FOOTER });
  if (post) {
    const date = await draw(formatDate(post.publishedAt), { size: 32, color: quiet });
    layers.push({ input: date.input, left: WIDTH - MARGIN - date.width, top: FOOTER });
  }

  return sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background: "#ffffff" } })
    .composite(layers)
    .png({ palette: true })
    .toBuffer();
}

export const pngResponse = (png: Buffer) => new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
