import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MorphFooterReveal } from "@/components/footer/morph-footer-reveal";
import { JournalChapters } from "@/components/journal/journal-chapters";
import { JournalHero } from "@/components/journal/journal-hero";
import { JournalLead } from "@/components/journal/journal-lead";
import { JournalNext } from "@/components/journal/journal-next";
import { KeepPlace } from "@/components/keep-place";
import { Navbar } from "@/components/navbar";
import { projectJournals } from "@/data/project-journals";
import { projectsData } from "@/data/projects-data";

interface ProjectPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return projectsData.map((project) => ({ slug: project.id }));
}

export async function generateMetadata({
  params,
}: ProjectPageProps): Promise<Metadata> {
  const { slug } = await params;
  const project = projectsData.find((item) => item.id === slug);

  return project
    ? {
        title: `${project.title} | Hafiy Aiman`,
        description: project.description,
      }
    : {};
}

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { slug } = await params;
  const index = projectsData.findIndex((item) => item.id === slug);
  const project = projectsData[index];

  if (!project) {
    notFound();
  }

  const journal = projectJournals[project.id];

  return (
    <main className="relative isolate min-h-screen overflow-x-clip bg-background text-foreground">
      <Navbar />
      <article>
        <JournalHero project={project} />
        <JournalLead
          project={project}
          lead={journal?.lead ?? project.description}
        />
        {journal ? <JournalChapters chapters={journal.chapters} /> : null}
      </article>
      <JournalNext project={projectsData[(index + 1) % projectsData.length]} />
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
