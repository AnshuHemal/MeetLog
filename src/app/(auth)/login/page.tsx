import type { Metadata } from "next";
import Link from "next/link";
import { Separator } from "@/components/ui/separator";
import { siteConfig } from "@/config/site";
import { LoginForm } from "./_components/login-form";
import { InvitationNotice } from "../_components/invitation-notice";
import { OAuthButtons } from "../_components/oauth-buttons";
import { FadeIn } from "@/components/motion/fade-in";
import { readNextPath, withNextPath } from "@/lib/next-path";
import { findInvitationAt } from "@/lib/team/invitations";

export const metadata: Metadata = {
  title: "Log in",
  description: `Log in to your ${siteConfig.name} account and open your meetings, transcripts and summaries.`,
  robots: { index: false, follow: false },
  openGraph: {
    title: `Log in`,
    description: `Log in to your ${siteConfig.name} account.`,
    url: `${siteConfig.url}/login`,
    images: [siteConfig.ogImage],
  },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const next = readNextPath((await searchParams).next);
  const invitation = await findInvitationAt(next);

  return (
    <FadeIn className="flex flex-col gap-6">

      <div className="rounded-2xl border border-border bg-card px-8 py-10 shadow-md">

        <FadeIn direction="down" delay={0.05} className="mb-8 flex flex-col gap-1.5 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Welcome back
          </h1>
          <p className="text-sm text-muted-foreground">
            Log in to your {siteConfig.name} account
          </p>
        </FadeIn>

        {invitation && <InvitationNotice invitation={invitation} />}

        <FadeIn delay={0.1}>
          <OAuthButtons next={next} />
        </FadeIn>

        <FadeIn direction="none" delay={0.15} className="my-6 flex items-center gap-3">
          <Separator className="flex-1" />
          <span className="text-sm text-muted-foreground">or</span>
          <Separator className="flex-1" />
        </FadeIn>

        <FadeIn delay={0.2}>
          <LoginForm next={next} email={invitation?.email} />
        </FadeIn>

      </div>

      <FadeIn direction="none" delay={0.25}>
        <p className="text-center text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link href={withNextPath("/signup", next)} className="font-medium text-foreground underline-offset-4 hover:underline">
            Sign up free
          </Link>
        </p>
      </FadeIn>

    </FadeIn>
  );
}
