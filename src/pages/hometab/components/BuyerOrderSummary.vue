<script setup lang="ts">
import { computed } from "vue";
import { formatPricePhp, formatShortDate } from "@/pages/hometab/utils/helpers";
import { normalizeOrderAmount, orderReference } from "@/services/ordersService";
import type { FulfillmentOrder } from "@/services/ordersService";
import { tx, useI18n } from "@/stores/locale";
import { useProductRatingsStore } from "@/stores/productRatings";
import { availableBuyerActions, paymentMethodLabel, paymentStatusLabel } from "@/services/paymentService";
import type { OrderActionDescriptor, OrderDetails } from "@/services/paymentService";

const props = defineProps<{ order: FulfillmentOrder; details?: OrderDetails | null; detailsUnavailable?: boolean; highlighted?: boolean; actionLoading?: string | null }>();
const emit = defineEmits<{
  (e: "view", order: FulfillmentOrder): void;
  (e: "action", payload: { order: FulfillmentOrder; action: OrderActionDescriptor }): void;
  (e: "chat", order: FulfillmentOrder): void;
}>();
const items = computed(() => props.order.fulfillment_order_items || []);
const { t, orderStatusText, fulfillmentMethodText } = useI18n();
const preview = computed(() => items.value.slice(0, 2));
const ratingsStore = useProductRatingsStore();
const allRated = computed(() => items.value.length > 0 && items.value.every((item) => ratingsStore.getOwnRating(item.listing_id)));
const remaining = computed(() => Math.max(0, items.value.length - preview.value.length));
const payment = computed(() => props.details?.payment ?? null);
const paymentText = computed(() => props.detailsUnavailable || (!props.details && !props.order.is_legacy)
  ? "Payment details unavailable"
  : !payment.value || props.order.is_legacy
    ? "Payment information not recorded"
    : `${tx(paymentMethodLabel(payment.value.payment_method))} · ${tx(paymentStatusLabel(payment.value.status))}`);
const seller = computed(() => props.order.seller_display_name || props.details?.seller_name || "Seller name not recorded");
const canChat = computed(() => !props.order.is_legacy && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(props.order.id));
const actions = computed(() => availableBuyerActions(props.order, payment.value));
const confirmReceipt = computed(() => actions.value.find((action) => action.action === "confirm_receipt"));
const productName = (title: string | null | undefined, id: number) => title?.trim() || `Listing #${id}`;
const statusTone = computed(() => ["cancelled", "declined"].includes(props.order.fulfillment_status) ? "closed"
  : props.order.fulfillment_status === "completed" ? "completed"
    : ["pending_acceptance", "pending_coordination"].includes(props.order.fulfillment_status) ? "pending" : "active");
</script>

<template>
  <article class="order-summary" :class="{ 'order-summary--highlighted': highlighted }" :aria-label="$tx('Order #{reference}', { reference: orderReference(order.id) })">
    <div class="summary-main">
      <div class="summary-top">
        <div><p class="order-kicker">{{ $tx('ORDER #') }}{{ orderReference(order.id) }}</p><time :datetime="order.created_at">{{ formatShortDate(order.created_at) }}</time></div>
        <span class="order-status" :class="`order-status--${statusTone}`"><v-icon icon="mdi-circle-medium" size="13" aria-hidden="true" />{{ orderStatusText(order.fulfillment_status) }}</span>
      </div>
      <p class="seller-line">{{ seller }} <span aria-hidden="true">·</span> {{ fulfillmentMethodText(order.fulfillment_method) }}</p>
      <div class="product-preview">
        <div class="preview-images" aria-hidden="true">
          <div v-for="item in items.slice(0, 3)" :key="item.listing_id" class="preview-image">
            <v-img v-if="item.listings?.image_url" :src="item.listings.image_url" cover />
            <v-icon v-else icon="mdi-package-variant-closed" size="19" />
          </div>
        </div>
        <div class="preview-copy">
          <p v-for="item in preview" :key="item.listing_id">{{ productName(item.listings?.title, item.listing_id) }} <span>× {{ item.quantity }}</span></p>
          <p v-if="remaining" class="remaining">+{{ remaining }} {{ $tx('more') }} {{ remaining === 1 ? 'product' : 'products' }}</p>
          <p v-if="!items.length" class="remaining">{{ $tx('Product details unavailable') }}</p>
        </div>
      </div>
      <p class="summary-meta">{{ $tx(items.length === 1 ? '{count} product' : '{count} products', { count: items.length }) }} <span aria-hidden="true">·</span> {{ $tx(paymentText) }}</p>
    </div>
    <div class="summary-side">
      <div class="summary-price"><span>{{ t("orders.orderTotal") }}</span><strong>{{ formatPricePhp(normalizeOrderAmount(order.total_amount)) }}</strong></div>
      <div class="summary-actions">
        <v-btn variant="outlined" color="primary" size="small" @click="emit('view', order)">{{ order.fulfillment_status === "completed" ? t(allRated ? "ratings.editRating" : "ratings.rateProduct") : t("orders.orderRef", { ref: orderReference(order.id) }) }}</v-btn>
        <v-btn v-if="confirmReceipt" variant="flat" color="primary" class="text-white" size="small" :loading="actionLoading === 'confirm_receipt'" :disabled="Boolean(actionLoading)" @click="emit('action', { order, action: confirmReceipt })">{{ t("orders.confirmReceipt") }}</v-btn>
        <v-btn v-else-if="canChat && !['cancelled', 'declined', 'completed'].includes(order.fulfillment_status)" variant="text" color="primary" size="small" prepend-icon="mdi-message-text" @click="emit('chat', order)">{{ t("orders.contactSeller") }}</v-btn>
      </div>
    </div>
  </article>
