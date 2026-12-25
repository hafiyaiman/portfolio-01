"use client";

import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ProjectPreview } from "@/components/projects/project-preview";
import {
  projectCategories,
  type Project,
  type ProjectCategory,
} from "@/data/projects-data";
import { gsap, MOTION_OK, ScrollTrigger } from "@/lib/motion";
import { cn } from "@/lib/utils";

type Filter = "all" | ProjectCategory;

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent";

function groupByYear(projects: Project[]) {
  const groups = new Map<number, Project[]>();

  for (const project of projects) {
    groups.set(project.year, [...(groups.get(project.year) ?? []), project]);
  }

  return [...groups].sort(([a], [b]) => b - a);
}

export function ProjectsIndex({ projects }: { projects: Project[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Titles swing up as their row arrives, and again whenever the filter changes.
  useLayoutEffect(() => {
    const list = listRef.current;

    if (!list) {
      return;
    }

    const media = gsap.matchMedia(list);

    media.add(MOTION_OK, () => {
      const titles = gsap.utils.toArray<HTMLElement>("[data-row-title]", list);

      gsap.set(titles, {
        yPercent: 105,
        rotation: 5,
        transformOrigin: "0% 100%",
      });
      ScrollTrigger.batch(
        titles.map((title) => title.parentElement as HTMLElement),
        {
          start: "top 96%",
          once: true,
          onEnter: (masks) =>
            gsap.to(
              masks.map((mask) => mask.firstElementChild),
              {
                yPercent: 0,
                rotation: 0,
                duration: 0.7,
                stagger: 0.07,
                ease: "power4.out",
              },
            ),
        },
      );
    });

    return () => media.revert();
  }, [filter]);

  // Filtering changes the page height, so the footer scene below must re-measure.
  useEffect(() => {
    ScrollTrigger.refresh();
  }, [filter]);

  const visible =
    filter === "all"
      ? projects
      : projects.filter((project) => project.category === filter);

  const filters: Array<{ id: Filter; label: string; count: number }> = [
    { id: "all", label: "Everything", count: projects.length },
    ...projectCategories.map((category) => ({
      ...category,
      count: projects.filter((project) => project.category === category.id)
        .length,
    })),
  ];

  return (
    <div>
      <div
        role="group"
        aria-label="Filter works by type"
        className="flex flex-wrap gap-2"
      >
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={cn(
              "min-h-11 border px-4 py-2 text-sm font-semibold transition-colors duration-200 active:translate-y-px",
              focusRing,
              filter === item.id
                ? "border-brand-foreground bg-brand-foreground text-brand"
                : "border-brand-foreground/50 text-brand-foreground hover:border-brand-foreground hover:bg-brand-foreground/10",
            )}
          >
            {item.label}{" "}
            <span className="ml-1 tabular-nums">{item.count}</span>
          </button>
        ))}
      </div>
      <p className="sr-only" role="status">
        {`Showing ${visible.length} of ${projects.length} works`}
      </p>

      <div ref={listRef} className="mt-14 flex flex-col gap-16 lg:mt-20 lg:gap-24">
        {groupByYear(visible).map(([year, items]) => (
          <section
            key={year}
            aria-labelledby={`year-${year}`}
            className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-10"
          >
            <h2
              id={`year-${year}`}
              className="self-start text-3xl font-black leading-none tabular-nums text-brand-foreground/80 lg:sticky lg:top-28 lg:pt-7 lg:text-5xl"
            >
              {year}
            </h2>
            <ul className="border-b border-brand-foreground/20">
              {items.map((project) => (
                <ProjectRow
                  key={project.id}
                  project={project}
                  onHover={setHoveredId}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <ProjectPreview projects={projects} activeId={hoveredId} />
    </div>
  );
}

interface ProjectRowProps {
  project: Project;
  onHover: (id: string | null) => void;
}

function ProjectRow({ project, onHover }: ProjectRowProps) {
  return (
    <li className="border-t border-brand-foreground/20">
      <Link
        href={`/projects/${project.id}`}
        onPointerEnter={() => onHover(project.id)}
        onPointerLeave={() => onHover(null)}
        className={cn(
          "group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-3 py-6 lg:py-7",
          focusRing,
        )}
      >
        <h3 className="text-[clamp(1.6rem,4.6vw,4.5rem)] uppercase leading-[1] text-brand-foreground transition-[color,translate] duration-300 ease-out [overflow-wrap:anywhere] group-hover:text-brand-accent motion-safe:group-hover:translate-x-2">
          <span className="block overflow-hidden">
            <span data-row-title className="block">
              {project.title}
            </span>
          </span>
        </h3>
        <span className="flex items-center gap-4">
          {project.image ? (
            <span className="relative hidden aspect-video w-28 overflow-hidden border border-brand-foreground/20 sm:block lg:w-36 [@media(hover:hover)_and_(pointer:fine)_and_(min-width:1024px)_and_(prefers-reduced-motion:no-preference)]:hidden">
              <Image
                src={project.image.src}
                alt=""
                fill
                sizes="144px"
                className="object-cover object-top"
              />
            </span>
          ) : null}
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center border border-brand-foreground/50 text-brand-foreground transition-colors duration-200 group-hover:border-brand-accent group-hover:bg-brand-accent group-hover:text-brand"
          >
            <ArrowUpRight className="size-5 transition-transform duration-300 ease-out group-hover:rotate-45 motion-reduce:transition-none" />
          </span>
        </span>
        <span className="col-span-full text-sm text-brand-foreground/80 sm:text-base">
          {project.kind}
        </span>
      </Link>
    </li>
  );
}
