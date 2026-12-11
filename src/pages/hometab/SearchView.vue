<template>
  <InnerLayoutWrapper>
    <template #content>
      <v-container fluid class="pa-0">
        <section class="search-view-section">
          <v-container>
            <div class="results-heading">
              <div>
                <p class="section-kicker">{{ t("marketplace.kicker") }}</p>
                <h1>{{ t("marketplace.listOfGoods") }}</h1>
                <p class="results-count" role="status" aria-live="polite">
                  {{ t("marketplace.goodsShown", { count: allFilteredListings.length }) }}
                </p>
              </div>
            </div>

            <div class="discovery-toolbar">
              <div class="search-control"><SearchWidget v-model="query" :navigate-on-submit="false" /></div>
              <div class="filter-label">{{ t("marketplace.refineResults") }}</div>
              <v-select
                v-model="category"
                :items="categoryOptions"
                :item-title="(o) => $tx(o.title)"
                item-value="value"
                :label="t('marketplace.category')"
                :aria-label="$tx('Filter by category')"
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
                :label="t('marketplace.cityOrMunicipality')"
                :aria-label="$tx('Filter by city or municipality')"
                density="compact"
                variant="outlined"
                hide-details
                clearable
              />
              <v-text-field
                v-model.number="maximumPrice"
                :label="t('marketplace.maxPrice')"
                :aria-label="$tx('Maximum price in Philippine pesos')"
                type="number"
                min="0"
                prefix="₱"
                density="compact"
                variant="outlined"
                hide-details
                clearable
                :error-messages="maxPriceInvalid ? $tx('Enter a price of zero or more.') : undefined"
              />
              <v-select
                v-model="sort"
                :items="sortOptions"
                :item-title="(o) => $tx(o.title)"
                item-value="value"
                :label="t('marketplace.sortBy')"
                :aria-label="$tx('Sort goods')"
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
                :aria-label="$tx('Choose listings or map view')"
              >
                <v-btn value="list" :aria-label="$tx('Show list of goods')" prepend-icon="mdi-view-list">{{ t("marketplace.listView") }}</v-btn>
                <v-btn value="map" :aria-label="$tx('Show goods on map')" prepend-icon="mdi-map-outline">{{ t("marketplace.mapView") }}</v-btn>
              </v-btn-toggle>
            </div>

            <MarketplaceLocationBar
              v-model:max-distance-km="maxDistanceKm"
              class="mb-4"
              :nearby-count="authStore.hasSavedLocation ? locatedResultCount : null"
              @change-location="locationDialogOpen = true"
            />

            <v-alert
              v-if="needsLocationForSort"
              type="info"
              variant="tonal"
              density="compact"
              class="discovery-warning mb-3"
            >
              <div class="d-flex flex-wrap align-center justify-space-between ga-2">
                <span>{{ $tx('Distance-based sorting requires your saved location. Add it manually or with GPS.') }}</span>
                <v-btn size="small" color="primary" variant="flat" @click="locationDialogOpen = true">
                  {{ $tx('Set Location') }}
                </v-btn>
              </div>
            </v-alert>

            <v-progress-linear
              v-if="isLoading"
              indeterminate
              color="primary"
              class="mb-4"
              :aria-label="$tx('Loading marketplace listings')"
            />
            <v-alert
              v-for="(message, index) in discoveryMessages"
              :key="index"
              type="warning"
              variant="tonal"
              density="compact"
              class="discovery-warning mb-3"
            >
              {{ $tx(message) }}
            </v-alert>

            <div v-if="!isLoading && allFilteredListings.length === 0" class="empty-state" role="status">
              <v-icon :icon="maxDistanceKm !== null ? 'mdi-map-marker-radius-outline' : 'mdi-magnify'" size="30" aria-hidden="true" />
              <h2>
                {{
                  maxDistanceKm !== null
                    ? `No sellers found within ${maxDistanceKm} km`
                    : $tx('No matching goods in this selection')
                }}
              </h2>
              <p>
                {{
                  maxDistanceKm !== null
                    ? $tx('Expand your distance radius or clear filters to discover more sellers.')
                    : $tx('Adjust the filters to continue exploring.')
                }}
              </p>
              <div v-if="maxDistanceKm !== null" class="empty-actions">
                <v-btn
                  v-if="nextWiderRadius !== null"
                  variant="outlined"
                  color="primary"
                  @click="maxDistanceKm = nextWiderRadius"
                >
                  {{ $tx('Expand to within') }} {{ nextWiderRadius }} km
                </v-btn>
                <v-btn color="primary" variant="flat" @click="maxDistanceKm = null">
                  {{ $tx('Show any distance') }}
                </v-btn>
              </div>
            </div>

            <div
              v-if="allFilteredListings.length > 0"
              :class="viewMode === 'map' ? 'discovery-split' : ''"
              :data-view-mode="viewMode"
            >
              <div class="results-panel" :aria-label="$tx('Marketplace results')">
                <div class="listing-results" :class="{ 'listing-results-map': viewMode === 'map' }">
                  <div
                    v-for="entry in paginatedListings"
                    :key="entry.listing.id"
                    class="listing-entry"
                    :class="{ 'listing-selected': selectedListingId === entry.listing.id }"
                    :data-listing-id="entry.listing.id"
                  >
                    <MarketplaceProductCard
                      :layout="viewMode === 'map' ? 'compact' : 'grid'"
                      :title="entry.listing.title || $tx('Untitled listing')"
                      :image-url="entry.listing.image_url"
                      :type="entry.listing.type"
                      :quality="entry.listing.quality"
                      :price="formatPricePhp(entry.listing.price)"
                      :unit="purchaseEligibilityFor(entry.listing.id)?.measurementUnit ?? entry.listing.measurement_unit"
                      :available="purchaseEligibilityFor(entry.listing.id)?.isEligible === true"
                      :stock="stockLabel(entry.listing.id)"
                      :locality="entry.localityLabel || undefined"
                      :distance-label="distanceText(entry.distanceKm)"
                      :distance-unavailable="authStore.hasSavedLocation && entry.distanceKm === null"
                      :review-label="ratingSummaryText(ratingsStore.getSummary(entry.listing.id).average_rating, ratingsStore.getSummary(entry.listing.id).rating_count)"
                      :has-ratings="ratingsStore.getSummary(entry.listing.id).rating_count > 0"
                      @open="openListing(entry)"
                    />
                  </div>
                </div>
                <div v-if="hasMoreVisible" class="load-more-row">
                  <v-btn variant="outlined" color="primary" @click="showMore">
                    {{ $tx('Load more goods (') }}{{ allFilteredListings.length - paginatedListings.length }} {{ $tx('remaining)') }}
                  </v-btn>
                </div>
              </div>
              <aside v-if="viewMode === 'map'" class="map-panel" :aria-label="$tx('Marketplace map')">
                <MarketplaceMap
                  :listings="mappedListings"
                  :selected-listing-id="selectedListingId"
                  :buyer-location="buyerMapMarker"
                  @select="selectListingFromMap"
                />
                <div v-if="mappedListings.length === 0" class="map-empty" role="status">
                  <strong>{{ $tx('No public map locations in this selection') }}</strong>
                  <span>{{ $tx('These goods remain available to browse.') }}</span>
                  <button type="button" @click="viewMode = 'list'">{{ $tx('Browse the list') }}</button>
                </div>
                <p class="map-explanation" role="note">
                  {{ $tx('Markers show public city or municipality areas, never dispatch addresses. Goods without a shared locality remain available under Any distance.') }}
                </p>
              </aside>
            </div>
          </v-container>
        </section>
      </v-container>

      <ViewRecommendationsDialog
        v-model="showDialog"
        :recommendation="selectedRecommendation"
        @add-to-cart="handleAddToCart"
        @chat="handleChat"
        @set-location="locationDialogOpen = true"
      />

      <ChangeLocationDialog v-model="locationDialogOpen" />
    </template>
  </InnerLayoutWrapper>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import InnerLayoutWrapper from "@/layouts/InnerLayoutWrapper.vue";
