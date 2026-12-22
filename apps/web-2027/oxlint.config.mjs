import { defineConfig } from "oxlint";
import astro from "ultracite/oxlint/astro";

import base from "../../oxlint.config.mjs";

export default defineConfig({
  extends: [base, astro],
  ignorePatterns: base.ignorePatterns,
});
