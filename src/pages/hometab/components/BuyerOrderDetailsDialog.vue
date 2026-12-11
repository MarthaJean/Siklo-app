<script setup lang="ts">
import { computed, ref } from "vue";
import { useDisplay } from "vuetify";
import { formatPricePhp, formatShortDate } from "@/pages/hometab/utils/helpers";
import OrderFulfillmentTimeline from "@/pages/hometab/components/OrderFulfillmentTimeline.vue";
import RateProductDialog from "@/components/ratings/RateProductDialog.vue";
import { useProductRatingsStore } from "@/stores/productRatings";
import { useI18n } from "@/stores/locale";
import { availableBuyerActions, paymentMethodLabel, paymentStatusLabel } from "@/services/paymentService";
import type { OrderActionDescriptor, OrderDetails } from "@/services/paymentService";
import {
  formatDrivingDuration, formatRoadDistance, normalizeOrderAmount,
  orderDestinationLine, orderDurationMinutes, orderReference, selectedOrderOption, vehicleLabel,
} from "@/services/ordersService";
import type { FulfillmentOrder, OrderItem, PublicPickupLocalities } from "@/services/ordersService";

const props = defineProps<{
  modelValue: boolean;
  order: FulfillmentOrder | null;
  details?: OrderDetails | null;
  detailsUnavailable?: boolean;
  pickupLocalities?: PublicPickupLocalities;
  actionLoading?: string | null;
}>();
const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "action", payload: { order: FulfillmentOrder; action: OrderActionDescriptor }): void;
  (e: "chat", order: FulfillmentOrder): void;
}>();
const { smAndDown } = useDisplay();
const ratingsStore = useProductRatingsStore();
const { t, orderStatusText, fulfillmentMethodText } = useI18n();
const rateDialogOpen = ref(false);
const ratingTargetItem = ref<OrderItem | null>(null);
const open = computed({ get: () => props.modelValue, set: (value: boolean) => emit("update:modelValue", value) });
const items = computed(() => props.order?.fulfillment_order_items || []);
const isCompletedOrder = computed(() => String(props.order?.fulfillment_status || "").toLowerCase() === "completed");
const openRateDialog = (item: OrderItem) => {
  ratingTargetItem.value = item;
  rateDialogOpen.value = true;
};
const ownRatingFor = (listingId: number) => ratingsStore.getOwnRating(listingId);
const payment = computed(() => props.details?.payment ?? null);
const isCod = computed(() => payment.value?.payment_method === "cod");
const actions = computed(() => props.order ? availableBuyerActions(props.order, payment.value) : []);
const canChat = computed(() => Boolean(props.order && !props.order.is_legacy && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(props.order.id)));
const seller = computed(() => props.order?.seller_display_name || props.details?.seller_name || "Seller name not recorded");
const pickupLabels = computed(() => [...new Set(items.value.map((item) => props.pickupLocalities?.[item.listing_id]).filter((label): label is string => Boolean(label)))]);
const vehicle = computed(() => vehicleLabel(props.order ? selectedOrderOption(props.order)?.vehicle_type : null));
const duration = computed(() => props.order ? formatDrivingDuration(orderDurationMinutes(props.order)) : "Not available");
const collectedBalance = computed(() => payment.value
  ? Math.max(0, normalizeOrderAmount(payment.value.total_amount) - normalizeOrderAmount(payment.value.required_initial_amount))
  : 0);
const productName = (title: string | null | undefined, id: number) => title?.trim() || `Listing #${id}`;
const dateLabel = (value: string) => new Date(value).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
</script>

