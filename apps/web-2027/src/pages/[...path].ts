import type { APIRoute } from "astro";

export const prerender = false;

const EDITION_2026_ORIGIN = "https://2026.hackspain.com";

/**
 * Emails, the dashboard and the CLI installer still link to hackspain.com paths
 * that now live on the 2026 site. Temporary, so 2027 can claim any path later.
 */
export const GET: APIRoute = ({ url }) =>
  new Response(null, {
    headers: {
      Location: new URL(url.pathname + url.search, EDITION_2026_ORIGIN).href,
    },
    status: 307,
  });
