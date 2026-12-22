/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Dashboard Convex deployment the landing writes to. */
  readonly CONVEX_URL?: string;
  /** Shared secret that must match the Convex deployment. */
  readonly SUBSCRIBE_SECRET?: string;
}
