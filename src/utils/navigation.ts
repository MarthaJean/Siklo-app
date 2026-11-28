import {
  MARKETPLACE_ROLES,
  ROLE_ADMIN,
  ROLE_BUYER,
  ROLE_SELLER,
  SELLER_ROLES,
} from "@/utils/auth";

export interface NavigationItem {
  title: string;
  icon: string;
  route: string;
  selected?: boolean;
  authPublic?: boolean;
  roles?: readonly number[];
  permission?: string;
}

export interface NavigationGroup {
  title: string;
  icon: string;
  collapsible?: boolean;
  roles?: readonly number[];
  permission?: string;
  children: NavigationItem[];
}

export const getHomeRouteForRole = (roleId?: number | null): string => {
  if (roleId === ROLE_ADMIN) {
    return "/admin";
  }
  if (roleId === ROLE_SELLER) {
    return "/mylistings";
  }

  return "/home";
};

export const publicRoutes = [
  "/",
  "/auth",
  "/home",
  "/search",
  "/cart",
  "/orders",
  "/chat",
  "/forbidden",
];

export const authPublicRoutes = [
  "/home",
  "/search",
  "/cart",
  "/orders",
  "/chat",
  "/account/settings",
];

export const navigationConfig: NavigationGroup[] = [
  {
    title: "Marketplace",
    icon: "mdi-compass-outline",
    roles: [ROLE_ADMIN, ROLE_BUYER],
    children: [
      {
        title: "Home",
        icon: "mdi-home-outline",
        route: "/home",
        authPublic: true,
        roles: [ROLE_ADMIN, ROLE_BUYER],
      },
      {
        title: "List of Goods",
        icon: "mdi-storefront-outline",
        route: "/search",
        authPublic: true,
        roles: [ROLE_ADMIN, ROLE_BUYER],
      },
      {
        title: "My Orders",
        icon: "mdi-receipt-text-outline",
        route: "/orders",
        authPublic: true,
        roles: [ROLE_ADMIN, ROLE_BUYER],
      },
      {
        title: "Messages",
        icon: "mdi-message-outline",
        route: "/chat",
        authPublic: true,
        roles: [ROLE_BUYER],
      },
    ],
  },
  {
    title: "Selling",
    icon: "mdi-storefront",
    roles: SELLER_ROLES,
    children: [
      {
        title: "My Listings",
        icon: "mdi-format-list-bulleted",
        route: "/mylistings",
        roles: SELLER_ROLES,
      },
      {
        title: "Add Listings",
        icon: "mdi-plus-box-outline",
        route: "/add-listings",
        roles: SELLER_ROLES,
      },
    ],
  },
  {
    title: "My Account",
    icon: "mdi-account",
    roles: MARKETPLACE_ROLES,
    children: [
      {
        title: "Settings",
        icon: "mdi-cog-outline",
        route: "/account/settings",
        authPublic: true,
        roles: MARKETPLACE_ROLES,
      },
    ],
  },
  {
    title: "Admin Controls",
    icon: "mdi-cog",
    collapsible: true,
    roles: [ROLE_ADMIN],
    permission: "admin.access",
    children: [
      {
        title: "User Management",
        icon: "mdi-account-multiple",
        route: "/admin/user-management",
        roles: [ROLE_ADMIN],
        permission: "admin.users.manage",
      },
      {
        title: "User Roles",
        icon: "mdi-account-key",
        route: "/admin/user-roles",
        roles: [ROLE_ADMIN],
        permission: "admin.roles.manage",
      },
      {
        title: "Announcements",
        icon: "mdi-bullhorn",
        route: "/admin/announcements",
        roles: [ROLE_ADMIN],
        permission: "admin.announcements.manage",
      },
    ],
  },
];

// Helper function to get all permissions from navigation config
export const getAllPermissions = (): string[] => {
  const permissions: string[] = [];

  navigationConfig.forEach((group) => {
    if (group.permission) {
      permissions.push(group.permission);
    }

    group.children.forEach((item) => {
      if (item.permission) {
        permissions.push(item.permission);
      }
    });
  });

  return [...new Set(permissions)];
};

// Helper function to get navigation items with selected state
export const getNavigationWithSelection = (
  selectedPermissions: string[] = [],
): NavigationGroup[] => {
  return navigationConfig.map((group) => ({
    ...group,
    children: group.children.map((item) => ({
      ...item,
      selected: selectedPermissions.includes(item.permission || item.route),
    })),
  }));
};
