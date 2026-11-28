<template>
  <InnerLayoutWrapper>
    <template #content>
      <v-container fluid class="pa-0">
        <section class="search-view-section">
          <v-container>
            <div class="results-heading">
              <div>
                <p class="section-kicker">THE CIRCULAR MARKET</p>
                <h1>List of Goods</h1>
                <p class="results-count" role="status" aria-live="polite">
                  {{ filteredListings.length }} {{ filteredListings.length === 1 ? "good" : "goods" }} shown{{ listingsStore.hasMore ? ' · More to explore' : '' }}
                </p>
              </div>
            </div>

            <div class="discovery-toolbar">
              <div class="search-control"><SearchWidget v-model="query" :navigate-on-submit="false" /></div>
              <div class="filter-label">REFINE YOUR RESULTS</div>
              <v-select
                v-model="category"
                :items="categoryOptions"
                item-title="title"
                item-value="value"
                label="Category"
                aria-label="Filter by category"
                density="compact"
                variant="outlined"
                hide-details
              />
              <v-select
                v-model="selectedLocality"
                class="locality-filter"
                :items="localityOptions"
                item-title="title"
                item-value="value"
                label="City or municipality"
                aria-label="Filter by city or municipality"
                density="compact"
                variant="outlined"
                hide-details
                clearable
              />
              <v-text-field
                v-model.number="maximumPrice"
                label="Max price"
                aria-label="Maximum price in Philippine pesos"
                type="number"
                min="0"
                prefix="₱"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                :error-messages="maxPriceInvalid ? 'Enter a price of zero or more.' : undefined"
              />
              <v-select
                v-model="sort"
                :items="sortOptions"
                item-title="title"
                item-value="value"
                label="Sort by"
                aria-label="Sort goods"
                density="compact"
                variant="outlined"
                hide-details
              />
              <v-btn-toggle
                v-model="viewMode"
                class="view-mode-toggle"
                mandatory
                color="primary"
                divided
                aria-label="Choose listings or map view"
              >
                <v-btn value="list" aria-label="Show list of goods" prepend-icon="mdi-view-list">List</v-btn>
                <v-btn value="map" aria-label="Show goods on map" prepend-icon="mdi-map-outline">Map</v-btn>
              </v-btn-toggle>
            </div>

            <v-progress-linear
              v-if="isLoading"
              indeterminate
              color="primary"
              class="mb-4"
              aria-label="Loading marketplace listings"
            />
            <v-alert
              v-for="(message, index) in discoveryMessages"
              :key="index"
              type="warning"
              variant="tonal"
              density="compact"
              class="discovery-warning mb-3"
            >
              {{ message }}
            </v-alert>

            <div v-if="!isLoading && filteredListings.length === 0" class="empty-state" role="status">
              <v-icon icon="mdi-magnify" size="30" aria-hidden="true" />
              <h2>No matching goods in this selection</h2>
              <p>Adjust the filters or load more goods to continue exploring.</p>
            </div>

            <div
              v-if="filteredListings.length > 0"
              :class="viewMode === 'map' ? 'discovery-split' : ''"
              :data-view-mode="viewMode"
            >
              <div class="results-panel" aria-label="Marketplace results">
                <div class="listing-results" :class="{ 'listing-results-map': viewMode === 'map' }">
                  <div v-for="listing in filteredListings" :key="listing.id" class="listing-entry" :class="{ 'listing-selected': selectedListingId === listing.id }" :data-listing-id="listing.id">
                    <MarketplaceProductCard
                      :layout="viewMode === 'map' ? 'compact' : 'grid'"
                      :title="listing.title || 'Untitled listing'"
                      :image-url="listing.image_url"
                      :type="listing.type"
                      :quality="listing.quality"
                      :price="formatPricePhp(listing.price)"
                      :unit="purchaseEligibilityFor(listing.id)?.measurementUnit ?? listing.measurement_unit"
                      :available="purchaseEligibilityFor(listing.id)?.isEligible === true"
                      :stock="stockLabel(listing.id)"
                      :locality="localityFor(listing.id) || undefined"
                      review-label="No ratings"
                      @open="openListing(listing)"
                    />
                  </div>
                </div>
                <div v-if="listingsStore.hasMore" class="load-more-row">
                  <v-btn variant="outlined" color="primary" :loading="listingsStore.loadingMore" :disabled="listingsStore.loadingMore" @click="listingsStore.loadMoreListings()">Load more goods</v-btn>
                </div>
              </div>
              <aside v-if="viewMode === 'map'" class="map-panel" aria-label="Marketplace map">
                <MarketplaceMap
                  :listings="mappedListings"
                  :selected-listing-id="selectedListingId"
                  @select="selectListingFromMap"
                />
                <div v-if="mappedListings.length === 0" class="map-empty" role="status">
                  <strong>No public map locations in this selection</strong>
                  <span>These goods remain available to browse.</span>
                  <button type="button" @click="viewMode = 'list'">Browse the list</button>
                </div>
                <p class="map-explanation" role="note">
                  Markers show public city or municipality areas, never dispatch addresses. Goods without a shared locality remain available for purchase.
                </p>
              </aside>
            </div>
            <div v-if="!isLoading && filteredListings.length === 0 && listingsStore.hasMore" class="load-more-row">
              <v-btn
                variant="outlined"
                color="primary"
                :loading="listingsStore.loadingMore"
                :disabled="listingsStore.loadingMore"
                @click="listingsStore.loadMoreListings()"
              >
                Load more goods
              </v-btn>
            </div>
          </v-container>
        </section>
      </v-container>

      <ViewRecommendationsDialog
        v-model="showDialog"
        :recommendation="selectedRecommendation"
        @add-to-cart="handleAddToCart"
        @chat="handleChat"
      />
    </template>
  </InnerLayoutWrapper>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import type { RecommendationItem } from "@/pages/hometab/data/recommendationsData";
