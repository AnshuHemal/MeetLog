import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { ReceivedInvitations } from "@/components/team/received-invitations";
import { siteConfig } from "@/config/site";
import { loadReceivedInvitations } from "@/lib/team/invitations";
import { OnboardingWizard } from "./_components/onboarding-wizard";

export const metadata: Metadata = {
  title: "Welcome to MeetLog",
  description: `Set up your ${siteConfig.name} workspace to get started.`,
};

export default async function OnboardingPage() {
  const invitations = await loadReceivedInvitations(await requireUser());

  return (
    <div className="space-y-6">
      <ReceivedInvitations invitations={invitations} />
      {invitations.length > 0 && <p className="text-center text-sm text-muted-foreground">Or create a workspace of your own</p>}
      <OnboardingWizard />
    </div>
  );
}
