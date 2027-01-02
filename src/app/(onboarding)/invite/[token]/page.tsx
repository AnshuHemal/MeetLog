import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MailX } from "lucide-react";
import { FadeIn } from "@/components/motion/fade-in";
import { InvitationAnswer } from "@/components/team/invitation-answer";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { withNextPath } from "@/lib/next-path";
import { getUser } from "@/lib/session";
import { findInvitation, findJoinedWorkspace, getInvitationPath, isInvited } from "@/lib/team/invitations";
import { getRole } from "@/lib/team/roles";
import type { ReceivedInvitation } from "@/lib/team/types";
import { getInitials } from "@/lib/utils";
import { SwitchAccount } from "./_components/switch-account";

export const metadata: Metadata = {
  title: "Invitation",
  description: `Join a workspace on ${siteConfig.name}.`,
  robots: { index: false, follow: false },
  referrer: "no-referrer", // The address of this page is the invitation
};

interface InvitePageProps {
  params: Promise<{ token: string }>;
}

/** Where the link in the invitation email goes. Joining takes a click, because mail programs open links to check them. */
export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;
  const [user, invitation] = await Promise.all([getUser(), findInvitation(token)]);

  if (user) {
    const slug = await findJoinedWorkspace(token, user.id);
    if (slug) redirect(`/workspace/${slug}`);
  }
  if (!invitation) return <NotValid isSignedIn={user !== null} />;

  const { workspaceName, inviterName, role, email } = invitation;
  return (
    <Card>
      <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-lg font-bold text-primary ring-1 ring-primary/20">{getInitials(workspaceName)}</span>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground text-balance wrap-anywhere">Join {workspaceName}</h1>
        <p className="text-sm leading-6 text-muted-foreground wrap-anywhere">
          <strong className="font-semibold text-foreground">{inviterName}</strong> invited you to work on meetings together: recordings, transcripts, minutes and tasks.
        </p>
      </div>

      <dl className="w-full divide-y divide-border rounded-xl border border-border bg-muted/30 text-left text-sm">
        <Fact name="Invited">{email}</Fact>
        <Fact name="Your role">
          {getRole(role).label}
          <span className="block text-muted-foreground">{getRole(role).about}</span>
        </Fact>
      </dl>

      <Answer invitation={invitation} user={user} />
    </Card>
  );
}

function Answer({ invitation, user }: { invitation: ReceivedInvitation; user: Awaited<ReturnType<typeof getUser>> }) {
  const path = getInvitationPath(invitation.token);

  if (!user) {
    return (
      <div className="flex w-full flex-col gap-2">
        <Button asChild className="h-11 w-full md:h-10"><Link href={withNextPath("/signup", path)}>Create an account</Link></Button>
        <Button asChild variant="outline" className="h-11 w-full md:h-10"><Link href={withNextPath("/login", path)}>I already have an account</Link></Button>
      </div>
    );
  }
  if (!isInvited(user, invitation)) return <SwitchAccount user={{ name: user.name, email: user.email, image: user.image }} path={path} />;
  return <InvitationAnswer token={invitation.token} workspaceName={invitation.workspaceName} declinedPath="/dashboard" className="w-full" />;
}

function NotValid({ isSignedIn }: { isSignedIn: boolean }) {
  return (
    <Card>
      <span className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><MailX className="size-7" /></span>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight text-foreground text-balance">This invitation does not work anymore</h1>
        <p className="text-sm leading-6 text-muted-foreground">It is too old, was cancelled or has been used. Please ask the person who invited you for a new one.</p>
      </div>
      <Button asChild className="h-11 w-full md:h-10"><Link href={isSignedIn ? "/dashboard" : "/"}>{isSignedIn ? "Go to my workspaces" : `Go to ${siteConfig.name}`}</Link></Button>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <FadeIn className="mx-auto flex w-full max-w-md flex-col items-center gap-6 rounded-2xl border border-border bg-card p-6 text-center shadow-md sm:p-10">{children}</FadeIn>;
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4 px-4 py-3 leading-6">
      <dt className="w-20 shrink-0 text-muted-foreground">{name}</dt>
      <dd className="min-w-0 flex-1 font-medium text-foreground wrap-anywhere [&>span]:font-normal">{children}</dd>
    </div>
  );
}
