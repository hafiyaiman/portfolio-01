import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

interface ArrowLinkProps {
  href: string;
  label: string;
  className?: string;
}

export function ArrowLink({ href, label, className }: ArrowLinkProps) {
  return (
    <Link
      href={href}
      className={cn(
        "bg-brand-accent-strong text-brand-foreground inline-flex w-fit items-center gap-2 px-4 py-3 text-sm font-semibold transition-colors duration-200 hover:bg-[color-mix(in_oklab,var(--brand-accent-strong)_86%,black)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-accent active:translate-y-px",
        className,
      )}
    >
      <span>{label}</span>
      <span className="grid size-5 place-items-center border border-brand-foreground/30">
        <ArrowUpRight aria-hidden="true" className="size-3.5" strokeWidth={2.4} />
      </span>
    </Link>
  );
}
