<script setup lang="ts">
import { tx, txQuantity } from "@/stores/locale";
import { computed, onMounted, ref, watch } from "vue";
import { fetchSellerAnalyticsOrders, fetchSellerListingsAllPages } from "@/services/sellerAnalyticsService";
import SellerAnalyticsMascot from "@/pages/seller/SellerAnalyticsMascot.vue";
import {
  aggregateBestSellers,
  completedSalesSeries,
  eligibleCompletedOrders,
  filterOrdersByField,
  formatPhpCentavos,
  missingCompletedTimestampCount,
  periodComparisonPercent,
  pesosToCentavos,
  resolveDateBounds,
  soldQuantityByListing,
  statusCounts,
  type AnalyticsOrder,
  type AnalyticsListing,
  type AnalyticsRange,
  type DateBounds,
} from "@/services/sellerAnalyticsCore";

const props = defineProps<{ sellerId: string }>();
const emit = defineEmits<{ manageListings: []; addListing: [] }>();

const range = ref<AnalyticsRange>("30d");
const todayManila = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (key: string) => parts.find((item) => item.type === key)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const customStart = ref(todayManila());
const customEnd = ref(todayManila());
const bestSellerSort = ref<"value" | "quantity">("value");
const chartMode = ref<"sales" | "orders">("sales");
const loading = ref(true);
const error = ref("");
const orders = ref<AnalyticsOrder[]>([]);
const listings = ref<AnalyticsListing[]>([]);
let requestSequence = 0;

const rangeItems = [
  { title: "Last 7 days", value: "7d" },
  { title: "Last 30 days", value: "30d" },
  { title: "Last 90 days", value: "90d" },
  { title: "This month", value: "month" },
  { title: "Custom dates", value: "custom" },
  { title: "All time", value: "all" },
];
const rangeLabel = computed(() => rangeItems.find((item) => item.value === range.value)?.title || "Selected range");
const bounds = computed<DateBounds | null>(() =>
  resolveDateBounds(range.value, new Date(), customStart.value, customEnd.value),
);
const invalidCustomRange = computed(() => range.value === "custom" && !bounds.value);

const load = async () => {
  if (!props.sellerId) return;
  const sequence = ++requestSequence;
  const sellerId = props.sellerId;
  loading.value = true;
  error.value = "";
  orders.value = [];
  listings.value = [];
  try {
    const [loadedOrders, loadedListings] = await Promise.all([
      fetchSellerAnalyticsOrders(sellerId),
      fetchSellerListingsAllPages(sellerId),
    ]);
    if (sequence !== requestSequence || sellerId !== props.sellerId) return;
    orders.value = loadedOrders;
    listings.value = loadedListings;
  } catch {
    if (sequence !== requestSequence || sellerId !== props.sellerId) return;
    error.value = "Seller analytics could not be loaded. Retry to try again.";
  } finally {
    if (sequence === requestSequence && sellerId === props.sellerId) loading.value = false;
  }
};

onMounted(load);
watch(() => props.sellerId, () => { void load(); });

const receivedOrders = computed(() =>
  bounds.value ? filterOrdersByField(orders.value, "created_at", bounds.value) : [],
);
const completedOrders = computed(() =>
  bounds.value ? eligibleCompletedOrders(orders.value, bounds.value) : [],
);
const previousCompletedOrders = computed(() => bounds.value?.previousStart && bounds.value.previousEnd
  ? eligibleCompletedOrders(orders.value, {
    start: bounds.value.previousStart,
    end: bounds.value.previousEnd,
    previousStart: null,
    previousEnd: null,
  })
  : []);
const previousReceivedOrders = computed(() => bounds.value?.previousStart && bounds.value.previousEnd
  ? filterOrdersByField(orders.value, "created_at", {
    start: bounds.value.previousStart,
    end: bounds.value.previousEnd,
    previousStart: null,
    previousEnd: null,
  })
  : []);
const goodsSalesCents = computed(() =>
  completedOrders.value.reduce((sum, order) => sum + pesosToCentavos(order.goods_subtotal), 0),
);
const previousGoodsSalesCents = computed(() =>
  previousCompletedOrders.value.reduce((sum, order) => sum + pesosToCentavos(order.goods_subtotal), 0),
);
const salesGrowth = computed(() => periodComparisonPercent(goodsSalesCents.value, previousGoodsSalesCents.value));
const completedOrdersGrowth = computed(() => periodComparisonPercent(completedOrders.value.length, previousCompletedOrders.value.length));
const receivedOrdersGrowth = computed(() => periodComparisonPercent(distinctReceivedCount.value, new Set(previousReceivedOrders.value.map((order) => order.id)).size));
const deliveryFeesCents = computed(() =>
  completedOrders.value.reduce((sum, order) => sum + pesosToCentavos(order.delivery_fee), 0),
);
const persistedOrderCents = computed(() =>
  completedOrders.value.reduce((sum, order) => sum + pesosToCentavos(order.total_amount), 0),
);
const averageGoodsSubtotalCents = computed(() =>
  completedOrders.value.length ? Math.round(goodsSalesCents.value / completedOrders.value.length) : 0,
);
const distinctReceivedCount = computed(() => new Set(receivedOrders.value.map((order) => order.id)).size);
const completedGoodsByUnit = computed(() => {
  const units = new Map<string, number>();
  for (const order of completedOrders.value) {
    for (const item of order.fulfillment_order_items || []) {
      const unit = item.listings?.measurement_unit?.trim() || "Unit unavailable";
      units.set(unit, (units.get(unit) || 0) + Number(item.quantity || 0));
    }
  }
  return Array.from(units, ([unit, quantity]) => ({ unit, quantity })).sort((a, b) => a.unit.localeCompare(b.unit));
});
const quantityUnitLabel = (unit: string, quantity: number) => {
  const label = unit.trim();
  if (!label || label === "Unit unavailable" || Math.abs(quantity) === 1 || label.length <= 2 || /s$/i.test(label)) {
    return label;
  }
  if (/[^aeiou]y$/i.test(label)) return `${label.slice(0, -1)}ies`;
  if (/(ch|sh|x|z)$/i.test(label)) return `${label}es`;
  return `${label}s`;
};
const sellers = computed(() => aggregateBestSellers(completedOrders.value, bestSellerSort.value));
const fulfillmentStatuses = computed(() => statusCounts(receivedOrders.value));
const salesSeries = computed(() => bounds.value
  ? completedSalesSeries(orders.value, bounds.value)
  : []);
