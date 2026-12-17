import type { Metadata, Viewport } from "next";
import {
  Hind_Siliguri,
  Manrope,
  Noto_Sans_Bengali,
  Noto_Serif_Bengali,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { PwaProvider } from "@/components/pwa/PwaProvider";
import { ShongiProvider } from "@/lib/store";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: false,
});

const bengali = Noto_Sans_Bengali({
  subsets: ["bengali"],
  variable: "--font-bengali",
  weight: ["400", "600", "700"],
  display: "swap",
  preload: false,
});

const bengaliSerif = Noto_Serif_Bengali({
  subsets: ["bengali"],
  variable: "--font-bn-serif",
  weight: ["400", "600", "700"],
  display: "swap",
  preload: false,
});

const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  variable: "--font-bn-body",
  weight: ["400", "600", "700"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "Shongi — Family Care & Daily Companion",
    template: "%s · Shongi",
  },
  description:
    "Warm, trustworthy daily care for parents and peace of mind for families across distances.",
  applicationName: "Shongi",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Shongi",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${jakarta.variable} ${bengali.variable} ${bengaliSerif.variable} ${hindSiliguri.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased">
        <PwaProvider>
          <ShongiProvider>{children}</ShongiProvider>
        </PwaProvider>
      </body>
    </html>
  );
}
