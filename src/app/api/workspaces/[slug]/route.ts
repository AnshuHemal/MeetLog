import { NextResponse, type NextRequest } from "next/server";
import { authorizeWorkspace } from "@/lib/access";
import { deleteWorkspace, RECORDINGS_LEFT_ERROR } from "@/lib/deletion/workspace";
import { prisma } from "@/lib/prisma";

export const maxDuration = 300;

/** Deletes a workspace with everything in it. The body repeats its `name`, so it cannot happen by mistake. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await authorizeWorkspace(slug, "OWNER");
  if (!access.success) return NextResponse.json({ error: access.error }, { status: 403 });

  const body = await request.json().catch(() => null);
  const workspace = await prisma.workspace.findUnique({ where: { id: access.workspaceId }, select: { name: true } });
  if (!workspace || body?.name !== workspace.name) {
    return NextResponse.json({ error: "This is not the name of the workspace." }, { status: 400 });
  }

  if (!(await deleteWorkspace(access.workspaceId))) return NextResponse.json({ error: RECORDINGS_LEFT_ERROR }, { status: 502 });
  return NextResponse.json({ success: true });
}
