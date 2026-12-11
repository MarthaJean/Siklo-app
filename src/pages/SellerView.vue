<script setup lang="ts">
import { tx } from "@/stores/locale";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useDisplay } from "vuetify";
import { storeToRefs } from "pinia";
import { useRoute, useRouter } from "vue-router";
import { useToast } from "vue-toastification";
import { useAuthUserStore } from "@/stores/authUser";
import { useListingsDataStore } from "@/stores/listingsData";
import { useTransactionsDataStore } from "@/stores/transactionsData";
import { useSellerTermsStore } from "@/stores/sellerTerms";
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import SellerListWidget from "@/pages/seller/SellerListWidget.vue";
import type { ListingType } from "@/stores/listingsData";
import SellerListings from "@/pages/seller/SellerListings.vue";
import { useI18n } from "@/stores/locale";
import SellerDeliverySettings from "@/pages/seller/SellerDeliverySettings.vue";
const { t, orderStatusText } = useI18n();
import SettingsWidget from "@/pages/account/components/SettingsWidget.vue";
import SellerOrderDetailsDrawer from "@/pages/seller/SellerOrderDetailsDrawer.vue";
import SellerAnalytics from "@/pages/seller/SellerAnalytics.vue";
import OrderActionReasonDialog from "@/pages/hometab/components/OrderActionReasonDialog.vue";
import {
  fetchListingPickupLocalities,
  fetchOrdersForParticipant,
  fulfillmentMethodLabel,
  normalizeOrderAmount,
  orderFilterGroup,
  orderListingIds,
  orderReference,
  orderStatusColor,
  orderStatusLabel,
} from "@/services/ordersService";
import type { FulfillmentOrder, OrderFilterGroup, PublicPickupLocalities } from "@/services/ordersService";
import { fetchOrderDetails, paymentStatusLabel, sellerOrderAction } from "@/services/paymentService";
import type { OrderActionDescriptor, OrderDetails, SellerOrderAction } from "@/services/paymentService";
import {
  formatPricePhp,
  formatShortDate,
} from "@/pages/hometab/utils/helpers";
import MessagesPanel from "@/components/messaging/MessagesPanel.vue";
import { useMessagingStore } from "@/stores/messaging";
import { isRepresentativeDemoImage } from "@/utils/demoProductImages";

type SellerSection =
  | "overview"
  | "listings"
  | "add"
  | "analytics"
  | "messages"
  | "transactions"
  | "settings";

const VALID_SECTIONS = new Set<SellerSection>([
  "overview",
  "listings",
  "add",
  "analytics",
  "messages",
  "transactions",
  "settings",
]);

const toast = useToast();
const { smAndDown } = useDisplay();
const route = useRoute();
const router = useRouter();
const authStore = useAuthUserStore();
const listingsStore = useListingsDataStore();
const transactionsStore = useTransactionsDataStore();
const sellerTermsStore = useSellerTermsStore();

const { userData, userName } = storeToRefs(authStore);
const { listings } = storeToRefs(listingsStore);
const { transactions, loading: transactionsLoading } =
  storeToRefs(transactionsStore);
const { canManageListings } = storeToRefs(sellerTermsStore);

const activeSection = ref<SellerSection>("overview");
const sellerListWidget = ref<InstanceType<typeof SellerListWidget> | null>(null);
const sellerId = computed(() => userData.value?.id || null);
const displayName = computed(() => userName.value || "Seller");
const sellerOrders = ref<FulfillmentOrder[]>([]);
const sellerOrderDetails = ref<Record<string, OrderDetails>>({});
const sellerPickupLocalities = ref<PublicPickupLocalities>({});
const ordersLoading = ref(false);
const ordersError = ref("");
type SellerOrderFilter = "all" | OrderFilterGroup | "awaiting";
const sellerOrderFilter = ref<SellerOrderFilter>("all");
const orderSearch = ref("");
const orderSort = ref<"newest" | "oldest">("newest");
const ordersLoaded = ref(false);
const selectedOrderId = ref<string | null>(null);
const orderDrawerOpen = ref(false);
const sellerActionLoading = ref<string | null>(null);
const sellerActionOrderId = ref<string | null>(null);
const declineDialogOpen = ref(false);
const pendingDeclineOrder = ref<FulfillmentOrder | null>(null);
const pendingOrderAction = ref<{ order: FulfillmentOrder; action: OrderActionDescriptor } | null>(null);
const actionDialogOpen = ref(false);

const sellerFilterOptions: Array<{ value: SellerOrderFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "active", label: "Active" },
  { value: "awaiting", label: "Awaiting Buyer" },
  { value: "completed", label: "Completed" },
  { value: "closed", label: "Cancelled / Declined" },
];
const matchesSellerFilter = (order: FulfillmentOrder, value: SellerOrderFilter) =>
  value === "all" || (value === "awaiting"
    ? order.fulfillment_status === "awaiting_confirmation"
    : value === "active"
      ? orderFilterGroup(order.fulfillment_status) === "active" && order.fulfillment_status !== "awaiting_confirmation"
    : orderFilterGroup(order.fulfillment_status) === value);
const sellerFilterCount = (value: SellerOrderFilter) =>
  value === "all"
    ? sellerOrders.value.length
    : sellerOrders.value.filter((order) => matchesSellerFilter(order, value)).length;
const activeFulfillmentCount = computed(() => sellerOrders.value.filter((order) =>
  orderFilterGroup(order.fulfillment_status) === "active" && order.fulfillment_status !== "awaiting_confirmation",
).length);
const filteredSellerOrders = computed(() => {
  const query = orderSearch.value.trim().toLowerCase();
  return sellerOrders.value.filter((order) => {
    if (!matchesSellerFilter(order, sellerOrderFilter.value)) return false;
    if (!query) return true;
    return [orderReference(order.id), order.buyer_display_name, sellerOrderDetails.value[order.id]?.buyer_name, ...order.fulfillment_order_items.map((item) => item.listings?.title)]
      .filter(Boolean).join(" ").toLowerCase().includes(query);
  }).sort((a, b) => orderSort.value === "newest"
    ? new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    : new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
});
const pendingSellerOrders = computed(() =>
  sellerOrders.value.filter((order) => orderFilterGroup(order.fulfillment_status) === "pending"),
);
const selectedOrder = computed(() => sellerOrders.value.find((order) => order.id === selectedOrderId.value) ?? null);
const openOrder = (order: FulfillmentOrder) => {
  selectedOrderId.value = order.id;
  orderDrawerOpen.value = true;
};
const recentListings = computed(() => [...sellerListings.value]
  .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
  .slice(0, 4));
const handleSellerOrderAction = async ({ order, action }: { order: FulfillmentOrder; action: OrderActionDescriptor }) => {
  if (sellerActionLoading.value) return;
  if (action.requiresReason) {
    pendingDeclineOrder.value = order;
    declineDialogOpen.value = true;
    return;
  }
  pendingOrderAction.value = { order, action };
  actionDialogOpen.value = true;
};
const confirmSellerAction = () => {
  if (!pendingOrderAction.value || sellerActionLoading.value) return;
  const { order, action } = pendingOrderAction.value;
  void runSellerAction(order.id, action.action as SellerOrderAction);
};

const runSellerAction = async (orderId: string, action: SellerOrderAction, reason?: string) => {
  sellerActionLoading.value = action;
  sellerActionOrderId.value = orderId;
  try {
    await sellerOrderAction(orderId, action, reason);
    toast.success("Order updated.");
    await loadSellerOrders();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "Order action failed.");
  } finally {
    sellerActionLoading.value = null;
    sellerActionOrderId.value = null;
    declineDialogOpen.value = false;
    pendingDeclineOrder.value = null;
    actionDialogOpen.value = false;
    pendingOrderAction.value = null;
  }
};

