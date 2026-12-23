import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@components": path.resolve(__dirname, "./src/components"),
      "@ui": path.resolve(__dirname, "./src/components/ui"),
      "@strategic": path.resolve(__dirname, "./src/components/strategic"),
      "@auth": path.resolve(__dirname, "./src/components/auth"),
      "@branding": path.resolve(__dirname, "./src/components/branding"),
      "@hooks": path.resolve(__dirname, "./src/hooks"),
      "@lib": path.resolve(__dirname, "./src/lib"),
      "@pages": path.resolve(__dirname, "./src/pages"),
      "@contexts": path.resolve(__dirname, "./src/contexts"),
      "@types": path.resolve(__dirname, "./src/types"),
      "@assets": path.resolve(__dirname, "./src/assets"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      // Second entry: the BIRD Assistant for static pages (user-manual.html).
      // It keeps a fixed name at the site root, outside /assets/, because
      // those pages import it by address and /assets/ is cached for a year.
      input: {
        index: path.resolve(__dirname, "index.html"),
        "bird-assistant": path.resolve(__dirname, "src/bird-assistant.ts"),
      },
      preserveEntrySignatures: "exports-only",
      output: {
        entryFileNames: (chunk) =>
          chunk.name === "bird-assistant" ? "bird-assistant.js" : "assets/[name]-[hash].js",
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          ui: ["@radix-ui/react-dialog", "@radix-ui/react-tabs", "@radix-ui/react-scroll-area"],
          query: ["@tanstack/react-query"],
        },
      },
    },
  },
  server: {
    port: 3000,
    open: true,
  },
});
