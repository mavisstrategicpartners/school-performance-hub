import type { MetadataRoute } from "next";

// Web app manifest (served at /manifest.webmanifest). Icons are the MSP mark on a dark tile
// (public/brand/). Colours are fixed strings because the manifest is read outside the page,
// where CSS variables don't exist; they mirror --background in src/app/globals.css.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "School Performance Hub",
    short_name: "SPH",
    start_url: "/",
    display: "standalone",
    background_color: "#FAFAF9",
    theme_color: "#FAFAF9",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
