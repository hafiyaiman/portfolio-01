"use client";

import { useLayoutEffect, useRef } from "react";

import { Reveal } from "@/components/reveal";
import { aboutData } from "@/data/about-data";
import { gsap, MOTION_OK } from "@/lib/motion";

export function AboutExperience() {
  const sectionRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;

    if (!section) {
      return;
    }

    const media = gsap.matchMedia(section);

    media.add(MOTION_OK, () => {
      gsap.utils.toArray<HTMLElement>("[data-company]", section).forEach((name, index) => {
        gsap.fromTo(
          name,
          { xPercent: index % 2 ? 70 : -70, skewX: index % 2 ? -18 : 18 },
          {
            xPercent: 0,
            skewX: 0,
            ease: "power2.out",
            scrollTrigger: {
              trigger: name.parentElement,
              start: "top bottom",
              end: "top 35%",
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
      aria-labelledby="experience-title"
      className="bg-brand text-brand-foreground overflow-x-clip px-4 py-20 sm:px-5 lg:py-32"
    >
      <div className="mx-auto max-w-[1700px]">
        <div className="grid gap-4 lg:grid-cols-3 lg:gap-10">
          <h2
            id="experience-title"
            className="text-xl font-black uppercase leading-tight sm:text-2xl"
          >
            {aboutData.experienceTitle}
          </h2>
          <p className="max-w-[48ch] text-base leading-[1.5] text-brand-foreground/80 lg:col-span-2">
            {aboutData.experienceIntro}
          </p>
        </div>

        <ul className="mt-12 lg:mt-20">
          {aboutData.roles.map((role) => (
            <li key={role.id} className="border-t border-brand-foreground/20">
              <div className="py-8 lg:py-12">
                <h3 data-company className="text-[clamp(1.9rem,8vw,8rem)] font-black uppercase leading-[0.95] [overflow-wrap:anywhere]">
                  {role.company}
                </h3>
                <Reveal className="mt-6 grid gap-4 lg:grid-cols-3 lg:gap-10">
                  <p className="text-base tabular-nums text-brand-foreground/80">
                    {role.period}
                  </p>
                  <div className="lg:col-span-2">
                    <p className="text-lg font-semibold">{role.role}</p>
                    <p className="mt-2 max-w-[60ch] text-base leading-[1.6] text-brand-foreground/80">
                      {role.description}
                    </p>
                  </div>
                </Reveal>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
