import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CleanLoop Smart Bin Network",
    short_name: "CleanLoop",
    description: "Smart bin monitoring and community rewards for Vasai–Virar.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f8f5",
    theme_color: "#3b8056",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }]
  };
}
