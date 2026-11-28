import { supabase } from "@/lib/supabase";

export type Conversation = {
  id: number;
  buyer_id: string;
  seller_id: string;
  other_participant_name: string | null;
  context_type: "listing" | "order";
  listing_id: number | null;
  order_id: string | null;
  context_title: string | null;
  listing_title: string | null;
  latest_message: string;
  latest_message_at: string | null;
  unread_count: number;
  created_at: string;
};

export type ChatMessage = {
  id: string;
  conversation_id: number;
  sender_id: string;
  sender_name: string | null;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type ConversationHandle = {
  conversation_id: number;
};

const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
};

export const currentUserId = async (): Promise<string | null> => {
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user?.id ?? null;
};

export const fetchConversations = () =>
  rpc<Conversation[]>("get_messaging_conversations", {});

export const openConversation = (listingId: number | null, orderId: string | null) =>
  rpc<ConversationHandle>("get_or_create_conversation", {
    p_listing_id: listingId,
    p_order_id: orderId,
  });

export const fetchMessages = (conversationId: number) =>
  rpc<ChatMessage[]>("get_conversation_messages", { p_conversation_id: conversationId });

export const sendMessage = (
  conversationId: number,
  body: string,
  clientMessageId: string,
) =>
  rpc<ChatMessage>("send_conversation_message", {
    p_conversation_id: conversationId,
    p_body: body,
    p_client_message_id: clientMessageId,
  });

export const markConversationRead = (conversationId: number) =>
  rpc<number>("mark_conversation_read", { p_conversation_id: conversationId });
