import type { InAppNotification } from "@/services/notificationService";

export const notificationDestination = (item: Pick<InAppNotification, "conversation_id" | "order_id">, isSeller: boolean) => {
  if (item.conversation_id) return { path: "/chat", query: { conversation: String(item.conversation_id) } };
  if (item.order_id) return isSeller
    ? { path: "/mylistings", query: { section: "transactions" } }
    : { path: "/orders", query: { order: item.order_id } };
  return null;
};
