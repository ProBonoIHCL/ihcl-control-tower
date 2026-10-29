import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "IHCL S&S Control Tower",
    template: "%s | IHCL S&S Control Tower",
  },
  description:
    "A shared workspace for clear ownership, coordinated work and confident delivery in the S&S department.",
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
