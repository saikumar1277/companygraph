import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CompanyGraph",
  description: "A personal knowledge graph of the companies in your job search.",
};

export const viewport: Viewport = {
  themeColor: "#131417",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} ${geistMono.variable} antialiased`}>
        <TooltipProvider delay={350}>{children}</TooltipProvider>
        <Toaster
          theme="dark"
          position="bottom-center"
          toastOptions={{
            style: { background: "#1c1d21", border: "1px solid rgba(255,255,255,0.08)", color: "#e4e4e7", fontSize: 13 },
          }}
        />
      </body>
    </html>
  );
}
