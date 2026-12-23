# ai.georgerodier.com

A link and notes blog about AI. Posts live as records in George's own atproto repo (his PDS). The site is static HTML built from those records. `/write` is the CMS: one page, no backend, signs in with atproto OAuth.

## Rules

- Public pages work fully without JavaScript. One small inline script, sent only to pages that need it, adds Copy buttons and plays YouTube in place. No third-party script, ever.
- The page itself stays plain. Images, code, prompts and embedded posts are where polish goes.
- A title always opens George's own note. Anything that leaves the site is marked with ↗.
- It should look like nothing was designed: system font, browser default links, one column. Before adding a CSS rule, try deleting one.
- No UI framework, CSS framework, database, server or analytics. A new dependency needs a reason that a few lines of code can't meet.
- The PDS is public. Nothing unpublished or secret goes there. Drafts, their images and the deploy hook URL stay in the browser.
- `src/config.ts` is the only file that needs editing to go live. With no `account` set, the site builds from sample posts and `/write` saves to localStorage.
- A failed read from the PDS must fail the build. Never deploy an empty site by accident. A failed read from anywhere else must never fail it.
- A post's `path` never changes after publishing.
- Never write to a real PDS from a test or an agent session.
