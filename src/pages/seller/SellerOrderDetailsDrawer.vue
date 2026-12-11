<script setup lang="ts">
import { computed } from "vue";
import { useRouter } from "vue-router";
import OrderFulfillmentTimeline from "@/pages/hometab/components/OrderFulfillmentTimeline.vue";
import { formatPricePhp, formatShortDate } from "@/pages/hometab/utils/helpers";
import {
  formatDrivingDuration, formatRoadDistance, fulfillmentMethodLabel, normalizeOrderAmount,
  orderDestinationLine, orderDurationMinutes, orderReference, orderStatusColor,
  orderStatusLabel, selectedOrderOption, vehicleLabel,
} from "@/services/ordersService";
import type { FulfillmentOrder, PublicPickupLocalities } from "@/services/ordersService";
import { availableSellerActions, paymentMethodLabel, paymentStatusLabel } from "@/services/paymentService";
import type { OrderActionDescriptor, OrderDetails } from "@/services/paymentService";

const props = defineProps<{
  order: FulfillmentOrder;
  details: OrderDetails | null;
  pickupLocalities: PublicPickupLocalities;
  actionLoading: string | null;
}>();
const emit = defineEmits<{
  (event: "close"): void;
  (event: "action", payload: { order: FulfillmentOrder; action: OrderActionDescriptor }): void;
}>();
const router = useRouter();
const payment = computed(() => props.details?.payment ?? null);
const legacy = computed(() => props.order.is_legacy || props.details?.is_legacy === true);
const actions = computed(() => availableSellerActions(props.order, payment.value));
const canChat = computed(() => !legacy.value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(props.order.id));
const destination = computed(() => orderDestinationLine(props.order));
const pickup = computed(() => [...new Set(props.order.fulfillment_order_items.map(item => props.pickupLocalities[item.listing_id]).filter(Boolean))].join("; "));
const selectedOption = computed(() => selectedOrderOption(props.order));
const balance = computed(() => normalizeOrderAmount(payment.value?.outstanding_balance));
const contactBuyer = () => { void router.push({ path: "/chat", query: { order: props.order.id } }); emit("close"); };
</script>