<template>
  <v-dialog v-model="open" location="right" content-class="buyer-order-detail-overlay" :fullscreen="smAndDown" :max-width="smAndDown ? undefined : 680" scrollable :aria-label="$tx('Order details')">
    <v-card v-if="order" class="buyer-order-detail" variant="flat">
      <header class="detail-header">
        <div><p class="detail-kicker">{{ t("orders.detailsKicker") }}</p><h2>{{ t("orders.orderRef", { ref: orderReference(order.id) }) }}</h2><p>{{ formatShortDate(order.created_at) }} <span aria-hidden="true">·</span> {{ orderStatusText(order.fulfillment_status) }}</p></div>
        <v-btn icon="mdi-close" variant="text" :aria-label="t('common.close')" @click="open = false" />
      </header>
      <v-card-text class="detail-scroll">
        <OrderFulfillmentTimeline :order="order" :events="details?.events" :details-unavailable="detailsUnavailable" />

        <section class="detail-section" aria-labelledby="detail-products"><h3 id="detail-products">{{ t("orders.purchasedProducts") }}</h3>
          <div v-for="item in items" :key="item.listing_id" class="detail-product">
            <div class="product-image"><v-img v-if="item.listings?.image_url" :src="item.listings.image_url" :alt="productName(item.listings?.title, item.listing_id)" cover /><v-icon v-else icon="mdi-package-variant-closed" size="23" aria-hidden="true" /></div>
            <div class="product-copy">
              <strong>{{ productName(item.listings?.title, item.listing_id) }}</strong>
              <span>{{ item.quantity }} × {{ formatPricePhp(normalizeOrderAmount(item.unit_price)) }}</span>
              <div v-if="isCompletedOrder" class="product-rating-row">
                <span v-if="ownRatingFor(item.listing_id)" class="rated-pill">
                  {{ t("ratings.ratedBadge", { rating: ownRatingFor(item.listing_id)?.rating }) }}
                </span>
                <v-btn
                  size="x-small"
                  :variant="ownRatingFor(item.listing_id) ? 'outlined' : 'flat'"
                  color="primary"
                  :class="ownRatingFor(item.listing_id) ? '' : 'text-white'"
                  prepend-icon="mdi-star-outline"
                  @click="openRateDialog(item)"
                >
                  {{ ownRatingFor(item.listing_id) ? t("ratings.editRating") : t("ratings.rateProduct") }}
                </v-btn>
              </div>
            </div>
            <strong>{{ formatPricePhp(normalizeOrderAmount(item.unit_price) * item.quantity) }}</strong>
          </div>
          <p v-if="!items.length" class="muted">{{ $tx('Product details are unavailable. Refresh your orders to try again.') }}</p>
        </section>

        <section class="detail-section" aria-labelledby="detail-seller"><h3 id="detail-seller">{{ t("orders.seller") }}</h3><p>{{ seller }}</p><p v-if="pickupLabels.length" class="muted">{{ t("marketplace.pickupAreaHeading") }}: {{ pickupLabels.join('; ') }}</p></section>

        <section class="detail-section" aria-labelledby="detail-delivery"><h3 id="detail-delivery">{{ t("orders.deliveryTransport") }}</h3>
          <dl class="detail-facts"><div><dt>{{ $tx('Method') }}</dt><dd>{{ fulfillmentMethodText(order.fulfillment_method) }}</dd></div><div><dt>{{ $tx('Destination') }}</dt><dd>{{ orderDestinationLine(order) || t('common.notRecorded') }}</dd></div><div v-if="order.delivery_instructions"><dt>{{ $tx('Instructions') }}</dt><dd>{{ order.delivery_instructions }}</dd></div><div v-if="order.fulfillment_method !== 'buyer_pickup'"><dt>{{ t("cart.quotedRoadDistance") }}</dt><dd>{{ formatRoadDistance(order.road_distance_km) }}</dd></div><div v-if="order.fulfillment_method !== 'buyer_pickup' && duration !== 'Not available'"><dt>{{ t("cart.estimatedDrive") }}</dt><dd>{{ duration }}</dd></div><div v-if="vehicle"><dt>{{ t("cart.deliveryVehicle") }}</dt><dd>{{ vehicle }}</dd></div></dl>
        </section>

        <section class="detail-section" aria-labelledby="detail-payment"><h3 id="detail-payment">{{ t("orders.payment") }}</h3>
          <p v-if="detailsUnavailable || (!details && !order.is_legacy)" class="muted">{{ $tx('Payment details are temporarily unavailable. Refresh your orders to try again.') }}</p>
          <p v-else-if="!payment || order.is_legacy" class="muted">{{ $tx('Payment information not recorded.') }}</p>
          <template v-else>
            <p class="payment-method">{{ $tx(paymentMethodLabel(payment.payment_method)) }} <span>· {{ $tx(paymentStatusLabel(payment.status)) }}</span></p>
            <p class="muted">{{ t("cart.paymentSimulatedNote") }}</p>
            <dl class="detail-facts"><div v-if="isCod"><dt>{{ $tx('Required 20% down payment') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(payment.required_initial_amount)) }}</dd></div><div><dt>{{ $tx('Simulated amount paid') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(payment.paid_amount)) }}</dd></div><div v-if="isCod"><dt>{{ order.cod_collected_at ? $tx('COD balance collected (simulated)') : $tx('Remaining COD balance') }}</dt><dd>{{ formatPricePhp(order.cod_collected_at ? collectedBalance : normalizeOrderAmount(payment.outstanding_balance)) }}</dd></div><div v-if="payment.refunded_at"><dt>{{ $tx('Simulated refund recorded') }}</dt><dd>{{ dateLabel(payment.refunded_at) }}</dd></div></dl>
          </template>
        </section>

        <section class="detail-section" aria-labelledby="detail-finances"><h3 id="detail-finances">{{ t("orders.orderTotal") }}</h3>
          <dl class="detail-facts"><div><dt>{{ t("cart.goodsSubtotal") }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(order.goods_subtotal)) }}</dd></div><div><dt>{{ t("cart.transportation") }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(order.delivery_fee)) }}</dd></div><div class="grand-total"><dt>{{ t("cart.orderTotal") }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(order.total_amount)) }}</dd></div></dl>
        </section>

        <p v-if="order.cancellation_reason || order.decline_reason" class="outcome-note">{{ order.decline_reason ? $tx('Seller declined: {reason}', { reason: order.decline_reason }) : $tx('Cancelled: {reason}', { reason: order.cancellation_reason }) }}</p>
        <p v-if="order.fulfillment_status === 'awaiting_confirmation' && isCod && !order.cod_collected_at && !order.is_legacy" class="muted">{{ $tx('The Seller must record the simulated COD balance collection before receipt can be confirmed.') }}</p>
      </v-card-text>
      <footer class="detail-actions">
        <v-btn v-if="canChat" variant="outlined" color="primary" prepend-icon="mdi-message-text" @click="emit('chat', order)">{{ t("orders.contactSeller") }}</v-btn>
        <v-btn v-for="action in actions" :key="action.action" :color="action.action === 'cancel' ? 'error' : 'primary'" :variant="action.action === 'cancel' ? 'text' : 'flat'" :loading="actionLoading === action.action" :disabled="Boolean(actionLoading)" :prepend-icon="action.icon" @click="emit('action', { order, action })">{{ $tx(action.label) }}</v-btn>
      </footer>
    </v-card>

    <RateProductDialog
      v-model="rateDialogOpen"
      :listing-id="ratingTargetItem?.listing_id ?? null"
      :order-id="order?.id ?? null"
      :product-title="ratingTargetItem ? productName(ratingTargetItem.listings?.title, ratingTargetItem.listing_id) : ''"
      :product-image="ratingTargetItem?.listings?.image_url ?? null"
      :existing-rating="ratingTargetItem ? ownRatingFor(ratingTargetItem.listing_id) : null"
    />
  </v-dialog>
