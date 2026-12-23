# ai.georgerodier.com

A static blog whose posts live in your atproto account. You write at `/write`; saving puts a [standard.site](https://standard.site) record in your account and asks the host to rebuild the site from those records.

## Go live

1. In `src/config.ts`, set the empty `account` to `"georgerodier.com"`, your Atmosphere handle. Until you do, the site shows sample posts and `/write` is a demo.
2. In Cloudflare, create a Pages project from this Git repository. Build command `npm run build`, output directory `dist`.
3. In the project's Custom domains, add `ai.georgerodier.com`. Do this before you first sign in: sign-in only works at the `url` in `src/config.ts`.
4. In the project's settings, create a deploy hook.
5. Open `https://ai.georgerodier.com/write`, sign in, and paste the hook under Settings. Do this once per browser you write from.

Publish a note. The site updates when the build finishes.

## Write

Every field is optional, as long as there's a note or a link. Without a title, the site shows the note on its own and makes a title from it for the archive, feed and address.

- **Prompts and code:** select text and press Prompt or Code, or write a fence such as ` ```prompt ` or ` ```ts `. Readers get a Copy button.
- **Images:** choose, paste or drop them. Location and camera details are removed. `![Description](address "Caption")` adds a caption.
- **YouTube, X and Bluesky:** put the address on a line of its own, or in the link field.
- **Sharing:** every note gets its own picture for social sites, drawn when the site builds.
- **Other pages:** drag the bookmarklet under Settings to your bookmarks bar to start a note about the page you're on. A phone shortcut can open `/write?link=…&title=…&note=…` to do the same.

## Know this

- `/write` is a public page that shows strangers only a sign-in button. Your account's server decides who can write, and the site is built only from your account.

- Everything saved to your account is public straight away, including anything you later delete.
- Drafts and their images stay in the browser you made them in, even after you sign out. Safari may delete them if you don't visit for a week.
- Sign-in lasts two weeks at most, because there is no server to keep it alive.
- Embedded posts are read again at every build, X posts through [FxTwitter](https://github.com/FxEmbed/FxEmbed). If a post is deleted or a service is down, the site shows a plain link instead.

## Work on it

`npm install`, then `npm run dev`, and open <http://127.0.0.1:4321>. `npm run check` checks types.

With `account` set, `/write` on 127.0.0.1 signs in to your real account and publishes for real. Run `ACCOUNT= npm run dev` to stay in the demo.
