import { BackToMeeting } from "./back-to-meeting";

interface MinutesHeaderProps {
  title: string;
  meetingHref: string;
  /** Whether it is a draft or final, and since when. */
  children: React.ReactNode;
  actions?: React.ReactNode;
}

export function MinutesHeader({ title, meetingHref, children, actions }: MinutesHeaderProps) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-72">
        <BackToMeeting href={meetingHref} />
        <h1 className="mt-2 text-xl font-semibold tracking-tight text-foreground wrap-anywhere sm:text-2xl">{title}</h1>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
