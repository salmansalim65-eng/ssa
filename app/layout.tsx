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
// the machine happens to carry. The face served here is NOTO NASTALIQ URDU,
// and it is not called anything else anywhere in this app.
//
// Alvi Nastaleeq — the hand the printed tafsīrs are typeset in — is a
// different, proprietary face. It is not on Google Fonts and it is not in this
// repository, and no substitute is passed off as it. To actually serve it, two
// things are needed and neither can be found from here:
//   1. the font file itself (.ttf/.otf), from its publisher; and
//   2. a licence that covers WEBFONT EMBEDDING — a desktop licence does not,
//      and nor does owning a copy through InPage or a design suite.
// With both in hand it drops in: the file under public/fonts, an @font-face
// beside the `font-nastaliq` utility in globals.css, and that utility's
// font-family list gains it in front. Nothing else in the app would change.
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
