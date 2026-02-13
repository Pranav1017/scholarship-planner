import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/context/auth-context";
import { FavoritesProvider } from "@/context/favorites-context";
import { RoadmapProvider } from "@/context/roadmap-context";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: "Scholarship Planner",
  description: "Scholarship Finder & Application Planner",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-50">
        <AuthProvider>
          <FavoritesProvider>
            <RoadmapProvider>
              <Header />
              {children}
            </RoadmapProvider>
          </FavoritesProvider>
        </AuthProvider>
      </body>
    </html>
  );
}