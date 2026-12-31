import { NextResponse } from "next/server";
import { getUser } from "@/lib/session";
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

    if (!session.isDriveConfigured) {
      console.error("[GDRIVE SESSION]", session.error); // What is missing only concerns whoever runs the app
      return NextResponse.json({ error: "Recordings cannot be saved right now. Please try again later." }, { status: 503 });
    }

    return NextResponse.json({ uploadUrl: session.uploadUrl });
  } catch (error: any) {
    console.error("[GDRIVE API SESSION ERROR]", error);
    return NextResponse.json(
      { error: error?.message || "Failed to initialize Google Drive upload session." },
      { status: 500 }
    );
  }
}
