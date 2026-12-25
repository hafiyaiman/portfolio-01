"use client";

import { ArrowUpRight } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import type { Project } from "@/data/projects-data";
import { gsap, MOTION_OK } from "@/lib/motion";

interface JournalLeadProps {
  project: Project;
  lead: string;
}

export function JournalLead({ project, lead }: JournalLeadProps) {
  const leadRef = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    const node = leadRef.current;

    if (!node) {
      return;
    }

    const media = gsap.matchMedia(node);

    media.add(MOTION_OK, () => {
      gsap.fromTo(
        "[data-word]",
        { opacity: 0.15 },
        {
          opacity: 1,
          stagger: 0.05,
          ease: "none",
          scrollTrigger: { trigger: node, start: "top 85%", end: "bottom 50%", scrub: 0.5 },
        },
      );
    });

    return () => media.revert();
  }, []);

  const facts = [
    { label: "My part", value: project.role },
    { label: "Built with", value: project.stack.join(", ") },
    { label: "Started", value: String(project.year) },
  ];

  return (
    <section className="px-4 py-20 sm:px-5 lg:py-32">
      <div className="mx-auto max-w-[1700px]">
        <p
          ref={leadRef}
          className="text-brand max-w-[36ch] text-[clamp(1.5rem,3.4vw,3.4rem)] font-semibold leading-[1.2] tracking-[-0.02em]"
        >
          {lead.split(" ").map((word, index) => (
            <span key={`${word}-${index}`} data-word>
              {word}{" "}
            </span>
          ))}
        </p>

        <div className="mt-14 grid gap-10 border-t border-brand/20 pt-8 lg:mt-20 lg:grid-cols-[minmax(0,3fr)_auto] lg:items-end">
          <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-3">
            {facts.map((fact) => (
              <div key={fact.label}>
                <dt className="text-foreground/80 text-sm">{fact.label}</dt>
                <dd className="text-foreground mt-1 max-w-[32ch] text-base font-semibold leading-[1.45]">
                  {fact.value}
                </dd>
              </div>
            ))}
          </dl>
          {project.href ? (
            <a
              href={project.href.url}
              {...(project.href.url.startsWith("http")
                ? { target: "_blank", rel: "noreferrer" }
                : {})}
              className="bg-brand text-brand-foreground inline-flex min-h-11 w-fit items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors duration-200 hover:bg-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent-strong active:translate-y-px"
            >
              {project.href.label}
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}
