<template>
  <v-menu v-model="open" attach="body" :location="settings.variant === 'row' ? 'right top' : 'bottom end'" :close-on-content-click="false" content-class="notification-overlay" max-width="400">
    <template #activator="{ props: menuProps }">
      <v-btn v-bind="menuProps" :icon="settings.variant === 'icon'" :block="settings.variant === 'row'" class="notification-trigger" :class="{ 'notification-trigger-row': settings.variant === 'row' }" :aria-label="$tx('Notifications, {count} unread', { count: store.unreadCount })" @click.stop>
        <v-badge :content="store.unreadCount" :model-value="store.unreadCount > 0" color="primary" overlapping>
          <v-icon icon="mdi-bell" />
        </v-badge>
        <span v-if="settings.variant === 'row'" class="ms-3 text-body-2">{{ t("notifications.title") }}</span>
      </v-btn>
    </template>
    <div class="notification-card" role="region" :aria-label="t('notifications.title')">
      <header class="notification-head">
        <div><h2>{{ t("notifications.title") }}</h2><p>{{ store.unreadCount }} {{ $tx('unread') }}</p></div>
        <v-btn v-if="store.unreadCount > 0" variant="text" size="small" color="primary" :loading="markingAll" :disabled="markingAll" @click="markAll">{{ t("notifications.markAllRead") }}</v-btn>
        <v-btn icon="mdi-close" size="small" variant="text" :aria-label="$tx('Close notifications')" @click="open = false" />
      </header>
      <div class="notification-filters" :aria-label="$tx('Notification filters')">
        <button v-for="option in filters" :key="option.value" type="button" :class="{ selected: filter === option.value }" :aria-pressed="filter === option.value" @click="filter = option.value">{{ $tx(option.label) }} <span>{{ option.value === 'all' ? store.items.length : store.unreadCount }}</span></button>
      </div>
      <div class="notification-list">
        <v-progress-linear v-if="store.loading && !store.items.length" indeterminate color="primary" :aria-label="$tx('Loading notifications')" />
        <template v-else-if="filteredItems.length">
          <div v-for="item in filteredItems" :key="item.id" class="notification-row" :class="{ unread: !item.read_at }">
            <span class="notification-icon" :class="`tone-${notificationColor(item.type)}`" aria-hidden="true"><v-icon :icon="notificationIcon(item.type)" size="19" /></span>
            <button type="button" class="notification-content" @click="activate(item)">
              <strong>{{ item.title }}</strong>
              <span>{{ item.body }}</span>
              <time :datetime="item.created_at">{{ relativeTime(item.created_at) }}</time>
            </button>
            <v-btn v-if="!item.read_at" icon="mdi-check" variant="text" size="small" :aria-label="$tx('Mark {title} as read', { title: item.title })" @click="markOne(item)" />
          </div>
        </template>
        <div v-else class="notification-empty"><v-icon icon="mdi-bell-check" size="28" aria-hidden="true" /><p>{{ filter === 'unread' ? $tx('All caught up.') : $tx('No notifications yet.') }}</p><span v-if="filter === 'all'">{{ $tx('Messages and order updates appear here.') }}</span></div>
      </div>
      <div v-if="store.error" class="notification-error" role="alert">{{ $tx('Notifications could not be updated.') }} <button type="button" @click="store.load()">{{ $tx('Try again') }}</button></div>
    </div>
  </v-menu>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useNotificationsStore } from "@/stores/notifications";
import { useUserPermissions } from "@/composables/useUserPermissions";
import { useI18n } from "@/stores/locale";
import { ROLE_SELLER } from "@/utils/auth";

const { t } = useI18n();
import { notificationColor, notificationIcon } from "@/services/notificationService";
import type { InAppNotification } from "@/services/notificationService";
import { notificationDestination } from "@/components/notifications/notificationDestination";

