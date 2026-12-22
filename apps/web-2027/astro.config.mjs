// @ts-check

import vercel from "@astrojs/vercel";
import { defineConfig, fontProviders } from "astro/config";

export default defineConfig({
  adapter: vercel(),
  fonts: [
    {
      cssVariable: "--font-pixel",
      name: "Jersey 10",
      provider: fontProviders.fontsource(),
      styles: ["normal"],
      subsets: ["latin"],
      weights: [400],
    },
    {
      cssVariable: "--font-body",
      name: "Geist",
      provider: fontProviders.fontsource(),
      styles: ["normal"],
      subsets: ["latin"],
      weights: ["100 900"],
    },
  ],
  site: "https://hackspain.com",
  trailingSlash: "never",
  vite: {
    // Both are imported from client scripts; found late, they would reload the
    // dev server and drop the 3D background on the first visit.
    optimizeDeps: {
      include: [
        "botid/client/core",
        "three",
        "three/examples/jsm/loaders/SVGLoader.js",
      ],
    },
  },
});
