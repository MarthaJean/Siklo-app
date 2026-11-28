import type { FulfillmentOrder } from "@/services/ordersService";
import type { OrderEvent } from "@/services/paymentService";

export type TimelineStep = {
  key: string;
  label: string;
  timestamp: string | null;
  state: "complete" | "current" | "upcoming" | "unrecorded";
};

type Stage = { key: string; label: string; event: string; date: keyof FulfillmentOrder };

const deliveryStages: Stage[] = [
  { key: "placed", label: "Order placed", event: "placed", date: "created_at" },
  { key: "accepted", label: "Seller accepted", event: "accepted", date: "accepted_at" },
  { key: "preparing", label: "Preparing order", event: "preparing", date: "preparing_at" },
  { key: "in_transit", label: "Out for delivery", event: "out_for_delivery", date: "dispatched_at" },
  { key: "awaiting_confirmation", label: "Delivered · awaiting confirmation", event: "delivered", date: "delivered_at" },
  { key: "completed", label: "Completed", event: "completed", date: "completed_at" },
];

const pickupStages: Stage[] = [
  ...deliveryStages.slice(0, 3),
  { key: "ready_for_pickup", label: "Ready for pickup", event: "ready_for_pickup", date: "dispatched_at" },
  { key: "awaiting_confirmation", label: "Handed over · awaiting confirmation", event: "handed_over", date: "delivered_at" },
  deliveryStages[5],
];

export const orderTimeline = (order: FulfillmentOrder, events: OrderEvent[] = []): TimelineStep[] => {
  const stages = order.fulfillment_method === "buyer_pickup" ? pickupStages : deliveryStages;
  const closed = order.fulfillment_status === "cancelled" || order.fulfillment_status === "declined";
  const currentIndex = ["pending_acceptance", "pending_coordination"].includes(order.fulfillment_status)
    ? 0
    : stages.findIndex((stage) => stage.key === order.fulfillment_status);
  const eventTime = (name: string) => events.find((event) => event.event === name)?.created_at ?? null;
  const steps = stages.map((stage, index) => {
    const persistedDate = order[stage.date];
    const timestamp = eventTime(stage.event) || (typeof persistedDate === "string" ? persistedDate : null);
    const state: TimelineStep["state"] = index === currentIndex && !closed
      ? "current"
      : timestamp && (closed || currentIndex < 0 || index < currentIndex)
        ? "complete"
        : index > currentIndex && !closed
          ? "upcoming"
          : "unrecorded";
    return { key: stage.key, label: stage.label, timestamp, state };
  });

  if (!closed) return steps;
  const outcome = order.fulfillment_status;
  const recorded = steps.filter((step) => step.timestamp !== null);
  recorded.push({
    key: outcome,
    label: outcome === "declined" ? "Seller declined" : "Order cancelled",
    timestamp: eventTime(outcome) || (outcome === "declined" ? order.declined_at : order.cancelled_at),
    state: "current",
  });
  return recorded;
};

export const paymentTimelineEvents = (events: OrderEvent[] = []) =>
  events.filter((event) => event.event === "cod_collected" || event.event === "payment_refunded");
