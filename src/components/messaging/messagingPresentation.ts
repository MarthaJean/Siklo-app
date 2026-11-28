import type { ChatMessage, Conversation } from "@/services/messagingService";

export const unreadConversationCount = (items: Conversation[]) =>
  items.filter((item) => item.unread_count > 0).length;

export const filterConversations = (items: Conversation[], filter: "all" | "unread", query: string) =>
  items.filter((item) => {
    if (filter === "unread" && !item.unread_count) return false;
    const term = query.trim().toLowerCase();
    return !term || [item.other_participant_name, item.context_title, item.listing_title, item.order_id, item.latest_message]
      .some((value) => value?.toLowerCase().includes(term));
  });

export const decorateMessages = (messages: ChatMessage[]) =>
  messages.map((message, index) => {
    const previous = messages[index - 1];
    const dateBreak = !previous || new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();
    return { message, dateBreak, showSender: !previous || previous.sender_id !== message.sender_id || dateBreak };
  });
