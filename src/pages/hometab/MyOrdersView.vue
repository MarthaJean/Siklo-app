<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { storeToRefs } from "pinia";
import { useToast } from "vue-toastification";
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import BuyerOrderSummary from "@/pages/hometab/components/BuyerOrderSummary.vue";
import BuyerOrderDetailsDialog from "@/pages/hometab/components/BuyerOrderDetailsDialog.vue";
import OrderActionReasonDialog from "@/pages/hometab/components/OrderActionReasonDialog.vue";
import { fetchListingPickupLocalities, fetchOrdersForParticipant, orderFilterGroup, orderListingIds, orderReference } from "@/services/ordersService";
import type { FulfillmentOrder, OrderFilterGroup, PublicPickupLocalities } from "@/services/ordersService";
import { buyerOrderAction, fetchOrderDetails } from "@/services/paymentService";
import type { BuyerOrderAction, OrderActionDescriptor, OrderDetails } from "@/services/paymentService";
import { useAuthUserStore } from "@/stores/authUser";
import { useProductRatingsStore } from "@/stores/productRatings";
import { useI18n } from "@/stores/locale";

const route = useRoute();
const router = useRouter();
const toast = useToast();
const authStore = useAuthUserStore();
const ratingsStore = useProductRatingsStore();
const { t } = useI18n();
const { userData } = storeToRefs(authStore);

const orders = ref<FulfillmentOrder[]>([]);
const orderDetails = ref<Record<string, OrderDetails>>({});
const pickupLocalities = ref<PublicPickupLocalities>({});
const loading = ref(false);
const error = ref("");
const detailsUnavailable = ref(false);
const activeFilter = ref<"all" | OrderFilterGroup>("all");
const search = ref("");
const selectedOrderId = ref<string | null>(null);
const actionLoading = ref<string | null>(null);
const actionOrderId = ref<string | null>(null);
const reasonDialogOpen = ref(false);
const receiptDialogOpen = ref(false);
const pendingCancelOrder = ref<FulfillmentOrder | null>(null);
const pendingReceiptOrder = ref<FulfillmentOrder | null>(null);
let loadToken = 0;
let deepLinkPending = false;

const filterOptions = computed<Array<{ value: "all" | OrderFilterGroup; label: string }>>(() => [
  { value: "all", label: t("orders.filterAll") },
  { value: "pending", label: t("orders.filterPending") },
  { value: "active", label: t("orders.filterActive") },
  { value: "completed", label: t("orders.filterCompleted") },
  { value: "closed", label: t("orders.filterClosed") },
]);
const filterCount = (value: "all" | OrderFilterGroup) => value === "all"
  ? orders.value.length
  : orders.value.filter((order) => orderFilterGroup(order.fulfillment_status) === value).length;
const filteredOrders = computed(() => orders.value.filter((order) => {
  if (activeFilter.value !== "all" && orderFilterGroup(order.fulfillment_status) !== activeFilter.value) return false;
  const query = search.value.trim().toLowerCase();
  return !query || orderReference(order.id).toLowerCase().includes(query)
    || order.id.toLowerCase().includes(query)
    || (order.fulfillment_order_items || []).some((item) => item.listings?.title?.toLowerCase().includes(query));
}));
const selectedOrder = computed(() => orders.value.find((order) => order.id === selectedOrderId.value) ?? null);
const buyerId = computed(() => userData.value?.id ?? "");
const highlightedOrderId = computed(() => typeof route.query.order === "string" ? route.query.order : "");
const placedOrder = computed(() => route.query.placed === "1"
  ? orders.value.find((order) => order.id === highlightedOrderId.value) ?? null
  : null);

const openDetails = (order: FulfillmentOrder) => { selectedOrderId.value = order.id; };
const closeDetails = () => { selectedOrderId.value = null; };
const openChat = (order: FulfillmentOrder) => { void router.push({ path: "/chat", query: { order: order.id } }); };
const viewAllOrders = () => {
  closeDetails(); activeFilter.value = "all"; search.value = "";
  void router.replace({ path: "/orders" });
};
const applyDeepLink = () => {
  if (!deepLinkPending || !highlightedOrderId.value) return;
  const linked = orders.value.find((order) => order.id === highlightedOrderId.value);
  if (!linked) return;
  activeFilter.value = "all";
  search.value = "";
  selectedOrderId.value = linked.id;
  deepLinkPending = false;
};

