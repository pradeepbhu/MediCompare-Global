import type { Metadata } from "next";
import "@medicompare/design-tokens/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "MediCompare Global | Find care that fits your life",
  description:
    "Explore healthcare offerings, compare indicative costs, and request care directly from providers across local and international destinations.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
