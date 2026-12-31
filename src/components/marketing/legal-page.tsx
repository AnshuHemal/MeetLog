import { ChevronDown, type LucideIcon } from "lucide-react";
import { FadeIn, StaggerChildren } from "@/components/motion/fade-in";
import { PageHero } from "@/components/marketing/page-hero";
import { SectionNav } from "@/components/marketing/section-nav";

export interface LegalSection {
  id: string;
  title: string;
  content: React.ReactNode;
}

interface LegalPageProps {
  icon: LucideIcon;
  title: string;
  intro: string;
  updatedOn: string;
  /** The most important points, in a few words. */
  highlights: { icon: LucideIcon; title: string; text: string }[];
  sections: LegalSection[];
}

/** Layout shared by the privacy policy and the terms. */
export function LegalPage({ icon, title, intro, updatedOn, highlights, sections }: LegalPageProps) {
  const contents = sections.map(({ id, title }) => ({ id, title }));

  return (
    <>
      <PageHero icon={icon} title={title} intro={intro}>
        <p className="text-sm text-muted-foreground">Last updated: {updatedOn}</p>
      </PageHero>

      <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <StaggerChildren className="grid gap-3 sm:grid-cols-2">
          {highlights.map(({ icon: Icon, title, text }) => (
            <FadeIn key={title} className="flex gap-3 rounded-2xl border border-border bg-card p-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="size-4.5" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-foreground">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            </FadeIn>
          ))}
        </StaggerChildren>

        <div className="mt-10 lg:mt-14 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
          <div className="hidden lg:block">
            <SectionNav sections={contents} />
          </div>

          <details className="group mb-8 rounded-2xl border border-border bg-card lg:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
              On this page
              <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
            </summary>
            <ul className="border-t border-border py-2">
              {contents.map(({ id, title }) => (
                <li key={id}>
                  <a href={`#${id}`} className="flex min-h-11 items-center px-4 text-sm text-muted-foreground active:bg-muted">
                    {title}
                  </a>
                </li>
              ))}
            </ul>
          </details>

          <div className="space-y-10">
            {sections.map(({ id, title, content }, index) => (
              <section key={id} id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
                <h2 id={`${id}-title`} className="flex items-baseline gap-3 text-xl font-bold tracking-tight text-foreground">
                  <span aria-hidden className="text-sm font-semibold tabular-nums text-primary">{index + 1}</span>
                  {title}
                </h2>
                <div className="mt-3 space-y-3 text-[15px] leading-7 text-muted-foreground [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
                  {content}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
