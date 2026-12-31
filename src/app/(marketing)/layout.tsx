import Link from "next/link";
import { Header } from "@/components/shared/header";

const FOOTER_LINKS = [
  { label: "Privacy", href: "/privacy" },
  { label: "Terms", href: "/terms" },
  { label: "Help", href: "/help" },
] as const;

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex flex-1 flex-col">{children}</main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground bg-muted/5">
        <nav aria-label="Footer" className="mb-1 flex items-center justify-center gap-1 text-sm">
          {FOOTER_LINKS.map(({ label, href }) => (
            <Link key={href} href={href} className="flex min-h-11 items-center px-3 transition-colors hover:text-foreground sm:min-h-9">
              {label}
            </Link>
          ))}
        </nav>
        <p>© {new Date().getFullYear()} MeetLog. All rights reserved.</p>
      </footer>
    </div>
  );
}
