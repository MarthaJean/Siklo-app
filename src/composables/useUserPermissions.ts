import { ref, computed, watch } from "vue";
import { useAuthUserStore } from "@/stores/authUser";
import { useUserPagesStore } from "@/stores/pages";
import {
  hasRoleAccess,
  isAdminRole,
  isSellerRole,
} from "@/utils/auth";
import {
  navigationConfig,
  type NavigationGroup,
  type NavigationItem,
} from "@/utils/navigation";

const BASE_AUTHENTICATED_ROUTES = new Set([
  "/home",
  "/search",
  "/cart",
  "/orders",
  "/chat",
  "/account/settings",
]);

const SELLER_ONLY_ROUTES = new Set(["/mylistings", "/add-listings"]);

export const useUserPermissions = () => {
  const authStore = useAuthUserStore();
  const pagesStore = useUserPagesStore();

  const userAccessiblePages = ref<string[]>([]);
  const isLoading = ref(false);
  const error = ref<string | null>(null);

  const userRoleId = computed(() => authStore.roleId);
  const isAdmin = computed(() => isAdminRole(userRoleId.value));
  const isSeller = computed(() => isSellerRole(userRoleId.value));

  const fetchUserAccessiblePages = async () => {
    if (!userRoleId.value) {
      userAccessiblePages.value = [];
      return;
    }

    isLoading.value = true;
    error.value = null;

    try {
      const rolePages = await pagesStore.fetchRolePagesByRoleId(
        userRoleId.value,
      );
      userAccessiblePages.value = rolePages
        .map((rolePage) => rolePage.pages)
        .filter(Boolean) as string[];
    } catch (err) {
      error.value =
        err instanceof Error ? err.message : "Failed to fetch user permissions";
      userAccessiblePages.value = [];
    } finally {
      isLoading.value = false;
    }
  };

  const hasAccessToRoute = (route: string): boolean => {
    if (!userRoleId.value) {
      return false;
    }

    if (SELLER_ONLY_ROUTES.has(route)) {
      return isSeller.value;
    }

    if (isAdmin.value) {
      return true;
    }

    if (route.startsWith("/admin")) {
      return false;
    }

    if (BASE_AUTHENTICATED_ROUTES.has(route)) {
      return true;
    }

    if (route.startsWith("/account/")) {
      return true;
    }

    return userAccessiblePages.value.includes(route);
  };

  const hasAccessToGroup = (group: NavigationGroup): boolean => {
    if (!hasRoleAccess(userRoleId.value, group.roles)) {
      return false;
    }

    return group.children.some(
      (child) =>
        hasRoleAccess(userRoleId.value, child.roles) &&
        hasAccessToRoute(child.route),
    );
  };

  const getFilteredNavigationItems = (
    items: NavigationItem[],
  ): NavigationItem[] => {
    return items.filter(
      (item) =>
        hasRoleAccess(userRoleId.value, item.roles) &&
        hasAccessToRoute(item.route),
    );
  };

  const getFilteredNavigationGroups = (): NavigationGroup[] => {
    if (!userRoleId.value) {
      return [];
    }

    return navigationConfig
      .map((group) => ({
        ...group,
        children: getFilteredNavigationItems(group.children),
      }))
      .filter(
        (group) => hasAccessToGroup(group) && group.children.length > 0,
      );
  };

  watch(
    () => userRoleId.value,
    (newRoleId) => {
      if (newRoleId) {
        fetchUserAccessiblePages();
      } else {
        userAccessiblePages.value = [];
      }
    },
    { immediate: true },
  );

  return {
    userAccessiblePages,
    isLoading,
    error,
    userRoleId,
    isAdmin,
    isSeller,
    hasAccessToRoute,
    hasAccessToGroup,
    getFilteredNavigationItems,
    getFilteredNavigationGroups,
    fetchUserAccessiblePages,
  };
};
