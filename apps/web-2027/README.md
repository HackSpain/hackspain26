# HackSpain 2027

One-page landing for hackspain.com. The 2026 site stays in `apps/web`, for 2026.hackspain.com.

`pnpm dev` serves http://localhost:4327. Saving emails needs `CONVEX_URL` and `SUBSCRIBE_SECRET` (see `.env.example`).

- `src/scripts/world.ts` is the 3D background. Scroll position drives it from the first section to `#arrival`.
- `src/pages/[...path].ts` sends every other path to 2026.hackspain.com, so old emails, the CLI installer and legal links keep working.
- `src/pages/api/subscribe.ts` reuses the endpoint from `apps/web`.

## Going live

1. Put 2026.hackspain.com on the `apps/web` Vercel project and check it responds.
2. In `apps/web`, change the canonical origin (`site`, structured data, sitemap, `llms.txt`) to 2026.hackspain.com.
3. Move hackspain.com to this app's Vercel project, with both environment variables set.

Doing step 3 first breaks every redirected link.
