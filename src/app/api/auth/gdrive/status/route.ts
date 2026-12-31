import { NextResponse } from "next/server";
import { getGoogleDriveAccessTokenDetails } from "@/lib/gdrive";
import { isAppAdmin } from "@/lib/access";
import { getUser } from "@/lib/session";
import axios from "axios";

export async function GET() {
  const user = await getUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  }
  const canConnect = isAppAdmin(user);

  try {
    const tokenResult = await getGoogleDriveAccessTokenDetails();

    // Which account is connected, and why it fails, only concerns the administrator.
    if (!canConnect) {
      return NextResponse.json({ isAuthorized: Boolean(tokenResult.accessToken), canConnect });
    }

    if (!tokenResult.accessToken) {
      return NextResponse.json({
        isAuthorized: false,
        canConnect,
        requiresAuth: true,
        authUrl: tokenResult.authUrl || "/api/auth/gdrive/auth",
        error: tokenResult.error || "Google Drive is not authorized.",
      });
    }

    let userEmail: string | null = null;
    try {
      const driveTest = await axios.get("https://www.googleapis.com/drive/v3/about?fields=user", {
        headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
        timeout: 5000,
      });
      userEmail = driveTest.data.user?.emailAddress || userEmail;
    } catch {}

    return NextResponse.json({
      isAuthorized: true,
      canConnect,
      email: userEmail,
      folderId: process.env.GOOGLE_DRIVE_FOLDER_ID || null,
    });
  } catch (error: any) {
    return NextResponse.json({
      isAuthorized: false,
      canConnect,
      requiresAuth: true,
      authUrl: "/api/auth/gdrive/auth",
      error: error.message,
    });
  }
}
