<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from "vue";
import { useDisplay } from "vuetify";
import { useRoute, useRouter } from "vue-router";
import { useCartDataStore } from "@/stores/cartData";
import { useTheme } from "@/composables/useTheme";
import { useUserPermissions } from "@/composables/useUserPermissions";
import { useNavigationDrawer } from "@/composables/useNavigationDrawer";
import SlugName from "@/components/common/insideNavbar/SlugName.vue";
import NotificationBell from "@/components/notifications/NotificationBell.vue";
import LanguageSelector from "@/components/common/LanguageSelector.vue";
import { useI18n } from "@/stores/locale";
import { getHomeRouteForRole } from "@/utils/navigation";
import { ROLE_ADMIN, ROLE_BUYER, ROLE_SELLER } from "@/utils/auth";
import type { NavigationGroup } from "@/utils/navigation";

const props = defineProps<{
  version?: string;
}>();

const { smAndDown } = useDisplay();
const router = useRouter();
const route = useRoute();
const cartStore = useCartDataStore();
const { isDark, toggleTheme } = useTheme();
const { t } = useI18n();
const translateNavTitle = (title: string): string => {
  switch (title) {
    case "Marketplace": return t("nav.marketplace");
    case "Selling": return t("nav.selling");
    case "Administration": return t("nav.administration");
    case "My account":
    case "My Account": return t("nav.myAccount");
    case "Home": return t("nav.home");
    case "List of Goods": return t("nav.listOfGoods");
    case "My Orders": return t("nav.myOrders");
    case "Messages": return t("nav.messages");
    case "Settings": return t("nav.settings");
    case "Cart": return t("nav.cart");
    case "Notifications": return t("nav.notifications");
    case "Seller Dashboard": return t("nav.sellerDashboard");
    case "Analytics": return t("nav.analytics");
    case "My Listings": return t("nav.myListings");
    case "Orders & Transactions": return t("nav.ordersTransactions");
    case "Dashboard": return t("nav.dashboard");
    case "User Management": return t("nav.userManagement");
    case "Announcements": return t("nav.announcements");
    default: return title;
  }
};
const { isDrawerOpen, closeDrawer } = useNavigationDrawer();
const { getFilteredNavigationGroups, userRoleId } = useUserPermissions();
const navigationRegion = ref<HTMLElement | null>(null);

const revealActiveItem = async () => {
  await nextTick();
  const region = navigationRegion.value;
  const activeItem = region?.querySelector<HTMLElement>(".v-list-item--active");
  if (!region || !activeItem) return;
  const scrollContainer = region.closest(".buyer-sidebar, .seller-sidebar")
    ?.querySelector<HTMLElement>(".v-navigation-drawer__content") ?? region;
  const regionBounds = scrollContainer.getBoundingClientRect();
  const itemBounds = activeItem.getBoundingClientRect();
  if (itemBounds.top < regionBounds.top) {
    scrollContainer.scrollTop -= regionBounds.top - itemBounds.top;
  } else if (itemBounds.bottom > regionBounds.bottom) {
    scrollContainer.scrollTop += itemBounds.bottom - regionBounds.bottom;
  }
};

const expandedGroups = reactive<Record<string, boolean>>({
  "Admin Controls": true,
});

