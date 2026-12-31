import { announcePageChange } from "@/lib/page-change";

/** Next.js calls this for links, for router.push() and for the back button. See NavigationProgress. */
export const onRouterTransitionStart = announcePageChange;
