"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

import type { Project } from "@/data/projects-data";
import { gsap, MOTION_OK } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface ProjectPreviewProps {
  projects: Project[];
  activeId: string | null;
}

/** Large image that chases the cursor over the list and tilts with its speed. */
export function ProjectPreview({ projects, activeId }: ProjectPreviewProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;

    if (!node) {
      return;
    }

    const media = gsap.matchMedia();

    media.add(`(hover: hover) and (pointer: fine) and ${MOTION_OK}`, () => {
      const moveX = gsap.quickTo(node, "x", { duration: 0.5, ease: "power3.out" });
      const moveY = gsap.quickTo(node, "y", { duration: 0.5, ease: "power3.out" });
      const tilt = gsap.quickTo(node, "rotation", { duration: 0.6, ease: "power3.out" });
      const settle = gsap.delayedCall(0.08, () => tilt(0)).pause();

      const onMove = (event: PointerEvent) => {
        moveX(event.clientX);
        moveY(event.clientY);
        tilt(gsap.utils.clamp(-16, 16, event.movementX * 0.9));
        settle.restart(true);
      };

      window.addEventListener("pointermove", onMove, { passive: true });

      return () => window.removeEventListener("pointermove", onMove);
    });

    return () => media.revert();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-30 hidden [@media(hover:hover)_and_(pointer:fine)_and_(min-width:1024px)_and_(prefers-reduced-motion:no-preference)]:block"
    >
      <div className="relative aspect-video w-[min(30vw,30rem)] -translate-x-1/2 -translate-y-1/2">
        {projects.map((project) =>
          project.image ? (
            <Image
              key={project.id}
              src={project.image.src}
              alt=""
              fill
              sizes="30vw"
              className={cn(
                "object-cover object-top transition-[clip-path,scale] duration-500 ease-out",
                activeId === project.id
                  ? "scale-100 [clip-path:inset(0)]"
                  : "scale-125 [clip-path:inset(50%)]",
              )}
            />
          ) : null,
        )}
      </div>
    </div>
  );
}
