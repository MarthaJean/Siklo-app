import { supabase } from "@/lib/supabase";
import type { CheckoutItem, DeliveryDestination, DeliverySelection } from "@/services/deliveryService";
import type { BuyerOrderAction, OrderPaymentSummary, PaymentMethod, SellerOrderAction } from "@/services/paymentCore";

export {
  computeCodSplit,
  paymentMethodLabel,
  paymentStatusLabel,
  paymentStatusColor,
  availableSellerActions,
  availableBuyerActions,
} from "@/services/paymentCore";
export type {
  PaymentMethod,
  OrderPaymentSummary,
  OrderActionDescriptor,
  SellerOrderAction,
  BuyerOrderAction,
} from "@/services/paymentCore";

export type CheckoutPaymentSession = {
  payment_id: string;
  payment_reference: string;
  payment_method: PaymentMethod;
  total_amount: number | string;
  required_amount: number | string;
  outstanding_balance: number | string;
  qr_payload: string;
  expires_at: string;
  status: string;
};

export type SimulatedPaymentResult = {
  payment_id: string;
  status: string;
  paid_amount: number | string;
  outstanding_balance: number | string;
  already_recorded: boolean;
};

export type OrderEvent = {
  event: string;
  actor_role: "buyer" | "seller" | "system";
  note: string | null;
  created_at: string;
};

export type OrderDetails = {
  order_id: string;
  buyer_name: string | null;
  seller_name: string | null;
  is_legacy: boolean;
  payment: OrderPaymentSummary | null;
  cod_collected_at: string | null;
  events: OrderEvent[];
};

const rpc = async <T>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
};

const asNumber = (value: number | string | null | undefined): number =>
  value === null || value === undefined ? 0 : Number(value);

export const sessionRequiredAmount = (session: CheckoutPaymentSession): number =>
  asNumber(session.required_amount);

export const createCheckoutPayment = (
  destination: DeliveryDestination,
  items: CheckoutItem[],
  selections: DeliverySelection[],
  requestId: string,
  paymentMethod: PaymentMethod,
) =>
  rpc<CheckoutPaymentSession>("create_checkout_payment", {
    p_destination: destination,
    p_items: items,
    p_selections: selections,
    p_request_id: requestId,
    p_payment_method: paymentMethod,
  });

export const simulateCheckoutPayment = (paymentReference: string) =>
  rpc<SimulatedPaymentResult>("simulate_checkout_payment", { p_payment_reference: paymentReference });

export const fetchOrderDetails = async (
  orderIds: string[],
): Promise<Record<string, OrderDetails>> => {
  const ids = [...new Set(orderIds.filter(Boolean))];
  if (!ids.length) return {};
  const rows = await rpc<OrderDetails[]>("get_order_details", { p_order_ids: ids });
  return Object.fromEntries((rows || []).map((row) => [row.order_id, row]));
};

export const sellerOrderAction = (orderId: string, action: SellerOrderAction, reason?: string) =>
  rpc<unknown>("seller_order_action", { p_order_id: orderId, p_action: action, p_reason: reason ?? null });

export const buyerOrderAction = (orderId: string, action: BuyerOrderAction, reason?: string) =>
  rpc<unknown>("buyer_order_action", { p_order_id: orderId, p_action: action, p_reason: reason ?? null });