import ViewRecommendationsDialog from "@/pages/hometab/dialogs/ViewRecommendationsDialog.vue";
import { useListingsDataStore, type ListingType } from "@/stores/listingsData";
import { useListingPublicLocalitiesStore } from "@/stores/listingPublicLocalities";
import { useCartDataStore } from "@/stores/cartData";
import SearchWidget from "@/pages/hometab/components/SearchWidget.vue";
import MarketplaceProductCard from "@/pages/hometab/components/MarketplaceProductCard.vue";
import {
  formatPricePhp,
} from "@/pages/hometab/utils/helpers";
import MarketplaceMap from "@/pages/hometab/components/MarketplaceMap.vue";
import { matchesMarketplaceQuery } from "@/pages/hometab/utils/matchesMarketplaceQuery";

const route = useRoute();
const router = useRouter();
const listingsStore = useListingsDataStore();
const publicLocalitiesStore = useListingPublicLocalitiesStore();
const cartStore = useCartDataStore();
const query = ref("");
const showDialog = ref(false);
const selectedRecommendation = ref<RecommendationItem | null>(null);
const category = ref("all");
const selectedLocality = ref<string | null>(null);
const maximumPrice = ref<number | null>(null);
const maxPriceInvalid = computed(() => maximumPrice.value !== null && String(maximumPrice.value).trim() !== "" &&
  (!Number.isFinite(maximumPrice.value) || maximumPrice.value < 0));
const sort = ref("newest");
const viewMode = ref<"list" | "map">("list");
const selectedListingId = ref<number | null>(null);
const isLoading = computed(() => listingsStore.loading || publicLocalitiesStore.loading);
const discoveryMessages = computed(() => {
  const messages = [listingsStore.error, listingsStore.eligibilityError].filter(Boolean);
  if (publicLocalitiesStore.error) {
    const errorCode = publicLocalitiesStore.error.includes("PGRST205")
      ? " (PGRST205)"
      : "";
    messages.push(
      `Public pickup localities could not be loaded${errorCode}. Listings remain available; locality filters and map markers may be incomplete.`,
    );
  }
  return messages;
});
const sortOptions = [
  { title: "Newest first", value: "newest" },
  { title: "Price: low to high", value: "price-asc" },
  { title: "Price: high to low", value: "price-desc" },
];

