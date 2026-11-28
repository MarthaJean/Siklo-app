<script lang="ts" setup>
import type { UIConfig } from "@/controller/landingController";
import { computed, ref, onMounted, onUnmounted } from "vue";
import { useDisplay } from "vuetify";
import { useTheme } from "@/composables/useTheme";
import { useNavigationDrawer } from "@/composables/useNavigationDrawer";
import SlugName from "./SlugName.vue";

interface Props {
  config?: UIConfig | null;
}

const props = defineProps<Props>();

const { smAndDown, xs } = useDisplay();
const { isDark } = useTheme();
const { toggleDrawer } = useNavigationDrawer();

const isScrolled = ref(false);
const navbarConfig = computed(() => props.config?.navbar);

const navbarPositioning = computed(() => ({
  top: isScrolled.value ? "8px" : "12px",
  transform: isScrolled.value ? "scale(0.99)" : "scale(1)",
}));

const handleScroll = () => {
  isScrolled.value = window.scrollY > 20;
};

onMounted(() => {
  window.addEventListener("scroll", handleScroll, { passive: true });
});

onUnmounted(() => {
  window.removeEventListener("scroll", handleScroll);
});
</script>

<template>
  <div v-if="config?.showNavbar && navbarConfig">
    <v-app-bar
      :elevation="isScrolled ? 12 : 8"
      :height="xs ? 56 : 64"
      rounded="pill"
      position="fixed"
      app
      class="top-navbar mx-auto px-2"
      :style="{
        top: navbarPositioning.top,
        transform: navbarPositioning.transform,
        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
      }"
    >
      <template #prepend>
        <div class="d-flex align-center">
          <v-badge
            content="V3"
            color="success"
            dot
            offset-x="8"
            offset-y="8"
            class="me-2"
          >
            <template v-if="navbarConfig.logo?.src">
              <v-img
                :src="navbarConfig.logo.src"
                :alt="navbarConfig.logo.alt"
                :width="navbarConfig.logo.width || 42"
                :height="navbarConfig.logo.height || 42"
                contain
                :class="isDark ? '' : 'navbar-logo--dark'"
              >
                <template #error>
                  <v-avatar
                    :color="isDark ? navbarConfig.color : 'grey-darken-4'"
                    size="42"
                  >
                    <v-icon :icon="navbarConfig.icon" size="22" color="white" />
                  </v-avatar>
                </template>
              </v-img>
            </template>
            <template v-else>
              <v-avatar
                :color="isDark ? navbarConfig.color : 'grey-darken-4'"
                size="42"
              >
                <v-icon :icon="navbarConfig.icon" size="22" color="white" />
              </v-avatar>
            </template>
          </v-badge>

          <div class="d-none d-md-flex flex-column ms-2">
            <span
              class="text-subtitle-1 font-weight-bold"
              :class="isDark ? 'text-primary' : 'text-grey-darken-4'"
            >
              {{ navbarConfig.title }}
            </span>
            <span class="text-caption text-medium-emphasis">Marketplace</span>
          </div>
        </div>
      </template>

      <v-spacer />

      <template #append>
        <div v-if="!smAndDown" class="d-flex align-center">
          <SlugName />
        </div>

        <v-btn
          v-if="smAndDown"
          icon="mdi-menu"
          variant="text"
          aria-label="Open navigation menu"
          :size="xs ? 'default' : 'large'"
          @click="toggleDrawer"
        />
      </template>
    </v-app-bar>
  </div>
</template>

<style scoped>
.top-navbar {
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08) !important;
  background: rgba(var(--v-theme-surface), 0.96) !important;
  color: rgb(var(--v-theme-on-surface)) !important;
  border-radius: 14px !important;
  backdrop-filter: blur(12px);
}

.v-theme--dark .top-navbar {
  background: rgba(var(--v-theme-surface), 0.96) !important;
}

.navbar-logo--dark {
  filter: brightness(0.65) contrast(1.1);
}
</style>