const confirmDecline = (reason: string) => {
  if (pendingDeclineOrder.value) void runSellerAction(pendingDeclineOrder.value.id, "decline", reason);
};

const loadSellerOrders = async () => {
  if (!sellerId.value) return;
  ordersLoading.value = true;
  ordersError.value = "";
  try {
    const loaded = await fetchOrdersForParticipant("seller", sellerId.value);
    sellerOrders.value = loaded;
    const [localities, details] = await Promise.all([
      fetchListingPickupLocalities(orderListingIds(loaded)),
      fetchOrderDetails(loaded.map((order) => order.id)).catch(() => ({})),
    ]);
    sellerPickupLocalities.value = localities;
    sellerOrderDetails.value = details;
  } catch (err) {
    if (import.meta.env.DEV) console.error("Seller orders could not be loaded", err);
    ordersError.value = "Orders could not be loaded. Refresh to try again.";
    sellerOrders.value = [];
    sellerPickupLocalities.value = {};
    sellerOrderDetails.value = {};
  } finally {
    ordersLoading.value = false;
    ordersLoaded.value = true;
  }
};

const sellerOrdersCount = computed(() => sellerOrders.value.length);

const sellerListings = computed(() => {
  if (!sellerId.value) return [];
  return listings.value.filter(
    (listing) => listing.seller_id === sellerId.value,
  );
});

const activeListingsCount = computed(
  () =>
    sellerListings.value.filter(
      (item) => (item.status || "active").toLowerCase() === "active",
    ).length,
);

const sellerTransactions = computed(() => {
  if (!sellerId.value) return [];
  return transactions.value.filter(
    (tx) => tx.seller_id === sellerId.value,
  );
});


const listingById = computed(() => {
  return new Map(sellerListings.value.map((item) => [item.id, item]));
});

const messagingStore = useMessagingStore();
const updatingTxId = ref<number | null>(null);
const pendingLegacyStatus = ref<{ id: number; status: string } | null>(null);
const legacyActionDialogOpen = ref(false);
const confirmLegacyStatus = () => {
  if (!pendingLegacyStatus.value || updatingTxId.value !== null) return;
  void handleUpdateTransactionStatus(pendingLegacyStatus.value.id, pendingLegacyStatus.value.status);
};

const setSection = (section: SellerSection) => {
  activeSection.value = section;
  if (route.query.section !== section) {
    void router.replace({
      path: "/mylistings",
      query: section === "overview" ? {} : { section },
    });
  }
};
const openListingPreview = async (listing: ListingType) => {
  setSection("listings");
  await nextTick();
  sellerListWidget.value?.openListing(listing.id);
};

const handleUpdateTransactionStatus = async (
  transactionId: number,
  status: string,
) => {
  updatingTxId.value = transactionId;
  try {
    const updated = await transactionsStore.updateTransaction(transactionId, {
      status,
    });
    if (!updated) {
      throw new Error(
        transactionsStore.error || "Failed to update transaction status.",
      );
    }
    toast.success(tx("Transaction #{id} marked as {status}.", { id: transactionId, status: tx(status) }));
  } catch (err) {
    toast.error(
      err instanceof Error ? err.message : "Could not update transaction.",
    );
  } finally {
    updatingTxId.value = null;
    pendingLegacyStatus.value = null;
    legacyActionDialogOpen.value = false;
  }
};

const handleListingCreated = async () => {
  if (sellerId.value) {
    await listingsStore.fetchListingsBySellerId(sellerId.value);
  }
  setSection("listings");
};

const refreshWorkspaceData = async () => {
  if (!sellerId.value) return;
  await Promise.all([
    listingsStore.fetchListingsBySellerId(sellerId.value),
    transactionsStore.fetchTransactionsBySellerId(sellerId.value),
    loadSellerOrders(),
  ]);
};

watch(
  () => route.query.section,
  (rawSection) => {
    if (
      typeof rawSection === "string" &&
      VALID_SECTIONS.has(rawSection as SellerSection)
    ) {
      activeSection.value = rawSection as SellerSection;
    } else {
      activeSection.value = "overview";
    }
  },
  { immediate: true },
);

watch(
  () => sellerId.value,
  (id) => {
    if (id) void refreshWorkspaceData();
  },
);

onMounted(() => {
  void refreshWorkspaceData();
});
</script>