const activeListings = computed(() => listingsStore.listings.filter(
  (listing) => listing.status?.toLowerCase() === "active",
));

const categoryOptions = computed(() => [
  { title: "All categories", value: "all" },
  ...Array.from(new Set(activeListings.value.map((listing) => listing.type).filter((type): type is string => Boolean(type))))
    .sort((a, b) => a.localeCompare(b))
    .map((type) => ({ title: type, value: type })),
]);

const localityOptions = computed(() => [
  { title: "All locations", value: "" },
  ...Array.from(new Map(
    publicLocalitiesStore.localities.map((entry) => [
      `${entry.pickup_locality}, ${entry.pickup_province}`,
      { title: `${entry.pickup_locality}, ${entry.pickup_province}`, value: `${entry.pickup_locality}, ${entry.pickup_province}` },
    ]),
  ).values()).sort((a, b) => a.title.localeCompare(b.title)),
]);

const visibleListings = computed(() => {
  const validMaximumPrice = maximumPrice.value !== null &&
    Number.isFinite(maximumPrice.value) && maximumPrice.value >= 0
    ? maximumPrice.value
    : null;
  const filtered = activeListings.value.filter((listing) => {
    const matchesTerm = matchesMarketplaceQuery(query.value, [listing.title, listing.description, listing.type]);
    const matchesCategory = category.value === "all" || listing.type === category.value;
    const locality = publicLocalitiesStore.localities.find((entry) => entry.listing_id === listing.id);
    const matchesLocality = !selectedLocality.value || Boolean(
      locality && `${locality.pickup_locality}, ${locality.pickup_province}` === selectedLocality.value,
    );
    const matchesPrice = validMaximumPrice === null ||
      (listing.price !== null && listing.price <= validMaximumPrice);
    return matchesTerm && matchesCategory && matchesLocality && matchesPrice;
  });

  if (sort.value === "price-asc") {
    filtered.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  } else if (sort.value === "price-desc") {
    filtered.sort((a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity));
  } else {
    filtered.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
  return filtered;
});

const filteredListings = visibleListings;

const mappedListings = computed(() => {
  const byId = new Map(publicLocalitiesStore.localities.map((entry) => [entry.listing_id, entry]));
  return filteredListings.value.flatMap((listing) => {
    const locality = byId.get(listing.id);
    if (!locality) return [];
    return [{
      id: listing.id,
      locality: locality.pickup_locality,
      localityType: locality.pickup_locality_type,
      province: locality.pickup_province,
      title: listing.title || "Untitled listing",
    }];
  });
});

const localityFor = (listingId: number) => {
  const locality = publicLocalitiesStore.localities.find((entry) => entry.listing_id === listingId);
  return locality ? `${locality.pickup_locality}, ${locality.pickup_province}` : "";
};

const purchaseEligibilityFor = (listingId: number) =>
  listingsStore.purchaseEligibilityFor(listingId);

const stockLabel = (listingId: number) => {
  const eligibility = purchaseEligibilityFor(listingId);
  if (!eligibility) return "Availability unverified";
  if (eligibility.availableQuantity === null || eligibility.availableQuantity === undefined) return "Stock unavailable";
  const unit = eligibility.measurementUnit || "unit";
  return `${eligibility.availableQuantity} ${eligibility.availableQuantity === 1 ? unit : `${unit}s`} available`;
};

const toRecommendation = (listing: ListingType): RecommendationItem => ({
  id: `listing-${listing.id}`,
  title: listing.title || "Untitled listing",
  subtitle: listing.description || listing.type || "Community listing",
  tag: listing.type || "Listing",
  icon: "mdi-recycle",
  image_url: listing.image_url || "",
  sellerId: listing.seller_id || undefined,
  status: listing.status || "active",
  quality: listing.quality || "standard",
  price: listing.price ?? null,
  rating: 0,
  reviews: 0,
  purchaseEligible: purchaseEligibilityFor(listing.id)?.isEligible === true,
  purchaseMessage: purchaseEligibilityFor(listing.id)?.reasonMessage ?? "Checking purchase availability.",
  availableQuantity: purchaseEligibilityFor(listing.id)?.availableQuantity ?? null,
  measurementUnit: purchaseEligibilityFor(listing.id)?.measurementUnit ?? listing.measurement_unit,
  locality: localityFor(listing.id) || null,
});

const openListing = (listing: ListingType) => {
  selectedListingId.value = listing.id;
  selectedRecommendation.value = toRecommendation(listing);
  showDialog.value = true;
};

const selectListingFromMap = (listingId: number) => {
  const listing = filteredListings.value.find((entry) => entry.id === listingId);
  if (!listing) return;
  selectedListingId.value = listingId;
  if (window.matchMedia("(max-width: 800px)").matches) {
    openListing(listing);
  } else {
    void nextTick(() => document.querySelector(`[data-listing-id="${listingId}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
};

watch(
  () => route.query.q,
  (value) => {
    query.value = typeof value === "string" ? value : "";
  },
  { immediate: true },
);

watch(
  () => route.query.listing,
  async (value) => {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return;
    const id = Number(value);
    if (!Number.isSafeInteger(id)) return;
    const listing = listingsStore.listings.find((item) => item.id === id) ?? await listingsStore.fetchListingById(id);
    if (listing && route.query.listing === value) {
      await listingsStore.fetchPurchaseEligibility([id]);
      openListing(listing);
    }
  },
  { immediate: true },
);

const handleAddToCart = (item: RecommendationItem) => {
  if (item.price === null || item.price === undefined || item.purchaseEligible !== true) return;

  showDialog.value = false;
  const existing = cartStore.getItemById(item.id);
  if (existing) {
    cartStore.updateQuantity(item.id, existing.quantity + 1);
  } else {
    cartStore.addItem({
      id: item.id,
      // Preserve the database listing id for the server-authoritative
      // checkout RPC.
      listingId: Number(item.id.replace(/^listing-/, "")) || undefined,
      sellerId: item.sellerId,
      title: item.title,
      subtitle: item.subtitle,
      tag: item.tag,
      price: item.price,
      quantity: 1,
      image_url: item.image_url,
      availableStock: item.availableQuantity ?? null,
      measurementUnit: item.measurementUnit ?? null,
    });
  }
  router.push({ path: "/cart" });
};

const handleChat = (item: RecommendationItem) => {
  showDialog.value = false;
  const listingId = Number(item.id.replace(/^listing-/, ""));
  if (Number.isSafeInteger(listingId) && listingId > 0) {
    router.push({ path: "/chat", query: { listing: String(listingId) } });
  }
};

onMounted(() => {
  void Promise.all([
    listingsStore.fetchListings(true),
    publicLocalitiesStore.fetchPublicLocalities(),
  ]).catch((cause: unknown) => {
    console.error("Failed to load marketplace discovery data", cause);
  });
  window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
});

watch(sort, (value) => {
  void listingsStore.fetchListings(true, value as "newest" | "price-asc" | "price-desc");
});
</script>

<style scoped>
.search-view-section { padding: 22px 0 48px; }
.search-view-section :deep(.v-container) { max-width: 1512px; }
.results-heading { margin-bottom: 18px; }
.section-kicker { margin: 0 0 5px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .14em; }
.results-heading h1 { margin: 0; color: rgb(var(--v-theme-on-surface)); font-family: Georgia, serif; font-size: clamp(29px, 3vw, 38px); font-weight: 500; line-height: 1.12; }
.results-count { margin: 7px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.discovery-toolbar { display: grid; grid-template-columns: minmax(0, 1fr) minmax(210px, 1.3fr) minmax(0, .85fr) minmax(0, 1fr) auto; align-items: end; gap: 10px; margin-bottom: 22px; padding: 16px; border: 1px solid rgba(var(--v-theme-on-surface), .12); background: rgb(var(--v-theme-surface)); }
.discovery-toolbar > * { min-width: 0; }
.search-control { grid-column: 1 / -1; }
.filter-label { grid-column: 1 / -1; margin-top: 4px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; font-weight: 800; letter-spacing: .1em; }
.discovery-toolbar :deep(.v-field) { border-radius: 3px; }
.discovery-toolbar :deep(.v-input--density-compact .v-field) { min-height: 44px; }
.view-mode-toggle { justify-self: end; height: 44px; border: 1px solid rgba(var(--v-theme-on-surface), .25); border-radius: 3px; white-space: nowrap; }
.view-mode-toggle :deep(.v-btn) { min-width: 70px; height: 42px; padding: 0 10px; font-size: 12px; }
.view-mode-toggle :deep(.v-btn--active) { background: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); }
.view-mode-toggle :deep(.v-btn:focus-visible) { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.discovery-warning { border-radius: 3px; font-size: 13px; }
.listing-results { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.listing-entry { min-width: 0; }
.listing-selected :deep(.product-card) { border-color: rgb(var(--v-theme-primary)); box-shadow: inset 0 0 0 1px rgb(var(--v-theme-primary)); }
.load-more-row { display: flex; justify-content: center; padding: 20px 0 5px; }
.load-more-row :deep(.v-btn) { min-height: 42px; border-radius: 3px; }
.empty-state { padding: 46px 20px; border: 1px solid rgba(var(--v-theme-on-surface), .12); color: rgb(var(--v-theme-on-surface-variant)); text-align: center; }
.empty-state h2 { margin: 10px 0 3px; color: rgb(var(--v-theme-on-surface)); font-family: Georgia, serif; font-size: 24px; font-weight: 500; }
.empty-state p { margin: 0; font-size: 13px; }
.discovery-split { display: grid; grid-template-columns: minmax(0, 45fr) minmax(0, 55fr); gap: 14px; align-items: stretch; height: clamp(460px, calc(100dvh - 275px), 760px); }
.discovery-split .results-panel { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 1px 7px 4px 1px; scrollbar-color: rgba(var(--v-theme-on-surface), .32) transparent; }
.listing-results-map { grid-template-columns: 1fr; gap: 10px; }
.map-panel { display: flex; flex-direction: column; min-width: 0; min-height: 0; gap: 8px; }
.map-panel { position: relative; }
.map-empty { position: absolute; z-index: 500; top: 12px; right: 12px; display: flex; flex-direction: column; gap: 4px; max-width: min(260px, calc(100% - 80px)); padding: 11px 13px; border: 1px solid rgba(var(--v-theme-on-surface), .16); background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); font-size: 12px; box-shadow: 0 3px 12px rgba(0, 0, 0, .1); }
.map-empty span { color: rgb(var(--v-theme-on-surface-variant)); }
.map-empty button { align-self: start; min-height: 34px; padding: 0; color: rgb(var(--v-theme-primary)); font-weight: 700; text-decoration: underline; }
.map-empty button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.map-panel :deep(.map-shell) { flex: 1 1 auto; min-height: 0; }
.map-explanation { flex: 0 0 auto; margin: 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; line-height: 1.4; }
@media (max-width: 1120px) { .listing-results:not(.listing-results-map) { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 1100px) {
  .discovery-toolbar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .view-mode-toggle { justify-self: start; }
  .listing-results:not(.listing-results-map) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 800px) {
  .discovery-split { display: block; height: auto; }
  .discovery-split .results-panel { display: none; }
  .map-panel { height: min(67dvh, 620px); min-height: 390px; }
  .discovery-split .map-explanation { margin-bottom: 4px; }
  .listing-results:not(.listing-results-map) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 600px) {
  .search-view-section { padding-top: 14px; }
  .discovery-toolbar { gap: 8px; padding: 10px; }
  .locality-filter { grid-column: 1 / -1; }
  .view-mode-toggle { grid-column: 1 / -1; justify-self: stretch; width: 100%; }
  .view-mode-toggle :deep(.v-btn) { flex: 1; }
  .listing-results:not(.listing-results-map) { grid-template-columns: 1fr; gap: 10px; }
}
</style>
