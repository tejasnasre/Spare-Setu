/**
 * App-side mirror of the backend business roles (backend/src/lib/permissions.ts).
 *
 * The API is the source of truth and re-checks every request; this only hides
 * actions a member can't perform, so a viewer or store keeper doesn't tap a
 * button that ends in a 403. Keep in sync when the backend roles change.
 */
export type RoleCheck =
  | { quote: ["create"] }
  | { purchase: ["accept_quote" | "reject_quote" | "approve_substitute" | "pay_order"] }
  | { order: ["fulfil" | "receive" | "cancel" | "dispute"] }
  | { inventory: ["create" | "update" | "delete" | "import"] }
  | { request: ["create" | "update" | "cancel"] }
  | { business: ["update" | "submit_verification"] }
  | { review: ["create"] };

const ROLE_PERMISSIONS: Record<string, Record<string, string[]>> = {
  owner: { quote: ["create"], purchase: ["accept_quote", "reject_quote", "approve_substitute", "pay_order"], order: ["fulfil", "receive", "cancel", "dispute"], inventory: ["create", "update", "delete", "import"], request: ["create", "update", "cancel"], business: ["update", "submit_verification"], review: ["create"] },
  admin: { quote: ["create"], purchase: ["accept_quote", "reject_quote", "approve_substitute", "pay_order"], order: ["fulfil", "receive", "cancel", "dispute"], inventory: ["create", "update", "delete", "import"], request: ["create", "update", "cancel"], business: ["update", "submit_verification"], review: ["create"] },
  procurement: { purchase: ["accept_quote", "reject_quote", "pay_order"], order: ["receive", "cancel", "dispute"], request: ["create", "update", "cancel"], review: ["create"] },
  maintenance: { purchase: ["approve_substitute"], order: ["receive"], request: ["create", "update"] },
  store_keeper: { inventory: ["create", "update", "delete", "import"], order: ["fulfil", "receive"] },
  sales: { quote: ["create"], order: ["fulfil", "cancel"], inventory: ["create", "update"] },
  viewer: {},
};

/** True when any of the member's roles (comma-separated, as the API returns it) grants the check. */
export function roleCan(roleField: string | null | undefined, check: RoleCheck): boolean {
  const [resource, actions] = Object.entries(check)[0] as [string, string[]];
  return (roleField ?? "viewer")
    .split(",")
    .map((r) => r.trim())
    .some((r) => actions.every((a) => ROLE_PERMISSIONS[r]?.[resource]?.includes(a)));
}
