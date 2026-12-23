import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.nusratwaliventures.masteringquran",
  appName: "Mastering Quran",
  webDir: "dist/public",
  bundledWebRuntime: false,
  server: {
    androidScheme: "https",
  },
  plugins: {
    // index.html has viewport-fit=cover. Saying so here stops white strips on a slow first launch.
    SystemBars: { initialViewportFitValueHint: "cover" },
  },
  ios: {
    contentInset: "never",
  },
};

export default config;
