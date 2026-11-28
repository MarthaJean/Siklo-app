import { useAuthUserStore } from "@/stores/authUser";
import { supabase } from "@/lib/supabase";
import {
  getRoleIdFromUser,
  hasRoleAccess,
  ROLE_ADMIN,
  ROLE_SELLER,
  SELLER_ROLES,
} from "@/utils/auth";
import { getHomeRouteForRole } from "@/utils/navigation";
import type {
  RouteLocationNormalized,
  NavigationGuardNext,
  Router,
} from "vue-router";

const PUBLIC_PAGES = new Set(["/", "/auth"]);
const BASE_AUTHENTICATED_ROUTES = new Set([
  "/home",
  "/search",
  "/cart",
  "/orders",
  "/chat",
  "/account/settings",
]);
const BUYER_ONLY_ROUTES = new Set(["/home", "/search", "/cart", "/orders"]);

const isBuyerOnlyRoute = (path: string) =>
  BUYER_ONLY_ROUTES.has(path) || path.startsWith("/checkout");

const resolveRoleId = async (): Promise<number | null> => {
  const authStore = useAuthUserStore();
  let roleId = authStore.roleId;

  if (!roleId) {
    const currentUserResult = await authStore.getCurrentUser();
    roleId = getRoleIdFromUser(currentUserResult.user);
  }

  return roleId;
};

/**
 * Authentication and role-based access guard.
 * Authorization roles are read only from app_metadata, never user_metadata.
 */
export const authGuard = async (
  to: RouteLocationNormalized,
  from: RouteLocationNormalized,
  next: NavigationGuardNext,
) => {
  const isLoggedIn = localStorage.getItem("access_token") !== null;

  if (to.meta.requiresAuth && !isLoggedIn) {
    return next({
      path: "/auth",
      query: { redirect: to.fullPath },
    });
  }

  if (!isLoggedIn) {
    return next();
  }

  const roleId = await resolveRoleId();
  const hasValidSession = localStorage.getItem("access_token") !== null;

  if (!hasValidSession) {
    if (to.meta.requiresAuth) {
      return next({
        path: "/auth",
        query: { redirect: to.fullPath },
      });
    }
    return next();
  }

  if (PUBLIC_PAGES.has(to.path)) {
    return next(roleId ? getHomeRouteForRole(roleId) : "/auth/complete");
  }

  // Recovery links establish a short-lived Auth session before password setup.
  if (to.path === "/auth/recovery") {
    return next();
  }

  // OAuth callback must establish its session before marketplace role checks.
  if (to.path === "/auth/complete") {
    return next();
  }

  if (to.path === "/account/home") {
    return next(getHomeRouteForRole(roleId));
  }

  if (to.path === "/forbidden") {
    return next();
  }

  if (!roleId) {
    return next("/auth/complete");
  }

  if (roleId === ROLE_SELLER && isBuyerOnlyRoute(to.path)) {
    return next(getHomeRouteForRole(roleId));
  }

  if (roleId === ROLE_ADMIN && isBuyerOnlyRoute(to.path)) {
    return next(getHomeRouteForRole(roleId));
  }

  const requiredRoles = to.meta.requiredRoles as number[] | undefined;
  if (requiredRoles && !hasRoleAccess(roleId, requiredRoles)) {
    return next("/forbidden");
  }

  if (to.meta.requiresSeller && !hasRoleAccess(roleId, SELLER_ROLES)) {
    return next("/forbidden");
  }

  if (to.meta.requiresSeller) {
    return next();
  }

  if (to.meta.requiredRoles) {
    return next();
  }

  if (
    to.meta.authPublic ||
    BASE_AUTHENTICATED_ROUTES.has(to.path) ||
    to.path.startsWith("/account/")
  ) {
    return next();
  }

  try {
    const allowedPages = await fetchRolePagesForUser(roleId);

    if (allowedPages.includes(to.path)) {
      return next();
    }

    return next("/forbidden");
  } catch (error) {
    console.error("Error checking role-based page access:", error);
    return next("/forbidden");
  }
};

const fetchRolePagesForUser = async (roleId: number): Promise<string[]> => {
  const { data, error } = await supabase
    .from("role_pages")
    .select("pages")
    .eq("role_id", roleId);

  if (error) {
    throw error;
  }

  return (data ?? [])
    .map((rolePage) => rolePage.pages)
    .filter((page): page is string => typeof page === "string");
};

/**
 * Error handler for router errors, particularly dynamic import failures
 */
export const errorHandler = (err: any, to: RouteLocationNormalized) => {
  if (err?.message?.includes?.("Failed to fetch dynamically imported module")) {
    if (!localStorage.getItem("vuetify:dynamic-reload")) {
      console.log("Reloading page to fix dynamic import error");
      localStorage.setItem("vuetify:dynamic-reload", "true");
      location.assign(to.fullPath);
    } else {
      console.error("Dynamic import error, reloading page did not fix it", err);
    }
  } else {
    console.error(err);
  }
};

/**
 * Setup guards for the router instance
 */
export const setupGuards = (router: Router) => {
  // Setup navigation guard
  router.beforeEach(authGuard);

  // Setup error handler
  router.onError(errorHandler);

  // Setup ready handler to clean up dynamic reload flag
  router.isReady().then(() => {
    localStorage.removeItem("vuetify:dynamic-reload");
  });
};