const isMobile = computed(() => smAndDown.value);
const isVisible = computed(() => Boolean(userRoleId.value));
const isSeller = computed(() => userRoleId.value === ROLE_SELLER);
const isBuyer = computed(() => userRoleId.value === ROLE_BUYER);
const isAdmin = computed(() => userRoleId.value === ROLE_ADMIN);
const navigationIcon = (icon: string) => (isBuyer.value || isSeller.value || isAdmin.value) ? icon.replace(/-outline$/, "") : icon;
const navigationGroups = computed(() => {
  const groups = getFilteredNavigationGroups();
  if (isAdmin.value) return [
    { title: "Administration", collapsible: false, children: [
      { title: "Dashboard", icon: "mdi-view-dashboard", route: "/admin" },
      { title: "User Management", icon: "mdi-account-group", route: "/admin/user-management" },
      { title: "Announcements", icon: "mdi-bullhorn", route: "/admin/announcements" },
    ] },
    { title: "My account", collapsible: false, children: [
      { title: "Settings", icon: "mdi-cog", route: "/admin/settings" },
    ] },
  ] as NavigationGroup[];
  if (!isSeller.value) return groups;
  return [
    { title: "Selling", collapsible: false, children: [
      { title: "Seller Dashboard", icon: "mdi-view-dashboard", route: "/mylistings" },
      { title: "Analytics", icon: "mdi-chart-bar", route: "/mylistings?section=analytics" },
      { title: "My Listings", icon: "mdi-package-variant-closed", route: "/mylistings?section=listings" },
      { title: "Orders & Transactions", icon: "mdi-receipt-text", route: "/mylistings?section=transactions" },
      { title: "Messages", icon: "mdi-message-text", route: "/chat" },
    ] },
    { title: "My account", collapsible: false, children: [
      { title: "Settings", icon: "mdi-cog", route: "/mylistings?section=settings" },
    ] },
  ] as NavigationGroup[];
});
const isItemActive = (target: string) => {
  if (!isSeller.value && !isAdmin.value) return undefined;
  const resolved = router.resolve(target);
  if (isSeller.value && resolved.path === "/mylistings") {
    const section = route.query.section || "overview";
    const targetSection = resolved.query.section || "overview";
    if (targetSection === "listings") {
      return section === "listings" || section === "add";
    }
  }
  return route.path === resolved.path && (route.query.section || "overview") === (resolved.query.section || "overview");
};

const drawerModel = computed({
  get: () => !isMobile.value || isDrawerOpen.value,
  set: (value: boolean) => {
    if (isMobile.value) {
      isDrawerOpen.value = value;
    }
  },
});

const footerVersionText = computed(() => {
  const version = props.version?.trim();
  return version ? t("common.version", { version }) : t("common.versionUnavailable");
});

const themeLabel = computed(() =>
  isDark.value ? t("nav.lightMode") : t("nav.darkMode"),
);

const isGroupExpanded = (group: NavigationGroup) =>
  !group.collapsible || expandedGroups[group.title] !== false;

const toggleGroup = (group: NavigationGroup) => {
  if (!group.collapsible) {
    return;
  }

  expandedGroups[group.title] = !isGroupExpanded(group);
  void revealActiveItem();
};

const closeMobileDrawer = () => {
  if (isMobile.value) {
    closeDrawer();
  }
};

const goHome = () => {
  closeMobileDrawer();
  router.push(getHomeRouteForRole(userRoleId.value));
};

onMounted(closeMobileDrawer);
onMounted(revealActiveItem);

watch(() => route.fullPath, closeMobileDrawer);
watch([() => route.fullPath, drawerModel, navigationGroups], revealActiveItem, { flush: "post" });

watch(isMobile, (mobile) => {
  if (mobile) {
    closeDrawer();
  }
});
</script>

