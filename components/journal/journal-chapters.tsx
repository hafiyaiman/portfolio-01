"use client";

import { useLayoutEffect, useRef } from "react";

import { DriveCar } from "@/components/drive-car";
import { SplitChars } from "@/components/split-chars";
import type { JournalChapter } from "@/data/project-journals";
import { fitWord } from "@/lib/fit-word";
import { gsap, MOTION_OK } from "@/lib/motion";

export function JournalChapters({ chapters }: { chapters: JournalChapter[] }) {
  const sectionRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;

    if (!section) {
      return;
    }

    const media = gsap.matchMedia(section);

    media.add(MOTION_OK, () => {
      gsap.utils.toArray<HTMLElement>("[data-chapter]", section).forEach((chapter) => {
        gsap.from(chapter.querySelectorAll("[data-char]"), {
          yPercent: 90,
          rotationX: -95,
          opacity: 0,
          transformPerspective: 700,
          transformOrigin: "50% 100%",
          stagger: 0.03,
          ease: "power2.out",
          scrollTrigger: { trigger: chapter, start: "top 85%", end: "top 35%", scrub: 0.6 },
        });
      });

      // The car drives along the bottom edge as the story is read.
      const runner = section.querySelector<HTMLElement>("[data-runner]");
      const progress = {
        trigger: section,
        start: "top 60%",
        end: "bottom bottom",
        scrub: 0.6,
        invalidateOnRefresh: true,
      };

      gsap
        .timeline({ defaults: { ease: "none", duration: 1 }, scrollTrigger: progress })
        .fromTo("[data-ground]", { scaleX: () => (runner?.offsetWidth ?? 0) / section.clientWidth }, { scaleX: 1 }, 0)
        .fromTo(
          runner,
          { x: 0 },
          { x: () => section.clientWidth - (runner?.offsetWidth ?? 0) },
          0,
        )
        .fromTo(
          "[data-wheel]",
          { rotation: 0 },
          { rotation: 360 * 9 },
          0,
        )
        .fromTo(
          "[data-car-body]",
          { rotation: 0.6, y: 0 },
          { rotation: -1, y: -2, duration: 1 / 20, repeat: 19, yoyo: true, ease: "sine.inOut" },
          0,
        );
    });

    return () => media.revert();
  }, []);

  return (
    <div ref={sectionRef} className="relative">
      <div className="px-4 sm:px-5">
        <div className="mx-auto max-w-[1700px]">
          {chapters.map((chapter) => (
            <section
              key={chapter.title}
              data-chapter
              className="grid gap-8 border-t border-brand/20 py-16 lg:min-h-[80svh] lg:grid-cols-2 lg:gap-16 lg:py-28"
            >
              <div className="@container self-start lg:sticky lg:top-32">
                <h2
                  style={fitWord(chapter.title, "clamp(1.8rem, 4.6vw, 4.8rem)")}
                  className="text-brand font-black uppercase leading-[1]"
                >
                  <SplitChars text={chapter.title} />
                </h2>
              </div>
              <div className="flex max-w-[62ch] flex-col gap-6 lg:pt-2">
                {chapter.paragraphs.map((paragraph) => (
                  <p
                    key={paragraph}
                    className="text-foreground text-lg leading-[1.7] sm:text-xl"
                  >
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none sticky bottom-0 hidden h-20 motion-safe:block"
      >
        <div data-ground className="bg-brand absolute inset-x-0 bottom-0 h-1.5 origin-left" />
        <div data-runner className="absolute bottom-1.5 left-0 w-20 sm:w-48">
          <DriveCar />
        </div>
      </div>
    </div>
  );
}
