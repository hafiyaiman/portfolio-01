"use client";

import Image from "next/image";
import { useLayoutEffect, useRef } from "react";

import { DriveCar } from "@/components/drive-car";
import { journeyData } from "@/data/journey-data";
import { gsap, MOTION_OK, STAGE } from "@/lib/motion";

const smokePuffs = [1, 2, 1, 2, 1, 2];

export function AboutJourney() {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLOListElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const track = trackRef.current;

    if (!section || !track) {
      return;
    }

    const media = gsap.matchMedia(section);

    // Wide screens: the timeline runs sideways and the car drives along it.
    media.add(STAGE, () => {
      const travel = () => track.scrollWidth - section.clientWidth;

      const car = section.querySelector<HTMLElement>("[data-driver]");
      const carWidth = () => car?.offsetWidth ?? 0;

      // Tyre smoke: each puff leaves the rear wheel, swells, drifts back and
      // shrinks away. It follows the scroll, so it also plays in reverse.
      const smoke = { clock: 0 };
      const puffs = gsap.utils.toArray<HTMLElement>("[data-puff]", section);
      const blowSmoke = (clock: number) => {
        puffs.forEach((puff, index) => {
          const age = clock - index / puffs.length;
          const life = age < 0 ? 0 : age % 1;
          const size = Math.sin(Math.PI * life ** 0.7);

          gsap.set(puff, {
            xPercent: -330 * life,
            yPercent: -70 * life ** 1.6,
            rotation: -50 * life,
            scale: size < 0.15 ? 0 : size,
          });
        });
      };

      gsap.set(section, { overflow: "hidden" });

      const run = gsap.timeline({
        defaults: { ease: "none", duration: 1 },
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: () => `+=${travel()}`,
          pin: true,
          scrub: 0.8,
          refreshPriority: 1,
          invalidateOnRefresh: true,
        },
      });

      run
        .to(track, { x: () => -travel() }, 0)
        .fromTo("[data-ground]", { scaleX: () => carWidth() / section.clientWidth }, { scaleX: 1 }, 0)
        .fromTo(
          "[data-driver]",
          { x: 0 },
          {
            x: () => section.clientWidth - carWidth(),
          },
          0,
        )
        .fromTo(
          "[data-wheel]",
          { rotation: 0 },
          { rotation: 360 * 9 },
          0,
        )
        // Suspension: a small rock and bounce over the wheels.
        .fromTo(
          "[data-car-body]",
          { rotation: 0.6, y: 0 },
          { rotation: -1, y: -4, duration: 1 / 24, repeat: 23, yoyo: true, ease: "sine.inOut" },
          0,
        )
        .to(
          smoke,
          { clock: 14, onUpdate: () => blowSmoke(smoke.clock) },
          0,
        );

      blowSmoke(0);

      gsap.utils.toArray<HTMLElement>("[data-year]", track).forEach((year) => {
        gsap.fromTo(
          year,
          { x: () => window.innerWidth * 0.06 },
          {
            x: () => window.innerWidth * -0.02,
            ease: "none",
            scrollTrigger: {
              trigger: year.parentElement,
              containerAnimation: run,
              start: "left right",
              end: "right left",
              scrub: true,
            },
          },
        );
      });
    });

    // Small screens: years swing in as you scroll down.
    media.add(`${MOTION_OK} and (max-width: 1023px)`, () => {
      gsap.utils.toArray<HTMLElement>("[data-year]", track).forEach((year, index) => {
        gsap.fromTo(
          year,
          { xPercent: index % 2 ? 60 : -60, rotation: index % 2 ? 6 : -6 },
          {
            xPercent: 0,
            rotation: 0,
            ease: "power2.out",
            scrollTrigger: {
              trigger: year.parentElement,
              start: "top bottom",
              end: "top 45%",
              scrub: 0.6,
            },
          },
        );
      });
    });

    return () => media.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="journey-title"
      className="relative overflow-x-clip py-20 stage:h-svh stage:overflow-x-auto stage:py-0"
    >
      <h2 id="journey-title" className="sr-only">
        {journeyData.eyebrow}
      </h2>
      <ol
        ref={trackRef}
        className="flex flex-col gap-20 px-4 sm:px-5 stage:h-full stage:w-max stage:flex-row stage:gap-[10vw] stage:px-[8vw] stage:pt-28"
      >
        {journeyData.milestones.map((milestone) => (
          <li key={milestone.id} className="stage:w-max stage:min-w-[56vw] stage:shrink-0">
            <p
              data-year
              className="text-brand-accent font-heading w-max max-w-full text-[clamp(2.2rem,10vw,4.5rem)] uppercase leading-[0.95] stage:max-w-none stage:text-[min(8vw,15svh)] stage:whitespace-nowrap"
            >
              {milestone.year}
            </p>
            <h3 className="text-brand mt-5 max-w-[26ch] text-2xl font-black leading-[1.12] text-balance sm:text-4xl">
              {milestone.title}
            </h3>
            <p className="text-foreground mt-4 max-w-[60ch] text-base leading-[1.6]">
              {milestone.description}
            </p>
            {milestone.meta ? (
              <p className="text-brand mt-4 text-base font-semibold">
                {milestone.meta}
              </p>
            ) : null}
          </li>
        ))}
      </ol>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-[34svh] stage:block"
      >
        <div data-ground className="bg-brand absolute inset-x-0 bottom-[7svh] h-1.5 origin-left" />
        <div data-driver className="absolute bottom-[7svh] left-0 w-[min(38vw,calc(97svh-12.5rem))]">
          {smokePuffs.map((puff, index) => (
            <div
              key={index}
              data-puff
              className="absolute bottom-0 left-[4%] w-[20%]"
            >
              <Image
                src={`/img/hero/smoke-${puff}.svg`}
                alt=""
                width={220}
                height={200}
                className="h-auto w-full"
              />
            </div>
          ))}
          <DriveCar />
        </div>
      </div>
    </section>
  );
}