<template>
  <InnerLayoutWrapper>
    <template #content>
      <v-container fluid class="seller-workspace pa-4 pa-md-6">
        <header class="seller-page-header">
          <div>
            <p class="seller-eyebrow">{{ t("seller.workspaceKicker") }}</p>
            <h1>{{ activeSection === "overview" ? t("seller.dashboardTitle") : activeSection === "listings" ? t("seller.myListingsTitle") : activeSection === "add" ? t("seller.addListing") : activeSection === "analytics" ? t("seller.analyticsTitle") : activeSection === "transactions" ? t("nav.ordersTransactions") : activeSection === "settings" ? t("seller.accountSettings") : t("nav.messages") }}</h1>
            <p>{{ activeSection === "overview" ? t("seller.welcomeBack", { name: displayName }) : activeSection === "listings" ? t("seller.myListingsSubtitle") : activeSection === "add" ? t("seller.addListingSubtitle") : activeSection === "analytics" ? $tx('Understand your sales, inventory, and business performance.') : activeSection === "transactions" ? $tx('Manage buyer orders, payments, and fulfillment.') : activeSection === "settings" ? $tx('Manage your profile, security and delivery.') : $tx('Keep conversations moving.') }}</p>
          </div>
          <div v-if="activeSection === 'overview' || activeSection === 'listings' || activeSection === 'add' || activeSection === 'transactions'" class="seller-header-actions">
            <v-btn v-if="activeSection === 'transactions'" variant="outlined" prepend-icon="mdi-refresh" :loading="transactionsLoading || ordersLoading" @click="refreshWorkspaceData">{{ t("common.refresh") }}</v-btn>
            <v-btn v-if="activeSection === 'add'" variant="text" prepend-icon="mdi-arrow-left" @click="setSection('listings')">{{ t("seller.backToListings") }}</v-btn>
            <v-btn v-if="activeSection === 'listings'" variant="outlined" prepend-icon="mdi-refresh" @click="sellerListWidget?.refresh()">{{ t("common.refresh") }}</v-btn>
            <v-btn v-if="activeSection === 'overview' || activeSection === 'listings'" color="primary" variant="flat" class="text-white" prepend-icon="mdi-plus" :disabled="!canManageListings" @click="setSection('add')">{{ t("seller.addListing") }}</v-btn>
          </div>
        </header>

        <!-- SECTION 1: OVERVIEW -->
        <div v-if="activeSection === 'overview'" class="seller-overview">
          <div class="seller-metrics" :aria-label="$tx('Seller overview')">
            <button type="button" class="seller-metric" @click="setSection('listings')">
              <v-icon icon="mdi-package-variant-closed" aria-hidden="true" />
              <span class="seller-metric-copy"><span>{{ t("seller.totalListings") }}</span><strong>{{ sellerListings.length }}</strong></span>
              <v-icon class="seller-metric-arrow" icon="mdi-arrow-right" size="16" aria-hidden="true" />
            </button>
            <button type="button" class="seller-metric" @click="setSection('listings')">
              <v-icon icon="mdi-check-circle" aria-hidden="true" />
              <span class="seller-metric-copy"><span>{{ t("seller.activeListings") }}</span><strong>{{ activeListingsCount }}</strong></span>
              <v-icon class="seller-metric-arrow" icon="mdi-arrow-right" size="16" aria-hidden="true" />
            </button>
            <button type="button" class="seller-metric seller-metric-attention" @click="setSection('transactions')">
              <v-icon icon="mdi-clipboard-text" aria-hidden="true" />
              <span class="seller-metric-copy"><span>{{ t("seller.ordersAttention") }}</span><strong>{{ pendingSellerOrders.length }}</strong></span>
              <v-icon class="seller-metric-arrow" icon="mdi-arrow-right" size="16" aria-hidden="true" />
            </button>
            <router-link class="seller-metric" to="/chat">
              <v-icon icon="mdi-message-text" aria-hidden="true" />
              <span class="seller-metric-copy"><span>{{ t("seller.unreadMessages") }}</span><strong>{{ messagingStore.totalUnread }}</strong></span>
              <v-icon class="seller-metric-arrow" icon="mdi-arrow-right" size="16" aria-hidden="true" />
            </router-link>
          </div>
          <div class="seller-dashboard-grid">
            <section class="workspace-side-card seller-dashboard-section" aria-labelledby="recent-orders-heading">
              <div class="section-heading"><div><p class="seller-eyebrow">{{ $tx('FULFILLMENT') }}</p><h2 id="recent-orders-heading">{{ $tx('Recent orders') }}</h2></div><v-btn variant="text" color="primary" append-icon="mdi-arrow-right" @click="setSection('transactions')">{{ $tx('View all orders') }}</v-btn></div>
              <v-alert v-if="ordersError" type="error" variant="tonal" class="ma-4">{{ $tx(ordersError) }}</v-alert>
              <p v-else-if="ordersLoading" class="seller-empty">{{ $tx('Loading orders…') }}</p>
              <p v-else-if="!sellerOrders.length" class="seller-empty">{{ $tx('Orders from Buyers will appear here.') }}</p>
              <button v-for="order in sellerOrders.slice(0, 5)" :key="order.id" type="button" class="seller-order-row" :class="{ 'seller-order-row--pending': orderFilterGroup(order.fulfillment_status) === 'pending' }" @click="openOrder(order)">
                <span class="seller-order-identity"><strong>#{{ orderReference(order.id) }}</strong><small>{{ order.buyer_display_name || $tx('Buyer') }} <span aria-hidden="true">·</span> {{ formatShortDate(order.created_at) }}</small></span>
                <span class="seller-row-trailing"><strong>{{ formatPricePhp(normalizeOrderAmount(order.total_amount)) }}</strong><small class="seller-status" :class="`seller-status--${orderFilterGroup(order.fulfillment_status)}`">{{ orderStatusText(order.fulfillment_status) }}</small></span>
              </button>
              <button v-if="pendingSellerOrders.length" type="button" class="seller-attention" @click="setSection('transactions')"><v-icon icon="mdi-clock-alert" size="17" aria-hidden="true" /><span>{{ $tx(pendingSellerOrders.length === 1 ? '{count} order awaiting your review' : '{count} orders awaiting your review', { count: pendingSellerOrders.length }) }}</span><v-icon icon="mdi-arrow-right" size="17" aria-hidden="true" /></button>
            </section>
            <div class="seller-inventory-column"><section class="workspace-side-card seller-dashboard-section seller-inventory" aria-labelledby="inventory-heading">
              <div class="section-heading"><div><p class="seller-eyebrow">{{ $tx('YOUR CATALOG') }}</p><h2 id="inventory-heading">{{ $tx('Inventory') }}</h2></div><img src="/assets/siklo-seller-mascot.svg" alt="" class="seller-inventory-art" /></div>
              <div class="inventory-overview">
                <div><v-icon icon="mdi-check-circle" size="18" aria-hidden="true" /><span>{{ $tx('Active') }}</span><strong>{{ activeListingsCount }}</strong></div>
                <div><v-icon icon="mdi-package-variant" size="18" aria-hidden="true" /><span>{{ $tx('Inactive') }}</span><strong>{{ sellerListings.length - activeListingsCount }}</strong></div>
              </div>
              <button type="button" class="inventory-link" @click="setSection('listings')"><span>{{ $tx('Manage listings') }}</span><v-icon icon="mdi-arrow-right" size="18" aria-hidden="true" /></button>
            </section>
            <section class="workspace-side-card seller-quick-actions" :aria-label="$tx('Quick actions')"><p class="seller-eyebrow">{{ $tx('QUICK ACTIONS') }}</p><button type="button" @click="setSection('add')" :disabled="!canManageListings"><v-icon icon="mdi-plus-box" aria-hidden="true" />{{ $tx('Add a material') }}<v-icon icon="mdi-arrow-right" size="16" aria-hidden="true" /></button><button type="button" @click="setSection('transactions')"><v-icon icon="mdi-receipt-text" aria-hidden="true" />{{ $tx('Review orders') }}<v-icon icon="mdi-arrow-right" size="16" aria-hidden="true" /></button><router-link to="/chat"><v-icon icon="mdi-message-text" aria-hidden="true" />{{ $tx('Open messages') }}<v-icon icon="mdi-arrow-right" size="16" aria-hidden="true" /></router-link></section></div>
          </div>
          <section class="workspace-side-card seller-dashboard-section" aria-labelledby="latest-goods-heading">
            <div class="section-heading"><div><p class="seller-eyebrow">{{ $tx('FROM YOUR CATALOG') }}</p><h2 id="latest-goods-heading">{{ $tx('Latest goods') }}</h2></div><v-btn variant="text" color="primary" append-icon="mdi-arrow-right" @click="setSection('listings')">{{ $tx('View listings') }}</v-btn></div>
            <p v-if="!recentListings.length" class="seller-empty">{{ $tx('Your published goods will appear here.') }}</p>
            <div v-else class="recent-goods">
              <button v-for="listing in recentListings" :key="listing.id" type="button" class="recent-good" :aria-label="$tx('Edit {name}', { name: listing.title || $tx('listing') })" @click="openListingPreview(listing)">
                <div class="recent-good-photo">
                  <v-img v-if="listing.image_url" :src="listing.image_url" :alt="listing.title || $tx('Material')" cover><template #error><v-icon icon="mdi-package-variant-closed" size="28" /></template></v-img>
                  <v-icon v-else icon="mdi-package-variant-closed" size="28" class="recent-good-placeholder" />
                  <span v-if="isRepresentativeDemoImage(listing.image_url)" class="recent-good-disclosure">{{ $tx('Representative demo photo') }}</span>
                </div>
                <div class="recent-good-details"><small>{{ listing.type || $tx('Material') }}</small><strong>{{ listing.title || $tx('Untitled listing') }}</strong><div class="recent-good-bottom"><span>{{ formatPricePhp(listing.price) }}<small v-if="listing.measurement_unit"> / {{ listing.measurement_unit }}</small></span><span class="seller-status" :class="(listing.status || 'active').toLowerCase() === 'active' ? 'seller-status--active' : 'seller-status--inactive'">{{ listing.status || 'active' }}</span></div></div>
              </button>
            </div>
          </section>
        </div>

        <!-- SECTION 2: MY LISTINGS -->
        <div v-else-if="activeSection === 'listings'">
          <SellerListWidget ref="sellerListWidget" @add-listing="setSection('add')" />
        </div>

        <!-- SECTION 3: ADD LISTING -->
        <div v-else-if="activeSection === 'add'">
          <SellerListings @created="handleListingCreated" />
        </div>

        <!-- SECTION 4: SALES ANALYTICS -->
        <div v-else-if="activeSection === 'analytics'">
          <SellerAnalytics v-if="sellerId" :seller-id="sellerId" @manage-listings="setSection('listings')" @add-listing="setSection('add')" />
        </div>

        <!-- SECTION 5: MESSAGES -->
        <div v-else-if="activeSection === 'messages'">
          <v-card class="workspace-side-card pa-4 pa-md-6" variant="outlined">
            <div class="d-flex align-center justify-space-between flex-wrap ga-2 mb-4">
              <div>
                <h2 class="text-h5 font-weight-bold mb-1">{{ $tx('Buyer Messages') }}</h2>
                <p class="text-body-2 text-medium-emphasis mb-0">
                  {{ $tx('Product inquiries and delivery coordination with Buyers.') }}
                </p>
              </div>
              <v-btn
                variant="outlined"
                size="small"
                prepend-icon="mdi-open-in-new"
                to="/chat"
              >
                {{ $tx('Open messages') }}
              </v-btn>
            </div>
            <v-divider class="mb-4" />

            <MessagesPanel />
          </v-card>
        </div>

        <!-- SECTION 5: ORDERS / TRANSACTIONS -->
        <div v-else-if="activeSection === 'transactions'">
          <v-card class="workspace-side-card seller-orders-workspace" variant="outlined">
            <div class="seller-order-ledger" :aria-label="$tx('Order overview')">
              <button type="button" :disabled="!ordersLoaded || !!ordersError" :class="{ selected: sellerOrderFilter === 'pending' }" @click="sellerOrderFilter = 'pending'"><span>{{ $tx('Awaiting Seller acceptance') }}</span><strong>{{ ordersLoaded && !ordersError ? sellerFilterCount('pending') : '-' }}</strong></button>
              <button type="button" :disabled="!ordersLoaded || !!ordersError" :class="{ selected: sellerOrderFilter === 'active' }" @click="sellerOrderFilter = 'active'"><span>{{ $tx('Active fulfillment') }}</span><strong>{{ ordersLoaded && !ordersError ? activeFulfillmentCount : '-' }}</strong></button>
              <button type="button" :disabled="!ordersLoaded || !!ordersError" :class="{ selected: sellerOrderFilter === 'awaiting' }" @click="sellerOrderFilter = 'awaiting'"><span>{{ $tx('Awaiting Buyer confirmation') }}</span><strong>{{ ordersLoaded && !ordersError ? sellerFilterCount('awaiting') : '-' }}</strong></button>
              <button type="button" :disabled="!ordersLoaded || !!ordersError" :class="{ selected: sellerOrderFilter === 'completed' }" @click="sellerOrderFilter = 'completed'"><span>{{ $tx('Completed orders') }}</span><strong>{{ ordersLoaded && !ordersError ? sellerFilterCount('completed') : '-' }}</strong></button>
            </div>
            <div class="seller-order-toolbar">
              <v-text-field v-model="orderSearch" :aria-label="$tx('Search orders')" :placeholder="$tx('Search reference, Buyer or product')" prepend-inner-icon="mdi-magnify" variant="outlined" density="comfortable" hide-details class="seller-order-search" />
              <v-select v-model="orderSort" :items="[{ title: 'Newest first', value: 'newest' }, { title: 'Oldest first', value: 'oldest' }]" :item-title="(o) => $tx(o.title)" item-value="value" :aria-label="$tx('Sort orders')" variant="outlined" density="comfortable" hide-details class="seller-order-sort" />
              <div class="seller-order-filters" :aria-label="$tx('Filter orders')"><button v-for="option in sellerFilterOptions" :key="option.value" type="button" :class="{ selected: sellerOrderFilter === option.value }" :aria-pressed="sellerOrderFilter === option.value" :disabled="!!ordersError" @click="sellerOrderFilter = option.value">{{ $tx(option.label) }}<span v-if="ordersLoaded && !ordersError">{{ sellerFilterCount(option.value) }}</span></button></div>
              <p v-if="ordersLoaded && !ordersError" class="seller-order-count">{{ $tx('Showing') }} {{ filteredSellerOrders.length }} {{ $tx('of') }} {{ sellerOrders.length }} {{ $tx('orders') }}</p>
            </div>

            <v-alert v-if="ordersError" type="error" variant="tonal" class="mx-4 mt-3">
              {{ $tx(ordersError) }}
              <template #append>
                <v-btn size="small" variant="text" color="error" :loading="ordersLoading" @click="loadSellerOrders">{{ $tx('Retry') }}</v-btn>
              </template>
            </v-alert>

            <div v-if="ordersLoading && !ordersLoaded" class="d-flex align-center justify-center py-8 text-medium-emphasis">
              <v-progress-circular indeterminate size="22" width="2" class="me-2" />{{ $tx('Loading Seller orders…') }}
            </div>

            <div
              v-else-if="ordersLoaded && !ordersError && sellerOrders.length === 0 && sellerTransactions.length === 0"
              class="seller-orders-empty"
            >
              <v-icon icon="mdi-receipt-text" size="25" aria-hidden="true" />
              <h2>{{ $tx('No orders yet') }}</h2><p>{{ $tx('Buyer orders on your listings will appear here.') }}</p>
            </div>

            <template v-else-if="ordersLoaded && !ordersError">
              <div v-if="sellerOrders.length">
                <div class="seller-order-table-wrap"><table class="seller-order-table"><colgroup><col class="order-col-reference" /><col class="order-col-buyer" /><col class="order-col-goods" /><col class="order-col-fulfillment" /><col class="order-col-payment" /><col class="order-col-total" /><col class="order-col-status" /><col class="order-col-actions" /></colgroup><thead><tr><th scope="col">{{ $tx('Order / date') }}</th><th scope="col">{{ $tx('Buyer') }}</th><th scope="col">{{ $tx('Purchased goods') }}</th><th scope="col">{{ $tx('Fulfillment') }}</th><th scope="col">{{ $tx('Payment') }}</th><th scope="col" class="numeric">{{ $tx('Order total') }}</th><th scope="col">{{ $tx('Order status') }}</th><th scope="col">{{ $tx('Actions') }}</th></tr></thead><tbody>
                  <tr v-for="order in filteredSellerOrders" :key="order.id" :class="{ 'order-row-pending': orderFilterGroup(order.fulfillment_status) === 'pending' }">
                    <td class="order-reference"><span class="mobile-label">{{ $tx('Order / date') }}</span><strong>#{{ orderReference(order.id) }}</strong><small>{{ formatShortDate(order.created_at) }}</small></td>
                    <td><span class="mobile-label">{{ $tx('Buyer') }}</span><strong>{{ order.buyer_display_name || sellerOrderDetails[order.id]?.buyer_name || $tx('Buyer') }}</strong></td>
                    <td class="order-goods"><span class="mobile-label">{{ $tx('Purchased goods') }}</span><span class="order-goods-line"><span class="seller-order-thumb"><v-img v-if="order.fulfillment_order_items[0]?.listings?.image_url" :src="order.fulfillment_order_items[0].listings.image_url" :alt="order.fulfillment_order_items[0].listings.title || $tx('Product')" cover width="40" height="40"><template #error><v-icon icon="mdi-package-variant-closed" size="20" /></template></v-img><v-icon v-else icon="mdi-package-variant-closed" size="20" /></span><span><strong>{{ order.fulfillment_order_items[0]?.listings?.title || (order.fulfillment_order_items[0] ? $tx('Listing #{id}', { id: order.fulfillment_order_items[0].listing_id }) : $tx('Historical goods unavailable')) }}</strong><small v-if="order.fulfillment_order_items.length > 1">+{{ order.fulfillment_order_items.length - 1 }} {{ $tx('more') }} {{ $tx(order.fulfillment_order_items.length === 2 ? 'item' : 'items') }}</small></span></span></td>
                    <td><span class="mobile-label">{{ $tx('Fulfillment') }}</span>{{ $tx(fulfillmentMethodLabel(order)) }}</td>
                    <td><span class="mobile-label">{{ $tx('Payment') }}</span><span class="order-payment-state">{{ !order.is_legacy && !sellerOrderDetails[order.id] ? $tx('Payment unavailable') : $tx(paymentStatusLabel(sellerOrderDetails[order.id]?.payment?.status ?? (order.is_legacy ? 'not_recorded' : null))) }}</span></td>
                    <td class="numeric"><span class="mobile-label">{{ $tx('Order total') }}</span><strong>{{ formatPricePhp(normalizeOrderAmount(order.total_amount)) }}</strong></td>
                    <td><span class="mobile-label">{{ $tx('Order status') }}</span><span class="seller-order-status" :class="`seller-order-status--${orderStatusColor(order.fulfillment_status)}`">{{ $tx(orderStatusLabel(order.fulfillment_status)) }}</span></td>
                    <td class="order-row-action"><v-btn variant="text" color="primary" size="small" :aria-label="$tx('View details for order {reference}', { reference: orderReference(order.id) })" @click="openOrder(order)">{{ $tx('View details') }}</v-btn></td>
                  </tr>
                </tbody></table></div>
                <p v-if="!filteredSellerOrders.length" class="seller-orders-empty">{{ $tx('No orders match this search or status filter.') }}</p>
              </div>

              <OrderActionReasonDialog
                v-model="declineDialogOpen"
                :title="$tx('Decline order')"
                prompt="Tell the Buyer why you are declining this order. Any simulated payment will be refunded."
                :loading="sellerActionLoading === 'decline'"
                @confirm="confirmDecline"
              />

              <div v-if="sellerTransactions.length">
                <v-divider v-if="sellerOrders.length" class="my-5" />
                <h3 class="text-subtitle-1 font-weight-bold mb-3">{{ $tx('Legacy transactions') }}</h3>
                <v-table density="comfortable" class="seller-legacy-table">
                  <thead>
                    <tr>
                      <th>{{ $tx('Order ID') }}</th>
                      <th>{{ $tx('Listing') }}</th>
                      <th>{{ $tx('Historical price') }}</th>
                      <th>{{ $tx('Date') }}</th>
                      <th>{{ $tx('Status') }}</th>
                      <th class="text-right">{{ $tx('Update Status') }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="tx in sellerTransactions" :key="tx.id">
                      <td class="font-weight-bold"><span class="mobile-label">{{ $tx('Transaction') }}</span>#{{ tx.id }}</td>
                      <td>
                        <span class="mobile-label">{{ $tx('Listing') }}</span>
                        {{
                          (tx.listing_id &&
                            listingById.get(tx.listing_id)?.title) ||
                          `Listing #${tx.listing_id ?? "N/A"}`
                        }}
                      </td>
                      <td><span class="mobile-label">{{ $tx('Historical price') }}</span>{{ $tx('Not recorded') }}</td>
                      <td><span class="mobile-label">{{ $tx('Date') }}</span>{{ formatShortDate(tx.created_at) }}</td>
                      <td>
                        <span class="mobile-label">{{ $tx('Status') }}</span>
                        <v-chip
                          size="small"
                          :color="tx.status === 'completed' ? 'success' : tx.status === 'cancelled' ? 'error' : tx.status === 'confirmed' ? 'info' : 'warning'"
                          variant="tonal"
                          class="text-capitalize"
                        >
                          {{ tx.status || "pending" }}
                        </v-chip>
                      </td>
                      <td class="text-right"><span class="mobile-label">{{ $tx('Action') }}</span>
                        <v-menu>
                          <template #activator="{ props }">
                            <v-btn
                              v-bind="props"
                              size="small"
                              variant="outlined"
                              color="primary"
                              :loading="updatingTxId === tx.id"
                              append-icon="mdi-chevron-down"
                            >
                              {{ $tx('Manage') }}
                            </v-btn>
                          </template>
                          <v-list density="compact">
                            <v-list-item
                              v-for="statusOption in [
                                'pending',
                                'confirmed',
                                'completed',
                                'cancelled',
                              ]"
                              :key="statusOption"
                              :title="$tx('Mark as {status}', { status: $tx(statusOption) })"
                              @click="pendingLegacyStatus = { id: tx.id, status: statusOption }; legacyActionDialogOpen = true"
                            />
                          </v-list>
                        </v-menu>
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </template>
          </v-card>
        </div>

        <!-- SECTION 6: SETTINGS -->
        <div v-else-if="activeSection === 'settings'">
          <SettingsWidget seller-presentation>
            <template #delivery>
              <SellerDeliverySettings />
            </template>
          </SettingsWidget>
        </div>
        <v-dialog v-model="orderDrawerOpen" class="seller-order-dialog" location="right" :max-width="smAndDown ? undefined : 800" :fullscreen="smAndDown">
          <SellerOrderDetailsDrawer v-if="selectedOrder" :order="selectedOrder" :pickup-localities="sellerPickupLocalities" :details="sellerOrderDetails[selectedOrder.id] ?? null" :action-loading="sellerActionOrderId === selectedOrder.id ? sellerActionLoading : null" @action="handleSellerOrderAction" @close="orderDrawerOpen = false" />
        </v-dialog>
        <v-dialog v-model="actionDialogOpen" max-width="420" :persistent="!!sellerActionLoading">
          <v-card class="seller-action-dialog" variant="flat"><p class="seller-eyebrow">{{ $tx('SIKLO / ORDER ACTION') }}</p><h2>{{ $tx(pendingOrderAction?.action.label) }}</h2><p>{{ $tx('Update order #') }}{{ pendingOrderAction ? orderReference(pendingOrderAction.order.id) : '' }}{{ $tx('? This records the next fulfillment stage for the Buyer.') }}</p>
            <v-card-actions><v-btn variant="text" :disabled="!!sellerActionLoading" @click="actionDialogOpen = false; pendingOrderAction = null">{{ $tx('Back') }}</v-btn><v-btn color="primary" variant="flat" :loading="!!sellerActionLoading" @click="confirmSellerAction">{{ $tx('Confirm') }} {{ $tx(pendingOrderAction?.action.label) }}</v-btn></v-card-actions>
          </v-card>
        </v-dialog>
        <v-dialog v-model="legacyActionDialogOpen" max-width="420" :persistent="updatingTxId !== null">
          <v-card class="seller-action-dialog" variant="flat"><p class="seller-eyebrow">{{ $tx('SIKLO / LEGACY TRANSACTION') }}</p><h2>{{ $tx('Update transaction status') }}</h2><p>{{ $tx('Mark transaction #') }}{{ pendingLegacyStatus?.id }} {{ $tx('as') }} {{ pendingLegacyStatus?.status }}{{ $tx('? This uses the existing transaction workflow.') }}</p>
            <v-card-actions><v-btn variant="text" :disabled="updatingTxId !== null" @click="legacyActionDialogOpen = false; pendingLegacyStatus = null">{{ $tx('Back') }}</v-btn><v-btn :color="pendingLegacyStatus?.status === 'cancelled' ? 'error' : 'primary'" variant="flat" :loading="updatingTxId !== null" @click="confirmLegacyStatus">{{ $tx('Confirm status') }}</v-btn></v-card-actions>
          </v-card>
        </v-dialog>
      </v-container>
    </template>
  </InnerLayoutWrapper>