import type { RecommendationItem } from "@/pages/hometab/data/recommendationsData";
import ViewRecommendationsDialog from "@/pages/hometab/dialogs/ViewRecommendationsDialog.vue";
import { useAuthUserStore } from "@/stores/authUser";
import { useListingsDataStore } from "@/stores/listingsData";
import { useListingPublicLocalitiesStore } from "@/stores/listingPublicLocalities";
import { useProductRatingsStore } from "@/stores/productRatings";
import { tx, txQuantity, useI18n } from "@/stores/locale";
import { useCartDataStore } from "@/stores/cartData";
import SearchWidget from "@/pages/hometab/components/SearchWidget.vue";
import MarketplaceProductCard from "@/pages/hometab/components/MarketplaceProductCard.vue";
import MarketplaceMap from "@/pages/hometab/components/MarketplaceMap.vue";
import MarketplaceLocationBar from "@/components/location/MarketplaceLocationBar.vue";
import ChangeLocationDialog from "@/components/location/ChangeLocationDialog.vue";
import { formatPricePhp } from "@/pages/hometab/utils/helpers";
import {
  applyProximityDiscovery,
  DISTANCE_RADIUS_OPTIONS,
  type ListingWithProximity,
  type ProximitySortMode,
} from "@/utils/proximity";
import { formatLocationShort } from "@/utils/userLocation";

