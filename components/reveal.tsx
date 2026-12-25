"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { gsap, MOTION_OK } from "@/lib/motion";

interface RevealProps {
  children: ReactNode;
  className?: string;
}

/** Fades content up once on scroll. Without JS or with reduced motion it is simply visible. */
export function Reveal({ children, className }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = ref.current;

    if (!node) {
      return;
    }

    const media = gsap.matchMedia();

    media.add(MOTION_OK, () => {
      gsap.from(node, {
        y: 32,
        opacity: 0,
        duration: 0.5,
        ease: "power3.out",
        clearProps: "all",
        scrollTrigger: { trigger: node, start: "top 88%", once: true },
      });
    });

    return () => media.revert();
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
