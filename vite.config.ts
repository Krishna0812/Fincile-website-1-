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
        // Preload both faces: the hero heading uses the upright and the italic, and with
        // font-display: optional a face that misses the first paint stays on the fallback.
        const files = Object.keys(ctx.bundle ?? {}).filter((f) => /instrument-serif-latin-400-[\w-]+\.woff2$/.test(f));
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
