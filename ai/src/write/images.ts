import { newRecordKey, type Blob as Uploaded } from "../lib/post.ts";
import type { Store } from "./store.ts";

// Until a note is published its images stay in this browser, and its text points to them as image:<id>.

const LIMIT = 2000; // Pixels on the longest side
const PNG_LIMIT = 1_500_000; // Bytes
const REFERENCE = /\]\(image:([2-7a-z]{13})(?=[\s)])/g;

const memory = new Map<string, Blob>();
const uploaded = new Map<string, Uploaded>();
// Sandboxed frames block this, so there images last until the page closes.
const cache = (async () => caches.open("write:images"))().catch(() => null);
const address = (id: string) => `/image/${id}`;

/** Redrawing drops the metadata, including where a photo was taken, and applies its rotation. */
async function redraw(file: File): Promise<Blob> {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
  } catch {
    throw new Error(`this browser can't open “${file.name}” as an image`);
  } finally {
    URL.revokeObjectURL(image.src);
  }
  if ((await file.slice(0, 4).text()) === "GIF8") return new Blob([file], { type: "image/gif" }); // May be animated.

  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, LIMIT / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));

  const png = file.type === "image/png" && (await encode("image/png"));
  if (png && png.size <= PNG_LIMIT) return png;
  // JPEG has no transparency. Without this, transparent areas turn black.
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  const jpeg = await encode("image/jpeg");
  if (!jpeg) throw new Error(`this browser can't convert “${file.name}”`);
  return jpeg;
}

/** Returns the new image's id. */
export async function keepImage(file: File) {
  const id = newRecordKey();
  const image = await redraw(file);
  memory.set(id, image);
  await (await cache)?.put(address(id), new Response(image));
  return id;
}

export async function findImage(id: string) {
  const image = memory.get(id) ?? (await (await (await cache)?.match(address(id)))?.blob());
  if (image) memory.set(id, image);
  return image;
}

/** Uploads the images `body` shows and returns its text with their public addresses. */
export async function uploadImages(
  body: string,
  { upload }: Store,
  publicUrl: (image: Uploaded) => string,
  progress: (text: string) => void,
) {
  if (!upload) return { body, uploads: [] };
  const ids = [...new Set([...body.matchAll(REFERENCE)].map(([, id]) => id))];
  const files = await Promise.all(ids.map(findImage));
  if (files.includes(undefined))
    throw new Error("an image in this note isn't stored in this browser. Open Preview to see which one, then add it again");
  for (const [n, id] of ids.entries()) {
    if (uploaded.has(id)) continue; // An earlier try got this far.
    progress(`Uploading image ${n + 1} of ${ids.length}…`);
    uploaded.set(id, await upload(files[n]!));
  }
  return {
    body: body.replace(REFERENCE, (_, id) => `](${publicUrl(uploaded.get(id)!)}`),
    uploads: ids.map((id) => uploaded.get(id)!),
  };
}

/** Deletes images that none of the saved text mentions. */
export async function forgetImages(savedText: string) {
  const stored = await cache;
  const isUnused = (id: string) => !savedText.includes(id);
  for (const id of memory.keys()) if (isUnused(id)) memory.delete(id);
  for (const { url } of (await stored?.keys()) ?? []) if (isUnused(url.slice(-13))) stored!.delete(url);
}
