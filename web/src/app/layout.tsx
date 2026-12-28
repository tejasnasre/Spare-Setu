import type { Metadata } from "next";
import { Geist, Noto_Sans_Devanagari } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

// Geist has no Devanagari glyphs; the app pairs it with Noto Sans Devanagari too.
const notoDevanagari = Noto_Sans_Devanagari({
  variable: "--font-noto-devanagari",
  subsets: ["devanagari"],
  weight: ["400", "600"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Spare Setu: find industrial spare parts nearby",
  description:
    "Post one request and get offers for industrial spare parts from dealers, repair shops and factories near you. Android app for MIDC Nagpur, with DataBridge for Excel stock.",
  icons: {
    icon: "/logo.jpg",
    apple: "/logo.jpg",
  },
};

const THEME_INIT_SCRIPT = `
(function () {
  try {
    var saved = window.localStorage.getItem('spare-setu-theme');
    var theme = saved === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
  } catch (e) {
    document.documentElement.dataset.theme = 'light';
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${geistSans.variable} ${notoDevanagari.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