</template>

<style scoped>
:global(.buyer-order-detail-overlay) { position: fixed !important; top: 0 !important; right: 0 !important; bottom: 0 !important; left: auto !important; width: min(680px, 100vw) !important; max-height: 100dvh !important; margin: 0 !important; }
.buyer-order-detail { display: flex; flex-direction: column; width: 100%; height: 100dvh; border-radius: 0 !important; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); }
.detail-header { display: flex; align-items: start; justify-content: space-between; gap: 12px; padding: 16px 25px 12px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .14); }
.detail-kicker { margin: 0 0 5px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .11em; }
.detail-header h2 { margin: 0; font-family: Georgia, serif; font-size: 29px; font-weight: 400; }
.detail-header p:not(.detail-kicker) { margin: 5px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.detail-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 23px 25px !important; }
.detail-section { margin-top: 25px; padding-top: 20px; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); }
.detail-section h3 { margin: 0 0 13px; font-family: Georgia, serif; font-size: 23px; font-weight: 400; }
.detail-section p { margin: 0 0 7px; font-size: 13px; }
.muted { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px !important; }
.detail-product { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .09); font-size: 13px; }
.product-image { flex: none; display: grid; place-items: center; width: 54px; height: 54px; background: rgb(var(--v-theme-surface-variant)); color: rgb(var(--v-theme-primary)); }
.product-image .v-img { width: 100%; height: 100%; }
.product-copy { display: flex; flex: 1; flex-direction: column; gap: 4px; min-width: 0; }
.product-copy strong { overflow-wrap: anywhere; }
.product-copy span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.product-rating-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
.rated-pill { padding: 2px 7px; border-radius: 2px; background: rgba(199, 139, 27, 0.14); color: #8a5d07; font-size: 11px !important; font-weight: 700; }
.detail-product > strong { white-space: nowrap; }
.detail-facts { margin: 0; }
.detail-facts > div { display: flex; justify-content: space-between; gap: 18px; padding: 6px 0; font-size: 13px; }
.detail-facts dt { color: rgb(var(--v-theme-on-surface-variant)); }
.detail-facts dd { margin: 0; max-width: 65%; text-align: right; overflow-wrap: anywhere; }
.detail-facts .grand-total { margin-top: 8px; padding-top: 13px; border-top: 1px solid rgba(var(--v-theme-on-surface), .16); font-weight: 700; }
.grand-total dt { color: rgb(var(--v-theme-on-surface)); }
.grand-total dd { font-size: 19px; }
.payment-method { font-weight: 700; }
.payment-method span { color: rgb(var(--v-theme-on-surface-variant)); font-weight: 400; }
.outcome-note { margin: 20px 0 0; padding: 12px; border-left: 3px solid rgb(var(--v-theme-error)); background: rgba(var(--v-theme-error), .08); font-size: 13px; }
.detail-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; padding: 13px 25px; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); background: rgb(var(--v-theme-surface)); }
.detail-actions :deep(.v-btn) { min-height: 42px; border-radius: 3px; }
@media (max-width: 600px) { :global(.buyer-order-detail-overlay) { width: 100vw !important; } .detail-header { padding: 17px 16px 13px; } .detail-scroll { padding: 18px 16px !important; } .detail-actions { padding: 12px 16px; } .detail-actions :deep(.v-btn) { flex: 1; } }
</style>
