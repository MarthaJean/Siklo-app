<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import { formatPricePhp, formatShortDate } from "@/pages/hometab/utils/helpers";
import {
  formatDrivingDuration,
  formatRoadDistance,
  fulfillmentMethodLabel,
  normalizeOrderAmount,
  orderDestinationLine,
  orderDurationMinutes,
  orderReference,
  orderStatusColor,
  orderStatusIcon,
  orderStatusLabel,
  selectedOrderOption,
  vehicleLabel,
} from "@/services/ordersService";
import type { FulfillmentOrder, OrderPerspective } from "@/services/ordersService";
import {
  availableBuyerActions,
  availableSellerActions,
  paymentMethodLabel,
  paymentStatusColor,
  paymentStatusLabel,
} from "@/services/paymentService";
import type { OrderActionDescriptor, OrderDetails } from "@/services/paymentService";

const props = withDefaults(
  defineProps<{
    order: FulfillmentOrder;
    perspective: OrderPerspective;
    pickupLocalities?: Record<number, string>;
    highlighted?: boolean;
    details?: OrderDetails | null;
    actionLoading?: string | null;
  }>(),
  { pickupLocalities: () => ({}), highlighted: false, details: null, actionLoading: null },
);

const emit = defineEmits<{
  (e: "action", payload: { order: FulfillmentOrder; action: OrderActionDescriptor }): void;
}>();

const router = useRouter();
const canChat = computed(
  () => !props.order.is_legacy && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(props.order.id),
);
const openOrderChat = () => {
  void router.push({ path: "/chat", query: { order: props.order.id } });
};

const selectedOption = computed(() => selectedOrderOption(props.order));
const vehicleType = computed(() =>
  props.order.fulfillment_method === "seller_delivery"
    ? vehicleLabel(selectedOption.value?.vehicle_type)
    : "",
);
const duration = computed(() =>
  props.order.fulfillment_method === "buyer_pickup"
    ? ""
    : formatDrivingDuration(orderDurationMinutes(props.order)),
);
const destination = computed(() => orderDestinationLine(props.order));
const items = computed(() => props.order.fulfillment_order_items || []);
const sellerPickupLabels = computed(() => {
  const labels = items.value
    .map((item) => props.pickupLocalities[Number(item.listing_id)])
    .filter((label): label is string => Boolean(label));
  return [...new Set(labels)].join("; ");
});
const partyLabel = computed(() =>
  props.perspective === "buyer" ? "Seller" : "Buyer",
);
const partyName = computed(() => {
  const snapshotName =
    props.perspective === "buyer"
      ? props.order.seller_display_name
      : props.order.buyer_display_name;
  const detailName =
    props.perspective === "buyer"
      ? props.details?.seller_name
      : props.details?.buyer_name;
  return snapshotName || detailName || `#${orderReference(props.perspective === "buyer" ? props.order.seller_id : props.order.buyer_id)}`;
});
const itemTitle = (title: string | null | undefined, listingId: number) =>
  title?.trim() || `Listing #${listingId}`;

const payment = computed(() => props.details?.payment ?? null);
const isLegacy = computed(() => props.order.is_legacy || props.details?.is_legacy === true);
const paymentStatus = computed(() => (isLegacy.value ? "not_recorded" : payment.value?.status ?? null));
const isCod = computed(() => payment.value?.payment_method === "cod");
const codBalanceDue = computed(() =>
  isCod.value && !props.order.cod_collected_at && !["cancelled", "declined"].includes(props.order.fulfillment_status)
    ? normalizeOrderAmount(payment.value?.outstanding_balance)
    : 0,
);
const codBalanceDisplayAmount = computed(() => {
  if (!isCod.value || !payment.value) return 0;
  if (!props.order.cod_collected_at) return codBalanceDue.value;
  return Math.max(
    0,
    normalizeOrderAmount(payment.value.total_amount) -
      normalizeOrderAmount(payment.value.required_initial_amount),
  );
});

const actions = computed(() =>
  props.perspective === "seller"
    ? availableSellerActions(props.order, payment.value)
    : availableBuyerActions(props.order, payment.value),
);

const timeline = computed(() => props.details?.events ?? []);
const eventLabel = (event: string): string => {
  const labels: Record<string, string> = {
    placed: "Order placed",
    accepted: "Seller accepted",
    declined: "Seller declined",
    preparing: "Preparing order",
    out_for_delivery: "Out for delivery",
    ready_for_pickup: "Ready for pickup",
    delivered: "Delivered — awaiting confirmation",
    handed_over: "Handed over — awaiting confirmation",
    cod_collected: "COD balance collected (simulated)",
    cancelled: "Buyer cancelled",
    completed: "Completed",
    payment_refunded: "Simulated refund recorded",
  };
  return labels[event] ?? event;
};
const eventIcon = (event: string): string => {
  const icons: Record<string, string> = {
    placed: "mdi-receipt-text-outline",
    accepted: "mdi-clipboard-check-outline",
    declined: "mdi-close-circle-outline",
    preparing: "mdi-package-variant-closed",
    out_for_delivery: "mdi-truck-outline",
    ready_for_pickup: "mdi-map-marker-outline",
    delivered: "mdi-truck-check-outline",
    handed_over: "mdi-hand-back-right-outline",
    cod_collected: "mdi-cash-check",
    cancelled: "mdi-close-circle-outline",
    completed: "mdi-check-circle-outline",
    payment_refunded: "mdi-cash-refund",
  };
  return icons[event] ?? "mdi-circle-small";
};
const formatEventTime = (value: string) =>
  new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