<template>
  <v-navigation-drawer
    v-if="isVisible"
    v-model="drawerModel"
    :permanent="!isMobile"
    :temporary="isMobile"
    app
    :width="isBuyer ? 228 : isSeller || isAdmin ? 236 : 248"
    color="background"
    class="sidebar-full-height"
    :class="{ 'seller-sidebar': isSeller, 'buyer-sidebar': isBuyer, 'admin-sidebar': isAdmin }"
  >
    <div class="sidebar-body">
      <header class="sidebar-header">
      <div
        class="sidebar-brand d-flex flex-column align-center text-center"
        role="button"
        tabindex="0"
        :aria-label="isAdmin ? $tx('Go to Administrator dashboard') : $tx('Go to Siklo Marketplace home')"
        @click="goHome"
        @keydown.enter.prevent="goHome"
        @keydown.space.prevent="goHome"
      >
        <v-img
          src="/assets/siklo-wordmark.png"
          :alt="$tx('Siklo logo')"
          width="116"
          height="51"
          contain
          class="brand-logo"
        />
        <span class="brand-title text-subtitle-2 font-weight-semibold mt-1">
          {{ $tx('Siklo Marketplace') }}
        </span>
      </div>

      <v-divider class="mx-4 my-3" />
      </header>

      <nav
        ref="navigationRegion"
        class="sidebar-navigation"
        :aria-label="isSeller ? $tx('Seller navigation') : isAdmin ? $tx('Administrator navigation') : $tx('Marketplace navigation')"
      >
      <v-list nav class="pa-2">
        <template v-if="navigationGroups.length === 0">
          <div class="text-center py-6 text-medium-emphasis">
            <v-icon size="44" class="mb-2">mdi-lock-outline</v-icon>
            <p class="text-body-2 mb-1">{{ $tx('No accessible pages') }}</p>
            <p class="text-caption mb-0">{{ $tx('Contact your administrator') }}</p>
          </div>
        </template>

        <template v-else>
          <div
            v-for="group in navigationGroups"
            :key="group.title"
            class="navigation-group-section"
          >
            <v-list-item
              v-if="group.collapsible"
              class="group-header rounded-lg mb-1"
              :prepend-icon="group.icon"
              :append-icon="
                isGroupExpanded(group) ? 'mdi-chevron-up' : 'mdi-chevron-down'
              "
              :title="translateNavTitle(group.title)"
              @click="toggleGroup(group)"
            />
            <p v-else class="group-label px-4 pt-3 pb-1 mb-0">
              {{ translateNavTitle(group.title) }}
            </p>

            <v-expand-transition @after-enter="revealActiveItem">
              <div
                v-show="isGroupExpanded(group)"
                class="group-children rounded-lg"
              >
                <v-list-item
                  v-for="child in group.children"
                  :key="child.title"
                  :to="child.route"
                  :active="isItemActive(child.route)"
          :prepend-icon="navigationIcon(child.icon)"
                  :title="translateNavTitle(child.title)"
                  class="mb-1 rounded-lg"
                  color="primary"
                  @click="closeMobileDrawer"
                />
              </div>
            </v-expand-transition>
            <div v-if="isSeller && group.title === 'My account'" class="seller-notification-row">
              <NotificationBell variant="row" />
            </div>
          </div>
        </template>

        <v-list-item
          v-if="isBuyer"
          to="/cart"
          :prepend-icon="isBuyer ? 'mdi-cart' : 'mdi-cart-outline'"
          :title="t('nav.cart')"
          class="mt-2 rounded-lg"
          color="primary"
          @click="closeMobileDrawer"
        >
          <template #append>
            <v-badge
              v-if="cartStore.itemCount > 0"
              :content="cartStore.itemCount"
              color="primary"
              inline
            />
          </template>
        </v-list-item>
        <div v-if="isBuyer" class="buyer-notification-row">
          <NotificationBell variant="row" />
        </div>
      </v-list>
      </nav>

      <div v-if="isBuyer" class="buyer-field-mark">
        <img src="/assets/buyer-field-carabao.svg" alt="" />
        <span class="buyer-field-mark-caption">{{ t("nav.fieldToFuture") }}</span>
      </div>

    <footer class="sidebar-footer">
      <LanguageSelector variant="sidebar" />
      <v-divider v-if="!isBuyer" class="mx-4" />

      <v-list nav class="pa-2 pb-0">
        <div v-if="!isBuyer && !isSeller && !isAdmin" class="px-1 mb-1">
          <NotificationBell variant="row" />
        </div>
        <v-list-item
          :prepend-icon="isDark ? 'mdi-weather-sunny' : 'mdi-weather-night'"
          :title="$tx(themeLabel)"
          :aria-label="isDark ? $tx('Switch to light theme') : $tx('Switch to dark theme')"
          class="rounded-lg"
          @click="toggleTheme"
        />
      </v-list>

      <v-divider class="mx-4 my-2" />

      <div class="sidebar-account px-2">
        <SlugName variant="account" />
      </div>

      <p v-if="!isBuyer && !isAdmin" class="text-caption text-medium-emphasis text-center pt-1 pb-3 mb-0">
        {{ footerVersionText }}
      </p>
    </footer>
    </div>
  </v-navigation-drawer>
</template>

<style scoped>
.sidebar-full-height {
  position: fixed !important;
  top: 0 !important;
  height: 100dvh !important;
  max-height: 100dvh;
  overflow: hidden;
}

.sidebar-full-height :deep(.v-navigation-drawer__content) {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.sidebar-header,
.sidebar-footer {
  flex: 0 0 auto;
}

.sidebar-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.sidebar-brand {
  flex: 0 0 auto;
  padding: 14px 10px 4px;
  cursor: pointer;
  border-radius: 12px;
  transition: background-color 0.2s ease;
}

.sidebar-brand:hover,
.sidebar-brand:focus-visible {
  background-color: rgba(var(--v-theme-primary), 0.08);
}
.sidebar-brand:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }

