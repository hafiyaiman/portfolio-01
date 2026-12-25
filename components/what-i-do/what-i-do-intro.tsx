import { ArrowLink } from "@/components/arrow-link";

interface WhatIDoIntroProps {
  eyebrow: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
}

export function WhatIDoIntro({
  eyebrow,
  description,
  ctaLabel,
  ctaHref,
}: WhatIDoIntroProps) {
  return (
    <div className="flex max-w-sm flex-col gap-5 lg:max-w-xs lg:gap-8">
      <div className="space-y-4">
        <p className="text-muted-ink text-sm font-medium uppercase tracking-[0.24em]">
          {eyebrow}
        </p>
        <p className="text-foreground max-w-[20rem] text-base leading-[1.35] sm:max-w-[18rem] sm:text-lg">
          {description}
        </p>
      </div>

      <ArrowLink href={ctaHref} label={ctaLabel} />
    </div>
  );
}
