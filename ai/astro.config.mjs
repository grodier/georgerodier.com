import { defineConfig } from "astro/config";
import { site } from "./src/config.ts";

export default defineConfig({
  site: site.url,
  trailingSlash: "never",
  build: { format: "file" },
  image: { remotePatterns: [{ protocol: "https" }, { protocol: "http" }] },
  devToolbar: { enabled: false },
  server: { host: "127.0.0.1" },
});