const loadOrders = async () => {
  if (!buyerId.value) return;
  const token = ++loadToken;
  loading.value = true;
  error.value = "";
  try {
    const loaded = await fetchOrdersForParticipant("buyer", buyerId.value);
    if (token !== loadToken) return;
    orders.value = loaded;
    if (selectedOrderId.value && !loaded.some((order) => order.id === selectedOrderId.value)) selectedOrderId.value = null;
    applyDeepLink();
    const [localities, details] = await Promise.allSettled([
      fetchListingPickupLocalities(orderListingIds(loaded)),
      fetchOrderDetails(loaded.map((order) => order.id)),
      ratingsStore.loadBuyerOwnRatings(buyerId.value),
    ]);
    if (token !== loadToken) return;
    pickupLocalities.value = localities.status === "fulfilled" ? localities.value : {};
    detailsUnavailable.value = details.status === "rejected";
    orderDetails.value = details.status === "fulfilled" ? details.value : {};
  } catch {
    if (token === loadToken) error.value = "Your orders could not be loaded. Check your connection and try again.";
  } finally {
    if (token === loadToken) loading.value = false;
  }
};

const handleOrderAction = ({ order, action }: { order: FulfillmentOrder; action: OrderActionDescriptor }) => {
  if (actionLoading.value) return;
  if (action.requiresReason) {
    pendingCancelOrder.value = order;
    reasonDialogOpen.value = true;
  } else if (action.action === "confirm_receipt") {
    pendingReceiptOrder.value = order;
    receiptDialogOpen.value = true;
  }
};
const runBuyerAction = async (orderId: string, action: BuyerOrderAction, reason?: string) => {
  if (actionLoading.value) return;
  actionLoading.value = action;
  actionOrderId.value = orderId;
  try {
    await buyerOrderAction(orderId, action, reason);
    reasonDialogOpen.value = false;
    receiptDialogOpen.value = false;
    pendingCancelOrder.value = null;
    pendingReceiptOrder.value = null;
    toast.success(action === "cancel" ? "Order cancelled. Review payment status for any simulated refund." : "Receipt confirmed. Transaction completed.");
    await loadOrders();
  } catch {
    toast.error(action === "cancel" ? "Cancellation could not be completed. Please try again." : "Receipt could not be confirmed. Please try again.");
  } finally {
    actionLoading.value = null;
    actionOrderId.value = null;
  }
};
const confirmCancel = (reason: string) => {
  if (pendingCancelOrder.value) void runBuyerAction(pendingCancelOrder.value.id, "cancel", reason);
};
const confirmReceipt = () => {
  if (pendingReceiptOrder.value) void runBuyerAction(pendingReceiptOrder.value.id, "confirm_receipt");
};

watch(buyerId, (id) => { if (id) void loadOrders(); }, { immediate: true });
watch(() => route.query.order, () => { deepLinkPending = true; applyDeepLink(); }, { immediate: true });
</script>