.brand-logo {
  flex: 0 0 auto;
}

.brand-title {
  color: rgb(var(--v-theme-on-surface));
  letter-spacing: 0.01em;
}

.sidebar-navigation {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}

.group-label {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.group-header {
  background-color: rgba(var(--v-theme-surface), 0.55) !important;
}

.group-children {
  padding: 4px 0;
}
.seller-sidebar { box-shadow: none !important; border-right: 1px solid rgba(var(--v-theme-on-surface), .1); }
.seller-sidebar { background: rgb(var(--v-theme-surface)) !important; }
.seller-sidebar :deep(.v-navigation-drawer__content) { display: block; overflow-y: auto; overflow-x: hidden; }
.seller-sidebar .sidebar-body { height: auto; min-height: 100%; overflow: visible; }
.seller-sidebar .sidebar-header { padding: 12px 14px 0; }
.seller-sidebar .sidebar-brand { justify-content: center; min-height: 48px; padding: 0 4px; border-radius: 3px; }
.seller-sidebar .brand-logo { width: 88px !important; height: 39px !important; }
.seller-sidebar .brand-title { display: none; }
.seller-sidebar .sidebar-header .v-divider { margin: 5px 0 0 !important; }
.seller-sidebar .sidebar-navigation { flex: 0 0 auto; overflow: visible; }
.seller-sidebar .sidebar-navigation > .v-list { padding: 5px 10px 0 !important; }
.seller-sidebar .group-label { padding: 8px 10px 3px !important; font-size: 10px; letter-spacing: .13em; }
.seller-sidebar .group-children { padding: 0; }
.seller-sidebar :deep(.v-list-item) { min-height: 40px; padding-inline: 10px !important; margin-bottom: 1px !important; border-radius: 3px !important; }
.seller-sidebar :deep(.v-list-item-title) { font-size: 13px; font-weight: 600; }
.seller-sidebar :deep(.v-list-item__prepend) { margin-inline-end: 10px; }
.seller-sidebar :deep(.v-list-item__prepend .v-icon) { font-size: 19px; opacity: .8; }
.seller-sidebar :deep(.v-list-item--active) { background: rgba(var(--v-theme-primary), .12); color: rgb(var(--v-theme-primary)); }
.seller-sidebar .seller-notification-row :deep(.notification-trigger-row) { height: 40px; min-height: 40px; padding: 0 10px; border-radius: 3px !important; background: transparent; box-shadow: none; text-transform: none; font-size: 13px; font-weight: 600; letter-spacing: 0; }
.seller-sidebar .seller-notification-row :deep(.notification-trigger-row .v-icon) { font-size: 19px; }
.seller-sidebar .seller-notification-row :deep(.notification-trigger-row .ms-3) { margin-inline-start: 39px !important; font-size: 13px !important; font-weight: 600; }
.seller-sidebar .seller-notification-row :deep(.notification-trigger-row .v-badge__badge) { right: auto !important; left: 170px !important; top: -2px !important; transform: none !important; }
.seller-sidebar .sidebar-footer { margin-top: auto; }
.seller-sidebar .sidebar-footer > .v-divider { margin-inline: 14px !important; }
.seller-sidebar .sidebar-footer > .v-list { padding: 0 10px !important; }
.seller-sidebar .sidebar-footer > .v-divider.my-2 { margin-block: 1px !important; }
.seller-sidebar .sidebar-account { padding: 2px 10px 7px !important; }
.seller-sidebar .sidebar-account :deep(.user-avatar-container--account) { min-height: 46px; padding: 4px 7px; border-radius: 3px; }
.seller-sidebar .sidebar-account :deep(.v-avatar) { width: 30px !important; height: 30px !important; }
.seller-sidebar .sidebar-footer p { padding: 0 0 8px !important; font-size: 10px !important; }
.seller-sidebar.v-theme--dark :deep(.brand-logo img) { filter: brightness(0) invert(.94) sepia(.08); }
.seller-sidebar.v-theme--dark :deep(.v-list-item--active) { background: #355640; color: #f2f6e9 !important; }
.admin-sidebar { box-shadow: none !important; border-right: 1px solid rgba(var(--v-theme-on-surface), .12); background: rgb(var(--v-theme-surface)) !important; }
.admin-sidebar :deep(.v-navigation-drawer__content) { display: block; overflow-y: auto; overflow-x: hidden; }
.admin-sidebar .sidebar-body { height: auto; min-height: 100%; overflow: visible; }
.admin-sidebar .sidebar-header { padding: 12px 14px 0; }
.admin-sidebar .sidebar-brand { justify-content: center; min-height: 48px; padding: 0 4px; border-radius: 3px; }
.admin-sidebar .brand-logo { width: 88px !important; height: 39px !important; }
.admin-sidebar .brand-title { display: none; }
.admin-sidebar .sidebar-header .v-divider { margin: 5px 0 0 !important; }
.admin-sidebar .sidebar-navigation { flex: 0 0 auto; overflow: visible; }
.admin-sidebar .sidebar-navigation > .v-list { padding: 5px 10px 0 !important; }
.admin-sidebar .group-label { padding: 8px 10px 3px !important; font-size: 10px; letter-spacing: .13em; }
.admin-sidebar .group-children { padding: 0; }
.admin-sidebar :deep(.v-list-item) { min-height: 40px; padding-inline: 10px !important; margin-bottom: 1px !important; border-radius: 3px !important; }
.admin-sidebar :deep(.v-list-item-title) { font-size: 13px; font-weight: 600; }
.admin-sidebar :deep(.v-list-item__prepend) { margin-inline-end: 10px; }
.admin-sidebar :deep(.v-list-item__prepend .v-icon) { font-size: 19px; opacity: .8; }
.admin-sidebar :deep(.v-list-item--active) { background: rgba(var(--v-theme-primary), .12); color: rgb(var(--v-theme-primary)); }
.admin-sidebar .sidebar-footer { margin-top: auto; }
.admin-sidebar .sidebar-footer > .v-divider { margin-inline: 14px !important; }
.admin-sidebar .sidebar-footer > .v-list { padding: 0 10px !important; }
.admin-sidebar .sidebar-footer > .v-divider.my-2 { margin-block: 1px !important; }
.admin-sidebar .sidebar-account { padding: 2px 10px 8px !important; }
.admin-sidebar .sidebar-account :deep(.user-avatar-container--account) { min-height: 46px; padding: 4px 7px; border-radius: 3px; }
.admin-sidebar .sidebar-account :deep(.v-avatar) { width: 30px !important; height: 30px !important; }
.admin-sidebar.v-theme--dark :deep(.brand-logo img) { filter: brightness(0) invert(.94) sepia(.08); }
.admin-sidebar.v-theme--dark :deep(.v-list-item--active) { background: #355640; color: #f2f6e9 !important; }
.admin-sidebar.v-theme--dark :deep(.v-list-item:not(.v-list-item--active)) { color: rgb(var(--v-theme-on-surface)) !important; }
.buyer-sidebar { box-shadow: none !important; border-right: 1px solid rgba(var(--v-theme-on-surface), .14) !important; background: rgb(var(--v-theme-surface)) !important; }
.buyer-sidebar :deep(.v-navigation-drawer__content) { display: block; overflow-y: auto; overflow-x: hidden; }
.buyer-sidebar .sidebar-body { height: auto; min-height: 100%; overflow: visible; }
.buyer-sidebar .sidebar-header { padding: 12px 14px 0; }
.buyer-sidebar .sidebar-brand { flex-direction: column !important; justify-content: center; gap: 0; min-height: 48px; padding: 0 4px; text-align: center !important; border-radius: 3px; }
.buyer-sidebar .brand-logo { width: 88px !important; height: 38.775px !important; }
.buyer-sidebar .brand-title { display: none; }
.buyer-sidebar .sidebar-header .v-divider { margin: 5px 0 0 !important; }
.buyer-sidebar .sidebar-navigation { flex: 0 0 auto; overflow: visible; }
.buyer-sidebar .buyer-field-mark { display: flex; flex: 0 0 auto; flex-direction: column; justify-content: center; align-items: center; gap: 0; padding: 0 12px; height: 92px; }
.buyer-sidebar .buyer-field-mark img { display: block; width: 168px; height: 76px; object-fit: contain; }
.buyer-sidebar .buyer-field-mark-caption { color: rgb(var(--v-theme-on-surface-variant)); font-size: 9px; font-weight: 500; letter-spacing: .08em; line-height: 12px; }
.buyer-sidebar .sidebar-footer { margin-top: auto; }
.buyer-sidebar .sidebar-navigation > .v-list { padding: 5px 10px 0 !important; }
.buyer-sidebar .group-label { padding: 8px 10px 3px !important; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; letter-spacing: .13em; }
.buyer-sidebar .group-children { padding: 0; }
.buyer-sidebar :deep(.v-list-item) { min-height: 40px; padding-inline: 10px !important; margin-bottom: 1px !important; border-radius: 3px !important; }
.buyer-sidebar :deep(.v-list-item-title) { font-size: 13px; font-weight: 600; }
.buyer-sidebar :deep(.v-list-item__prepend) { margin-inline-end: 10px; }
.buyer-sidebar :deep(.v-list-item__prepend .v-icon) { font-size: 19px; opacity: .8; }
.buyer-sidebar :deep(.v-list-item--active) { background: rgba(var(--v-theme-primary), .12); color: rgb(var(--v-theme-primary)); }
.buyer-sidebar .buyer-notification-row { margin-top: 1px; }
.buyer-sidebar .buyer-notification-row :deep(.notification-trigger-row) { height: 40px; min-height: 40px; padding: 0 10px; border-radius: 3px !important; background: transparent; box-shadow: none; text-transform: none; font-size: 13px; font-weight: 600; letter-spacing: 0; }
.buyer-sidebar .buyer-notification-row :deep(.notification-trigger-row .v-icon) { font-size: 19px; }
.buyer-sidebar .buyer-notification-row :deep(.notification-trigger-row .ms-3) { margin-inline-start: 10px !important; font-size: 13px !important; font-weight: 600; }
.buyer-sidebar .sidebar-footer > .v-divider { margin-inline: 14px !important; }
.buyer-sidebar .sidebar-footer > .v-list { padding: 0 10px !important; }
.buyer-sidebar .sidebar-footer > .v-list .px-1 { padding-inline: 0 !important; margin: 0 !important; }
.buyer-sidebar .sidebar-footer > .v-divider.my-2 { margin-block: 1px !important; }
.buyer-sidebar .sidebar-account { padding: 2px 10px 7px !important; }
.buyer-sidebar .sidebar-account :deep(.user-avatar-container--account) { min-height: 46px; padding: 4px 7px; border-radius: 3px; }
.buyer-sidebar .sidebar-account :deep(.v-avatar) { width: 30px !important; height: 30px !important; }
.buyer-sidebar .sidebar-footer p { padding: 0 0 8px !important; font-size: 10px !important; }
.buyer-sidebar.v-theme--dark :deep(.brand-logo img) { filter: brightness(0) invert(.94) sepia(.08); }
.buyer-sidebar.v-theme--dark .buyer-field-mark img { filter: brightness(0) invert(.94) sepia(.08); }
.buyer-sidebar.v-theme--dark :deep(.v-list-item--active) { background: #355640; color: #f2f6e9; }
.buyer-sidebar.v-theme--dark :deep(.v-list-item:not(.v-list-item--active)),
.seller-sidebar.v-theme--dark :deep(.v-list-item:not(.v-list-item--active)) { color: rgb(var(--v-theme-on-surface)) !important; }
.buyer-sidebar.v-theme--dark :deep(.v-list-item .v-icon),
.seller-sidebar.v-theme--dark :deep(.v-list-item .v-icon) { color: currentColor !important; }
@media (max-width: 959px) {
  .buyer-sidebar :deep(.v-list-item) { min-height: 44px; }
  .buyer-sidebar .buyer-notification-row :deep(.notification-trigger-row) { height: 44px; min-height: 44px; }
  .seller-sidebar :deep(.v-list-item), .seller-sidebar .seller-notification-row :deep(.notification-trigger-row) { min-height: 44px; }
  .admin-sidebar :deep(.v-list-item) { min-height: 44px; }
}
@media (max-height: 640px) {
  .buyer-sidebar .buyer-field-mark { display: none; }
}
@media (prefers-reduced-motion: reduce) { .sidebar-brand { transition: none; } }
</style>