</template>

<style scoped>
  :global(.seller-order-dialog .v-overlay__content) { position: fixed !important; inset: 0 0 0 auto !important; margin: 0 !important; max-height: 100dvh !important; overflow: hidden !important; }
.workspace-side-card {
  border-radius: 3px !important;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), .14) !important;
  box-shadow: none !important;
}

.messages-log {
  min-height: 180px;
  max-height: 360px;
  overflow-y: auto;
}

.message-bubble {
  border-radius: 12px;
  background: rgba(var(--v-theme-surface-variant), 0.45);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.seller-workspace { max-width: 1512px; margin: auto; color: rgb(var(--v-theme-on-surface)); }
.seller-page-header { display: flex; justify-content: space-between; align-items: end; gap: 20px; margin: 0 0 18px; }
.seller-page-header h1 { margin: 3px 0 5px; font: 400 clamp(31px, 3vw, 40px)/1.12 Georgia, serif; overflow-wrap: anywhere; }
.seller-page-header p:last-child { margin: 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 14px; }
.seller-header-actions { display: flex; gap: 9px; flex-wrap: wrap; }
.seller-eyebrow { margin: 0; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
.seller-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid rgba(var(--v-theme-on-surface), .14); background: rgb(var(--v-theme-surface)); margin-bottom: 18px; }
.seller-metric { position: relative; display: flex; align-items: flex-start; gap: 12px; min-width: 0; min-height: 100px; padding: 18px 20px; border: 0; text-align: left; color: rgb(var(--v-theme-on-surface)); background: transparent; text-decoration: none; cursor: pointer; }
.seller-metric + .seller-metric { border-left: 1px solid rgba(var(--v-theme-on-surface), .12); }
.seller-metric > .v-icon:first-child { flex: none; margin-top: 2px; font-size: 20px; color: rgb(var(--v-theme-primary)); }
.seller-metric-copy { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
.seller-metric-copy > span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; font-weight: 600; line-height: 1.35; }
.seller-metric-copy strong { font: 400 30px/1 Georgia, serif; font-variant-numeric: tabular-nums; }
.seller-metric-arrow { margin: 3px 0 0 auto; color: rgb(var(--v-theme-on-surface-variant)); opacity: .8; }
.seller-metric:hover, .seller-metric:focus-visible { background: rgba(var(--v-theme-primary), .065); }
.seller-metric:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -3px; }
.seller-metric-attention > .v-icon:first-child { color: #996517; }
.seller-dashboard-grid { display: grid; grid-template-columns: minmax(0, 1.72fr) minmax(275px, .9fr); gap: 18px; align-items: start; margin-bottom: 18px; }
.seller-dashboard-section { min-width: 0; overflow: hidden; }
.section-heading { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 15px 20px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }
.section-heading :deep(.v-btn) { flex: none; }
.section-heading h2 { margin: 3px 0 0; font: 400 24px/1.2 Georgia, serif; }
.seller-empty { margin: 0; padding: 24px 20px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.seller-order-row { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 16px; text-align: left; padding: 10px 20px 10px 17px; border: 0; border-left: 3px solid transparent; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); color: inherit; background: transparent; cursor: pointer; }
.seller-order-row--pending { border-left-color: #aa741f; background: rgba(var(--v-theme-warning), .055); }
.seller-order-row:hover, .seller-order-row:focus-visible { background: rgba(var(--v-theme-primary), .07); }
.seller-order-row:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -2px; }
.seller-order-row span { min-width: 0; }
.seller-order-row strong { display: block; font-size: 13px; font-weight: 700; overflow-wrap: anywhere; }
.seller-order-row small { display: block; margin-top: 4px; font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.seller-order-row small span { display: inline; }
.seller-row-trailing { text-align: right; flex: none; }
.seller-order-row .seller-status { display: inline-flex; align-items: center; gap: 6px; max-width: 210px; padding: 3px 7px; border-radius: 2px; font-size: 11px; font-weight: 700; line-height: 1.25; text-align: left; }
.seller-status::before { content: ""; display: inline-block; width: 6px; height: 6px; flex: none; border-radius: 50%; background: currentColor; }
.seller-status--pending { color: #805217 !important; background: #f8e9c6; }
.seller-status--active { color: #285c40 !important; background: #e4f0e5; }
.seller-status--completed { color: #285c40 !important; background: #e4f0e5; }
.seller-status--closed, .seller-status--inactive { color: #5e6260 !important; background: #eeeee9; }
.seller-attention { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 40px; padding: 8px 20px; border: 0; color: #704c16; background: #fcf2d9; font-size: 12px; font-weight: 700; text-align: left; cursor: pointer; }
.seller-attention > .v-icon:last-child { margin-left: auto; }
.seller-attention:hover, .seller-attention:focus-visible { background: #f8e7bd; }
.seller-attention:focus-visible, .inventory-link:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -3px; }
.seller-inventory .section-heading { min-height: 83px; }
.seller-inventory-column { display: grid; align-content: start; gap: 12px; min-width: 0; }
.seller-quick-actions { padding: 14px 18px 7px; }
.seller-quick-actions > p { margin-bottom: 7px; }
.seller-quick-actions > button, .seller-quick-actions > a { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 37px; padding: 4px 2px; border: 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .09); background: transparent; color: rgb(var(--v-theme-on-surface)); text-align: left; text-decoration: none; font-size: 12px; font-weight: 600; cursor: pointer; }
.seller-quick-actions > button > .v-icon:first-child, .seller-quick-actions > a > .v-icon:first-child { color: rgb(var(--v-theme-primary)); }
.seller-quick-actions > button > .v-icon:last-child, .seller-quick-actions > a > .v-icon:last-child { margin-left: auto; color: rgb(var(--v-theme-on-surface-variant)); }
.seller-quick-actions > button:hover, .seller-quick-actions > a:hover { color: rgb(var(--v-theme-primary)); }
.seller-quick-actions > button:focus-visible, .seller-quick-actions > a:focus-visible, .recent-good:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -3px; }
.seller-quick-actions > button:disabled { opacity: .5; cursor: not-allowed; }
.seller-inventory-art { display: block; flex: none; width: 98px; height: 94px; object-fit: contain; align-self: center; }
.inventory-overview { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 18px 20px; }
.inventory-overview > div { display: grid; grid-template-columns: 19px minmax(0, 1fr); align-items: center; column-gap: 8px; row-gap: 6px; }
.inventory-overview > div + div { padding-left: 17px; border-left: 1px solid rgba(var(--v-theme-on-surface), .12); }
.inventory-overview .v-icon { color: rgb(var(--v-theme-primary)); }
.inventory-overview span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.inventory-overview strong { grid-column: 1 / -1; font: 400 29px/1 Georgia, serif; font-variant-numeric: tabular-nums; }
.inventory-link { display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 12px 20px; border: 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); color: rgb(var(--v-theme-primary)); background: transparent; font-size: 12px; font-weight: 700; text-align: left; cursor: pointer; }
.inventory-link:hover { background: rgba(var(--v-theme-primary), .06); }
.recent-goods { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.recent-good { min-width: 0; padding: 14px; border: 0; border-right: 1px solid rgba(var(--v-theme-on-surface), .1); background: transparent; color: inherit; text-align: left; cursor: pointer; }
.recent-good:hover { background: rgba(var(--v-theme-primary), .045); }
.recent-good:last-child { border-right: 0; }
.recent-good-photo { background: transparent; }
.recent-good-photo .v-img, .recent-good-placeholder { width: 100%; height: clamp(105px, 10vw, 155px); background: rgba(var(--v-theme-primary), .07); }
.recent-good-placeholder { display: grid; place-items: center; }
.recent-good-disclosure { display: block; padding: 6px 0 0; color: rgb(var(--v-theme-on-surface-variant)); background: transparent; font-size: 10px; line-height: 1.2; }
.recent-good-details { padding: 10px 2px 2px; min-width: 0; }
.recent-good-details > small { display: block; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.recent-good-details > strong { display: -webkit-box; min-height: 36px; margin-top: 4px; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: 13px; line-height: 1.35; }
.recent-good-bottom { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 11px; font-size: 12px; font-weight: 700; }
.recent-good-bottom > span:first-child { white-space: nowrap; }
.recent-good-bottom small { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; font-weight: 400; }
.recent-good-bottom .seller-status { display: inline-flex; align-items: center; gap: 5px; padding: 3px 6px; font-size: 10px; font-weight: 700; text-transform: capitalize; }
:global(.v-theme--dark .seller-workspace .seller-status--pending) { color: #f2d292 !important; background: #4b391d; }
:global(.v-theme--dark .seller-workspace .seller-status--active) { color: #b1dbbb !important; background: #294334; }
:global(.v-theme--dark .seller-workspace .seller-status--completed) { color: #b1dbbb !important; background: #294334; }
:global(.v-theme--dark .seller-workspace .seller-status--closed), :global(.v-theme--dark .seller-workspace .seller-status--inactive) { color: #c3c8c3 !important; background: #343b37; }
:global(.v-theme--dark .seller-workspace .seller-attention) { color: #f2d292; background: #3b321e; }
:global(.v-theme--dark .seller-workspace .seller-attention:hover), :global(.v-theme--dark .seller-workspace .seller-attention:focus-visible) { background: #4b3d22; }
:global(.v-theme--dark .seller-workspace .seller-metric-attention > .v-icon:first-child) { color: #f2d292; }
.status-warning { color: rgb(var(--v-theme-warning)); }
.status-info, .status-primary { color: rgb(var(--v-theme-primary)); }
.status-success { color: rgb(var(--v-theme-success)); }
.status-error { color: rgb(var(--v-theme-error)); }
.status-muted { color: rgb(var(--v-theme-on-surface-variant)); }
.seller-order-search { max-width: 480px; }
.seller-order-list { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
.seller-order-summary { width: 100%; display: grid; grid-template-columns: 48px minmax(180px, 1.5fr) minmax(150px, 1fr) minmax(140px, .7fr) 20px; gap: 16px; align-items: center; text-align: left; padding: 13px 14px; border: 0; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); background: transparent; color: inherit; cursor: pointer; }
.seller-order-thumb { width: 48px; height: 48px; display: grid; place-items: center; background: rgba(var(--v-theme-primary), .07); }
.seller-order-summary:hover, .seller-order-summary:focus-visible { background: rgba(var(--v-theme-primary), .07); }
.seller-order-summary:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -2px; }
.seller-order-summary span { min-width: 0; }
.seller-order-summary strong, .seller-order-summary small { display: block; }
.seller-order-summary strong { font-size: 13px; }
.seller-order-summary small { margin-top: 3px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; overflow-wrap: anywhere; }
.seller-order-summary small.status-warning { color: rgb(var(--v-theme-warning)); }
.seller-order-summary small.status-info, .seller-order-summary small.status-primary { color: rgb(var(--v-theme-primary)); }
.seller-order-summary small.status-success { color: rgb(var(--v-theme-success)); }
.seller-order-summary small.status-error { color: rgb(var(--v-theme-error)); }
.seller-order-summary-total { text-align: right; }
.seller-order-drawer { height: min(100dvh, 1000px); width: min(720px, 100vw); display: flex; flex-direction: column; border-radius: 0 !important; background: rgb(var(--v-theme-surface)); }
.seller-order-drawer-header { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .14); }
.seller-order-drawer-header h2 { font: 400 27px/1.2 Georgia, serif; margin: 2px 0 0; }
.seller-order-drawer-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 16px; }
.seller-order-drawer-body :deep(.order-card) { border: 0; box-shadow: none; background: transparent; }
.seller-listings-layout { display: grid; grid-template-columns: minmax(0, 1fr) 270px; gap: 20px; align-items: start; }
.seller-listings-layout > * { min-width: 0; }
.seller-tips { background: rgba(var(--v-theme-primary), .045); }
.seller-tips h2 { display: flex; gap: 10px; align-items: center; margin-bottom: 18px; }
.seller-tips ul { list-style: none; padding: 0; }
.seller-tips li { position: relative; padding-left: 24px; margin: 12px 0; font-size: .875rem; line-height: 1.5; }
.seller-tips li::before { content: '\2713'; position: absolute; left: 0; color: rgb(var(--v-theme-primary)); font-weight: 700; }
.seller-tips p { border-top: 1px solid rgba(var(--v-theme-on-surface), .1); padding-top: 16px; margin-top: 18px; font-size: .875rem; color: rgb(var(--v-theme-on-surface-variant)); }
.seller-workspace :deep(.v-btn) { text-transform: none; letter-spacing: 0; }
.seller-workspace :deep(.v-field) { border-radius: 3px; }
@media (max-width: 1279px) { .seller-listings-layout { grid-template-columns: minmax(0, 1fr); } .seller-context { display: none; } }
@media (max-width: 1050px) { .seller-dashboard-grid { grid-template-columns: 1fr; } .recent-goods { grid-template-columns: repeat(2, minmax(0, 1fr)); } .recent-good:nth-child(2) { border-right: 0; } .recent-good:nth-child(-n + 2) { border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); } }
@media (max-width: 959px) { .seller-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } .seller-metric:nth-child(3) { border-left: 0; } .seller-metric:nth-child(n + 3) { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); } }
@media (max-width: 750px) { .seller-order-summary { grid-template-columns: 48px minmax(0, 1fr) auto; gap: 8px; } .seller-order-thumb { grid-column: 1; grid-row: 1 / span 2; } .seller-order-summary-main { grid-column: 2; } .seller-order-summary-meta { grid-column: 2; } .seller-order-summary-total { grid-column: 3; grid-row: 1 / span 2; } .seller-order-summary > .v-icon { display: none; } .seller-order-drawer { height: 100dvh; } }
@media (max-width: 600px) { .seller-page-header { align-items: start; flex-direction: column; gap: 12px; } .seller-metric { min-height: 91px; padding: 14px 11px; gap: 8px; } .seller-metric > .v-icon:first-child { font-size: 18px; } .seller-metric-copy > span { font-size: 11px; } .seller-metric-arrow { display: none !important; } .seller-order-row { padding-inline: 11px; gap: 8px; } .seller-row-trailing { max-width: 48%; } .seller-order-row .seller-status { max-width: 160px; } .section-heading { padding: 12px 14px; } .section-heading h2 { font-size: 22px; } .section-heading :deep(.v-btn) { padding-inline: 5px; font-size: 12px; } .recent-good { padding: 10px; } .recent-good-bottom > span:first-child { white-space: normal; } .seller-order-summary { grid-template-columns: 40px minmax(0, 1fr); } .seller-order-thumb { width: 40px; height: 40px; } .seller-order-summary-main { grid-column: 2; } .seller-order-summary-meta, .seller-order-summary-total { grid-column: 2; grid-row: auto; text-align: left; } .seller-order-summary-main strong { overflow-wrap: normal; } }
@media (max-width: 1050px) { .recent-good-photo .v-img, .recent-good-placeholder { height: 160px; } }
@media (max-width: 600px) { .recent-good-photo .v-img, .recent-good-placeholder { height: 120px; } }
@media (max-width: 360px) { .recent-goods { grid-template-columns: 1fr; } .recent-good { border-right: 0; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); } .recent-good-photo .v-img, .recent-good-placeholder { height: 140px; } }

.seller-orders-workspace { overflow: hidden; }
.seller-order-ledger { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border-bottom: 1px solid rgba(var(--v-theme-on-surface), .14); }
.seller-order-ledger button { min-width: 0; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding: 17px 19px; border: 0; border-right: 1px solid rgba(var(--v-theme-on-surface), .12); background: transparent; color: inherit; text-align: left; cursor: pointer; }
.seller-order-ledger button:last-child { border-right: 0; }.seller-order-ledger button:hover, .seller-order-ledger button.selected { background: rgba(var(--v-theme-primary), .055); }.seller-order-ledger button:disabled { cursor: default; }.seller-order-ledger button:focus-visible, .seller-order-filters button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: -3px; }
.seller-order-ledger span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; font-weight: 600; }.seller-order-ledger strong { font: 400 25px/1 Georgia, serif; font-variant-numeric: tabular-nums; }
.seller-order-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 14px 18px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }.seller-order-search { flex: 1 1 310px; max-width: none; min-width: 0; }.seller-order-sort { flex: 0 1 180px; min-width: 155px; }
.seller-order-filters { display: flex; flex-wrap: wrap; gap: 5px; width: 100%; }.seller-order-filters button { display: inline-flex; align-items: center; gap: 7px; min-height: 34px; padding: 5px 10px; border: 1px solid rgba(var(--v-theme-on-surface), .2); border-radius: 2px; color: rgb(var(--v-theme-on-surface)); background: transparent; font-size: 12px; font-weight: 700; cursor: pointer; }.seller-order-filters button.selected { border-color: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); background: rgb(var(--v-theme-primary)); }.seller-order-filters span { font-variant-numeric: tabular-nums; opacity: .78; }.seller-order-count { margin: 0 0 0 auto; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.seller-order-table-wrap { width: 100%; }.seller-order-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 12px; }.seller-order-table .order-col-reference { width: 12%; }.seller-order-table .order-col-buyer { width: 11%; }.seller-order-table .order-col-goods { width: 18%; }.seller-order-table .order-col-fulfillment { width: 12%; }.seller-order-table .order-col-payment { width: 12%; }.seller-order-table .order-col-total { width: 11%; }.seller-order-table .order-col-status { width: 13%; }.seller-order-table .order-col-actions { width: 11%; }.seller-order-table th { padding: 12px 13px; color: rgb(var(--v-theme-on-surface-variant)); background: rgba(var(--v-theme-primary), .035); font-size: 10px; text-align: left; vertical-align: middle; }
.seller-order-table td { padding: 13px; border-top: 1px solid rgba(var(--v-theme-on-surface), .1); vertical-align: middle; overflow-wrap: anywhere; }.seller-order-table td strong { font-weight: 700; }.seller-order-table td small { display: block; margin-top: 4px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }.seller-order-table tr.order-row-pending { box-shadow: inset 3px 0 #bc8b37; background: rgba(var(--v-theme-warning), .055); }.seller-order-table .numeric { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }.seller-order-table .order-goods-line { display: flex; align-items: center; gap: 8px; min-width: 0; }.seller-order-table .order-goods-line > span:last-child { min-width: 0; }.seller-order-thumb { display: inline-flex; flex: none; width: 40px; height: 40px; align-items: center; justify-content: center; overflow: hidden; }.seller-order-status { display: inline-flex; align-items: baseline; gap: 6px; font-size: 11px; font-weight: 700; line-height: 1.4; }.seller-order-status::before { content: ''; flex: none; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }.seller-order-status--warning { color: #80540a; }.seller-order-status--info, .seller-order-status--primary { color: #24516e; }.seller-order-status--success { color: #285c40; }.seller-order-status--error { color: #7f4140; }.seller-order-table .order-row-action { white-space: nowrap; overflow-wrap: normal; }.seller-order-table .order-row-action :deep(.v-btn) { min-width: 0; padding-inline: 2px; text-transform: none; letter-spacing: 0; font-size: 11px; }.seller-order-table .mobile-label { display: none; }.seller-orders-empty { padding: 35px 18px; text-align: center; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }.seller-orders-empty h2 { margin: 8px 0 4px; color: rgb(var(--v-theme-on-surface)); font: 400 22px Georgia, serif; }.seller-orders-empty p { margin: 0; }
.seller-action-dialog { padding: 22px; border-radius: 3px !important; background: rgb(var(--v-theme-surface)); }.seller-action-dialog h2 { margin: 5px 0 10px; font: 400 25px Georgia, serif; }.seller-action-dialog > p:not(.seller-eyebrow) { margin: 0 0 18px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; line-height: 1.5; }.seller-action-dialog :deep(.v-card-actions) { justify-content: end; padding: 0; }.seller-action-dialog :deep(.v-btn) { min-height: 42px; text-transform: none; letter-spacing: 0; }
:global(.v-theme--dark .seller-orders-workspace .seller-order-status--warning) { color: #f2d292; }:global(.v-theme--dark .seller-orders-workspace .seller-order-status--info), :global(.v-theme--dark .seller-orders-workspace .seller-order-status--primary) { color: #b6d9f1; }:global(.v-theme--dark .seller-orders-workspace .seller-order-status--success) { color: #b1dbbb; }:global(.v-theme--dark .seller-orders-workspace .seller-order-status--error) { color: #e9bab7; }
@media (max-width: 1200px) { .seller-order-table thead { display: none; }.seller-order-table, .seller-order-table tbody { display: block; }.seller-order-table tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px 16px; padding: 12px 15px; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }.seller-order-table td { display: block; padding: 2px; border: 0; }.seller-order-table .mobile-label { display: block; margin-bottom: 4px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }.seller-order-table td.numeric { text-align: left; }.seller-order-table td.order-goods { grid-column: span 2; }.seller-order-table td.order-row-action { grid-column: 1 / -1; } }
@media (max-width: 750px) { .seller-order-ledger { grid-template-columns: repeat(2, minmax(0, 1fr)); }.seller-order-ledger button:nth-child(2) { border-right: 0; }.seller-order-ledger button:nth-child(-n+2) { border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }.seller-order-table tr { grid-template-columns: repeat(2, minmax(0, 1fr)); }.seller-order-table td.order-goods { grid-column: 1 / -1; }.seller-order-table td.order-row-action { grid-column: 1 / -1; } }
@media (max-width: 390px) { .seller-order-ledger button { padding: 13px 11px; }.seller-order-ledger span { font-size: 10px; }.seller-order-ledger strong { font-size: 22px; }.seller-order-toolbar { padding: 12px; }.seller-order-sort { flex: 1 1 100%; }.seller-order-filters button { flex: 1 1 auto; justify-content: center; }.seller-order-table tr { gap: 8px; }.seller-order-table .order-reference { grid-column: 1 / -1; } }
.seller-legacy-table .mobile-label { display: none; }
@media (max-width: 750px) {
  .seller-legacy-table :deep(table), .seller-legacy-table :deep(tbody) { display: block; }
  .seller-legacy-table :deep(thead) { display: none; }
  .seller-legacy-table :deep(tr) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px 14px; padding: 13px 15px; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
  .seller-legacy-table :deep(td) { display: block; height: auto; padding: 0; border: 0; overflow-wrap: anywhere; }
  .seller-legacy-table .mobile-label { display: block; margin-bottom: 4px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; font-weight: 500; }
  .seller-legacy-table :deep(td:last-child) { text-align: left !important; }
}

</style>
