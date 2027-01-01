# Your Basket, the website

Toss in photos, screenshots, files, links and notes. Claude looks at each one and puts it in the right Bin.
Sorting happens on the server, so people can close the page.

## Put it online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/aquarangerofficial-crypto/your-basket)

The button sets up the server, database and disk, and asks only for a Claude API key. Set a monthly spend limit for
that key in the Claude Console. Any host that runs a Dockerfile with Postgres works too: see `.env.example`.

Before opening to the public: set up email and your name (see `.env.example`), have `src/components/site/legal.tsx` checked (it is a draft), turn on
database backups, and try a real sign-up, upload, password reset and account deletion.

## Work on it

Needs Node 22 and Postgres with a database called `yourbasket`.

```bash
npm install && npm run dev
```

| Where | What |
| --- | --- |
| `server/sorter.ts` | The queue: taking turns, limits, retries, reporting a finished batch |
| `server/app.ts` | The API. Every query is limited to the signed-in person |
| `server/ai.ts`, `src/lib/organize.ts` | The request to Claude, and the instructions it gets |
| `server/content.ts` | Recognizing files, small pictures, what Claude is shown |
| `server/auth.ts` | Accounts ([Better Auth](https://better-auth.com)) |
| `server/db.ts` | The tables. Add changes as a new migration at the end |
| `src/lib/bins.ts` | The Bins. Never rename a slug: they are stored on items |
| `src/components/basket/` | Basket and what he says |
| `public/sw.js` | Notifications and the phone's share menu |

`npm test` needs `TEST_DATABASE_URL`, a Postgres server it may create databases on. `npm run test:e2e -- <pictures>`
drives the built site in a browser. `npx tsx tests/recognize.ts <pictures>` checks recognition with the real Claude.

An iPhone app can use the same API: sign in at `/api/auth/sign-in/email`, and send the `set-auth-token` it returns as
`Authorization: Bearer`.