<template>
  <div class="seller-detail-shell">
    <header class="seller-detail-header">
      <div><p class="seller-detail-eyebrow">{{ $tx('SIKLO / ORDER DETAILS') }}</p><h2>{{ $tx('Order #') }}{{ orderReference(order.id) }}</h2><p class="seller-detail-date">{{ $tx('Placed') }} {{ formatShortDate(order.created_at) }}</p></div>
      <div class="seller-detail-header-actions"><span class="seller-detail-status" :class="`seller-detail-status--${orderStatusColor(order.fulfillment_status)}`">{{ $tx(orderStatusLabel(order.fulfillment_status)) }}</span><v-btn variant="text" icon="mdi-close" :aria-label="$tx('Close order details')" @click="emit('close')" /></div>
    </header>
    <div class="seller-detail-body">
      <OrderFulfillmentTimeline :order="order" :events="details?.events || []" :details-unavailable="!details && !legacy" />
      <section class="seller-detail-section"><h3>{{ $tx('Buyer information') }}</h3><dl class="seller-detail-facts"><div><dt>{{ $tx('Buyer') }}</dt><dd>{{ order.buyer_display_name || details?.buyer_name || $tx('Buyer name unavailable') }}</dd></div><div v-if="canChat"><dt>{{ $tx('Coordination') }}</dt><dd><button type="button" class="seller-detail-link" @click="contactBuyer">{{ $tx('Contact Buyer') }} <v-icon icon="mdi-arrow-up-right" size="14" /></button></dd></div></dl></section>
      <section class="seller-detail-section"><h3>{{ $tx('Purchased goods') }}</h3>
        <div v-for="item in order.fulfillment_order_items" :key="item.listing_id" class="seller-detail-item">
          <span class="seller-detail-photo"><v-img v-if="item.listings?.image_url" :src="item.listings.image_url" :alt="item.listings.title || $tx('Purchased good')" cover width="52" height="52"><template #error><v-icon icon="mdi-package-variant-closed" size="22" /></template></v-img><v-icon v-else icon="mdi-package-variant-closed" size="22" /></span>
          <div class="seller-detail-item-name"><strong>{{ item.listings?.title || $tx('Listing #{id}', { id: item.listing_id }) }}</strong><small>{{ item.quantity }} × {{ formatPricePhp(normalizeOrderAmount(item.unit_price)) }} {{ $tx('per unit') }}</small></div>
          <strong class="seller-detail-amount">{{ formatPricePhp(normalizeOrderAmount(item.unit_price) * item.quantity) }}</strong>
        </div>
        <p v-if="!order.fulfillment_order_items.length" class="seller-detail-muted">{{ $tx('Historical product information is unavailable.') }}</p>
      </section>
      <section class="seller-detail-section"><h3>{{ $tx('Delivery and transportation') }}</h3><dl class="seller-detail-facts">
        <div><dt>{{ $tx('Method') }}</dt><dd>{{ $tx(fulfillmentMethodLabel(order)) }}</dd></div><div><dt>{{ $tx('Destination') }}</dt><dd>{{ destination || $tx('Not recorded') }}</dd></div>
        <div v-if="pickup"><dt>{{ $tx('Public pickup locality') }}</dt><dd>{{ pickup }}</dd></div><div v-if="order.delivery_instructions"><dt>{{ $tx('Instructions') }}</dt><dd>{{ order.delivery_instructions }}</dd></div>
        <div><dt>{{ $tx('Road distance') }}</dt><dd>{{ formatRoadDistance(order.road_distance_km) }}</dd></div><div v-if="order.fulfillment_method !== 'buyer_pickup'"><dt>{{ $tx('Estimated drive') }}</dt><dd>{{ formatDrivingDuration(orderDurationMinutes(order)) || $tx('Not recorded') }}</dd></div>
        <div v-if="order.fulfillment_method === 'seller_delivery' && selectedOption?.vehicle_type"><dt>{{ $tx('Vehicle') }}</dt><dd>{{ $tx(vehicleLabel(selectedOption.vehicle_type)) }}</dd></div><div><dt>{{ $tx('Transportation fee') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(order.delivery_fee)) }}</dd></div>
      </dl></section>
      <section class="seller-detail-section"><h3>{{ $tx('Payment information') }}</h3><dl class="seller-detail-facts">
        <div><dt>{{ $tx('Method') }}</dt><dd>{{ legacy ? $tx('Not recorded for this legacy order') : !details ? $tx('Payment unavailable') : $tx(paymentMethodLabel(payment?.payment_method)) }}</dd></div><div><dt>{{ $tx('Status') }}</dt><dd>{{ !details && !legacy ? $tx('Payment unavailable') : $tx(paymentStatusLabel(legacy ? 'not_recorded' : payment?.status)) }}</dd></div>
        <template v-if="payment && !legacy"><div><dt>{{ $tx('Recorded simulated payment') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(payment.paid_amount)) }}</dd></div><div v-if="payment.payment_method === 'cod'"><dt>{{ $tx('Simulated down payment') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(payment.required_initial_amount)) }}</dd></div><div v-if="payment.payment_method === 'cod'"><dt>{{ $tx('Remaining balance') }}</dt><dd>{{ formatPricePhp(balance) }}</dd></div><div v-if="payment.refunded_at"><dt>{{ $tx('Refund') }}</dt><dd>{{ $tx('Simulated refund recorded') }} {{ formatShortDate(payment.refunded_at) }}</dd></div></template>
      </dl><p class="seller-detail-muted">{{ $tx('Payment records are simulated. No real money transfer is represented here.') }}</p></section>
      <section class="seller-detail-section seller-detail-summary"><h3>{{ $tx('Order summary') }}</h3><dl><div><dt>{{ $tx('Goods subtotal') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(order.goods_subtotal)) }}</dd></div><div><dt>{{ $tx('Transportation fee') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(order.delivery_fee)) }}</dd></div><div class="seller-detail-total"><dt>{{ $tx('Total order amount') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(order.total_amount)) }}</dd></div><div v-if="payment && !legacy"><dt>{{ $tx('Recorded simulated payment') }}</dt><dd>{{ formatPricePhp(normalizeOrderAmount(payment.paid_amount)) }}</dd></div><div v-if="payment?.payment_method === 'cod' && !legacy"><dt>{{ $tx('Remaining balance') }}</dt><dd>{{ formatPricePhp(balance) }}</dd></div></dl></section>
      <p v-if="order.decline_reason || order.cancellation_reason" class="seller-detail-closure">{{ order.decline_reason ? `Declined: ${order.decline_reason}` : `Cancelled: ${order.cancellation_reason}` }}</p>
    </div>
    <footer class="seller-detail-footer"><v-btn v-if="canChat" variant="outlined" color="primary" prepend-icon="mdi-message-text" @click="contactBuyer">{{ $tx('Contact Buyer') }}</v-btn><v-btn v-for="action in actions" :key="action.action" :color="action.color" :variant="action.action === 'decline' ? 'text' : 'flat'" :loading="actionLoading === action.action" :disabled="actionLoading !== null" @click="emit('action', { order, action })">{{ $tx(action.label) }}</v-btn><span v-if="!canChat && !actions.length" class="seller-detail-muted">{{ $tx('No actions available for this order.') }}</span></footer>
  </div>
