<script lang="ts" setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useAuthUserStore } from '@/stores/authUser'
import { createDisplaySlugName, getEmailInitials, getRoleText, getRoleColor } from '@/utils/helpers'

const props = withDefaults(
  defineProps<{ variant?: 'avatar' | 'account' }>(),
  { variant: 'avatar' },
)

const authStore = useAuthUserStore()

  // Dropdown menu state
  const menu = ref(false)
  const activatorEl = ref<HTMLElement | null>(null)
  const accountMenuWidth = ref<number | undefined>(undefined)

  const isAccount = computed(() => props.variant === 'account')
  watch(
    menu,
    () => {
      if (menu.value) {
        nextTick(() => measureAccountMenuWidth())
      } else {
        accountMenuWidth.value = undefined
      }
    },
  )

  function measureAccountMenuWidth() {
    if (!isAccount.value) return
    const width = activatorEl.value?.offsetWidth
    if (width) {
      accountMenuWidth.value = width
    }
  }

// Computed properties for user data
const userEmail = computed(() => authStore.userEmail)
const displayName = computed(() => createDisplaySlugName(userEmail.value))
const accountName = computed(() => authStore.userName || displayName.value)
const userInitials = computed(() => getEmailInitials(userEmail.value))
const userRole = computed(() => authStore.userRole)
const userRoleText = computed(() => getRoleText(userRole.value))
const userRoleColor = computed(() => getRoleColor(userRole.value))

// Handle logout
async function handleLogout() {
  try {
    menu.value = false // Close dropdown first
    await authStore.signOut()
  } catch (error) {
    console.error('Logout failed:', error)
  }
}
</script>

<template>
  <div class="slug-name-container">
    <!-- User Avatar/Button -->
    <v-menu
      v-model="menu"
      :close-on-content-click="false"
      :location="isAccount ? 'top start' : 'bottom end'"
      :width="isAccount ? (accountMenuWidth ?? 232) : undefined"
      :min-width="isAccount ? 0 : undefined"
      offset="8"
      transition="slide-y-transition"
    >
      <template #activator="{ props }">
        <div
          v-bind="props"
          ref="activatorEl"
          class="user-avatar-container"
          :class="{ 'user-avatar-container--account': isAccount }"
          :aria-label="isAccount ? $tx('Open account menu') : $tx('Open user menu')"
          tabindex="0"
        >
          <v-avatar
            size="36"
            color="primary"
            class="avatar-with-border"
          >
            <span class="text-white font-weight-medium">
              {{ userInitials }}
            </span>
          </v-avatar>

          <div v-if="isAccount" class="account-meta">
            <span
              class="account-name text-body-2 font-weight-medium text-high-emphasis text-truncate"
              :title="accountName"
            >
              {{ accountName }}
            </span>
            <span v-if="userRole" class="text-caption text-medium-emphasis">
              {{ userRoleText }}
            </span>
          </div>

          <v-icon
            v-if="isAccount"
            icon="mdi-chevron-up"
            size="18"
            class="account-chevron"
          />
        </div>
      </template>      <!-- Dropdown Menu -->
      <v-card
        :class="['user-dropdown-card', { 'user-dropdown-card--account': isAccount }]"
        :min-width="isAccount ? 0 : 280"
        elevation="8"
        rounded="lg"
      >
        <!-- User Info Header -->
        <v-card-item class="pb-2">
          <div class="d-flex align-center">
            <v-avatar
              size="48"
              color="primary"
              class="me-3"
            >
              <span class="text-white font-weight-bold">
                {{ userInitials }}
              </span>
            </v-avatar>

            <div class="flex-grow-1">
              <div
                class="user-dropdown-name text-h6 font-weight-bold text-high-emphasis text-truncate"
                :title="accountName"
              >
                {{ accountName }}
              </div>
              <div
                class="user-dropdown-email text-body-2 text-medium-emphasis"
                :title="userEmail || ''"
              >
                {{ userEmail }}
              </div>
              <div class="d-flex align-center mt-1" v-if="userRole">
                <v-chip
                  :color="userRoleColor"
                  size="x-small"
                  variant="flat"
                  class="text-caption font-weight-medium"
                >
                  {{ userRoleText }}
                </v-chip>
              </div>
            </div>
          </div>
        </v-card-item>

        <v-divider class="mx-4" />

        <!-- Menu Actions -->
        <v-card-actions class="pa-4">
          <v-btn
            block
            variant="outlined"
            prepend-icon="mdi-logout"
            color="error"
            :loading="authStore.loading"
            @click="handleLogout"
            rounded="lg"
          >
            {{ $tx('Logout') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-menu>
  </div>
</template>

<style scoped>
.slug-name-container {
  display: flex;
  align-items: center;
}

.user-avatar-container {
  display: flex;
  align-items: center;
  cursor: pointer;
  border-radius: 50%;
  transition: all 0.2s ease;
}

.user-avatar-container:hover .v-avatar {
  transform: scale(1.05);
  box-shadow: 0 4px 12px rgba(var(--v-theme-primary), 0.3);
}

.user-avatar-container--account {
  width: 100%;
  justify-content: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-theme-outline), 0.14);
  border-radius: 12px;
  transition: background-color 0.2s ease;
}

.user-avatar-container--account:hover,
.user-avatar-container--account:focus-visible {
  background-color: rgba(var(--v-theme-primary), 0.08);
}
.user-avatar-container--account:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }

.user-avatar-container--account:hover .v-avatar {
  transform: none;
  box-shadow: none;
}

.account-meta {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}

.account-name {
  max-width: 100%;
}
.account-meta .text-medium-emphasis { color: rgb(var(--v-theme-on-surface-variant)) !important; }

.account-chevron {
  flex: 0 0 auto;
  color: rgb(var(--v-theme-on-surface-variant));
}

.avatar-with-border {
  border: 2px solid rgba(var(--v-theme-secondary), 1) !important;
}

.user-dropdown-card {
  border: 1px solid rgba(var(--v-theme-outline), 0.12);
  backdrop-filter: blur(8px);
  background: rgba(var(--v-theme-surface), 0.95) !important;
}

.user-dropdown-card--account {
  min-width: 0 !important;
  width: 100% !important;
}

.user-dropdown-card--account .flex-grow-1 {
  flex: 1 1 0 !important;
  min-width: 0 !important;
  overflow: hidden;
}

.user-dropdown-name,
.user-dropdown-email {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transition-transform {
  transition: transform 0.2s ease;
}

.rotate-180 {
  transform: rotate(180deg);
}

/* Responsive adjustments */
@media (max-width: 599px) {
  .user-avatar-btn {
    padding: 6px 8px !important;
  }

  .user-dropdown-card {
    min-width: 260px;
  }
}

/* Dark mode adjustments */
.v-theme--dark .user-dropdown-card {
  background: rgba(var(--v-theme-surface-bright), 0.95) !important;
  border-color: rgba(var(--v-theme-outline), 0.2);
}

/* Focus states for accessibility */
.user-avatar-btn:focus {
  outline: 2px solid rgba(var(--v-theme-primary), 0.5);
  outline-offset: 2px;
}

/* Animation for smooth dropdown */
.v-menu > .v-overlay__content {
  animation: slideDown 0.2s ease;
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateY(-8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
