import { INSTALL_EVENT_READY } from "@/config/pwa";

/**
 * Chrome announces that the app can be installed once, often before React has started.
 * This small script keeps the announcement until the install button needs it.
 */
const SCRIPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.meetlogInstallEvent=e;dispatchEvent(new Event("${INSTALL_EVENT_READY}"))})`;

export function InstallEventCapture() {
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