<template>
  <InnerLayoutWrapper>
    <template #content>
      <v-container class="orders-view">
        <header class="orders-header">
          <div><p class="section-kicker">{{ t("marketplace.kicker") }}</p><h1>{{ t("orders.title") }}</h1><p>{{ t("orders.subtitle") }}</p></div>
          <div class="header-actions"><span aria-live="polite">{{ $tx(orders.length === 1 ? '{count} order' : '{count} orders', { count: orders.length }) }}</span><v-btn variant="outlined" color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="loadOrders">{{ t("common.refresh") }}</v-btn></div>
        </header>

        <div v-if="placedOrder" class="placed-notice" role="status"><v-icon icon="mdi-check-circle" size="20" aria-hidden="true" /><span>{{ $tx('Order #') }}{{ orderReference(placedOrder.id) }} {{ $tx('was placed and saved.') }}</span><v-btn variant="text" color="primary" size="small" @click="openDetails(placedOrder)">{{ $tx('View details') }}</v-btn><v-btn variant="text" color="primary" size="small" @click="viewAllOrders">{{ $tx('View all') }}</v-btn></div>
        <div v-if="error" class="orders-error" role="alert"><span>{{ $tx(error) }}</span><v-btn color="primary" variant="text" @click="loadOrders">{{ $tx('Try again') }}</v-btn></div>
        <div v-if="detailsUnavailable && orders.length" class="details-warning" role="status">{{ $tx('Payment and event details are temporarily unavailable. Refresh to try again.') }}</div>

        <div v-if="orders.length" class="orders-controls">
          <div class="filter-list" role="group" :aria-label="$tx('Filter orders by status')">
            <button v-for="option in filterOptions" :key="option.value" type="button" :aria-pressed="activeFilter === option.value" :class="{ active: activeFilter === option.value }" @click="activeFilter = option.value">{{ $tx(option.label) }} <span>{{ filterCount(option.value) }}</span></button>
          </div>
          <v-text-field v-model="search" :label="t('common.search')" :placeholder="t('orders.searchPlaceholder')" prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details clearable />
        </div>

        <div v-if="loading && !orders.length" class="order-skeletons" role="status" :aria-label="$tx('Loading orders')"><v-skeleton-loader v-for="index in 3" :key="index" type="list-item-two-line, list-item" /></div>
        <div v-else-if="!orders.length && !error" class="orders-empty" role="status"><v-icon icon="mdi-receipt-text" size="42" aria-hidden="true" /><h2>{{ $tx('No orders yet') }}</h2><p>{{ $tx('Purchases confirmed from your cart will appear here.') }}</p><v-btn color="primary" variant="flat" prepend-icon="mdi-storefront" @click="router.push('/search')">{{ $tx('Browse goods') }}</v-btn></div>
        <div v-else-if="orders.length" class="order-list" :aria-label="$tx('Your orders')">
          <BuyerOrderSummary v-for="order in filteredOrders" :key="order.id" :order="order" :details="orderDetails[order.id] ?? null" :details-unavailable="detailsUnavailable" :highlighted="order.id === highlightedOrderId" :action-loading="actionOrderId === order.id ? actionLoading : null" @view="openDetails" @action="handleOrderAction" @chat="openChat" />
          <div v-if="!filteredOrders.length" class="orders-empty orders-empty--filtered" role="status"><h2>{{ $tx('No matching orders') }}</h2><p>{{ $tx('Try another status or search term.') }}</p><v-btn variant="outlined" color="primary" @click="activeFilter = 'all'; search = ''">{{ $tx('Clear filters') }}</v-btn></div>
        </div>

        <BuyerOrderDetailsDialog :model-value="Boolean(selectedOrder)" :order="selectedOrder" :details="selectedOrder ? orderDetails[selectedOrder.id] ?? null : null" :details-unavailable="detailsUnavailable" :pickup-localities="pickupLocalities" :action-loading="selectedOrder && actionOrderId === selectedOrder.id ? actionLoading : null" @update:model-value="value => { if (!value) closeDetails(); }" @action="handleOrderAction" @chat="openChat" />
        <OrderActionReasonDialog v-model="reasonDialogOpen" :title="$tx('Cancel order')" prompt="Tell the Seller why you are cancelling this pending order. Cancellation may release reserved stock and follow the existing simulated refund policy." :confirm-label="$tx('Cancel order')" :loading="actionLoading === 'cancel'" @confirm="confirmCancel" />
        <v-dialog v-model="receiptDialogOpen" max-width="430" :persistent="Boolean(actionLoading)">
          <v-card class="receipt-dialog" variant="flat"><h2>{{ $tx('Confirm receipt') }}</h2><p>{{ $tx('Confirm that you received order #') }}{{ pendingReceiptOrder ? orderReference(pendingReceiptOrder.id) : '' }}{{ $tx('. This completes the transaction. For COD, the Seller must have recorded the simulated balance collection first.') }}</p><div class="receipt-actions"><v-btn variant="text" :disabled="Boolean(actionLoading)" @click="receiptDialogOpen = false">{{ $tx('Back') }}</v-btn><v-btn color="primary" variant="flat" :loading="actionLoading === 'confirm_receipt'" :disabled="Boolean(actionLoading)" @click="confirmReceipt">{{ $tx('Confirm receipt') }}</v-btn></div></v-card>
        </v-dialog>
      </v-container>
    </template>
  </InnerLayoutWrapper>
