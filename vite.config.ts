import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import type { Plugin } from "vite";

// Preload the display font so the serif headings can render on first paint.
// The file name is hashed at build time, so the link is injected after bundling.
function preloadDisplayFont(): Plugin {
  return {
    name: "preload-display-font",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        // Preload the display face: with font-display: optional a face that misses the
        // first paint stays on the fallback for the whole visit.
        const files = Object.keys(ctx.bundle ?? {}).filter((f) => /schibsted-grotesk-latin-700-[\w-]+\.woff2$/.test(f));
        if (!files.length) return html;
        const links = files.map((f) => `\n    <link rel="preload" href="/${f}" as="font" type="font/woff2" crossorigin />`).join("");
        return html.replace("</title>", `</title>${links}`);
      },
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), preloadDisplayFont(), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
}));