</template>

<style scoped>
.order-summary { display: grid; grid-template-columns: minmax(0, 1fr) 190px; gap: 18px; min-height: 158px; padding: 12px 18px; border: 1px solid rgba(var(--v-theme-on-surface), .14); background: rgb(var(--v-theme-surface)); }
.order-summary--highlighted { border-color: rgb(var(--v-theme-primary)); box-shadow: inset 3px 0 0 rgb(var(--v-theme-primary)); }
.summary-main { min-width: 0; }
.summary-top { display: flex; align-items: start; flex-wrap: wrap; gap: 8px 18px; }
.order-kicker { margin: 0 0 2px; color: rgb(var(--v-theme-primary)); font-size: 11px; font-weight: 800; letter-spacing: .08em; }
time, .seller-line, .summary-meta { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.order-status { display: inline-flex; align-items: center; gap: 2px; margin-left: auto; color: rgb(var(--v-theme-primary)); font-size: 12px; font-weight: 700; }
.order-status--pending { color: #906425; }
.order-status--active { color: #315c91; }
.order-status--completed { color: #286745; }
.order-status--closed { color: #a0474b; }
:global(.v-theme--dark .order-summary .order-status--pending) { color: #e9c47d; }
:global(.v-theme--dark .order-summary .order-status--active) { color: #9bc7f1; }
:global(.v-theme--dark .order-summary .order-status--completed) { color: #9bd6ac; }
:global(.v-theme--dark .order-summary .order-status--closed) { color: #efaaa8; }
.seller-line { margin: 5px 0 7px; }
.product-preview { display: flex; align-items: center; gap: 12px; }
.preview-images { display: flex; flex: none; }
.preview-image { display: grid; place-items: center; width: 42px; height: 42px; margin-right: -6px; border: 2px solid rgb(var(--v-theme-surface)); background: rgb(var(--v-theme-surface-variant)); color: rgb(var(--v-theme-primary)); }
.preview-image .v-img { width: 100%; height: 100%; }
.preview-copy { min-width: 0; }
.preview-copy p { overflow: hidden; margin: 1px 0; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; }
.preview-copy span, .preview-copy .remaining { color: rgb(var(--v-theme-on-surface-variant)); font-weight: 400; }
.summary-meta { margin: 7px 0 0; }
.summary-side { display: flex; flex-direction: column; align-items: end; justify-content: space-between; gap: 8px; border-left: 1px solid rgba(var(--v-theme-on-surface), .13); padding-left: 20px; }
.summary-price { display: flex; flex-direction: column; align-items: end; gap: 3px; }
.summary-price span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.summary-price strong { font-size: 18px; white-space: nowrap; }
.summary-actions { display: flex; flex-direction: column; align-items: stretch; gap: 5px; width: 100%; }
.summary-actions :deep(.v-btn) { min-height: 34px; border-radius: 3px; }
@media (max-width: 720px) { .order-summary { grid-template-columns: 1fr; gap: 12px; padding: 15px; } .summary-side { flex-direction: row; align-items: end; gap: 12px; border-left: 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .13); padding: 12px 0 0; } .summary-price { align-items: start; } .summary-actions { width: auto; align-items: end; } }
@media (max-width: 430px) { .order-status { margin-left: 0; } .summary-side { align-items: stretch; flex-direction: column; } .summary-actions { flex-direction: column; align-items: stretch; width: 100%; } .summary-actions :deep(.v-btn) { flex: none; width: 100%; } }
</style>
