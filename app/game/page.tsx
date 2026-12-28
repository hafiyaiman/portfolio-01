import type { Metadata, Viewport } from "next";
import { GentingDriftGame } from "@/components/game/GentingDriftGame";

export const metadata: Metadata = {
  title: "Puncak Racing | Malaysian mountain racing",
  description: "Race up a misty Malaysian mountain road in your browser, alone or with friends.",
  // An app of its own on the home screen, apart from the portfolio.
  manifest: "/genting-drift.webmanifest",
  icons: { apple: "/img/game/icon-180.png" },
  appleWebApp: { capable: true, title: "Puncak", statusBarStyle: "black-translucent" },
  // Older iPhones know only this name.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// The game reaches under the notch and keeps its own controls clear of it.
export const viewport: Viewport = { viewportFit: "cover", themeColor: "#0b0f11" };

export default function GamePage() {
  return <GentingDriftGame />;
}