const PAGE_STEP = 12;

const route = useRoute();
const router = useRouter();
const authStore = useAuthUserStore();
const listingsStore = useListingsDataStore();
const publicLocalitiesStore = useListingPublicLocalitiesStore();
const ratingsStore = useProductRatingsStore();
const { t, distanceText, ratingSummaryText } = useI18n();
const cartStore = useCartDataStore();

const query = ref("");
const showDialog = ref(false);
const locationDialogOpen = ref(false);
const category = ref("all");
const selectedLocality = ref<string | null>(null);
const maximumPrice = ref<number | null>(null);
const maxDistanceKm = ref<number | null>(null);
const maxPriceInvalid = computed(
  () =>
    maximumPrice.value !== null &&
    String(maximumPrice.value).trim() !== "" &&
    (!Number.isFinite(maximumPrice.value) || maximumPrice.value < 0),
);
const sort = ref<ProximitySortMode>(
  authStore.hasSavedLocation ? "recommended" : "newest",
);
const viewMode = ref<"list" | "map">("list");
const selectedListingId = ref<number | null>(null);
const dialogListingId = ref<number | null>(null);
const visibleLimit = ref(PAGE_STEP);

const isLoading = computed(
  () => listingsStore.loading || publicLocalitiesStore.loading,
);

const needsLocationForSort = computed(
  () =>
    !authStore.hasSavedLocation &&
    (sort.value === "recommended" ||
      sort.value === "nearest" ||
      sort.value === "farthest"),
);

