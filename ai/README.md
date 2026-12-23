# ai.georgerodier.com

A static blog whose posts live in your atproto account. You write at `/write`; saving puts a [standard.site](https://standard.site) record in your account and asks the host to rebuild the site from those records.

## Go live

1. In `src/config.ts`, set the empty `account` to `"georgerodier.com"`, your Atmosphere handle. Until you do, the site shows sample posts and `/write` is a demo.
2. In Cloudflare, create a Pages project from this Git repository. Root directory `ai`, build command `npm run build`, output directory `dist`.
3. In the project's Custom domains, add `ai.georgerodier.com`. Do this before you first sign in: sign-in only works at the `url` in `src/config.ts`.
4. In the project's settings, create a deploy hook.
5. Open `https://ai.georgerodier.com/write`, sign in, and paste the hook under Settings. Do this once per browser you write from.

Publish a note. The site updates when the build finishes.

## Know this

- Everything saved to your account is public straight away, including anything you later delete.
- Unsaved text stays in the browser you typed it in.
- Sign-in lasts two weeks at most, because there is no server to keep it alive.

## Work on it

`npm install`, then `npm run dev`, and open <http://127.0.0.1:4321>. `npm run check` checks types.

With `account` set, `/write` on 127.0.0.1 signs in to your real account and publishes for real. Run `ACCOUNT= npm run dev` to stay in the demo.
