import type { LucideIcon } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";

interface PageHeroProps {
  icon: LucideIcon;
  title: string;
  intro: string;
  /** Shown below the intro, such as a date or a search box. */
  children?: React.ReactNode;
}

/** The top of the public text pages. */
export function PageHero({ icon: Icon, title, intro, children }: PageHeroProps) {
  return (
    <section className="relative isolate overflow-hidden border-b border-border px-4 py-12 sm:px-6 sm:py-16">
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-size-[4rem_4rem] opacity-30 [mask-image:radial-gradient(ellipse_70%_80%_at_50%_0%,#000_40%,transparent_100%)]"
      />
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
        <FadeIn direction="down" className="mb-5 flex size-12 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
          <Icon className="size-6" />
        </FadeIn>
        <FadeIn delay={0.05}>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground text-balance sm:text-4xl">{title}</h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground text-pretty">{intro}</p>
        </FadeIn>
        {children && (
          <FadeIn delay={0.12} className="mt-6 w-full">
            {children}
          </FadeIn>
        )}
      </div>
    </section>
  );
}
