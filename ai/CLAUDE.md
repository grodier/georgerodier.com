# ai.georgerodier.com

A link and notes blog about AI. Posts live as records in George's own atproto repo (his PDS). The site is static HTML built from those records. `/write` is the CMS: one page, no backend, signs in with atproto OAuth.

## Rules

- Public pages ship zero JavaScript. `/write` ships only what sign-in and saving need.
- It should look like nothing was designed: system font, browser default links, one column. Before adding a CSS rule, try deleting one.
- No UI framework, CSS framework, database, server or analytics. A new dependency needs a reason that a few lines of code can't meet.
- The PDS is public. Nothing unpublished or secret goes there. Drafts and the deploy hook URL stay in the browser's localStorage.
- `src/config.ts` is the only file that needs editing to go live. With no `account` set, the site builds from sample posts and `/write` saves to localStorage.
- A failed read from the PDS must fail the build. Never deploy an empty site by accident.
- A post's `path` never changes after publishing.
- Never write to a real PDS from a test or an agent session.
