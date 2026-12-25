"use client";

import { ArrowDown } from "lucide-react";
import Image from "next/image";
import { useLayoutEffect, useRef } from "react";

import { SplitChars } from "@/components/split-chars";
import { projectsData, projectsIntro } from "@/data/projects-data";
import { getCoverScale, gsap, MOTION_OK } from "@/lib/motion";
import { cn } from "@/lib/utils";

const DEPTH_STEP = 300;
const FIRST_DEPTH = 280;
const PAST_CAMERA = 700;
const GOLDEN_ANGLE = 2.39996;

/** Every third project flies down the middle, in front of the title. */
const isCentral = (index: number) => index % 3 === 2;

const tileTones = [
  "bg-brand text-brand-foreground",
  "bg-brand-accent-strong text-brand-foreground",
  "border-2 border-brand bg-background text-brand",
];

export function ProjectsTunnel() {
  const sectionRef = useRef<HTMLElement>(null);
  const circleRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const circle = circleRef.current;

    if (!section || !circle) {
      return;
    }

    const media = gsap.matchMedia(section);

    media.add(MOTION_OK, () => {
      const tiles = gsap.utils.toArray<HTMLElement>("[data-tile]", section);
      const depth = (index: number) => -FIRST_DEPTH - index * DEPTH_STEP;
      const distance = -depth(tiles.length - 1) + PAST_CAMERA;

      tiles.forEach((tile, index) => {
        // The golden angle keeps neighbours apart without any randomness.
        const angle = index * GOLDEN_ANGLE + 0.6;
        const reach = isCentral(index) ? 0.24 : 0.56;

        gsap.set(tile, {
          xPercent: -50,
          yPercent: -50,
          x: () => Math.cos(angle) * section.clientWidth * reach,
          y: () => Math.sin(angle) * section.clientHeight * reach,
          z: depth(index),
          rotation: Math.cos(angle * 2) * 9,
          autoAlpha: 1,
        });
      });

      gsap
        .timeline({ defaults: { ease: "power4.out" } })
        .from("[data-tile-in]", {
          scale: 0,
          rotation: (index: number) => (index % 2 ? 90 : -90),
          duration: 1.1,
          stagger: 0.05,
        })
        .from(
          "[data-char]",
          {
            yPercent: 120,
            rotationX: -110,
            opacity: 0,
            transformPerspective: 800,
            duration: 0.9,
            stagger: 0.05,
          },
          0.1,
        )
        .from("[data-intro-in]", { opacity: 0, duration: 0.5 }, 0.7);

      const flight = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "+=320%",
          pin: true,
          scrub: 0.8,
          invalidateOnRefresh: true,
        },
      });

      flight.fromTo("[data-intro]", { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.06 }, 0);

      tiles.forEach((tile, index) => {
        // Central tiles clear out early so none of them fills the whole screen.
        const exitDepth = isCentral(index) ? 260 : 620;

        flight
          .to(tile, { z: depth(index) + distance, duration: 1 }, 0)
          .to(
            tile,
            { autoAlpha: 0, duration: 0.03 },
            (exitDepth - depth(index)) / distance,
          );
      });

      flight
        .to("[data-title]", { z: 160, duration: 0.8 }, 0)
        .to("[data-title-line='0']", { x: () => -section.clientWidth, duration: 0.2, ease: "power2.in" }, 0.8)
        .to("[data-title-line='1']", { x: () => section.clientWidth, duration: 0.2, ease: "power2.in" }, 0.8)
        .fromTo(
          circle,
          { autoAlpha: 1, scale: 0 },
          { scale: () => getCoverScale(circle, section), duration: 0.26, ease: "power2.in" },
          0.88,
        );
    });

    return () => media.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative -mt-[4.5rem] overflow-hidden px-4 pb-12 pt-32 [perspective:900px] motion-safe:h-svh motion-safe:py-0 sm:-mt-24 sm:px-5"
    >
      <div className="relative mx-auto flex h-full max-w-[1700px] flex-col justify-center gap-8 [transform-style:preserve-3d] motion-safe:pointer-events-none">
        {projectsData.map((project, index) => (
          <div
            key={project.id}
            data-tile
            aria-hidden="true"
            className="invisible absolute motion-reduce:hidden left-1/2 top-1/2 w-[46vw] sm:w-[30vw] lg:w-[24vw]"
          >
            <div
              data-tile-in
              className={cn(
                "relative flex aspect-video items-end overflow-hidden p-[6%]",
                tileTones[index % tileTones.length],
              )}
            >
              {project.image ? (
                <Image
                  src={project.image.src}
                  alt=""
                  fill
                  sizes="(max-width: 639px) 46vw, 30vw"
                  loading="eager"
                  className="object-cover object-top"
                />
              ) : (
                <span className="font-heading text-[4.6vw] uppercase leading-[0.95] sm:text-[3vw] lg:text-[2.4vw]">
                  {project.title}
                </span>
              )}
            </div>
          </div>
        ))}

        <h1
          data-title
          className="text-brand text-[clamp(3rem,min(17vw,26svh),15rem)] font-black uppercase leading-[0.86] motion-safe:text-center">
          {projectsIntro.title.map((line, index) => (
            <span key={line} data-title-line={index} className="block">
              <SplitChars text={line} />
            </span>
          ))}
        </h1>
        <div
          data-intro
          className="motion-safe:pointer-events-auto motion-safe:absolute motion-safe:inset-x-0 motion-safe:bottom-6 lg:motion-safe:bottom-10"
        >
          <div
            data-intro-in
            className="flex flex-col items-start gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-10"
          >
            <p className="bg-background text-foreground max-w-[28rem] text-base leading-[1.45] sm:text-lg">
              {projectsIntro.description}
            </p>
            <a
              href="#works-list"
              className="bg-background text-brand inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-semibold underline decoration-brand/30 underline-offset-4 transition-colors duration-200 hover:decoration-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent-strong"
            >
              Skip to the list
              <ArrowDown aria-hidden="true" className="size-4" strokeWidth={2.4} />
            </a>
          </div>
        </div>
      </div>

      <span
        ref={circleRef}
        aria-hidden="true"
        className="bg-brand invisible absolute left-1/2 top-1/2 -ml-10 -mt-10 block size-20 rounded-full"
      />
    </section>
  );
}
