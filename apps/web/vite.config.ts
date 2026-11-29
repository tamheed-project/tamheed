import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "تمهيد",
        short_name: "تمهيد",
        description: "ادخل على طبيبك وهو يعرف قصتك",
        lang: "ar",
        dir: "rtl",
        start_url: "/clinic",
        display: "standalone",
        theme_color: "#0E7C72",
        background_color: "#F6F8F7",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // لا تخزين لأي طلبات بيانات: صفحات التطبيق فقط
        navigateFallbackDenylist: [/^\/functions/, /^\/rest/, /^\/auth/],
        runtimeCaching: [],
      },
    }),
  ],
  server: { port: 5173 },
});
