import { NextResponse, type NextRequest } from "next/server";
import { launchUrl } from "@/lib/pwa/launch-targets";

/**
 * The service worker normally answers this address and keeps the shared recording on the phone.
 * A request only arrives here when it is not running yet, so ask for the file again.
 */
export function POST(request: NextRequest) {
  // 303 turns the POST into a normal page visit; the default redirect would repeat the POST.
  return NextResponse.redirect(new URL(`${launchUrl("import")}&problem=share`, request.url), 303);
}

export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL(launchUrl("upload"), request.url));
}
