import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "BARBER OS — sua barbearia no automático",
    template: "%s · BARBER OS",
  },
  description:
    "Agenda, clientes, pagamentos e WhatsApp em um só lugar. Seu cliente agenda em menos de um minuto, sem criar conta.",
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: "BARBER OS",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0B0B",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