</template>

<style scoped>
/* Buyer order collection follows the marketplace's compact editorial rhythm. */
.orders-view { max-width: 1210px; padding-top: 23px; padding-bottom: 55px; }
.orders-header { display: flex; align-items: end; justify-content: space-between; flex-wrap: wrap; gap: 15px; margin-bottom: 22px; }
.section-kicker { margin: 0 0 5px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
.orders-header h1, .orders-empty h2, .receipt-dialog h2 { margin: 0; font-family: Georgia, serif; font-weight: 400; }
.orders-header h1 { font-size: clamp(31px, 3vw, 39px); line-height: 1.12; }
.orders-header p:not(.section-kicker) { margin: 7px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.header-actions { display: flex; align-items: center; gap: 14px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.header-actions :deep(.v-btn), .placed-notice :deep(.v-btn), .orders-error :deep(.v-btn) { min-height: 38px; border-radius: 3px; }
.placed-notice, .orders-error, .details-warning { display: flex; align-items: center; flex-wrap: wrap; gap: 7px 11px; margin-bottom: 15px; padding: 9px 13px; border-left: 3px solid rgb(var(--v-theme-primary)); background: rgba(var(--v-theme-primary), .07); font-size: 12px; }
.placed-notice .v-icon { color: rgb(var(--v-theme-primary)); }
.orders-error { border-color: rgb(var(--v-theme-error)); }
.details-warning { border-color: rgb(var(--v-theme-warning)); }
.orders-controls { display: flex; align-items: center; justify-content: space-between; gap: 12px 22px; margin-bottom: 17px; }
.filter-list { display: flex; flex-wrap: wrap; gap: 5px; }
.filter-list button { min-height: 38px; padding: 6px 11px; border: 1px solid rgba(var(--v-theme-on-surface), .18); border-radius: 3px; color: rgb(var(--v-theme-on-surface)); font-size: 12px; }
.filter-list button.active { border-color: rgb(var(--v-theme-primary)); background: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); }
.filter-list button span { margin-left: 3px; opacity: .8; }
.filter-list button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.orders-controls :deep(.v-input) { flex: 0 1 250px; min-width: 190px; }
.orders-controls :deep(.v-field) { border-radius: 3px; }
.order-list, .order-skeletons { display: flex; flex-direction: column; gap: 10px; }
.order-skeletons :deep(.v-skeleton-loader) { border: 1px solid rgba(var(--v-theme-on-surface), .12); border-radius: 0; }
.orders-empty { display: flex; flex-direction: column; align-items: center; gap: 9px; margin: 20px auto; padding: 50px 18px; border: 1px solid rgba(var(--v-theme-on-surface), .13); background: rgb(var(--v-theme-surface)); text-align: center; }
.orders-empty .v-icon { color: rgb(var(--v-theme-primary)); }
.orders-empty h2 { font-size: 27px; }
.orders-empty p { margin: 0 0 10px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.orders-empty :deep(.v-btn) { min-height: 42px; border-radius: 3px; }
.orders-empty--filtered { width: 100%; padding: 32px 18px; }
.receipt-dialog { padding: 24px; border-radius: 3px !important; }
.receipt-dialog h2 { font-size: 27px; }
.receipt-dialog p { margin: 11px 0 22px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; line-height: 1.55; }
.receipt-actions { display: flex; justify-content: flex-end; gap: 8px; }
.receipt-actions :deep(.v-btn) { min-height: 42px; border-radius: 3px; }
@media (max-width: 850px) { .orders-controls { align-items: stretch; flex-direction: column-reverse; } .orders-controls :deep(.v-input) { flex: auto; width: 100%; } }
@media (max-width: 600px) { .orders-view { padding-top: 15px; } .filter-list { flex-wrap: wrap; } .receipt-dialog { padding: 18px; } }
</style>