</script>

<template>
  <v-card
    class="order-card"
    :class="{ 'order-card--highlighted': highlighted }"
    variant="outlined"
  >
    <v-card-text class="pa-4 pa-md-5">
      <div class="d-flex align-start justify-space-between flex-wrap ga-2 mb-3">
        <div>
          <div class="text-caption text-medium-emphasis">Order reference</div>
          <div class="text-subtitle-1 font-weight-bold order-reference">#{{ orderReference(order.id) }}</div>
        </div>
        <div class="d-flex align-center flex-wrap ga-2">
          <v-chip :color="orderStatusColor(order.fulfillment_status)" variant="tonal" size="small">
            <v-icon :icon="orderStatusIcon(order.fulfillment_status)" size="14" class="me-1" />
            {{ orderStatusLabel(order.fulfillment_status) }}
          </v-chip>
          <span class="text-caption text-medium-emphasis">{{ formatShortDate(order.created_at) }}</span>
        </div>
      </div>

      <v-divider class="mb-3" />

      <div class="order-items mb-3">
        <div
          v-for="item in items"
          :key="item.listing_id"
          class="order-item d-flex align-center justify-space-between flex-wrap ga-2 py-1"
        >
          <div class="d-flex align-center ga-3">
            <v-avatar size="34" color="primary" variant="tonal">
              <v-icon icon="mdi-package-variant-closed" size="18" />
            </v-avatar>
            <div>
              <div class="text-body-2 font-weight-semibold">
                {{ itemTitle(item.listings?.title, item.listing_id) }}
              </div>
              <div class="text-caption text-medium-emphasis">
                {{ item.quantity }} × {{ formatPricePhp(normalizeOrderAmount(item.unit_price)) }}
              </div>
            </div>
          </div>
          <div class="text-body-2 font-weight-semibold">
            {{ formatPricePhp(normalizeOrderAmount(item.unit_price) * item.quantity) }}
          </div>
        </div>
        <div v-if="!items.length" class="text-body-2 text-medium-emphasis py-2">
          Item details are not available yet. Refresh My Orders to try again.
        </div>
      </div>

      <v-divider class="mb-3" />

      <v-row dense class="order-facts">
        <v-col cols="12" sm="6">
          <div class="fact">
            <v-icon icon="mdi-account-outline" size="16" class="me-1" />{{ partyLabel }}: <strong class="ms-1">{{ partyName }}</strong>
          </div>
          <div v-if="perspective === 'buyer' && sellerPickupLabels" class="fact">
            <v-icon icon="mdi-map-marker-outline" size="16" class="me-1" />Pickup locality: {{ sellerPickupLabels }}
          </div>
          <div class="fact">
            <v-icon icon="mdi-truck-delivery-outline" size="16" class="me-1" />Delivery method: {{ fulfillmentMethodLabel(order) }}
          </div>
          <div v-if="vehicleType" class="fact">
            <v-icon icon="mdi-car-outline" size="16" class="me-1" />Vehicle: {{ vehicleType }}
          </div>
        </v-col>
        <v-col cols="12" sm="6">
          <div class="fact">
            <v-icon icon="mdi-map-marker-radius-outline" size="16" class="me-1" />Destination: {{ destination || "Not available" }}
          </div>
          <div v-if="order.delivery_instructions" class="fact">
            <v-icon icon="mdi-note-text-outline" size="16" class="me-1" />Instructions: {{ order.delivery_instructions }}
          </div>
          <div class="fact">
            <v-icon icon="mdi-routes" size="16" class="me-1" />Road distance: {{ formatRoadDistance(order.road_distance_km) }}
          </div>
          <div v-if="duration" class="fact">
            <v-icon icon="mdi-clock-outline" size="16" class="me-1" />Estimated driving time: {{ duration }}
          </div>
        </v-col>
      </v-row>

      <v-divider class="my-3" />

      <div class="d-flex flex-column ga-1">
        <div class="d-flex justify-space-between text-body-2">
          <span class="text-medium-emphasis">Goods subtotal</span>
          <span class="font-weight-medium">{{ formatPricePhp(normalizeOrderAmount(order.goods_subtotal)) }}</span>
        </div>
        <div class="d-flex justify-space-between text-body-2">
          <span class="text-medium-emphasis">Transportation fee</span>
          <span class="font-weight-medium">{{ formatPricePhp(normalizeOrderAmount(order.delivery_fee)) }}</span>
        </div>
        <div class="d-flex justify-space-between text-subtitle-1 font-weight-bold mt-1">
          <span>Total order amount</span>
          <span>{{ formatPricePhp(normalizeOrderAmount(order.total_amount)) }}</span>
        </div>
      </div>

      <v-divider class="my-3" />

      <!-- Simulated payment summary -->
      <div class="payment-summary">
        <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-2">
          <span class="d-flex align-center ga-1 text-body-2 font-weight-bold">
            <v-icon :icon="isCod ? 'mdi-cash' : 'mdi-wallet-outline'" size="18" />
            {{ isLegacy ? "Payment" : paymentMethodLabel(payment?.payment_method) }}
          </span>
          <v-chip :color="paymentStatusColor(paymentStatus)" variant="tonal" size="x-small">
            {{ paymentStatusLabel(paymentStatus) }}
          </v-chip>
        </div>
        <template v-if="!isLegacy && payment">
          <div class="d-flex justify-space-between text-body-2">
            <span class="text-medium-emphasis">Simulated amount paid</span>
            <span class="font-weight-medium">{{ formatPricePhp(normalizeOrderAmount(payment.paid_amount)) }}</span>
          </div>
          <div v-if="isCod" class="d-flex justify-space-between text-body-2">
            <span class="text-medium-emphasis">Down payment (20%)</span>
            <span class="font-weight-medium">{{ formatPricePhp(normalizeOrderAmount(payment.required_initial_amount)) }}</span>
          </div>
          <div v-if="isCod" class="d-flex justify-space-between text-body-2">
            <span class="text-medium-emphasis">{{ order.cod_collected_at ? "COD balance collected (simulated)" : "Outstanding COD balance" }}</span>
            <span class="font-weight-medium">{{ formatPricePhp(codBalanceDisplayAmount) }}</span>
          </div>
        </template>
        <div v-else class="text-caption text-medium-emphasis">
          This order was placed before simulated payments existed. No payment was recorded.
        </div>
      </div>

      <!-- Decline / cancellation reason -->
      <v-alert
        v-if="order.decline_reason || order.cancellation_reason"
        type="error"
        variant="tonal"
        density="compact"
        class="mt-3"
      >
        {{ order.decline_reason ? `Declined: ${order.decline_reason}` : `Cancelled: ${order.cancellation_reason}` }}
      </v-alert>

      <!-- Compact status timeline -->
      <div v-if="timeline.length" class="order-timeline mt-3">
        <div class="text-caption font-weight-bold text-medium-emphasis mb-1">Status history</div>
        <div
          v-for="(event, index) in timeline"
          :key="index"
          class="timeline-row d-flex align-center ga-2"
        >
          <v-icon :icon="eventIcon(event.event)" size="15" :color="index === timeline.length - 1 ? 'primary' : undefined" />
          <span class="text-caption flex-grow-1">{{ eventLabel(event.event) }}</span>
          <span class="text-caption text-medium-emphasis">{{ formatEventTime(event.created_at) }}</span>
        </div>
      </div>

      <!-- State-appropriate actions -->
      <div v-if="actions.length" class="d-flex flex-wrap ga-2 mt-4">
        <v-btn
          v-for="action in actions"
          :key="action.action"
          :color="action.color"
          :prepend-icon="action.icon"
          variant="tonal"
          size="small"
          :loading="actionLoading === action.action"
          :disabled="actionLoading !== null && actionLoading !== action.action"
          @click="emit('action', { order, action })"
        >
          {{ action.label }}
        </v-btn>
      </div>
      <div
        v-if="perspective === 'buyer' && order.fulfillment_status === 'awaiting_confirmation' && isCod && !order.cod_collected_at && !isLegacy"
        class="text-caption text-medium-emphasis mt-2"
      >
        <v-icon icon="mdi-information-outline" size="14" class="me-1" />Waiting for the Seller to record the simulated COD balance collection before you confirm receipt.
      </div>

      <div v-if="canChat" class="mt-3">
        <v-btn
          variant="outlined"
          color="primary"
          size="small"
          prepend-icon="mdi-message-text-outline"
          @click="openOrderChat"
        >
          Coordinate delivery
        </v-btn>
      </div>
      <slot />
    </v-card-text>
  </v-card>
</template>

<style scoped>
.order-card {
  border-radius: 14px !important;
  background: rgb(var(--v-theme-surface));
  border-color: rgba(var(--v-theme-on-surface), 0.12) !important;
}
.order-card--highlighted {
  border-color: rgb(var(--v-theme-primary)) !important;
  box-shadow: 0 0 0 1px rgb(var(--v-theme-primary));
}
.order-reference {
  letter-spacing: 0.04em;
}
.order-item + .order-item {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.fact {
  display: flex;
  align-items: flex-start;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.82rem;
  line-height: 1.45;
  margin-bottom: 5px;
}
.fact .v-icon {
  flex: 0 0 auto;
  margin-top: 1px;
}
.timeline-row {
  padding: 2px 0;
  border-left: 2px solid rgba(var(--v-theme-primary), 0.2);
  padding-left: 8px;
}
</style>
