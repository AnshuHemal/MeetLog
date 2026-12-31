import { NextResponse } from "next/server";
import { canPlayRecording } from "@/lib/recording-access";
import { getGoogleDriveAccessToken } from "@/lib/gdrive";

export const maxDuration = 300;

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const fileId = searchParams.get("fileId");

    if (!fileId) {
      return NextResponse.json({ error: "fileId parameter is required" }, { status: 400 });
    }

    if (!(await canPlayRecording(fileId, searchParams.get("shareToken")))) {
      return NextResponse.json({ error: "Recording not found." }, { status: 404 });
    }

    const accessToken = await getGoogleDriveAccessToken();
    if (!accessToken) {
      return NextResponse.json({ error: "Google Drive is not configured." }, { status: 500 });
    }

    const rangeHeader = req.headers.get("range");

    const driveHeaders: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      "Accept-Encoding": "identity", // Not packed, so that the length below is the real one
    };
    if (rangeHeader) {
      driveHeaders["Range"] = rangeHeader;
    }

    const gdriveResponse = await fetch(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      {
        headers: driveHeaders,
      }
    );

    if (!gdriveResponse.ok) {
      const errorText = await gdriveResponse.text().catch(() => "");
      console.error("[GDRIVE AUDIO STREAM ERROR]", gdriveResponse.status, errorText);
      return NextResponse.json(
        { error: `Google Drive returned status ${gdriveResponse.status}` },
        { status: gdriveResponse.status }
      );
    }

    const responseHeaders = new Headers();
    responseHeaders.set("Content-Type", gdriveResponse.headers.get("Content-Type") || "audio/mpeg");
    responseHeaders.set("Accept-Ranges", "bytes");
    responseHeaders.set("Cache-Control", "private, max-age=604800");

    const etag = gdriveResponse.headers.get("ETag");
    if (etag) {
      responseHeaders.set("ETag", etag);
    }

    const contentRange = gdriveResponse.headers.get("Content-Range");
    if (contentRange) {
      responseHeaders.set("Content-Range", contentRange);
    }

    // Without the length, Safari takes a recording for a live broadcast and cannot jump to a place in it.
    // Next.js 16.4.5 and later remove it: https://github.com/vercel/next.js/issues/101854
    const contentLength = gdriveResponse.headers.get("Content-Length");
    const isPacked = gdriveResponse.headers.has("Content-Encoding"); // Then fetch unpacks it, and the length is wrong
    if (contentLength && !isPacked) {
      responseHeaders.set("Content-Length", contentLength);
    }

    return new Response(gdriveResponse.body, {
      status: gdriveResponse.status,
      headers: responseHeaders,
    });
  } catch (error: any) {
    console.error("[GDRIVE AUDIO PROXY SYSTEM ERROR]", error);
    return NextResponse.json(
      { error: error?.message || "Failed to proxy stream from Google Drive." },
      { status: 500 }
    );
  }
}
