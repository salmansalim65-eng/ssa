import type { Metadata } from "next";
import { Inter, Geist_Mono, Noto_Nastaliq_Urdu } from "next/font/google";
import "./globals.css";

import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";

// Inter is a highly-readable enterprise UI typeface; Geist Mono renders the
// aligned figures used throughout the financial tables and totals.
const sans = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const mono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

// Urdu in the class notes is read, not skimmed, and Inter cannot set it at all:
// it has no Urdu letterforms and the browser falls back to whatever Naskh face
// the machine happens to carry. Noto Nastaliq Urdu is the nastaʿlīq hand those
// notes are written in. (Alvi Nastaleeq, which the tafsīr pages are typeset in,
// is licensed and is not served by Google Fonts — this is its open counterpart,
// the same hand, a different cut.)
const nastaliq = Noto_Nastaliq_Urdu({
  variable: "--font-nastaliq",
  subsets: ["arabic"],
  weight: ["400", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "SSA ERP",
  description: "Multi-company, multi-currency rental and accounting ERP",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable} ${nastaliq.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          themes={["light", "grey", "dim", "dark"]}
          disableTransitionOnChange
        >
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