const settings = withDefaults(defineProps<{ variant?: "icon" | "row" }>(), { variant: "icon" });
const router = useRouter();
const store = useNotificationsStore();
const { userRoleId } = useUserPermissions();
const open = ref(false);
const filter = ref<"all" | "unread">("all");
const filters = [{ value: "all", label: "All" }, { value: "unread", label: "Unread" }] as const;
const markingAll = ref(false);
const filteredItems = computed(() => filter.value === "all" ? store.items : store.items.filter((item) => !item.read_at));
const relativeTime = (value: string) => {
  const elapsed = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= 7 * 86400000) {
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
  }
  if (elapsed < 60000) return "Just now";
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (elapsed < 3600000) return formatter.format(-Math.floor(elapsed / 60000), "minute");
  if (elapsed < 86400000) return formatter.format(-Math.floor(elapsed / 3600000), "hour");
  return formatter.format(-Math.floor(elapsed / 86400000), "day");
};
const markOne = async (item: InAppNotification) => { await store.markRead(item.id); };
const markAll = async () => {
  if (markingAll.value) return;
  markingAll.value = true;
  try { await store.markAllRead(); } finally { markingAll.value = false; }
};
const activate = async (item: InAppNotification) => {
  if (!item.read_at) {
    await store.markRead(item.id);
    if (store.error) return;
  }
  open.value = false;
  const destination = notificationDestination(item, userRoleId.value === ROLE_SELLER);
  if (destination) await router.push(destination);
};
watch(open, (isOpen) => { if (isOpen) void store.load(); });
onMounted(() => { void store.initialize(); });
</script>

<style scoped>
.notification-trigger { color: rgb(var(--v-theme-on-surface)); }
.notification-trigger :deep(.v-icon) { color: currentColor !important; }
.notification-trigger-row { justify-content: flex-start; height: 44px; padding-inline: 12px; border-radius: 3px !important; }
.notification-trigger-row:hover { background: rgba(var(--v-theme-primary), .08); }
.notification-card { width: min(400px, calc(100vw - 16px)); max-height: min(600px, calc(100dvh - 24px)); display: flex; flex-direction: column; overflow: hidden; border: 1px solid rgba(var(--v-theme-on-surface), .16); background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); box-shadow: 0 12px 32px rgba(0, 0, 0, .16); }
.notification-head { display: flex; align-items: center; gap: 4px; min-height: 72px; padding: 12px 12px 9px 17px; }
.notification-head > div { flex: 1; min-width: 0; }
.notification-head h2 { margin: 0; font: 400 23px/1.2 Georgia, serif; }
.notification-head p { margin: 3px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.notification-filters { display: flex; flex: none; gap: 5px; padding-inline: 12px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .14); }
.notification-filters button { min-height: 44px; padding: 5px 11px; border-bottom: 2px solid transparent; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; font-weight: 700; }
.notification-head :deep(.v-btn--icon) { width: 44px; height: 44px; }
.notification-filters button.selected { border-color: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-primary)); }
.notification-filters span { margin-left: 3px; font-size: 11px; }
.notification-list { flex: 1 1 auto; min-height: 0; max-height: 450px; overflow-y: auto; overscroll-behavior: contain; }
.notification-row { display: flex; align-items: flex-start; gap: 10px; padding: 12px 13px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); }
.notification-row.unread { background: rgba(var(--v-theme-primary), .07); box-shadow: inset 3px 0 rgb(var(--v-theme-primary)); }
.notification-icon { display: grid; flex: none; place-items: center; width: 36px; height: 36px; background: rgba(var(--v-theme-primary), .1); color: rgb(var(--v-theme-primary)); }
.notification-icon.tone-error { color: rgb(var(--v-theme-error)); background: rgba(var(--v-theme-error), .1); }
.notification-icon.tone-success { color: rgb(var(--v-theme-success)); background: rgba(var(--v-theme-success), .1); }
.notification-icon.tone-info { color: rgb(var(--v-theme-info)); background: rgba(var(--v-theme-info), .1); }
.notification-content { display: flex; flex: 1; flex-direction: column; gap: 3px; min-width: 0; color: inherit; text-align: left; }
.notification-content strong, .notification-content span { overflow-wrap: anywhere; }
.notification-content strong { font-size: 13px; line-height: 1.3; }
.notification-content span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 1.4; }
.notification-content time { margin-top: 3px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.notification-empty { padding: 30px 16px; color: rgb(var(--v-theme-on-surface-variant)); text-align: center; font-size: 12px; }
.notification-empty p { margin: 8px 0 4px; color: rgb(var(--v-theme-on-surface)); font-size: 13px; font-weight: 700; }
.notification-error { padding: 9px 14px; color: rgb(var(--v-theme-error)); font-size: 12px; }
.notification-error button { text-decoration: underline; }
button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
@media (max-width: 600px) { .notification-card { max-height: min(78dvh, 620px); } }
</style>
