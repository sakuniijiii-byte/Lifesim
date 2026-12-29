import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource/young-serif";
import "@fontsource-variable/figtree";
import "./globals.css";

export const metadata: Metadata = {
  title: "Saltmere: a week by the dark lighthouse",
  description: "A 3D life simulator. Seven days in the harbour town you left, a debt, a dead lighthouse, and twelve ways it can end.",
};
export const viewport: Viewport = { themeColor: "#0c1f2b", width: "device-width", initialScale: 1, maximumScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-ink font-sans text-bone antialiased">{children}</body>
    </html>
  );
}
