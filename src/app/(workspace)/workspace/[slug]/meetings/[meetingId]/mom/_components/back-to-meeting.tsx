import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Phones have a back button at the top instead. */
export function BackToMeeting({ href }: { href: string }) {
  return (
    <Link href={href} className="hidden items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground lg:inline-flex">
      <ArrowLeft className="size-4" /> Back to the meeting
    </Link>
  );
}
