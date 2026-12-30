import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { getGoogleDriveAuthUrl, DRIVE_STATE_COOKIE } from "@/lib/gdrive";
import { isAppAdmin } from "@/lib/access";
import { getUser } from "@/lib/session";

/** Starts connecting the Google Drive account that stores every workspace's recordings. */
export async function GET() {
  if (!isAppAdmin(await getUser())) {
    return new Response("Only the MeetLog administrator can connect Google Drive.", { status: 403 });
  }

  try {
    // The callback only accepts this one-time value from the browser that started here, so
    // nobody can trick an administrator into connecting a different account.
    const state = randomBytes(24).toString("hex");
    const response = NextResponse.redirect(getGoogleDriveAuthUrl(undefined, state));
    response.cookies.set(DRIVE_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 10 * 60,
      path: "/api/auth/gdrive",
    });
    return response;
  } catch (error: any) {
    console.error("[GDRIVE AUTH INIT ERROR]", error);
    return NextResponse.json(
      { error: error?.message || "Failed to initialize Google Drive authorization." },
      { status: 500 }
    );
  }
}