const missingTimestamps = computed(() => missingCompletedTimestampCount(orders.value));

const distinctBuyers = computed(() => new Set(receivedOrders.value.map((order) => order.buyer_id).filter(Boolean)).size);
const completedBuyers = computed(() => new Set(completedOrders.value.map((order) => order.buyer_id).filter(Boolean)).size);
const repeatBuyers = computed(() => {
  const ordersPerBuyer = new Map<string, number>();
  for (const order of completedOrders.value) {
    if (order.buyer_id) ordersPerBuyer.set(order.buyer_id, (ordersPerBuyer.get(order.buyer_id) || 0) + 1);
  }
  return Array.from(ordersPerBuyer.values()).filter((count) => count >= 2).length;
});
const sellerDeliveryOrders = computed(() => receivedOrders.value.filter((order) => order.fulfillment_method === "seller_delivery").length);
const pickupOrders = computed(() => receivedOrders.value.filter((order) => order.fulfillment_method === "buyer_pickup").length);
const currentStatusCompleted = computed(() => fulfillmentStatuses.value.find((item) => item.status === "completed")?.count || 0);
const closedOrders = computed(() => fulfillmentStatuses.value.find((item) => item.status === "closed")?.count || 0);
const completionRate = computed(() => receivedOrders.value.length
  ? currentStatusCompleted.value / receivedOrders.value.length
  : null);
const closedRate = computed(() => receivedOrders.value.length
  ? closedOrders.value / receivedOrders.value.length
  : null);

const activeListings = computed(() => listings.value.filter((listing) => (listing.status || "active").toLowerCase() === "active"));
const inactiveListings = computed(() => listings.value.filter((listing) => (listing.status || "active").toLowerCase() !== "active"));
const availableQuantity = (listing: AnalyticsListing) => listing.stock_on_hand === null
  ? null
  : Math.max(0, Number(listing.stock_on_hand) - Number(listing.stock_reserved || 0));
const outOfStockListings = computed(() => listings.value.filter((listing) =>
  availableQuantity(listing) === 0,
));
const reservedListings = computed(() => listings.value.filter((listing) => Number(listing.stock_reserved || 0) > 0));
const reservedQuantity = computed(() => listings.value.reduce((sum, listing) => sum + Number(listing.stock_reserved || 0), 0));
const soldByListing = computed(() => soldQuantityByListing(completedOrders.value));
const periodSold = (listing: AnalyticsListing) => soldByListing.value.get(listing.id) || 0;
const mascotState = computed(() => {
  if (error.value) return "error";
  if (loading.value) return "loading";
  if (!completedOrders.value.length) return "empty";
  if (salesGrowth.value !== null && salesGrowth.value > 0) return "growth";
  return "success";
});
const hasNoActivity = computed(() => !loading.value && !error.value && receivedOrders.value.length === 0 && completedOrders.value.length === 0);

