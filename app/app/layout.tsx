import type { Metadata } from "next";
import { Archivo } from "next/font/google";

import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";

import "./globals.css";

// The width axis is for the condensed probability numerals.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "Foresight",
  description: "An on-chain prediction market on Solana.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <Providers>
          <Header />
          {children}
        </Providers>
      </body>
    </html>
  );
}
