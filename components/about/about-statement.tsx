"use client";

import { useLayoutEffect, useRef } from "react";

import { aboutData } from "@/data/about-data";
import { cn } from "@/lib/utils";
import { getCoverScale, gsap, MOTION_OK } from "@/lib/motion";

export function AboutStatement() {
  const sectionRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const circleRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const content = contentRef.current;
    const circle = circleRef.current;

    if (!section || !content || !circle) {
      return;
    }

    const media = gsap.matchMedia(section);

    media.add(MOTION_OK, () => {
      // Whatever does not fit a short screen scrolls through before the circle.
      const overflow = () =>
        Math.max(0, content.offsetHeight + 160 - section.clientHeight) / 2;

      const story = gsap
        .timeline({
          scrollTrigger: {
            trigger: section,
            start: "top top",
            end: "+=220%",
            pin: true,
            scrub: 0.8,
            refreshPriority: 2,
            invalidateOnRefresh: true,
          },
        })
        .fromTo(
          "[data-word]",
          { opacity: 0.12, yPercent: 40, rotation: 5 },
          { opacity: 1, yPercent: 0, rotation: 0, stagger: 0.08, duration: 0.18, ease: "power2.out" },
        )
        .fromTo("[data-detail]", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.2 });

      story
        .fromTo(
          content,
          { y: overflow },
          { y: () => -overflow(), duration: story.duration(), ease: "none" },
          0,
        )
        .to({}, { duration: 0.25 })
        .fromTo(
          circle,
          { autoAlpha: 1, scale: 0 },
          { scale: () => getCoverScale(circle, section), duration: 0.6, ease: "power2.in" },
        );
    });

    return () => media.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="statement-title"
      className="bg-brand text-brand-foreground relative flex min-h-svh items-center overflow-hidden px-4 py-28 motion-safe:h-svh motion-safe:py-0 sm:px-5"
    >
      <div ref={contentRef} className="mx-auto w-full max-w-[1700px]">
        <h2
          id="statement-title"
          className="text-[clamp(2.1rem,min(8.6vw,14svh),9rem)] font-black uppercase leading-[1]"
        >
          {aboutData.statement.split(" ").map((word, index) => (
            <span key={`${word}-${index}`}>
              {index > 0 ? " " : null}
              <span
                data-word
                className={cn(
                  "inline-block",
                  word === aboutData.statementAccent && "text-brand-accent",
                )}
              >
                {word}
              </span>
            </span>
          ))}
        </h2>
        <p
          data-detail
          className="mt-8 max-w-[52ch] text-base leading-[1.6] text-brand-foreground/85 sm:text-lg"
        >
          {aboutData.statementDetail}
        </p>
      </div>
      <span
        ref={circleRef}
        aria-hidden="true"
        className="bg-background invisible absolute left-1/2 top-1/2 -ml-10 -mt-10 block size-20 rounded-full"
      />
    </section>
  );
}
