import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CleanLoop | Smart Bin Network",
  description: "Live smart-bin monitoring and community rewards for Vasai–Virar."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}