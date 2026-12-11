<script lang="ts" setup>
import { computed, onMounted } from "vue";
import { useDisplay } from "vuetify";
import { useRoute } from "vue-router";
import { useLandingController } from "@/controller/landingController";
import { useNavigationDrawer } from "@/composables/useNavigationDrawer";
import { useUserPermissions } from "@/composables/useUserPermissions";
import Sidebar1 from "@/components/common/sideBar/Sidebar.vue";
import SellerTermsDialog from "@/pages/seller/SellerTermsDialog.vue";
import NotificationBell from "@/components/notifications/NotificationBell.vue";
import { ROLE_ADMIN, ROLE_BUYER, ROLE_SELLER } from "@/utils/auth";

const { smAndDown } = useDisplay();
const { data, fetchLandingData } = useLandingController();
const { toggleDrawer } = useNavigationDrawer();
const { userRoleId } = useUserPermissions();
const route = useRoute();
const isBuyer = computed(() => userRoleId.value === ROLE_BUYER);
const isSeller = computed(() => userRoleId.value === ROLE_SELLER);
const isAdmin = computed(() => userRoleId.value === ROLE_ADMIN);
const isBuyerHome = computed(() => isBuyer.value && (route.path === "/home" || route.path === "/account/home"));
const isChat = computed(() => route.path === "/chat");

const footerConfig = computed(() => data.value?.ui?.footer);
const currentYear = computed(() => new Date().getFullYear());
const showMobileBar = computed(() => smAndDown.value && Boolean(userRoleId.value));

function openLink(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

onMounted(async () => {
  await fetchLandingData();
});
</script>

<template>
  <v-app>
    <Sidebar1 :version="data?.version" />
    <SellerTermsDialog />

    <v-app-bar
      v-if="showMobileBar"
      app
      height="56"
      flat
      color="surface"
      class="mobile-nav-bar"
    >
      <template #prepend>
        <v-btn
          icon="mdi-menu"
          variant="text"
          :aria-label="$tx('Open navigation menu')"
          @click="toggleDrawer"
        />
      </template>

      <div class="d-flex align-center ms-1">
        <v-img
          src="/assets/siklo-wordmark.png"
          :alt="$tx('Siklo logo')"
          width="72"
          height="32"
          contain
        />
        <span class="text-subtitle-2 font-weight-semibold ms-2">
          {{ $tx('Siklo Marketplace') }}
        </span>
      </div>

      <template #append>
        <NotificationBell />
      </template>
    </v-app-bar>

    <v-main class="main-with-sidebar" :class="{ 'chat-main': isChat }">
      <slot name="content">
        <router-view />
      </slot>
    </v-main>

    <v-footer v-if="(isBuyer && !isBuyerHome && !isChat) || (isSeller && !isChat) || isAdmin" app color="surface" :class="isSeller ? 'seller-footer' : 'buyer-footer'">
      <span>{{ $tx('Siklo · Turning farm waste into value') }}</span>
    </v-footer>
    <OuterFooter v-else-if="data?.ui?.footerComponent === '1' && !isBuyerHome && !isChat" :config="data?.ui" />
    <v-footer
      v-else-if="data?.ui?.footerComponent === '2' && footerConfig && !isBuyerHome && !isChat"
      app
      density="compact"
      color="surface-light"
      class="authenticated-footer"
    >
      <v-container class="py-2">
        <v-row align="center" class="text-caption">
          <v-col cols="12" md="6" class="text-center text-md-left">
            <span class="font-weight-medium">
              {{ footerConfig.companyName }}
            </span>
            <span class="text-grey-lighten-1 ms-2">
              {{ footerConfig.tagline }}
            </span>
          </v-col>
          <v-col cols="12" md="6" class="text-center text-md-right">
            <v-btn
              v-for="social in footerConfig.socialLinks"
              :key="social.platform"
              :aria-label="social.label"
              icon
              variant="text"
              size="small"
              class="mx-1"
              @click="openLink(social.url)"
            >
              <v-icon :icon="social.icon" size="18" />
            </v-btn>
          </v-col>
        </v-row>
        <v-divider class="my-2" color="rgba(255, 255, 255, 0.2)" />
        <v-row justify="center">
          <v-col cols="12" class="text-center text-caption text-grey-lighten-1">
            {{ currentYear }} © {{ footerConfig.copyright }}
          </v-col>
        </v-row>
      </v-container>
    </v-footer>
  </v-app>
</template>

<style scoped>
.authenticated-footer {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  color: rgb(var(--v-theme-on-surface)) !important;
}
.authenticated-footer :deep(.text-grey-lighten-1) {
  color: rgb(var(--v-theme-on-surface-variant)) !important;
}
.v-app {
  position: relative;
  background: rgb(var(--v-theme-background));
  color: rgb(var(--v-theme-on-background));
}

:deep(.main-with-sidebar) {
  background: rgb(var(--v-theme-background));
}
.chat-main { min-height: 0 !important; overflow: hidden; }

:deep(.sidebar-full-height) {
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.12) !important;
  background: rgb(var(--v-theme-surface)) !important;
}

.mobile-nav-bar {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.12) !important;
}
.mobile-nav-bar.v-theme--dark :deep(.v-img img) { filter: brightness(0) invert(.94) sepia(.08); }
.buyer-footer { min-height: 42px; justify-content: center; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.seller-footer { min-height: 42px; justify-content: center; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
</style>
