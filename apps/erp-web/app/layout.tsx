import type { Metadata } from "next";
import "../../../packages/design-tokens/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "MediCompare Global | Staff workspace",
  description: "Provider care request management",
  robots: { index: false, follow: false },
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
