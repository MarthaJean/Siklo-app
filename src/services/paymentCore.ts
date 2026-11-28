/**
 * Pure payment/state-machine helpers shared by the UI and tests.
 * The server (SQL RPCs) remains authoritative; these mirror its rules so the
 * UI only offers valid actions and consistent amounts.
 */

export type PaymentMethod = "ewallet" | "cod";

export type OrderPaymentSummary = {
  payment_method: PaymentMethod;
  is_simulation: boolean;
  total_amount: number | string;
  required_initial_amount: number | string;
  paid_amount: number | string;
  outstanding_balance: number | string;
  payment_reference: string | null;
  status: string;
  paid_at: string | null;
  refunded_at: string | null;
};

/** Server-authoritative 20% COD split, in integer centavos (mirrors the SQL). */
export const computeCodSplit = (total: number) => {
  const totalCentavos = Math.round(total * 100);
  const depositCentavos = Math.round(totalCentavos * 0.2);
  return {
    total: totalCentavos / 100,
    deposit: depositCentavos / 100,
    balance: (totalCentavos - depositCentavos) / 100,
  };
};

export const paymentMethodLabel = (method?: PaymentMethod | string | null): string =>
  method === "ewallet" ? "E-Wallet — QR Payment" : method === "cod" ? "Cash on Delivery" : "Not recorded";

export const paymentStatusLabel = (status?: string | null): string => {
  const labels: Record<string, string> = {
    pending_payment: "Pending payment",
    down_payment_recorded: "Down payment recorded (simulated)",
    fully_paid: "Fully paid (simulated)",
    voided: "Voided (simulated)",
    refunded: "Refunded (simulated)",
    not_recorded: "Legacy — payment not recorded",
  };
  return status ? labels[status] ?? status : "Not recorded";
};

export const paymentStatusColor = (status?: string | null): string => {
  const colors: Record<string, string> = {
    pending_payment: "warning",
    down_payment_recorded: "info",
    fully_paid: "success",
    voided: "default",
    refunded: "secondary",
    not_recorded: "default",
  };
  return status ? colors[status] ?? "default" : "default";
};

export type SellerOrderAction =
  | "accept"
  | "decline"
  | "start_preparing"
  | "mark_out_for_delivery"
  | "mark_ready_for_pickup"
  | "mark_delivered"
  | "mark_handed_over"
  | "record_cod_collection";

export type BuyerOrderAction = "cancel" | "confirm_receipt";

export type OrderActionDescriptor = {
  action: SellerOrderAction | BuyerOrderAction;
  label: string;
  icon: string;
  color: string;
  requiresReason?: boolean;
};

type ActionOrder = {
  fulfillment_status: string;
  fulfillment_method: string;
  is_legacy: boolean;
  cod_collected_at: string | null;
};

/** Mirrors the server state machine; the server remains authoritative. */
export const availableSellerActions = (
  order: ActionOrder,
  payment: OrderPaymentSummary | null,
): OrderActionDescriptor[] => {
  const actions: OrderActionDescriptor[] = [];
  const status = order.fulfillment_status;
  const pickup = order.fulfillment_method === "buyer_pickup";
  if (status === "pending_acceptance" || status === "pending_coordination") {
    actions.push(
      { action: "accept", label: "Accept Order", icon: "mdi-clipboard-check-outline", color: "primary" },
      { action: "decline", label: "Decline Order", icon: "mdi-close-circle-outline", color: "error", requiresReason: true },
    );
  } else if (status === "accepted") {
    actions.push({ action: "start_preparing", label: "Start Preparing", icon: "mdi-package-variant-closed", color: "primary" });
  } else if (status === "preparing") {
    actions.push(
      pickup
        ? { action: "mark_ready_for_pickup", label: "Mark Ready for Pickup", icon: "mdi-map-marker-outline", color: "primary" }
        : { action: "mark_out_for_delivery", label: "Mark Out for Delivery", icon: "mdi-truck-outline", color: "primary" },
    );
  } else if (status === "in_transit" && !pickup) {
    actions.push({ action: "mark_delivered", label: "Mark Delivered", icon: "mdi-truck-check-outline", color: "primary" });
  } else if (status === "ready_for_pickup" && pickup) {
    actions.push({ action: "mark_handed_over", label: "Mark Handed Over", icon: "mdi-hand-back-right-outline", color: "primary" });
  } else if (
    status === "awaiting_confirmation" &&
    !order.is_legacy &&
    payment?.payment_method === "cod" &&
    !order.cod_collected_at
  ) {
    actions.push({ action: "record_cod_collection", label: "Record COD Collection", icon: "mdi-cash-check", color: "secondary" });
  }
  return actions;
};

export const availableBuyerActions = (
  order: ActionOrder,
  payment: OrderPaymentSummary | null,
): OrderActionDescriptor[] => {
  const actions: OrderActionDescriptor[] = [];
  if (order.fulfillment_status === "pending_acceptance" || order.fulfillment_status === "pending_coordination") {
    actions.push({ action: "cancel", label: "Cancel Order", icon: "mdi-close-circle-outline", color: "error", requiresReason: true });
  } else if (order.fulfillment_status === "awaiting_confirmation") {
    const codPending =
      !order.is_legacy && payment?.payment_method === "cod" && !order.cod_collected_at;
    if (!codPending) {
      actions.push({ action: "confirm_receipt", label: "Confirm Receipt", icon: "mdi-check-circle-outline", color: "success" });
    }
  }
  return actions;
};