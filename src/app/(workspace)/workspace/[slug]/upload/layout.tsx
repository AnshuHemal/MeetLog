import { redirect } from "next/navigation";
import { authorizeWorkspace } from "@/lib/access";

/** Transcribing starts right after an upload and goes on after the response, see lib/transcription-runner.ts. */
export const maxDuration = 300;

interface UploadLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

/** Viewers can still get here from an old link, or from the installed app. */
export default async function UploadLayout({ children, params }: UploadLayoutProps) {
  const { slug } = await params;
  const access = await authorizeWorkspace(slug, "MEMBER");
  if (!access.success) redirect(`/workspace/${slug}`);
  return children;
}
