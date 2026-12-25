import { ArrowLink } from "@/components/arrow-link";
import type { WorkItem } from "@/data/works-data";

interface WorksIndicatorProps {
  items: WorkItem[];
  activeIndex: number;
  ctaLabel: string;
  ctaHref: string;
}

export function WorksIndicator({
  items,
  activeIndex,
  ctaLabel,
  ctaHref,
}: WorksIndicatorProps) {
  return (
    <div className="mt-10 flex flex-col gap-3">
      {items.map((item, index) => (
        <div
          key={item.id}
          className="flex items-center gap-3 transition-opacity duration-300"
          style={{ opacity: activeIndex === index ? 1 : 0.45 }}
        >
          <div
            className="aspect-video w-24 border border-white/10 bg-[#d9d9d9]"
            style={{
              backgroundImage: `linear-gradient(135deg, ${item.accent}55, rgba(255,255,255,0.08))`,
            }}
          />
          <div
            className="h-2 w-2 shrink-0"
            style={{
              backgroundColor: activeIndex === index ? "#d46a1f" : "#ffffff33",
            }}
          />
        </div>
      ))}

      <ArrowLink href={ctaHref} label={ctaLabel} className="mt-3" />
    </div>
  );
}
