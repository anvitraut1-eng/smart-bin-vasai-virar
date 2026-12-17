import type { Metadata } from "next";
import "./globals.css";
import ServiceWorkerRegister from "./sw-register";

export const metadata: Metadata = {
  title: "CleanLoop | Smart Bin Network",
  description: "Authenticated smart-bin monitoring and community rewards for Vasai–Virar.",
  manifest: "/manifest.webmanifest",
  applicationName: "CleanLoop",
  themeColor: "#3b8056"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><ServiceWorkerRegister />{children}</body></html>;
}
