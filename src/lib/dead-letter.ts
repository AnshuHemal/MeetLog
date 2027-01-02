import { prisma } from "@/lib/prisma";
import { sendFailureEmail } from "@/lib/email";
import { siteConfig } from "@/config/site";

export async function notifyMeetingFailed(
  meetingId: string,
  errorMessage: string,
) {
  const meeting = await prisma.meeting.findUnique({
    where: { id: meetingId },
    include: {
      workspace: {
        include: {
          members: {
            where: { role: "OWNER" },
            include: { user: true },
          },
        },
      },
    },
  });

  if (!meeting) {
    console.error(`[DEAD LETTER] Meeting ${meetingId} not found. Cannot send notification.`);
    return;
  }

  const owner = meeting.workspace.members[0]?.user;
  if (!owner?.email) {
    console.error(`[DEAD LETTER] No owner email found for meeting ${meetingId}.`);
    return;
  }

  await sendFailureEmail({
    to: owner.email,
    meetingTitle: meeting.title,
    workspaceName: meeting.workspace.name,
    reason: errorMessage.length > 200 ? `${errorMessage.slice(0, 200)}...` : errorMessage,
    meetingUrl: `${siteConfig.url}/workspace/${meeting.workspace.slug}/meetings/${meeting.id}`,
  });
}
