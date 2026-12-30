import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { LAST_WORKSPACE_COOKIE } from "@/config/pwa";
import { resolveLaunchTarget } from "@/lib/pwa/launch-targets";
import { prisma } from "@/lib/prisma";
import { getUser } from "@/lib/session";

/**
 * Where the installed app starts. Opens the workspace used last, or the chosen screen inside it.
 * The manifest is the same for everyone, so it cannot name a workspace itself.
 */
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) redirect("/login");

  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: user.id },
    select: { workspace: { select: { slug: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (memberships.length === 0) redirect("/onboarding");

  const slugs = memberships.map((membership) => membership.workspace.slug);
  const lastSlug = (await cookies()).get(LAST_WORKSPACE_COOKIE)?.value;
  const knownSlug = slugs.find((slug) => slug === lastSlug) ?? (slugs.length === 1 ? slugs[0] : null);

  const screen = resolveLaunchTarget(request.nextUrl.searchParams.get("to"));
  if (!screen) redirect(knownSlug ? `/workspace/${knownSlug}` : "/dashboard");

  const problem = request.nextUrl.searchParams.get("problem") === "share" ? "&problem=share" : "";
  redirect(`/workspace/${knownSlug ?? slugs[0]}${screen}${problem}`);
}
