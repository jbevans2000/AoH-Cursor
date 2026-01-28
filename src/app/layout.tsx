
import type { Metadata } from "next";
import { Lora, Cinzel } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { cn } from "@/lib/utils";
import { GuildProvider } from "@/context/GuildContext";

const lora = Lora({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-lora",
});

const cinzel = Cinzel({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-cinzel",
});

export const metadata: Metadata = {
  title: "The Academy of Heroes",
  description: "An online educational game by Classcraft",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={cn(
      "h-full",
      lora.variable,
      cinzel.variable
    )}>
      <body className="antialiased h-full bg-background font-body">
        <GuildProvider>
          {children}
        </GuildProvider>
        <Toaster />
      </body>
    </html>
  );
}
