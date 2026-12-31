import { cookies, headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { LAST_WORKSPACE_COOKIE } from "@/config/pwa";
import { auth } from "@/lib/auth";
import { deleteAccount } from "@/lib/deletion/account";
import { findDeletionCodeProblem } from "@/lib/deletion/code";
import { RECORDINGS_LEFT_ERROR } from "@/lib/deletion/workspace";
import { getUser } from "@/lib/session";

export const maxDuration = 300;

/** Deletes the signed-in person's account. The body has the emailed `code`. */
export async function DELETE(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const problem = await findDeletionCodeProblem(user.id, body?.code);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  if (!(await deleteAccount(user))) return NextResponse.json({ error: RECORDINGS_LEFT_ERROR }, { status: 502 });

  await auth.api.signOut({ headers: await headers() }).catch(() => {}); // Clears the cookies
  (await cookies()).delete(LAST_WORKSPACE_COOKIE);
  return NextResponse.json({ success: true });
}
