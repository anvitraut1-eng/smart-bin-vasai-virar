import type { Metadata, Viewport } from "next";
import "./globals.css";
import ServiceWorkerRegister from "./sw-register";

export const metadata: Metadata = {
  title: "SwacchConnect | Smart Bin Network",
  description: "Authenticated smart-bin monitoring and community rewards for Vasai–Virar.",
  manifest: "/manifest.webmanifest",
  applicationName: "SwacchConnect",
  icons: { icon: "/icon.svg" }
};

export const viewport: Viewport = { themeColor: "#3b8056" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><ServiceWorkerRegister />{children}</body></html>;
}
