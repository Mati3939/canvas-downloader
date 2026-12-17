import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AbrirEnAppCanvas } from "@/components/AbrirEnAppCanvas";
import { BarraPestanas } from "@/components/BarraPestanas";
import { SubidasPendientes } from "@/components/SubidasPendientes";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Better Canvas",
  description: "Tus ramos de Canvas y tus clases grabadas, en un solo lugar.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Better Canvas",
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Deja que el contenido llegue bajo la isla dinamica y la barra de inicio;
  // las barras respetan las zonas seguras con env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AbrirEnAppCanvas />
        {children}
        <SubidasPendientes />
        <BarraPestanas />
      </body>
    </html>
  );
}