const chartValues = computed(() => salesSeries.value.map((point) =>
  chartMode.value === "sales" ? point.cents : point.orders,
));
const chartMax = computed(() => Math.max(...chartValues.value, 0));
const chartTicks = computed(() => [0, 1, 2, 3, 4].map((step) => ({
  value: chartMax.value ? Math.round((chartMax.value * (4 - step)) / 4) : 0,
  y: 22 + step * 46,
})));
const chartPoints = computed(() => {
  if (!chartValues.value.length) return "";
  const left = 78;
  const right = 662;
  const top = 22;
  const bottom = 206;
  return chartValues.value.map((value, index) => {
    const x = left + index * (right - left) / Math.max(1, chartValues.value.length - 1);
    const y = bottom - (chartMax.value ? value / chartMax.value : 0) * (bottom - top);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
});
const chartArea = computed(() => {
  if (!chartPoints.value) return "";
  const points = chartPoints.value.split(" ");
  return `78,206 ${chartPoints.value} ${points.at(-1)?.split(",")[0]},206 78,206`;
});
const chartTickLabel = (value: number) => chartMode.value === "sales"
  ? new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value / 100)
  : String(value);
const chartHasData = computed(() => chartValues.value.some((value) => value > 0));
const statusColors: Record<string, string> = {
  pending: "#b87948",
  active: "#79977d",
  awaiting: "#4d7691",
  completed: "#38684e",
  closed: "#a85f58",
};
const donutSegments = computed(() => {
  const total = receivedOrders.value.length;
  let offset = 0;
  return fulfillmentStatuses.value.map((item) => {
    const length = item.share * 100;
    const segment = { ...item, offset, length, color: statusColors[item.status] };
    offset += length;
    return segment;
  });
});
const customRangeLabel = computed(() => range.value === "custom" && bounds.value
  ? `${customStart.value} – ${customEnd.value}`
  : rangeLabel.value);
const sellerGroups = computed(() => {
  if (bestSellerSort.value !== "quantity") return [{ unit: "", products: sellers.value }];
  const groups = new Map<string, typeof sellers.value>();
  for (const product of sellers.value) {
    const products = groups.get(product.unit) || [];
    products.push(product);
    groups.set(product.unit, products);
  }
  return Array.from(groups, ([unit, products]) => ({ unit, products }));
});
const bestSellerBarWidth = (item: (typeof sellers.value)[number]) => {
  const values = sellerGroups.value
    .filter((group) => bestSellerSort.value !== "quantity" || group.unit === item.unit)
    .flatMap((group) => group.products.map((product) =>
      bestSellerSort.value === "value" ? product.cents : product.quantity,
    ));
  const maximum = Math.max(...values, 1);
  return `${Math.max(3, ((bestSellerSort.value === "value" ? item.cents : item.quantity) / maximum) * 100)}%`;
};
const comparisonText = (percent: number | null) => percent === null
  ? "Comparison unavailable"
  : tx("{percent}% vs preceding period", { percent: `${percent > 0 ? "+" : ""}${percent}` });
</script>

<template>
  <div class="seller-analytics" :aria-busy="loading">
    <div class="analytics-toolbar">
      <v-select v-model="range" :items="rangeItems" :item-title="(o) => $tx(o.title)" item-value="value" :label="$tx('Reporting range')" density="comfortable" variant="outlined" hide-details class="analytics-range" />
      <template v-if="range === 'custom'">
        <v-text-field v-model="customStart" type="date" :label="$tx('From')" density="comfortable" variant="outlined" hide-details class="analytics-date" />
        <v-text-field v-model="customEnd" type="date" :label="$tx('Through')" density="comfortable" variant="outlined" hide-details class="analytics-date" />
      </template>
      <v-btn variant="outlined" prepend-icon="mdi-refresh" :loading="loading" @click="load">{{ $tx('Refresh') }}</v-btn>
    </div>

    <v-alert v-if="invalidCustomRange" type="warning" variant="tonal" class="mb-4" role="alert">
      {{ $tx('Choose valid dates with an end date on or after the start date and not in the future.') }}
    </v-alert>
    <v-alert v-if="error" type="error" variant="tonal" class="analytics-state" role="alert">
      {{ $tx(error) }}
      <template #append><v-btn variant="text" :loading="loading" @click="load">{{ $tx('Retry') }}</v-btn></template>
    </v-alert>

    <SellerAnalyticsMascot
      v-if="!invalidCustomRange"
      :state="mascotState"
      :goods-sales-cents="goodsSalesCents"
      :completed-orders="completedOrders.length"
      :growth-percent="salesGrowth"
      :range-label="customRangeLabel"
      @retry="load"
    />

    <div v-if="loading && !error && !invalidCustomRange" class="analytics-skeleton" role="status" :aria-label="$tx('Loading Seller analytics')">
      <div v-for="item in 5" :key="item" class="analytics-skeleton-metric"></div>
      <div class="analytics-skeleton-panel"></div>
    </div>
    <template v-else-if="!error && !invalidCustomRange">
      <p v-if="hasNoActivity" class="analytics-period-empty">
        {{ $tx('No matching orders or completed sales in this period. Choose another date range to view activity.') }}
      </p>
      <section class="analytics-metrics" :aria-label="$tx('Sales summary')">
        <article>
          <v-icon icon="mdi-cash-check" size="24" aria-hidden="true" />
          <span class="analytics-metric-label">{{ $tx('Completed goods sales') }}</span>
          <strong class="analytics-metric-value">{{ formatPhpCentavos(goodsSalesCents) }}</strong>
          <small class="analytics-metric-description">{{ $tx(comparisonText(salesGrowth)) }}</small>
        </article>
        <article>
          <v-icon icon="mdi-check-circle" size="24" aria-hidden="true" />
          <span class="analytics-metric-label">{{ $tx('Completed orders') }}</span>
          <strong class="analytics-metric-value">{{ completedOrders.length }}</strong>
          <small class="analytics-metric-description">{{ $tx(comparisonText(completedOrdersGrowth)) }}</small>
        </article>
        <article class="quantity-metric">
          <v-icon icon="mdi-weight" size="24" aria-hidden="true" />
          <span class="analytics-metric-label">{{ $tx('Goods sold') }}</span>
          <div v-if="completedGoodsByUnit.length" class="analytics-metric-value unit-total-list">
            <strong v-for="unit in completedGoodsByUnit" :key="unit.unit">
              <span>{{ unit.quantity }}</span><small>{{ quantityUnitLabel(unit.unit, unit.quantity) }}</small>
            </strong>
          </div>
          <strong v-else class="analytics-metric-value">0</strong>
          <small class="analytics-metric-description">{{ $tx('Persisted quantities; current units') }}</small>
        </article>
        <article>
          <v-icon icon="mdi-chart-box" size="24" aria-hidden="true" />
          <span class="analytics-metric-label">{{ $tx('Average goods subtotal') }}</span>
          <strong class="analytics-metric-value">{{ formatPhpCentavos(averageGoodsSubtotalCents) }}</strong>
          <small class="analytics-metric-description">{{ $tx('Goods sales ÷ eligible completed orders') }}</small>
        </article>
        <article>
          <v-icon icon="mdi-receipt-text" size="24" aria-hidden="true" />
          <span class="analytics-metric-label">{{ $tx('Orders received') }}</span>
          <strong class="analytics-metric-value">{{ distinctReceivedCount }}</strong>
          <small class="analytics-metric-description">{{ $tx(comparisonText(receivedOrdersGrowth)) }}</small>
        </article>
      </section>

      <div class="analytics-chart-grid">
        <section class="analytics-panel sales-panel" aria-labelledby="sales-trend-heading">
          <div class="analytics-panel-heading">
            <div><p>{{ $tx('COMPLETED COHORT /') }} {{ customRangeLabel.toUpperCase() }}</p><h2 id="sales-trend-heading">{{ $tx('Sales performance') }}</h2></div>
            <v-btn-toggle v-model="chartMode" mandatory density="compact" divided :aria-label="$tx('Chart measure')">
              <v-btn value="sales" :aria-label="$tx('Show goods sales')">{{ $tx('Sales') }}</v-btn>
              <v-btn value="orders" :aria-label="$tx('Show completed orders')">{{ $tx('Orders') }}</v-btn>
            </v-btn-toggle>
          </div>
          <div v-if="!chartHasData" class="analytics-inline-empty">{{ $tx('No completed sales in this date range.') }}</div>
          <template v-else>
            <svg class="sales-chart" viewBox="0 0 680 240" role="img" aria-labelledby="sales-chart-title sales-chart-desc">
              <title id="sales-chart-title">{{ chartMode === "sales" ? $tx('Completed goods sales') : $tx('Completed order count') }} {{ $tx('over time') }}</title>
              <desc id="sales-chart-desc">{{ $tx('Values use completed_at timestamps. Sales show persisted goods subtotals and exclude delivery fees.') }}</desc>
              <g v-for="tick in chartTicks" :key="tick.y">
                <line x1="78" x2="662" :y1="tick.y" :y2="tick.y" class="chart-gridline" />
                <text x="69" :y="tick.y + 4" text-anchor="end" class="chart-axis-label">{{ chartTickLabel(tick.value) }}</text>
              </g>
              <polygon v-if="chartArea" :points="chartArea" class="sales-area" />
              <polyline v-if="chartPoints" :points="chartPoints" class="sales-line" />
              <circle v-for="(point, index) in salesSeries" :key="point.key" :cx="78 + index * 584 / Math.max(1, salesSeries.length - 1)" :cy="206 - (chartValues[index] / Math.max(chartMax, 1)) * 184" r="3" class="sales-point">
                <title>{{ point.label }}: {{ chartMode === "sales" ? formatPhpCentavos(point.cents) : `${point.orders} orders` }}</title>
              </circle>
            </svg>
            <div class="chart-labels"><span v-for="(point, index) in salesSeries" v-show="index === 0 || index === salesSeries.length - 1" :key="point.key">{{ point.label }}</span></div>
          </template>
          <p class="analytics-disclosure">{{ $tx('Completed sales use completed_at and persisted goods subtotals only; date-specific completed metrics exclude missing completion timestamps.') }}</p>
        </section>

        <section class="analytics-panel status-panel" aria-labelledby="status-heading">
          <div class="analytics-panel-heading"><div><p>{{ $tx('RECEIVED COHORT / CURRENT STATUS') }}</p><h2 id="status-heading">{{ $tx('Order status') }}</h2></div><v-btn variant="text" color="primary" append-icon="mdi-arrow-right" to="/mylistings?section=transactions">{{ $tx('View orders') }}</v-btn></div>
          <div class="donut-layout">
            <svg viewBox="0 0 42 42" class="status-donut" role="img" :aria-label="$tx('Order status distribution for {count} received orders', { count: receivedOrders.length })">
              <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="rgba(var(--v-theme-on-surface), .08)" stroke-width="5" />
              <circle v-for="segment in donutSegments" :key="segment.status" cx="21" cy="21" r="15.915" fill="transparent" :stroke="segment.color" stroke-width="5" :stroke-dasharray="`${segment.length} ${100 - segment.length}`" :stroke-dashoffset="-segment.offset" transform="rotate(-90 21 21)" />
              <text x="21" y="20" text-anchor="middle" class="donut-total">{{ receivedOrders.length }}</text>
              <text x="21" y="25" text-anchor="middle" class="donut-total-label">{{ $tx('orders') }}</text>
            </svg>
            <ul><li v-for="segment in donutSegments" :key="segment.status"><span :style="{ background: segment.color }"></span><strong>{{ segment.count }}</strong><span class="status-share">{{ Math.round(segment.share * 100) }}%</span><span class="status-name">{{ $tx(segment.label) }}</span></li></ul>
          </div>
          <p class="analytics-disclosure">{{ $tx('All orders received in the selected created_at period; status is current. Shares use') }} {{ receivedOrders.length }} {{ $tx('received orders.') }}</p>
        </section>
      </div>

      <div class="analytics-detail-grid">
        <section class="analytics-panel" aria-labelledby="goods-heading">
          <div class="analytics-panel-heading"><div><p>{{ $tx('COMPLETED GOODS') }}</p><h2 id="goods-heading">{{ $tx('Best-selling goods') }}</h2></div><v-select v-model="bestSellerSort" :items="[{ title: 'By value', value: 'value' }, { title: 'By quantity', value: 'quantity' }]" :item-title="(o) => $tx(o.title)" item-value="value" :label="$tx('Sort goods')" density="compact" variant="outlined" hide-details class="goods-sort" /></div>
          <div v-if="!sellers.length" class="analytics-inline-empty">{{ $tx('No completed goods in this range.') }}</div>
          <div v-else class="seller-goods-groups">
            <section v-for="group in sellerGroups" :key="group.unit || 'value'">
              <h3 v-if="bestSellerSort === 'quantity'" class="seller-goods-unit-heading">{{ group.unit }}</h3>
              <ol class="seller-goods-list">
                <li v-for="(item, index) in group.products" :key="`${item.listingId}:${item.unit}`">
                  <span class="seller-goods-rank">{{ index + 1 }}</span>
                  <v-img v-if="item.imageUrl" :src="item.imageUrl" :alt="item.title" cover width="42" height="42">
                    <template #error><span class="inventory-image-fallback"><v-icon icon="mdi-package-variant-closed" /></span></template>
                  </v-img>
                  <span v-else class="inventory-image-fallback"><v-icon icon="mdi-package-variant-closed" /></span>
                  <div class="seller-goods-copy">
                    <strong>{{ item.title }}</strong>
                    <small>{{ item.quantity }} {{ item.unit }} · {{ formatPhpCentavos(item.cents) }} {{ $tx('at persisted item prices') }}</small>
                    <span class="seller-goods-bar" aria-hidden="true"><span :style="{ width: bestSellerBarWidth(item) }"></span></span>
                  </div>
                </li>
              </ol>
            </section>
          </div>
          <p class="analytics-disclosure">{{ $tx('Names, images, and units are current listing joins; units are shown separately when different. Historical revenue uses persisted item prices, never current listing prices.') }}</p>
        </section>

        <section class="analytics-panel" aria-labelledby="financial-heading">
          <div class="analytics-panel-heading"><div><p>{{ $tx('SELLER ORDER FINANCIALS') }}</p><h2 id="financial-heading">{{ $tx('Financial summary') }}</h2></div></div>
          <dl class="financial-list">
            <div><dt>{{ $tx('Goods subtotals') }}</dt><dd>{{ formatPhpCentavos(goodsSalesCents) }}</dd></div>
            <div><dt>{{ $tx('Delivery fees') }}</dt><dd>{{ formatPhpCentavos(deliveryFeesCents) }}</dd></div>
            <div class="financial-total"><dt>{{ $tx('Persisted order totals') }}</dt><dd>{{ formatPhpCentavos(persistedOrderCents) }}</dd></div>
            <div><dt>{{ $tx('Recorded simulated payments') }}</dt><dd>{{ $tx('Not attributable') }}</dd></div>
            <div><dt>{{ $tx('Recorded down payments / refunds') }}</dt><dd>{{ $tx('Not attributable') }}</dd></div>
          </dl>
          <p class="analytics-disclosure">{{ $tx('These are persisted Seller-order amounts. Payment summaries are checkout-wide and can include multiple Sellers, so payment, down-payment, and refund amounts cannot be allocated to this Seller. Legacy payments with no record are Not recorded. Payment amounts are simulated. No real money is transferred through SIKLO.') }}</p>
        </section>
      </div>

      <section class="analytics-insights" :aria-label="$tx('Customer and fulfillment insights')">
        <article><v-icon icon="mdi-account-multiple" /><div><span>{{ $tx('Unique Buyers') }}</span><strong>{{ distinctBuyers }}</strong><small>{{ $tx('Orders received by created_at') }}</small></div></article>
        <article><v-icon icon="mdi-account-check" /><div><span>{{ $tx('Completed Buyers') }}</span><strong>{{ completedBuyers }}</strong><small>{{ $tx('Eligible completed_at cohort') }}</small></div></article>
        <article><v-icon icon="mdi-account-multiple-check" /><div><span>{{ $tx('Repeat Buyers') }}</span><strong>{{ repeatBuyers }}</strong><small>{{ $tx('At least 2 eligible completed orders') }}</small></div></article>
        <article><v-icon icon="mdi-truck-check" /><div><span>{{ $tx('Seller Delivery / pickup') }}</span><strong>{{ sellerDeliveryOrders }} / {{ pickupOrders }}</strong><small>{{ $tx('Received orders · Seller Delivery / Buyer Pickup') }}</small></div></article>
        <article><v-icon icon="mdi-chart-donut" /><div><span>{{ $tx('Completion rate') }}</span><strong>{{ completionRate === null ? "—" : `${Math.round(completionRate * 100)}%` }}</strong><small>{{ currentStatusCompleted }} {{ $tx('completed of') }} {{ distinctReceivedCount }} {{ $tx('received') }}</small></div></article>
        <article><v-icon icon="mdi-close-circle-outline" /><div><span>{{ $tx('Closed rate') }}</span><strong>{{ closedRate === null ? "—" : `${Math.round(closedRate * 100)}%` }}</strong><small>{{ closedOrders }} {{ $tx('cancelled / declined of') }} {{ distinctReceivedCount }} {{ $tx('received') }}</small></div></article>
      </section>

      <p v-if="missingTimestamps" class="analytics-disclosure timestamp-disclosure">
        {{ missingTimestamps }} {{ $tx('currently completed order') }}{{ missingTimestamps === 1 ? "" : "s" }} {{ $tx('in the loaded Seller order history lack a valid completed_at timestamp and are excluded from date-specific completed metrics.') }}
      </p>

      <section class="analytics-panel inventory-panel" aria-labelledby="inventory-heading">
        <div class="analytics-panel-heading inventory-heading">
          <div><p>{{ $tx('CURRENT SELLER STOCK') }}</p><h2 id="inventory-heading">{{ $tx('Inventory') }}</h2></div>
          <div class="inventory-actions"><v-btn variant="outlined" prepend-icon="mdi-package-variant" @click="emit('manageListings')">{{ $tx('Manage listings') }}</v-btn><v-btn color="primary" variant="flat" prepend-icon="mdi-plus" @click="emit('addListing')">{{ $tx('Add listing') }}</v-btn></div>
        </div>
        <div class="inventory-ledger" :aria-label="$tx('Inventory counts')">
          <div><span>{{ $tx('Total listings') }}</span><strong>{{ listings.length }}</strong></div>
          <div><span>{{ $tx('Active') }}</span><strong>{{ activeListings.length }}</strong></div>
          <div><span>{{ $tx('Inactive') }}</span><strong>{{ inactiveListings.length }}</strong></div>
          <div><span>{{ $tx('Out of stock') }}</span><strong>{{ outOfStockListings.length }}</strong></div>
          <div><span>{{ $tx('With reservations') }}</span><strong>{{ reservedListings.length }}</strong></div>
          <div><span>{{ $tx('Reserved quantity') }}</span><strong>{{ reservedQuantity }}</strong></div>
        </div>
        <div v-if="!listings.length" class="analytics-inline-empty">{{ $tx('No Seller listings are available.') }}</div>
        <div v-else class="analytics-inventory-wrap">
          <table class="analytics-inventory" :aria-label="$tx('Current Seller listing inventory and period sales')">
            <thead><tr><th scope="col">{{ $tx('Material') }}</th><th scope="col">{{ $tx('Status') }}</th><th scope="col">{{ $tx('Available') }}</th><th scope="col">{{ $tx('Reserved') }}</th><th scope="col">{{ $tx('Sold this period') }}</th></tr></thead>
            <tbody><tr v-for="listing in listings" :key="listing.id">
              <td data-label="Material"><div class="inventory-material"><v-img v-if="listing.image_url" :src="listing.image_url" :alt="listing.title || $tx('Material')" cover width="48" height="48"><template #error><span class="inventory-image-fallback"><v-icon icon="mdi-package-variant-closed" /></span></template></v-img><span v-else class="inventory-image-fallback"><v-icon icon="mdi-package-variant-closed" /></span><span><strong>{{ listing.title || $tx('Listing #{id}', { id: listing.id }) }}</strong><small>{{ listing.type || $tx('Material') }} · {{ listing.measurement_unit || $tx('unit unavailable') }}</small></span></div></td>
              <td data-label="Status"><span class="inventory-mobile-label">{{ $tx('Status') }}</span><span class="inventory-status" :class="{ inactive: (listing.status || 'active').toLowerCase() !== 'active' }">{{ (listing.status || "active").toLowerCase() === "active" ? $tx('Active') : $tx('Inactive') }}</span></td>
              <td data-label="Available"><span class="inventory-mobile-label">{{ $tx('Available') }}</span>{{ availableQuantity(listing) === null ? $tx('Not tracked') : txQuantity(availableQuantity(listing) ?? 0, listing.measurement_unit) }}</td>
              <td data-label="Reserved"><span class="inventory-mobile-label">{{ $tx('Reserved') }}</span>{{ listing.stock_reserved || 0 }} {{ listing.measurement_unit || "" }}</td>
              <td :data-label="$tx('Sold this period')"><span class="inventory-mobile-label">{{ $tx('Sold this period') }}</span>{{ periodSold(listing) }} {{ listing.measurement_unit || "" }}</td>
            </tr></tbody>
          </table>
        </div>
        <p class="analytics-disclosure">{{ $tx('Current inventory only; stock is not reconstructed from sales. Period sold quantities use completed persisted order items and current listing units.') }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.seller-analytics { min-width: 0; }
.analytics-toolbar { display: flex; justify-content: flex-end; align-items: flex-start; gap: 8px; margin-bottom: 16px; }
.analytics-range { width: 190px; }
.analytics-date { width: 170px; }
.analytics-toolbar :deep(.v-btn) { height: 48px; text-transform: none; letter-spacing: 0; }
.analytics-state { margin-bottom: 14px; }
.analytics-metrics { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); margin-bottom: 16px; border: 1px solid rgba(var(--v-theme-on-surface), .14); }
.analytics-metrics article { display: flex; flex-direction: column; min-width: 0; min-height: 194px; padding: 20px; }
.analytics-metrics article > .v-icon { flex: none; color: rgb(var(--v-theme-primary)); margin-bottom: 8px; }
.analytics-metrics article + article { border-left: 1px solid rgba(var(--v-theme-on-surface), .12); }
.analytics-metric-label { display: block; min-height: 36px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 14px; font-weight: 600; line-height: 18px; }
.analytics-metric-value { display: flex; align-items: baseline; min-height: 39px; margin: 8px 0 7px; color: rgb(var(--v-theme-on-surface)); font: 400 32px/1.2 Georgia, serif; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.analytics-metric-description { display: block; min-height: 32px; margin-top: auto; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 16px; }
.unit-total-list { flex-wrap: wrap; gap: 3px 10px; }
.unit-total-list strong { display: inline-flex; align-items: baseline; gap: 4px; white-space: nowrap; font: inherit; }
.unit-total-list strong > span { font: inherit; }
.unit-total-list strong > small { color: rgb(var(--v-theme-on-surface-variant)); font: 400 14px/1.3 sans-serif; }
.analytics-chart-grid { display: grid; grid-template-columns: minmax(0, 65fr) minmax(300px, 35fr); gap: 16px; margin-bottom: 16px; }
.analytics-detail-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, .75fr); gap: 16px; margin-bottom: 16px; }
.analytics-panel { min-width: 0; overflow: hidden; border: 1px solid rgba(var(--v-theme-on-surface), .14); border-radius: 3px; background: rgb(var(--v-theme-surface)); }
.analytics-panel-heading { min-height: 67px; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }
.analytics-panel-heading p { margin: 0 0 3px; color: rgb(var(--v-theme-primary)); font-size: 9px; font-weight: 800; letter-spacing: .12em; }
.analytics-panel-heading h2 { margin: 0; font: 400 22px Georgia, serif; }
.analytics-panel-heading > strong { font: 400 20px Georgia, serif; font-variant-numeric: tabular-nums; }
.analytics-panel-heading :deep(.v-btn-toggle .v-btn) { min-width: 62px; text-transform: none; letter-spacing: 0; }
.goods-sort { width: 150px; flex: none; }
.sales-chart { display: block; width: 100%; height: 300px; padding: 4px 8px 0; }
.chart-gridline { stroke: rgba(var(--v-theme-on-surface), .1); stroke-width: 1; }
.chart-axis-label { fill: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.sales-area { fill: rgba(var(--v-theme-primary), .09); }
.sales-line { fill: none; stroke: rgb(var(--v-theme-primary)); stroke-width: 3; vector-effect: non-scaling-stroke; }
.sales-point { fill: rgb(var(--v-theme-surface)); stroke: rgb(var(--v-theme-primary)); stroke-width: 2; }
.chart-labels { display: flex; justify-content: space-between; padding: 0 18px 8px 78px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.analytics-disclosure { margin: 0; padding: 10px 16px 12px; border-top: 1px solid rgba(var(--v-theme-on-surface), .09); color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; line-height: 1.45; }
.timestamp-disclosure { margin-bottom: 16px; border: 1px solid rgba(var(--v-theme-on-surface), .12); }
.donut-layout { min-height: 220px; display: grid; grid-template-columns: 142px minmax(0, 1fr); align-items: center; gap: 8px; padding: 12px; }
.status-donut { width: 142px; }
.donut-total { fill: rgb(var(--v-theme-on-surface)); font-size: 8px; font-weight: 700; }
.donut-total-label { fill: rgb(var(--v-theme-on-surface-variant)); font-size: 4px; }
.donut-layout ul { list-style: none; margin: 0; padding: 0; }
.donut-layout li { display: grid; grid-template-columns: 8px 24px 32px minmax(0,1fr); align-items: center; gap: 5px; min-height: 32px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.donut-layout li > span:first-child { width: 8px; height: 8px; border-radius: 50%; }
.donut-layout li strong { color: rgb(var(--v-theme-on-surface)); font-size: 12px; }
.status-share { font-variant-numeric: tabular-nums; }
.status-name { line-height: 1.2; }
.seller-goods-unit-heading { margin: 10px 16px 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; font-weight: 700; text-transform: capitalize; }
.seller-goods-list { list-style: none; margin: 0; padding: 4px 16px 8px; }
.seller-goods-list li { display: grid; grid-template-columns: 24px 42px minmax(0, 1fr); gap: 9px; align-items: center; min-height: 59px; padding: 5px 0; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .09); }
.seller-goods-list li:last-child { border-bottom: 0; }
.seller-goods-rank { display: grid; place-items: center; width: 24px; height: 24px; border: 1px solid rgba(var(--v-theme-on-surface), .16); border-radius: 50%; font: 400 13px Georgia, serif; }
.seller-goods-list :deep(.v-img), .seller-goods-list .inventory-image-fallback { width: 42px; height: 42px; }
.seller-goods-copy { min-width: 0; }
.seller-goods-copy strong, .seller-goods-copy small { display: block; overflow-wrap: anywhere; }
.seller-goods-copy small { margin-top: 3px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.seller-goods-bar { display: block; height: 4px; margin-top: 6px; background: rgba(var(--v-theme-primary), .12); }
.seller-goods-bar > span { display: block; height: 100%; background: rgb(var(--v-theme-primary)); }
.analytics-inline-empty { padding: 28px 16px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.analytics-period-empty { margin: 0 0 16px; padding: 12px 15px; border-left: 3px solid rgb(var(--v-theme-primary)); background: rgba(var(--v-theme-primary), .05); color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.analytics-skeleton { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.analytics-skeleton-metric, .analytics-skeleton-panel { border: 1px solid rgba(var(--v-theme-on-surface), .12); background: rgb(var(--v-theme-surface)); }
.analytics-skeleton-metric { height: 194px; }
.analytics-skeleton-panel { grid-column: 1 / -1; height: 300px; }
.financial-list { margin: 0; padding: 8px 16px; }
.financial-list div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .09); font-size: 12px; }
.financial-list dt { color: rgb(var(--v-theme-on-surface-variant)); }
.financial-list dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
.financial-list .financial-total dd { color: rgb(var(--v-theme-primary)); }
.analytics-insights { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin-bottom: 16px; border: 1px solid rgba(var(--v-theme-on-surface), .14); }
.analytics-insights article { display: flex; align-items: center; gap: 11px; min-height: 80px; padding: 11px 14px; }
.analytics-insights article:nth-child(3n + 2), .analytics-insights article:nth-child(3n) { border-left: 1px solid rgba(var(--v-theme-on-surface), .12); }
.analytics-insights article:nth-child(n + 4) { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); }
.analytics-insights .v-icon { color: rgb(var(--v-theme-primary)); }
.analytics-insights div { display: flex; flex-direction: column; min-width: 0; }
.analytics-insights span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.analytics-insights strong { margin-top: 3px; font: 400 21px Georgia, serif; }
.analytics-insights small { margin-top: 3px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.inventory-heading { align-items: center; }
.inventory-actions { display: flex; gap: 7px; }
.inventory-actions :deep(.v-btn) { text-transform: none; letter-spacing: 0; }
.inventory-ledger { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }
.inventory-ledger div { display: flex; flex-direction: column; gap: 5px; padding: 11px 13px; }
.inventory-ledger div + div { border-left: 1px solid rgba(var(--v-theme-on-surface), .1); }
.inventory-ledger span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; }
.inventory-ledger strong { font: 400 19px Georgia, serif; }
.analytics-inventory-wrap { width: 100%; overflow-x: hidden; }
.analytics-inventory { width: 100%; border-collapse: collapse; table-layout: fixed; }
.analytics-inventory th, .analytics-inventory td { padding: 10px 13px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .09); text-align: left; }
.analytics-inventory th { color: rgb(var(--v-theme-on-surface-variant)); background: rgba(var(--v-theme-primary), .035); font-size: 10px; }
.analytics-inventory td { font-size: 11px; }
.inventory-mobile-label { display: none; }
.inventory-material { display: flex; align-items: center; gap: 9px; min-width: 0; }
.inventory-material :deep(.v-img), .inventory-image-fallback { width: 48px; height: 48px; flex: none; }
.inventory-image-fallback { display: grid; place-items: center; background: rgba(var(--v-theme-on-surface), .06); color: rgb(var(--v-theme-on-surface-variant)); }
.inventory-material > span:last-child { min-width: 0; }
.inventory-material strong, .inventory-material small { display: block; overflow-wrap: anywhere; }
.inventory-material small { margin-top: 3px; color: rgb(var(--v-theme-on-surface-variant)); }
.inventory-status { color: #285c40; font-weight: 700; white-space: nowrap; }
.inventory-status::before { content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 6px; border-radius: 50%; background: currentColor; }
.inventory-status.inactive { color: rgb(var(--v-theme-on-surface-variant)); }
:global(.v-theme--dark .inventory-status) { color: #b1dbbb; }
:global(.v-theme--dark .inventory-status.inactive) { color: rgb(var(--v-theme-on-surface-variant)); }
@media (max-width: 1150px) { .analytics-metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); } .analytics-metrics article:nth-child(4) { border-left: 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); } .analytics-metrics article:nth-child(5) { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); } .analytics-chart-grid { grid-template-columns: 1fr; } .analytics-skeleton { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 750px) { .analytics-toolbar { flex-wrap: wrap; justify-content: space-between; } .analytics-range { flex: 1 1 180px; } .analytics-date { flex: 1 1 130px; } .analytics-detail-grid { grid-template-columns: 1fr; } .analytics-insights { grid-template-columns: repeat(2, minmax(0, 1fr)); } .analytics-insights article:nth-child(3n + 2), .analytics-insights article:nth-child(3n) { border-left: 0; } .analytics-insights article:nth-child(even) { border-left: 1px solid rgba(var(--v-theme-on-surface), .12); } .analytics-insights article:nth-child(n + 3) { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); } .donut-layout { grid-template-columns: 125px minmax(0, 1fr); } .status-donut { width: 125px; } .inventory-ledger { grid-template-columns: repeat(3, minmax(0, 1fr)); } .inventory-ledger div:nth-child(4) { border-left: 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .1); } .inventory-ledger div:nth-child(n + 5) { border-top: 1px solid rgba(var(--v-theme-on-surface), .1); } .analytics-inventory thead { display: none; } .analytics-inventory, .analytics-inventory tbody { display: block; } .analytics-inventory tr { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 5px 10px; padding: 10px 12px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); } .analytics-inventory td { display: block; padding: 4px 2px; border: 0; } .analytics-inventory td:first-child { grid-column: 1 / -1; } .inventory-mobile-label { display: block; margin-bottom: 2px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; } .inventory-heading { align-items: flex-start; flex-direction: column; } }
@media (max-width: 600px) { .analytics-metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); } .analytics-metrics article:nth-child(odd) { border-left: 0; } .analytics-metrics article:nth-child(even) { border-left: 1px solid rgba(var(--v-theme-on-surface), .12); } .analytics-metrics article:nth-child(n + 3) { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); } .analytics-skeleton { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 420px) { .analytics-insights { grid-template-columns: 1fr; } .analytics-insights article:nth-child(even) { border-left: 0; } .analytics-insights article + article { border-top: 1px solid rgba(var(--v-theme-on-surface), .12); } .inventory-actions { width: 100%; } .inventory-actions :deep(.v-btn) { flex: 1; min-width: 0; padding-inline: 8px; } .donut-layout { grid-template-columns: 112px minmax(0,1fr); gap: 2px; padding: 8px; } .status-donut { width: 112px; } .donut-layout li { grid-template-columns: 8px 20px 26px 1fr; gap: 4px; font-size: 9px; } .analytics-panel-heading { padding-inline: 11px; } .analytics-panel-heading h2 { font-size: 19px; } .goods-sort { width: 120px; } .analytics-skeleton { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 360px) { .analytics-metrics { grid-template-columns: 1fr; } .analytics-metrics article:nth-child(n + 2) { border-left: 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .12); } }
</style>