const discoveryMessages = computed(() => {
  const messages = [listingsStore.error, listingsStore.eligibilityError].filter(
    Boolean,
  );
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

const sortOptions = computed(() => [
  { title: t("marketplace.sortRecommended"), value: "recommended" },
  { title: t("marketplace.sortNearest"), value: "nearest" },
  { title: t("marketplace.sortFarthest"), value: "farthest" },
  { title: t("marketplace.sortNewest"), value: "newest" },
  { title: t("marketplace.sortPriceAsc"), value: "price-asc" },
  { title: t("marketplace.sortPriceDesc"), value: "price-desc" },
]);

const localityByListingId = computed(
  () =>
    new Map(
      publicLocalitiesStore.localities.map((entry) => [
        entry.listing_id,
        entry,
      ]),
    ),
);

const eligibleListingIds = computed(() => {
  const ids = new Set<number>();
  for (const [idStr, eligibility] of Object.entries(
    listingsStore.eligibilityByListingId,
  )) {
    if (eligibility?.isEligible) ids.add(Number(idStr));
  }
  return ids;
});

const activeListings = computed(() =>
  listingsStore.listings.filter(
    (listing) => listing.status?.toLowerCase() === "active",
  ),
);

const categoryOptions = computed(() => [
  { title: "All categories", value: "all" },
  ...Array.from(
    new Set(
      activeListings.value
        .map((listing) => listing.type)
        .filter((type): type is string => Boolean(type)),
    ),
  )
    .sort((a, b) => a.localeCompare(b))
    .map((type) => ({ title: type, value: type })),
]);

const localityOptions = computed(() => [
  { title: "All locations", value: "" },
  ...Array.from(
    new Map(
      publicLocalitiesStore.localities.map((entry) => [
        `${entry.pickup_locality}, ${entry.pickup_province}`,
        {
          title: `${entry.pickup_locality}, ${entry.pickup_province}`,
          value: `${entry.pickup_locality}, ${entry.pickup_province}`,
        },
      ]),
    ).values(),
  ).sort((a, b) => a.title.localeCompare(b.title)),
]);

const buyerPoint = computed(() =>
  authStore.savedLocation
    ? {
        latitude: authStore.savedLocation.latitude,
        longitude: authStore.savedLocation.longitude,
      }
    : null,
);

const buyerMapMarker = computed(() =>
  authStore.savedLocation
    ? {
        latitude: authStore.savedLocation.latitude,
        longitude: authStore.savedLocation.longitude,
        label: formatLocationShort(authStore.savedLocation),
      }
    : null,
);

const allFilteredListings = computed(() =>
  applyProximityDiscovery(activeListings.value, {
    buyerPoint: buyerPoint.value,
    localityByListingId: localityByListingId.value,
    sort: sort.value,
    maxDistanceKm: maxDistanceKm.value,
    query: query.value,
    category: category.value,
    selectedLocality: selectedLocality.value,
    maxPrice: maximumPrice.value,
    activeOnly: true,
    eligibleListingIds: eligibleListingIds.value,
  }),
);

const locatedResultCount = computed(
  () =>
    allFilteredListings.value.filter((item) => item.distanceKm !== null).length,
);

const paginatedListings = computed(() =>
  viewMode.value === "map"
    ? allFilteredListings.value
    : allFilteredListings.value.slice(0, visibleLimit.value),
);

const hasMoreVisible = computed(
  () =>
    viewMode.value !== "map" &&
    visibleLimit.value < allFilteredListings.value.length,
);

const showMore = () => {
  visibleLimit.value += PAGE_STEP;
};

const nextWiderRadius = computed<number | null>(() => {
  if (maxDistanceKm.value === null) return null;
  const radii = DISTANCE_RADIUS_OPTIONS.map((opt) => opt.value).filter(
    (v): v is number => v !== null,
  );
  return radii.find((r) => r > maxDistanceKm.value!) ?? null;
});

const mappedListings = computed(() =>
  allFilteredListings.value.flatMap((entry) => {
    const locality = localityByListingId.value.get(entry.listing.id);
    if (!locality) return [];
    return [
      {
        id: entry.listing.id,
        locality: locality.pickup_locality,
        localityType: locality.pickup_locality_type,
        province: locality.pickup_province,
        title: entry.listing.title || "Untitled listing",
        distanceKm: entry.distanceKm,
      },
    ];
  }),
);

const purchaseEligibilityFor = (listingId: number) =>
  listingsStore.purchaseEligibilityFor(listingId);

const stockLabel = (listingId: number) => {
  const eligibility = purchaseEligibilityFor(listingId);
  if (!eligibility) return "Availability unverified";
  if (
    eligibility.availableQuantity === null ||
    eligibility.availableQuantity === undefined
  ) {
    return tx("Stock unavailable");
  }
  return tx("{stock} available", { stock: txQuantity(eligibility.availableQuantity, eligibility.measurementUnit) });
};

const toRecommendation = (entry: ListingWithProximity): RecommendationItem => {
  const { listing, origin, localityLabel, distanceKm } = entry;
  return {
    id: `listing-${listing.id}`,
    listingId: listing.id,
    title: listing.title || "Untitled listing",
    subtitle: listing.description || listing.type || "Community listing",
    tag: listing.type || "Listing",
    icon: "mdi-recycle",
    image_url: listing.image_url || "",
    sellerId: listing.seller_id || undefined,
    status: listing.status || "active",
    quality: listing.quality || "standard",
    price: listing.price ?? null,
    rating: ratingsStore.getSummary(listing.id).average_rating,
    reviews: ratingsStore.getSummary(listing.id).rating_count,
    purchaseEligible: purchaseEligibilityFor(listing.id)?.isEligible === true,
    purchaseMessage:
      purchaseEligibilityFor(listing.id)?.reasonMessage ??
      "Checking purchase availability.",
    availableQuantity:
      purchaseEligibilityFor(listing.id)?.availableQuantity ?? null,
    measurementUnit:
      purchaseEligibilityFor(listing.id)?.measurementUnit ??
      listing.measurement_unit,
    locality: localityLabel,
    pickupDetails: localityByListingId.value.get(listing.id) ?? null,
    originLatitude: origin?.latitude ?? null,
    originLongitude: origin?.longitude ?? null,
    approximateDistanceKm: distanceKm,
  };
};

const selectedRecommendation = computed<RecommendationItem | null>(() => {
  if (dialogListingId.value === null) return null;
  const entry = allFilteredListings.value.find(
    (item) => item.listing.id === dialogListingId.value,
  );
  if (entry) return toRecommendation(entry);

  const fallback = listingsStore.listings.find(
    (item) => item.id === dialogListingId.value,
  );
  if (!fallback) return null;
  const computedEntry = applyProximityDiscovery([fallback], {
    buyerPoint: buyerPoint.value,
    localityByListingId: localityByListingId.value,
    sort: "newest",
  })[0];
  return computedEntry ? toRecommendation(computedEntry) : null;
});

const openListing = (entry: ListingWithProximity) => {
  selectedListingId.value = entry.listing.id;
  dialogListingId.value = entry.listing.id;
  showDialog.value = true;
};

const selectListingFromMap = (listingId: number) => {
  const entry = allFilteredListings.value.find(
    (item) => item.listing.id === listingId,
  );
  if (!entry) return;
  selectedListingId.value = listingId;
  if (window.matchMedia("(max-width: 800px)").matches) {
    openListing(entry);
  } else {
    void nextTick(() =>
      document
        .querySelector(`[data-listing-id="${listingId}"]`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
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
    const listing =
      listingsStore.listings.find((item) => item.id === id) ??
      (await listingsStore.fetchListingById(id));
    if (listing && route.query.listing === value) {
      await listingsStore.fetchPurchaseEligibility([id]);
      selectedListingId.value = listing.id;
      dialogListingId.value = listing.id;
      showDialog.value = true;
    }
  },
  { immediate: true },
);

const handleAddToCart = (item: RecommendationItem) => {
  if (
    item.price === null ||
    item.price === undefined ||
    item.purchaseEligible !== true
  ) {
    return;
  }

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

watch([query, category, selectedLocality, maximumPrice, maxDistanceKm, sort], () => {
  visibleLimit.value = PAGE_STEP;
});

watch(
  () => authStore.hasSavedLocation,
  (hasLocation, hadLocation) => {
    if (hasLocation && !hadLocation && sort.value === "newest") {
      sort.value = "recommended";
    }
  },
);

onMounted(async () => {
  try {
    await Promise.all([
      listingsStore.fetchAllMarketplaceListings(),
      publicLocalitiesStore.fetchPublicLocalities(),
    ]);
    await ratingsStore.loadSummaries(listingsStore.listings.map((item) => item.id));
  } catch (cause: unknown) {
    console.error("Failed to load marketplace discovery data", cause);
  }
  window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
});
</script>

<style scoped>
.search-view-section { padding: 22px 0 48px; }
.search-view-section :deep(.v-container) { max-width: 1512px; }
.results-heading { margin-bottom: 18px; }
.section-kicker { margin: 0 0 5px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .14em; }
.results-heading h1 { margin: 0; color: rgb(var(--v-theme-on-surface)); font-family: Georgia, serif; font-size: clamp(29px, 3vw, 38px); font-weight: 500; line-height: 1.12; }
.results-count { margin: 7px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.discovery-toolbar { display: grid; grid-template-columns: minmax(0, 1fr) minmax(210px, 1.3fr) minmax(0, .85fr) minmax(0, 1.05fr) auto; align-items: end; gap: 10px; margin-bottom: 12px; padding: 16px; border: 1px solid rgba(var(--v-theme-on-surface), .12); background: rgb(var(--v-theme-surface)); }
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
.empty-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 16px; }
.discovery-split { display: grid; grid-template-columns: minmax(0, 45fr) minmax(0, 55fr); gap: 14px; align-items: stretch; height: clamp(460px, calc(100dvh - 275px), 760px); }
.discovery-split .results-panel { min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 1px 7px 4px 1px; scrollbar-color: rgba(var(--v-theme-on-surface), .32) transparent; }
.listing-results-map { grid-template-columns: 1fr; gap: 10px; }
.map-panel { display: flex; flex-direction: column; min-width: 0; min-height: 0; gap: 8px; position: relative; }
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
