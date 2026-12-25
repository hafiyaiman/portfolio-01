"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";

import type { Project } from "@/data/projects-data";
import { fitWord } from "@/lib/fit-word";
import { gsap, MOTION_OK } from "@/lib/motion";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent";

export function JournalNext({ project }: { project: Project }) {
  const navRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;

    if (!nav) {
      return;
    }

    const media = gsap.matchMedia(nav);

    media.add(MOTION_OK, () => {
      gsap.fromTo(
        "[data-next-title]",
        { xPercent: 60, skewX: -20 },
        {
          xPercent: 0,
          skewX: 0,
          ease: "power2.out",
          scrollTrigger: { trigger: nav, start: "top bottom", end: "top 25%", scrub: 0.6 },
        },
      );
    });

    return () => media.revert();
  }, []);

  return (
    <nav
      ref={navRef}
      aria-label="More works"
      className="bg-brand text-brand-foreground overflow-x-clip px-4 py-20 sm:px-5 lg:py-32"
    >
      <div className="mx-auto flex max-w-[1700px] flex-col gap-12">
        <Link href={`/projects/${project.id}`} className={`@container group block ${focusRing}`}>
          <span className="text-base text-brand-foreground/80 sm:text-lg">Next work</span>
          <span
            data-next-title
            style={fitWord(project.title, "clamp(2.1rem, 9.4vw, 9.5rem)")}
            className="font-heading mt-4 block uppercase leading-[0.95] transition-colors duration-300 group-hover:text-brand-accent"
          >
            {project.title}
          </span>
        </Link>
        <Link
          href="/projects#works-list"
          className={`inline-flex min-h-11 w-fit items-center text-sm font-semibold underline decoration-brand-foreground/40 underline-offset-4 transition-colors duration-200 hover:decoration-brand-foreground ${focusRing}`}
        >
          Back to all works
        </Link>
      </div>
    </nav>
  );
}
