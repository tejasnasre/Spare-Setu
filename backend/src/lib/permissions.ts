/**
 * Role-based access control.
 *
 * Two layers:
 *  1. Business (organization) roles — what a member can do *inside* their company
 *     (a factory, dealer or repair shop). Enforced via Better Auth organization plugin.
 *  2. Platform roles — Spare Setu staff (admin, verifier). Enforced via admin plugin.
 *
 * Roles mirror how a real Indian SME is staffed: the owner, a plant/maintenance
 * engineer who raises breakdown requests, a store keeper who owns stock, a
 * purchase officer who approves spend, and a sales person at a dealer.
 */
import { createAccessControl } from "better-auth/plugins/access";
import {
  defaultStatements as orgDefaults,
  ownerAc,
  adminAc as orgAdminAc,
  memberAc,
} from "better-auth/plugins/organization/access";
import { defaultStatements as platformDefaults, adminAc as platformAdminAc } from "better-auth/plugins/admin/access";

export const businessStatements = {
  ...orgDefaults,
  business: ["update", "submit_verification"],
  inventory: ["read", "create", "update", "delete", "import"],
  request: ["read", "create", "update", "cancel"],
  /** Supplier side: respond to a buyer's request. */
  quote: ["read", "create", "withdraw"],
  /** Buyer side: accept/reject a supplier's quote (commits money), pay online, approve substitute parts. */
  purchase: ["accept_quote", "reject_quote", "place_order", "pay_order", "approve_substitute"],
  /** Order lifecycle on both sides. */
  order: ["read", "fulfil", "receive", "cancel", "dispute"],
  review: ["create"],
  message: ["read", "send"],
} as const;

export const businessAc = createAccessControl(businessStatements);

const all = {
  business: ["update", "submit_verification"],
  inventory: ["read", "create", "update", "delete", "import"],
  request: ["read", "create", "update", "cancel"],
  quote: ["read", "create", "withdraw"],
  purchase: ["accept_quote", "reject_quote", "place_order", "pay_order", "approve_substitute"],
  order: ["read", "fulfil", "receive", "cancel", "dispute"],
  review: ["create"],
  message: ["read", "send"],
} as const;

export const businessRoles = {
  owner: businessAc.newRole({ ...ownerAc.statements, ...all }),
  admin: businessAc.newRole({ ...orgAdminAc.statements, ...all }),
  /** Purchase / procurement officer: can commit spend. */
  procurement: businessAc.newRole({
    ...memberAc.statements,
    inventory: ["read"],
    request: ["read", "create", "update", "cancel"],
    quote: ["read"],
    purchase: ["accept_quote", "reject_quote", "place_order", "pay_order"],
    order: ["read", "receive", "cancel", "dispute"],
    review: ["create"],
    message: ["read", "send"],
  }),
  /** Maintenance engineer on the shop floor: raises breakdown requests, approves substitute parts, cannot spend. */
  maintenance: businessAc.newRole({
    ...memberAc.statements,
    inventory: ["read"],
    request: ["read", "create", "update"],
    quote: ["read"],
    purchase: ["approve_substitute"],
    order: ["read", "receive"],
    message: ["read", "send"],
  }),
  /** Store keeper: owns the stock list. */
  store_keeper: businessAc.newRole({
    ...memberAc.statements,
    inventory: ["read", "create", "update", "delete", "import"],
    request: ["read"],
    quote: ["read"],
    order: ["read", "fulfil", "receive"],
    message: ["read"],
  }),
  /** Sales person at a dealer / repair shop: quotes and fulfils. */
  sales: businessAc.newRole({
    ...memberAc.statements,
    inventory: ["read", "create", "update"],
    request: ["read"],
    quote: ["read", "create", "withdraw"],
    order: ["read", "fulfil", "cancel"],
    message: ["read", "send"],
  }),
  viewer: businessAc.newRole({
    ...memberAc.statements,
    inventory: ["read"],
    request: ["read"],
    quote: ["read"],
    order: ["read"],
    message: ["read"],
  }),
};

export type BusinessRole = keyof typeof businessRoles;
export const BUSINESS_ROLES = Object.keys(businessRoles) as BusinessRole[];
export type BusinessStatements = typeof businessStatements;
export type PermissionCheck = { [K in keyof BusinessStatements]?: BusinessStatements[K][number][] };

// ---------------- Platform (Spare Setu staff) ----------------
export const platformStatements = {
  ...platformDefaults,
  verification: ["read", "review"],
  catalog: ["manage"],
  moderation: ["read", "act"],
  audit: ["read"],
} as const;

export const platformAc = createAccessControl(platformStatements);

export const platformRoles = {
  user: platformAc.newRole({}),
  /** Reviews KYB documents and approves businesses. */
  verifier: platformAc.newRole({
    verification: ["read", "review"],
    catalog: ["manage"],
    moderation: ["read"],
    user: ["list", "get"],
  }),
  admin: platformAc.newRole({
    ...platformAdminAc.statements,
    verification: ["read", "review"],
    catalog: ["manage"],
    moderation: ["read", "act"],
    audit: ["read"],
  }),
};
export type PlatformRole = keyof typeof platformRoles;
export type PlatformPermissionCheck = {
  [K in keyof typeof platformStatements]?: (typeof platformStatements)[K][number][];
};

/** Local check (no DB round-trip) for a member's role string, which may be comma-separated. */
export function roleAllows(roleField: string, permissions: PermissionCheck): boolean {
  return roleField
    .split(",")
    .map((r) => r.trim())
    .some((r) => {
      const role = businessRoles[r as BusinessRole];
      return role ? role.authorize(permissions as never).success : false;
    });
}

export function platformRoleAllows(roleField: string | null | undefined, permissions: PlatformPermissionCheck): boolean {
  return (roleField ?? "user")
    .split(",")
    .map((r) => r.trim())
    .some((r) => {
      const role = platformRoles[r as PlatformRole];
      return role ? role.authorize(permissions as never).success : false;
    });
}
