import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
import { isAppAdmin } from "@/lib/access";
import { createDriveResumableSession } from "@/lib/gdrive";

export async function POST(req: Request) {
  try {
    const user = await getUser();
    if (!user) {
      return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
    }

    const body = await req.json();
    const { fileName, fileSize, mimeType } = body;

    if (!fileName || !fileSize) {
      return NextResponse.json(
        { error: "fileName and fileSize are required." },
        { status: 400 }
      );
    }

    const session = await createDriveResumableSession({
      fileName: fileName || `MeetLog-Recording-${Date.now()}.mp3`,
      fileSize: Number(fileSize),
      mimeType: mimeType || "audio/mpeg",
    });

    if (!session.isDriveConfigured && !isAppAdmin(user)) {
      console.error("[GDRIVE SESSION]", session.error);
      return NextResponse.json({
        isDriveConfigured: false,
        requiresAuth: false,
        error: "File storage is not connected right now. Please contact the MeetLog administrator.",
      });
    }

    if (!session.isDriveConfigured) {
      return NextResponse.json({
        isDriveConfigured: false,
        requiresAuth: session.requiresAuth ?? true,
        authUrl: session.authUrl || "/api/auth/gdrive/auth",
        error: session.error || "Google Drive OAuth is not authenticated.",
        message: session.error || "Google Drive authorization is required.",
      });
    }

    return NextResponse.json({
      isDriveConfigured: true,
      uploadUrl: session.uploadUrl,
    });
  } catch (error: any) {
    console.error("[GDRIVE API SESSION ERROR]", error);
    return NextResponse.json(
      { error: error?.message || "Failed to initialize Google Drive upload session." },
      { status: 500 }
    );
  }
}
