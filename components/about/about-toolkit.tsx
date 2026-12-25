"use client";

import { Download } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { ArrowLink } from "@/components/arrow-link";
import { Reveal } from "@/components/reveal";
import { SplitChars } from "@/components/split-chars";
import { aboutData } from "@/data/about-data";
import { gsap, MOTION_OK } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function AboutToolkit() {
  const listRef = useRef<HTMLDListElement>(null);

  useLayoutEffect(() => {
    const list = listRef.current;

    if (!list) {
      return;
    }

    const media = gsap.matchMedia(list);

    media.add(MOTION_OK, () => {
      gsap.utils.toArray<HTMLElement>("dt", list).forEach((label) => {
        gsap.from(label.querySelectorAll("[data-char]"), {
          rotationX: -100,
          yPercent: 60,
          opacity: 0,
          transformPerspective: 700,
          transformOrigin: "50% 100%",
          stagger: 0.05,
          ease: "power2.out",
          scrollTrigger: { trigger: label, start: "top 95%", end: "top 50%", scrub: 0.6 },
        });
      });
    });

    return () => media.revert();
  }, []);

  return (
    <section
      aria-labelledby="toolkit-title"
      className="px-4 py-20 sm:px-5 lg:py-32"
    >
      <div className="mx-auto max-w-[1700px]">
        <h2
          id="toolkit-title"
          className="text-brand text-xl font-black uppercase leading-tight sm:text-2xl"
        >
          {aboutData.toolsTitle}
        </h2>

        <dl ref={listRef} className="mt-10 flex flex-col gap-8 lg:mt-14">
          {aboutData.toolGroups.map((group) => (
            <div
              key={group.id}
              className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-10"
            >
              <dt
                className={cn(
                  "font-heading text-[clamp(1.9rem,9vw,9rem)] uppercase leading-[0.95]",
                  group.tone === "accent" ? "text-brand-accent" : "text-brand",
                )}
              >
                <SplitChars text={group.label} />
              </dt>
              <dd className="text-foreground max-w-[34ch] text-base leading-[1.5] lg:pb-3 lg:text-right lg:text-lg">
                {group.tools.join(", ")}
              </dd>
            </div>
          ))}
        </dl>

        <Reveal className="mt-20 grid gap-8 border-t border-brand/20 pt-8 lg:mt-32 lg:grid-cols-3 lg:gap-10 lg:pt-12">
          <h2 className="text-brand text-xl font-black uppercase leading-tight sm:text-2xl">
            {aboutData.recognitionTitle}
          </h2>
          <ul className="flex flex-col gap-6 lg:col-span-2">
            {aboutData.recognition.map((item) => (
              <li key={item.id}>
                <p className="text-brand text-lg font-semibold">{item.title}</p>
                <p className="text-foreground mt-1 text-base leading-[1.5]">
                  {item.detail}
                </p>
              </li>
            ))}
          </ul>
        </Reveal>

        <div className="mt-16 grid lg:grid-cols-3 lg:gap-10">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-4 lg:col-span-2 lg:col-start-2">
          <ArrowLink href="/projects" label="View All Projects" />
          <a
            href={aboutData.resumeHref}
            download
            className="text-brand inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline decoration-brand/30 underline-offset-4 transition-colors duration-200 hover:decoration-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent"
          >
            Download resume
            <Download aria-hidden="true" className="size-4" strokeWidth={2.4} />
          </a>
          </div>
        </div>
      </div>
    </section>
  );
}
