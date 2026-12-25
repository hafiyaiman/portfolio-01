import type { Metadata } from "next";

import { AboutExperience } from "@/components/about/about-experience";
import { AboutHero } from "@/components/about/about-hero";
import { AboutJourney } from "@/components/about/about-journey";
import { AboutStatement } from "@/components/about/about-statement";
import { AboutToolkit } from "@/components/about/about-toolkit";
import { MorphFooterReveal } from "@/components/footer/morph-footer-reveal";
import { KeepPlace } from "@/components/keep-place";
import { Navbar } from "@/components/navbar";

export const metadata: Metadata = {
  title: "About | Hafiy Aiman",
  description:
    "Hafiy Aiman is a software engineer in Kuala Lumpur who builds across the stack with a focus on frontend.",
};

export default function AboutPage() {
  return (
    <main className="relative isolate min-h-screen overflow-x-clip bg-background text-foreground">
      <Navbar />
      <AboutHero />
      <AboutStatement />
      <AboutJourney />
      <AboutExperience />
      <AboutToolkit />
      <MorphFooterReveal
        baseClassName="bg-background"
        morphPrimaryColor="var(--background)"
        morphSecondaryColor="var(--background)"
        morphStrokeColor="rgba(38,30,25,0.14)"
      />
      <KeepPlace />
    </main>
  );
}
