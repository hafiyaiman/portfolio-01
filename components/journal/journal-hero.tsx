"use client";

import Image from "next/image";
import { useLayoutEffect, useRef } from "react";

import { SplitChars } from "@/components/split-chars";
import type { Project } from "@/data/projects-data";
import { fitWord } from "@/lib/fit-word";
import { gsap, MOTION_OK } from "@/lib/motion";

export function JournalHero({ project }: { project: Project }) {
  const sectionRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;

    if (!section) {
      return;
    }

    const media = gsap.matchMedia(section);

    media.add(MOTION_OK, () => {
      gsap
        .timeline({ defaults: { ease: "power4.out" } })
        .from("[data-title-in]", { yPercent: 60, rotation: 4, opacity: 0, duration: 0.9 })
        .from("[data-window-in]", { yPercent: 70, duration: 1.1 }, 0.1);

      // The window opens until the picture is the whole screen.
      gsap
        .timeline({
          defaults: { ease: "none" },
          scrollTrigger: {
            trigger: section,
            start: "top top",
            end: "+=150%",
            pin: true,
            scrub: 0.8,
            invalidateOnRefresh: true,
          },
        })
        .to(
          "[data-char]",
          {
            y: () => -window.innerHeight,
            rotation: (index: number) => (index % 2 ? 50 : -50),
            stagger: { each: 0.025, from: "center" },
            duration: 0.55,
            ease: "power2.in",
          },
          0,
        )
        .to("[data-fade-out]", { opacity: 0, duration: 0.15 }, 0)
        .fromTo(
          "[data-window]",
          { clipPath: "inset(54% 22% 6% 22%)" },
          { clipPath: "inset(0% 0% 0% 0%)", duration: 0.85, ease: "power2.inOut" },
          0.05,
        )
        .fromTo(
          "[data-picture]",
          { y: 0, yPercent: 24, scale: 0.6 },
          { y: 0, yPercent: 0, scale: 1, duration: 0.85, ease: "power2.inOut" },
          0.05,
        )
        .to({}, { duration: 0.1 });
    });

    return () => media.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative overflow-hidden motion-safe:-mt-[4.5rem] motion-safe:h-svh sm:motion-safe:-mt-24"
    >
      <div className="relative z-10 px-4 pt-10 sm:px-5 motion-safe:pt-24 sm:motion-safe:pt-32">
        <div data-title-in className="@container mx-auto max-w-[1700px] origin-bottom-left">
          <h1
            style={fitWord(project.title, "clamp(2.1rem, min(9.4vw, 14svh), 9.5rem)")}
            className="text-brand font-black uppercase leading-[0.92]">
            <SplitChars text={project.title} />
          </h1>
          <p data-fade-out className="text-foreground mt-4 text-base sm:text-lg">
            {project.kind}, {project.year}
          </p>
        </div>
      </div>

      <div data-window-in className="mt-8 motion-safe:absolute motion-safe:inset-0 motion-safe:mt-0">
        <div
          data-window
          className="bg-brand relative aspect-video overflow-hidden motion-safe:aspect-auto motion-safe:h-full motion-safe:[clip-path:inset(54%_22%_6%_22%)]"
        >
          <div data-picture className="absolute inset-0 motion-safe:[transform:translateY(24%)_scale(0.6)]">
            {project.image ? (
              <Image
                src={project.image.src}
                alt={project.image.alt}
                fill
                priority
                sizes="100vw"
                className="object-cover object-top"
              />
            ) : (
              <div
                aria-hidden="true"
                className="font-heading text-brand-foreground flex h-full flex-col justify-center overflow-hidden text-[clamp(2.4rem,11vw,12rem)] uppercase leading-[0.95] whitespace-nowrap"
              >
                {project.stack.slice(0, 4).map((tool, index) => (
                  <span
                    key={tool}
                    className={index % 2 ? "text-brand-accent self-end" : undefined}
                  >
                    {tool}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
