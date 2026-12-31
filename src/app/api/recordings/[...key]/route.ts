import { NextRequest, NextResponse } from "next/server";
import { canPlayRecording } from "@/lib/recording-access";
import { getPlayLink } from "@/lib/recording-storage";
import { toRecordingAddress } from "@/lib/recording-url";

interface RouteParams {
  params: Promise<{ key: string[] }>;
}

/** Checks who is asking, then sends the player to the storage. */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const key = (await params).key.join("/");
  if (!(await canPlayRecording(toRecordingAddress(key), request.nextUrl.searchParams.get("shareToken")))) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  try {
    const response = NextResponse.redirect(await getPlayLink(key), 307);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    console.error("[STORAGE]", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "The recording cannot be played right now." }, { status: 503 });
  }
}
