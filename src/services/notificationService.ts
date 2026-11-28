import { supabase } from "@/lib/supabase";

export type InAppNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  conversation_id: number | null;
  order_id: string | null;
  read_at: string | null;
  created_at: string;
};

const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
};

export const fetchNotifications = (limit = 50) =>
  rpc<InAppNotification[]>("get_my_notifications", { p_limit: limit });

export const markNotificationRead = (notificationId: string) =>
  rpc<boolean>("mark_notification_read", { p_notification_id: notificationId });

export const markAllNotificationsRead = () =>
  rpc<number>("mark_all_notifications_read", {});

export const notificationIcon = (type: string): string => {
  if (type === "new_message") return "mdi-message-text";
  if (type === "new_order") return "mdi-cart";
  if (type === "order_accepted" || type === "buyer_receipt_confirmed") return "mdi-check-circle";
  if (type === "order_preparing") return "mdi-package-variant-closed";
  if (type === "order_declined" || type === "buyer_cancelled") return "mdi-close-circle";
  if (type.includes("refund")) return "mdi-cash-refund";
  if (type.startsWith("awaiting") || type === "out_for_delivery") return "mdi-truck-delivery";
  if (type === "ready_for_pickup") return "mdi-package-variant-closed";
  if (type === "transaction_completed") return "mdi-check-circle";
  return "mdi-bell";
};

export const notificationColor = (type: string): string => {
  if (type === "new_message") return "primary";
  if (type.includes("cancel") || type.includes("declin") || type.includes("refund")) return "error";
  if (type.includes("complet")) return "success";
  return "info";
};
