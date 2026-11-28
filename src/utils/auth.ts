export const ROLE_ADMIN = 1;
export const ROLE_SELLER = 2;
export const ROLE_BUYER = 3;

export const MARKETPLACE_ROLES = [
  ROLE_ADMIN,
  ROLE_SELLER,
  ROLE_BUYER,
] as const;

export const SELLER_ROLES = [ROLE_SELLER] as const;

type RoleCarrier = {
  app_metadata?: Record<string, unknown> | null;
};

export function parseRoleId(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : null;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) ? parsed : null;
  }

  return null;
}

export function getRoleIdFromUser(user?: RoleCarrier | null): number | null {
  if (!user) {
    return null;
  }

  return parseRoleId(user.app_metadata?.role);
}

export function isAdminRole(roleId?: number | null): boolean {
  return roleId === ROLE_ADMIN;
}

export function isSellerRole(roleId?: number | null): boolean {
  return roleId === ROLE_SELLER;
}

export function isBuyerRole(roleId?: number | null): boolean {
  return roleId === ROLE_BUYER;
}

export function hasRoleAccess(
  roleId: number | null | undefined,
  allowedRoles?: readonly number[],
): boolean {
  if (!roleId) {
    return false;
  }

  return allowedRoles ? allowedRoles.includes(roleId) : true;
}
