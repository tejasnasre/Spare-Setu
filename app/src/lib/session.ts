import { useSession } from "./auth-client";
import { useMyBusinesses } from "./queries";

/**
 * Who is using the app right now. Browsing works for everyone; `ready` (signed in
 * with a business) is needed to order, request or sell.
 */
export function useViewer() {
  const session = useSession();
  const signedIn = !!session.data;
  const businesses = useMyBusinesses(signedIn);
  const list = businesses.data ?? [];
  // Cached businesses outlive sign-out (the query just disables), so never
  // expose a business while signed out — role-based UI (tabs, headers) would
  // otherwise keep showing the previous account.
  const business = signedIn ? (list.find((b) => b.id === session.data?.session.activeOrganizationId) ?? list.find((b) => b.profileComplete) ?? null) : null;
  return {
    pending: session.isPending || (signedIn && businesses.isPending),
    signedIn,
    user: session.data?.user ?? null,
    business,
    ready: signedIn && !!business,
  };
}
