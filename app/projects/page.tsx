import type { Metadata } from "next";

import { MorphFooterReveal } from "@/components/footer/morph-footer-reveal";
import { KeepPlace } from "@/components/keep-place";
import { Navbar } from "@/components/navbar";
import { ProjectsIndex } from "@/components/projects/projects-index";
import { ProjectsTunnel } from "@/components/projects/projects-tunnel";
import { projectsData } from "@/data/projects-data";

export const metadata: Metadata = {
  title: "All Works | Hafiy Aiman",
  description:
    "Every project by Hafiy Aiman: products, client work, experiments and university projects.",
};

export default function ProjectsPage() {
  return (
    <main className="relative isolate min-h-screen overflow-x-clip bg-background text-foreground">
      <Navbar />
      <ProjectsTunnel />
      <div
        id="works-list"
        className="bg-brand text-brand-foreground px-4 pb-24 pt-24 sm:px-5 lg:pb-36 lg:pt-28"
      >
        <div className="mx-auto max-w-[1700px]">
          <ProjectsIndex projects={projectsData} />
        </div>
      </div>
      <MorphFooterReveal
        baseClassName="bg-brand"
        morphPrimaryColor="var(--brand)"
        morphSecondaryColor="var(--brand)"
        morphStrokeColor="rgba(248,239,226,0.2)"
      />
      <KeepPlace />
    </main>
  );
}
