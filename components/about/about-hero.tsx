"use client";

import Image from "next/image";
import { useLayoutEffect, useRef } from "react";

import { SplitChars } from "@/components/split-chars";
import { aboutData } from "@/data/about-data";
import { getCoverScale, getLayoutCentre, gsap, MOTION_OK } from "@/lib/motion";

const papers = [
  { src: "/img/hero/paper01.svg", className: "left-[6%] top-[20%] w-[14%] sm:w-[8%]", x: -70, y: -60, r: -160 },
  { src: "/img/hero/paper02.svg", className: "left-[24%] top-[13%] w-[15%] sm:w-[9%]", x: -40, y: -90, r: 140 },
  { src: "/img/hero/paper03.svg", className: "left-[36%] top-[31%] w-[13%] sm:w-[8%]", x: -80, y: 40, r: -220 },
  { src: "/img/hero/paper04.svg", className: "right-[4%] top-[52%] w-[14%] sm:w-[8%]", x: 80, y: 50, r: 200 },
  { src: "/img/hero/paper05.svg", className: "right-[24%] top-[11%] w-[13%] sm:right-[46%] sm:w-[8%] lg:right-[38%]", x: -10, y: -100, r: -140 },
];

export function AboutHero() {
  const sectionRef = useRef<HTMLElement>(null);
  const portalRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const section = sectionRef.current;
    const portal = portalRef.current;

    if (!section || !portal) {
      return;
    }

    const media = gsap.matchMedia(section);

    media.add(MOTION_OK, () => {
      const chars = gsap.utils.toArray<HTMLElement>("[data-char]", section);
      const paperLayers = gsap.utils.toArray<HTMLElement>("[data-paper]", section);

      // The portal is a block of the same maroon sitting inside the "I" of AIMAN,
      // invisible until it grows out of the letter and swallows the screen.
      const portalChar = chars.filter((char) => char.dataset.char === "I").at(-1);

      if (!portalChar) {
        return;
      }

      const place = () => {
        const centre = getLayoutCentre(portalChar, section);
        const size = parseFloat(getComputedStyle(portalChar).fontSize);

        gsap.set(portal, {
          left: centre.x,
          top: centre.y,
          width: size * 0.16,
          height: size * 0.3,
          xPercent: -50,
          yPercent: -50,
        });
      };

      // Entrance: wrappers only, so it never fights the scroll timeline.
      gsap
        .timeline({ defaults: { ease: "power4.out" } })
        .from("[data-line]", {
          yPercent: 115,
          rotation: 7,
          duration: 1,
          stagger: 0.12,
        })
        .from("[data-runner-in]", { xPercent: -130, rotation: -24, duration: 1.1 }, 0.1)
        .from("[data-paper-in]", {
          x: () => gsap.utils.random(-500, 500),
          y: -500,
          rotation: () => gsap.utils.random(-260, 260),
          duration: 1.3,
          stagger: 0.06,
        }, 0.15)
        .from("[data-fade]", { opacity: 0, duration: 0.5 }, 0.7);

      gsap.set(portal, { autoAlpha: 0 });

      const flight = gsap.timeline({
        defaults: { ease: "power2.in" },
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "+=170%",
          pin: true,
          scrub: 0.8,
          refreshPriority: 3,
          invalidateOnRefresh: true,
          onRefreshInit: place,
        },
      });

      flight
        .fromTo("[data-fade-out]", { opacity: 1 }, { opacity: 0, duration: 0.15, ease: "none" }, 0)
        .to("[data-runner]", { x: () => window.innerWidth * 1.1, y: -120, rotation: 38, duration: 0.6 }, 0);

      paperLayers.forEach((layer, index) => {
        const paper = papers[index];
        flight.to(
          layer,
          {
            x: () => (paper.x / 100) * window.innerWidth,
            y: () => (paper.y / 100) * window.innerHeight,
            rotation: paper.r,
            scale: 3.4,
            duration: 0.75,
          },
          0,
        );
      });

      chars.forEach((char, index) => {
        if (char === portalChar) {
          return;
        }

        const side = index % 2 === 0 ? -1 : 1;
        flight.to(
          char,
          {
            x: () => side * window.innerWidth * (0.5 + (index % 3) * 0.3),
            y: () => (index % 4 < 2 ? -1 : 1) * window.innerHeight * 0.9,
            rotation: side * (90 + index * 25),
            scale: 2.6,
            duration: 0.8,
          },
          0.06 + (index % 5) * 0.03,
        );
      });

      flight
        .set(portal, { autoAlpha: 1 }, 0.12)
        // The letter flies to the middle first, so the screen fills from the centre.
        .fromTo(
          [portal, portalChar],
          { x: 0, y: 0 },
          {
            x: () => section.clientWidth / 2 - getLayoutCentre(portalChar, section).x,
            y: () => section.clientHeight / 2 - getLayoutCentre(portalChar, section).y,
            duration: 0.5,
            ease: "power2.inOut",
          },
          0.2,
        )
        .fromTo(
          portal,
          { scale: 1 },
          {
            scale: () => {
              place();
              return getCoverScale(portal, section);
            },
            duration: 0.75,
            ease: "expo.in",
          },
          0.2,
        )
        .to({}, { duration: 0.05 });
    });

    return () => media.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      className="relative -mt-[4.5rem] h-svh motion-reduce:min-h-[34rem] overflow-hidden px-4 pb-6 pt-[4.5rem] sm:-mt-24 sm:px-5 sm:pt-24 lg:pb-10"
    >
      {papers.map((paper) => (
        <div
          key={paper.src}
          data-paper
          aria-hidden="true"
          className={`pointer-events-none absolute ${paper.className}`}
        >
          <div data-paper-in>
            <Image src={paper.src} alt="" width={300} height={300} className="h-auto w-full" />
          </div>
        </div>
      ))}

      <div className="relative mx-auto flex h-full max-w-[1700px] flex-col">
        <div
          data-runner
          className="pointer-events-none my-auto ml-auto w-[min(92%,26rem,calc((100svh-20rem)*1.256))] sm:absolute sm:right-0 sm:top-0 sm:my-0 sm:w-[min(62vw,calc((100svh-12rem)*1.256))] lg:w-[min(54vw,calc((100svh-12rem)*1.256))]"
        >
          <div data-runner-in>
            <Image
              src="/img/hero/human.svg"
              alt=""
              width={701}
              height={558}
              priority
              className="h-auto w-full select-none"
            />
          </div>
        </div>

        <div className="relative mt-auto">
          <div data-fade-out>
            <p data-fade className="text-hero-foreground mb-3 text-xs italic sm:text-base">
              {aboutData.location}
            </p>
          </div>
          <h1 className="text-brand text-[clamp(3rem,min(15vw,21svh),12.5rem)] font-black uppercase leading-[0.86]">
            {[aboutData.titleTop, aboutData.titleBottom].map((line) => (
              <span key={line} data-line className="block origin-bottom-left">
                <SplitChars text={line.toUpperCase()} />
              </span>
            ))}
          </h1>
          <div data-fade-out>
            <p data-fade className="text-foreground mt-5 max-w-[30rem] text-base leading-[1.45] sm:text-lg">
              {aboutData.tagline}
            </p>
          </div>
        </div>
      </div>

      <span ref={portalRef} aria-hidden="true" className="bg-brand invisible absolute z-10 block" />
    </section>
  );
}
