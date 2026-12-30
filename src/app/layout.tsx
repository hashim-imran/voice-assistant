import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hashim's AI Voice Assistant",
  description:
    "Hands-free, voice-only AI assistant with an animated reactive orb interface.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#060911] text-gray-100 antialiased">
        {children}
      </body>
    </html>
  );
}
