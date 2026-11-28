import { computed, ref } from "vue";
import { defineStore } from "pinia";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import {
  currentUserId,
  fetchConversations,
  fetchMessages,
  markConversationRead,
  openConversation,
  sendMessage,
} from "@/services/messagingService";
import type { ChatMessage, Conversation } from "@/services/messagingService";

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : "Messaging request failed.";

export const useMessagingStore = defineStore("messaging", () => {
  const conversations = ref<Conversation[]>([]);
  const messages = ref<ChatMessage[]>([]);
  const activeConversationId = ref<number | null>(null);
  const loading = ref(false);
  const sending = ref(false);
  const error = ref<string | null>(null);

  let channel: RealtimeChannel | null = null;
  let initialized = false;

  const activeConversation = computed(
    () => conversations.value.find((item) => item.id === activeConversationId.value) ?? null,
  );
  const totalUnread = computed(() =>
    conversations.value.reduce((sum, item) => sum + (item.unread_count || 0), 0),
  );

  async function loadConversations() {
    try {
      conversations.value = await fetchConversations();
      error.value = null;
    } catch (caught) {
      error.value = describeError(caught);
    }
  }

  async function loadMessages(conversationId: number) {
    try {
      messages.value = await fetchMessages(conversationId);
      error.value = null;
    } catch (caught) {
      error.value = describeError(caught);
    }
  }

  async function markRead(conversationId: number) {
    try {
      await markConversationRead(conversationId);
      await loadConversations();
    } catch (caught) {
      error.value = describeError(caught);
    }
  }

  async function selectConversation(conversationId: number | null) {
    activeConversationId.value = conversationId;
    messages.value = [];
    if (conversationId === null) return;
    loading.value = true;
    try {
      await loadMessages(conversationId);
      await markRead(conversationId);
    } finally {
      loading.value = false;
    }
  }

  async function startConversation(listingId: number | null, orderId: string | null) {
    try {
      const result = await openConversation(listingId, orderId);
      await loadConversations();
      await selectConversation(result.conversation_id);
      return result.conversation_id;
    } catch (caught) {
      error.value = describeError(caught);
      return null;
    }
  }

  async function send(body: string) {
    const text = body.trim();
    if (!activeConversationId.value || !text || sending.value) return false;
    sending.value = true;
    try {
      const message = await sendMessage(
        activeConversationId.value,
        text,
        crypto.randomUUID(),
      );
      if (!messages.value.some((item) => item.id === message.id)) {
        messages.value.push(message);
      }
      await loadConversations();
      error.value = null;
      return true;
    } catch (caught) {
      error.value = describeError(caught);
      return false;
    } finally {
      sending.value = false;
    }
  }

  async function initialize() {
    if (initialized) return;
    initialized = true;
    await loadConversations();
    const userId = await currentUserId();
    if (!userId) return;

    channel = supabase
      .channel(`siklo-messaging-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => {
          if (activeConversationId.value !== null) {
            void loadMessages(activeConversationId.value);
          }
          void loadConversations();
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversations" },
        () => {
          void loadConversations();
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
    activeConversationId.value = null;
    messages.value = [];
  }

  return {
    conversations,
    messages,
    activeConversationId,
    activeConversation,
    totalUnread,
    loading,
    sending,
    error,
    initialize,
    dispose,
    loadConversations,
    selectConversation,
    startConversation,
    markRead,
    send,
  };
});
