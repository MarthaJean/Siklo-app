import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/services/notificationService";
import type { InAppNotification } from "@/services/notificationService";

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : "Notification request failed.";

export const useNotificationsStore = defineStore("notifications", () => {
  const items = ref<InAppNotification[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);

  let channel: RealtimeChannel | null = null;
  let initialized = false;

  const unreadCount = computed(() => items.value.filter((item) => !item.read_at).length);

  async function load() {
    loading.value = true;
    try {
      items.value = await fetchNotifications();
      error.value = null;
    } catch (caught) {
      error.value = describeError(caught);
    } finally {
      loading.value = false;
    }
  }

  async function markRead(id: string) {
    try {
      const marked = await markNotificationRead(id);
      if (!marked) throw new Error("Notification could not be marked as read.");
      const item = items.value.find((entry) => entry.id === id);
      if (item) item.read_at = item.read_at ?? new Date().toISOString();
      error.value = null;
    } catch (caught) {
      error.value = describeError(caught);
    }
  }

  async function markAllRead() {
    try {
      await markAllNotificationsRead();
      const now = new Date().toISOString();
      items.value.forEach((item) => {
        item.read_at = item.read_at ?? now;
      });
      error.value = null;
    } catch (caught) {
      error.value = describeError(caught);
    }
  }

  async function initialize() {
    if (initialized) return;
    initialized = true;
    await load();

    const { data } = await supabase.auth.getUser();
    const userId = data.user?.id;
    if (!userId) return;

    channel = supabase
      .channel(`siklo-notifications-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "in_app_notifications" },
        () => {
          void load();
        },
      )
      .subscribe();
  }

  function dispose() {
    if (channel) {
      void supabase.removeChannel(channel);
      channel = null;
    }
    initialized = false;
    items.value = [];
  }

  return {
    items,
    unreadCount,
    loading,
    error,
    initialize,
    dispose,
    load,
    markRead,
    markAllRead,
  };
});