</template>

<style scoped>
.seller-detail-shell { width: min(800px, 100vw); height: 100dvh; min-height: 0; display: flex; flex-direction: column; background: rgb(var(--v-theme-background)); color: rgb(var(--v-theme-on-background)); }
.seller-detail-header, .seller-detail-footer { flex: none; background: rgb(var(--v-theme-surface)); border-color: rgba(var(--v-theme-on-surface), .14); }
.seller-detail-header { display: flex; align-items: start; justify-content: space-between; gap: 12px; padding: 18px 24px 14px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .14); }
.seller-detail-eyebrow { margin: 0; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .1em; }
.seller-detail-header h2 { margin: 4px 0; font: 400 27px/1.16 Georgia, serif; }
.seller-detail-date, .seller-detail-muted { margin: 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 1.5; }
.seller-detail-header-actions { display: flex; align-items: center; gap: 9px; }
.seller-detail-status { padding: 5px 8px; border-radius: 2px; font-size: 11px; font-weight: 700; white-space: nowrap; }
.seller-detail-status--warning { color: #80540a; background: #f6e8bd; }.seller-detail-status--info, .seller-detail-status--primary { color: #24516e; background: #dceaf2; }.seller-detail-status--success { color: #285c40; background: #dcece0; }.seller-detail-status--error { color: #7f4140; background: #f2e2df; }
.seller-detail-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 18px 24px 30px; }
.seller-detail-body :deep(.fulfillment-timeline), .seller-detail-section { padding: 17px 19px; margin-bottom: 14px; border: 1px solid rgba(var(--v-theme-on-surface), .14); border-radius: 3px; background: rgb(var(--v-theme-surface)); }
.seller-detail-section h3 { margin: 0 0 14px; font: 400 21px/1.2 Georgia, serif; }
.seller-detail-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 13px 20px; margin: 0; }.seller-detail-facts div { min-width: 0; }.seller-detail-facts dt, .seller-detail-summary dt { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }.seller-detail-facts dd { margin: 3px 0 0; font-size: 13px; overflow-wrap: anywhere; }
.seller-detail-link { border: 0; padding: 0; background: transparent; color: rgb(var(--v-theme-primary)); font-weight: 700; cursor: pointer; }
.seller-detail-item { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .1); }.seller-detail-photo { flex: none; width: 52px; height: 52px; display: grid; place-items: center; background: rgba(var(--v-theme-primary), .07); }.seller-detail-item-name { flex: 1 1 auto; min-width: 0; font-size: 13px; }.seller-detail-item-name strong, .seller-detail-item-name small { display: block; }.seller-detail-item-name small { color: rgb(var(--v-theme-on-surface-variant)); margin-top: 3px; }.seller-detail-amount { font-size: 13px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.seller-detail-summary dl { margin: 0; }.seller-detail-summary dl > div { display: flex; justify-content: space-between; gap: 14px; padding: 6px 0; }.seller-detail-summary dd { margin: 0; text-align: right; font-size: 13px; font-variant-numeric: tabular-nums; }.seller-detail-total { border-top: 1px solid rgba(var(--v-theme-on-surface), .14); margin-top: 7px; padding-top: 13px !important; font-weight: 800; }.seller-detail-total dt, .seller-detail-total dd { color: rgb(var(--v-theme-on-surface)); font-size: 15px; }
.seller-detail-closure { padding: 12px 16px; background: rgba(var(--v-theme-error), .09); color: rgb(var(--v-theme-error)); font-size: 12px; }
.seller-detail-footer { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 8px; min-height: 68px; padding: 11px 24px; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); }.seller-detail-footer :deep(.v-btn) { min-height: 42px; text-transform: none; letter-spacing: 0; }.seller-detail-footer :deep(.v-btn:first-child) { margin-right: auto; }
.seller-detail-link:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
@media (max-width: 600px) { .seller-detail-header { padding: 12px 15px; }.seller-detail-header h2 { font-size: 22px; }.seller-detail-header-actions { flex-direction: column-reverse; align-items: end; gap: 0; }.seller-detail-status { white-space: normal; text-align: right; }.seller-detail-body { padding: 13px 12px 22px; }.seller-detail-body :deep(.fulfillment-timeline), .seller-detail-section { padding: 15px 14px; }.seller-detail-facts { grid-template-columns: 1fr; }.seller-detail-footer { padding: 10px 12px; }.seller-detail-footer :deep(.v-btn) { min-width: 0; } }
</style>
