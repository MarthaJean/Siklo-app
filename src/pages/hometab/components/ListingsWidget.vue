<template>
  <div class="listings-widget">
    <div class="discovery-toolbar">
      <div class="toolbar-search">
        <SearchWidget />
      </div>
      <v-select
        v-model="sort"
        :items="sortOptions"
        item-title="title"
        item-value="value"
        density="compact"
        variant="outlined"
        hide-details
        center-affix
        class="toolbar-select"
        :aria-label="$tx('Sort listings')"
      />
    </div>

    <MarketplaceLocationBar
      v-model:max-distance-km="maxDistanceKm"
      :nearby-count="authStore.hasSavedLocation ? locatedResultCount : null"
      @change-location="locationDialogOpen = true"
    />

    <v-alert
      v-if="needsLocationForSort"
      type="info"
      variant="tonal"
      density="compact"
      class="mt-3"
    >
      <div class="d-flex flex-wrap align-center justify-space-between ga-2">
        <span>{{ t("marketplace.setLocationForSort") }}</span>
        <v-btn size="small" color="primary" variant="flat" class="text-white" @click="locationDialogOpen = true">
          {{ t("location.setLocation") }}
        </v-btn>
      </div>
    </v-alert>

    <nav class="category-strip" :aria-label="$tx('Filter listings by category')">
      <span class="category-label" aria-hidden="true">{{ t("marketplace.materialsLabel") }}</span>
      <button
        v-for="option in categoryOptions"
        :key="option.value"
        type="button"
        class="category-button"
        :class="{ 'category-button--active': category === option.value }"
        :aria-pressed="category === option.value"
        @click="category = option.value"
      >{{ $tx(option.label) }}</button>
    </nav>

    <section aria-labelledby="latest-listings-heading" class="marketplace-section">
      <div class="listings-header">
        <div class="listings-heading">
          <p class="section-kicker">{{ sectionKicker }}</p>
          <h2 id="latest-listings-heading">{{ $tx(sectionHeading) }}</h2>
        </div>
        <div class="listings-count">
          <span class="listing-count-badge">{{ t("marketplace.listingsCount", { count: allFilteredListings.length }) }}</span>
        </div>
      </div>

      <v-alert
        v-if="listingsStore.eligibilityError"
        type="warning"
        variant="tonal"
        density="compact"
        class="mb-4"
      >
        {{ $tx(listingsStore.eligibilityError) }}
      </v-alert>
      <v-alert v-if="listingsStore.hasError" type="error" variant="tonal" density="compact" class="mb-4">
        {{ $tx(listingsStore.error) }}
      </v-alert>

      <div v-if="isLoading" class="listing-feedback" role="status">{{ t("common.loading") }}</div>
      <div v-else-if="allFilteredListings.length === 0 && !listingsStore.hasError" class="listing-feedback" role="status">
        <template v-if="maxDistanceKm !== null">
          <p class="mb-3">
            {{ t("marketplace.noSellersWithin", { km: maxDistanceKm }) }}
          </p>
          <div class="d-flex flex-wrap ga-2">
            <v-btn
              v-if="nextWiderRadius !== null"
              variant="outlined"
              color="primary"
              @click="maxDistanceKm = nextWiderRadius"
            >
              {{ t("marketplace.expandRadius", { km: nextWiderRadius }) }}
            </v-btn>
            <v-btn color="primary" variant="flat" class="text-white" @click="maxDistanceKm = null">
              {{ t("marketplace.showAllDistances") }}
            </v-btn>
          </div>
        </template>
        <template v-else>
          {{ t("marketplace.noGoodsFound") }}
        </template>
      </div>
      <div v-else-if="visibleListings.length > 0">
        <div class="listings-grid">
          <MarketplaceProductCard
            v-for="entry in visibleListings"
            :key="entry.listing.id"
            :title="entry.listing.title || $tx('Untitled Listing')"
            :image-url="entry.listing.image_url"
            :type="entry.listing.type"
            :quality="entry.listing.quality"
            :price="formatPricePhp(entry.listing.price)"
            :unit="purchaseEligibilityFor(entry.listing.id)?.measurementUnit ?? entry.listing.measurement_unit ?? null"
            :available="purchaseEligibilityFor(entry.listing.id)?.isEligible === true"
            :stock="purchaseEligibilityFor(entry.listing.id)?.isEligible ? stockLabel(entry.listing.id) : purchaseEligibilityFor(entry.listing.id) ? 'Not available to order' : 'Availability unverified'"
            :review-label="ratingSummaryText(ratingsStore.getSummary(entry.listing.id).average_rating, ratingsStore.getSummary(entry.listing.id).rating_count)"
            :has-ratings="ratingsStore.getSummary(entry.listing.id).rating_count > 0"
            :locality="entry.localityLabel || undefined"
            :distance-label="distanceText(entry.distanceKm)"
            :distance-unavailable="authStore.hasSavedLocation && entry.distanceKm === null"
            @open="openListing(entry)"
          />
        </div>
        <div v-if="hasMoreVisible" class="load-more-row">
          <v-btn variant="outlined" color="primary" @click="showMore">
            {{ $tx('Load more goods (') }}{{ allFilteredListings.length - visibleListings.length }} {{ $tx('remaining)') }}
          </v-btn>
        </div>
      </div>

      <ViewRecommendationsDialog
        v-model="showDialog"
        :recommendation="selectedRecommendation"
        @add-to-cart="handleAddToCart"
        @chat="handleChat"
        @set-location="locationDialogOpen = true"
      />

      <ChangeLocationDialog v-model="locationDialogOpen" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useAuthUserStore } from "@/stores/authUser";
import { useListingsDataStore } from "@/stores/listingsData";
import { useListingPublicLocalitiesStore } from "@/stores/listingPublicLocalities";
import { useProductRatingsStore } from "@/stores/productRatings";
import { tx, txQuantity, useI18n } from "@/stores/locale";
import { useCartDataStore } from "@/stores/cartData";
import { useTransactionsDataStore } from "@/stores/transactionsData";
import ViewRecommendationsDialog from "@/pages/hometab/dialogs/ViewRecommendationsDialog.vue";
import SearchWidget from "@/pages/hometab/components/SearchWidget.vue";
import MarketplaceProductCard from "@/pages/hometab/components/MarketplaceProductCard.vue";
import MarketplaceLocationBar from "@/components/location/MarketplaceLocationBar.vue";
import ChangeLocationDialog from "@/components/location/ChangeLocationDialog.vue";
import type { RecommendationItem } from "@/pages/hometab/data/recommendationsData";
import { formatPricePhp } from "@/pages/hometab/utils/helpers";
import {
  applyProximityDiscovery,
  DISTANCE_RADIUS_OPTIONS,
  type ListingWithProximity,
  type ProximitySortMode,
} from "@/utils/proximity";

const PAGE_STEP = 12;

const router = useRouter();
const authStore = useAuthUserStore();
const listingsStore = useListingsDataStore();
const publicLocalitiesStore = useListingPublicLocalitiesStore();
const ratingsStore = useProductRatingsStore();
const { t, distanceText, ratingSummaryText } = useI18n();
const transactionsStore = useTransactionsDataStore();
const cartStore = useCartDataStore();

const showDialog = ref(false);
const locationDialogOpen = ref(false);
const selectedListingId = ref<number | null>(null);

const category = ref("all");
const maxDistanceKm = ref<number | null>(null);
const sort = ref<ProximitySortMode>(
  authStore.hasSavedLocation ? "recommended" : "newest",
);
const visibleLimit = ref(PAGE_STEP);

const sortOptions = computed(() => [
  { title: t("marketplace.sortRecommended"), value: "recommended" },
  { title: t("marketplace.sortNearest"), value: "nearest" },
  { title: t("marketplace.sortFarthest"), value: "farthest" },
  { title: t("marketplace.sortNewest"), value: "newest" },
  { title: t("marketplace.sortPriceAsc"), value: "price-asc" },
  { title: t("marketplace.sortPriceDesc"), value: "price-desc" },
]);

const isLoading = computed(
  () => listingsStore.isLoading || publicLocalitiesStore.loading,
);

const needsLocationForSort = computed(
  () =>
    !authStore.hasSavedLocation &&
    (sort.value === "recommended" ||
      sort.value === "nearest" ||
      sort.value === "farthest"),
);

const sectionKicker = computed(() => {
  if (
    authStore.hasSavedLocation &&
    (sort.value === "recommended" || sort.value === "nearest")
  ) {
    return t("marketplace.recommendedNearby");
  }
  return t("marketplace.kicker");
});

const sectionHeading = computed(() => {
  if (
    authStore.hasSavedLocation &&
    (sort.value === "recommended" || sort.value === "nearest")
  ) {
    return maxDistanceKm.value !== null
      ? `${t("marketplace.goodsNearYou")} (${t("marketplace.withinKm", { km: maxDistanceKm.value })})`
      : t("marketplace.goodsNearYou");
  }
  return t("marketplace.listOfGoods");
});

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
    if (eligibility?.isEligible) {
      ids.add(Number(idStr));
    }
  }
  return ids;
});

const categoryOptions = computed(() => {
  const types = new Set<string>();

  listingsStore.listings.forEach((listing) => {
    if (listing.type) types.add(listing.type);
  });

  return [
    { label: t("marketplace.allCategories"), value: "all" },
    ...Array.from(types)
      .sort((a, b) => a.localeCompare(b))
      .map((type) => ({ label: type, value: type })),
  ];
});

const buyerPoint = computed(() =>
  authStore.savedLocation
    ? {
        latitude: authStore.savedLocation.latitude,
        longitude: authStore.savedLocation.longitude,
      }
    : null,
);

const allFilteredListings = computed(() =>
  applyProximityDiscovery(listingsStore.listings, {
    buyerPoint: buyerPoint.value,
    localityByListingId: localityByListingId.value,
    sort: sort.value,
    maxDistanceKm: maxDistanceKm.value,
    category: category.value,
    eligibleListingIds: eligibleListingIds.value,
  }),
);

const locatedResultCount = computed(
  () => allFilteredListings.value.filter((item) => item.distanceKm !== null).length,
);

const visibleListings = computed(() =>
  allFilteredListings.value.slice(0, visibleLimit.value),
);

const hasMoreVisible = computed(
  () => visibleLimit.value < allFilteredListings.value.length,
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

const listingRatings = computed(() => {
  const map = new Map<number, { average: number; count: number }>();

  transactionsStore.transactions.forEach((transaction) => {
    if (transaction.listing_id === null || transaction.ratings === null) return;

    const current = map.get(transaction.listing_id) || { average: 0, count: 0 };
    const nextCount = current.count + 1;
    const nextAverage =
      (current.average * current.count + transaction.ratings) / nextCount;

    map.set(transaction.listing_id, {
      average: nextAverage,
      count: nextCount,
    });
  });

  return map;
});

const purchaseEligibilityFor = (listingId: number) =>
  listingsStore.purchaseEligibilityFor(listingId);

const stockLabel = (listingId: number) => {
  const eligibility = purchaseEligibilityFor(listingId);
  if (eligibility?.availableQuantity === null || eligibility?.availableQuantity === undefined) {
    return tx("Stock unavailable");
  }
  return tx("{stock} available", { stock: txQuantity(eligibility.availableQuantity, eligibility.measurementUnit) });
};

const toRecommendation = (entry: ListingWithProximity): RecommendationItem => {
  const { listing, origin, localityLabel, distanceKm } = entry;
  const ratingSummary = ratingsStore.getSummary(listing.id);
  return {
    id: `listing-${listing.id}`,
    listingId: listing.id,
    title: listing.title || "Untitled Listing",
    subtitle: listing.description || listing.type || "Community listing",
    tag: listing.type || "Listing",
    icon: "mdi-recycle",
    image_url: listing.image_url || "",
    sellerId: listing.seller_id || undefined,
    status: listing.status || "available",
    quality: listing.quality || "standard",
    price: listing.price ?? null,
    rating: ratingSummary.average_rating,
    reviews: ratingSummary.rating_count,
    purchaseEligible: purchaseEligibilityFor(listing.id)?.isEligible === true,
    purchaseMessage:
      purchaseEligibilityFor(listing.id)?.reasonMessage ??
      "Checking purchase availability.",
    availableQuantity:
      purchaseEligibilityFor(listing.id)?.availableQuantity ?? null,
    measurementUnit:
      purchaseEligibilityFor(listing.id)?.measurementUnit ??
      listing.measurement_unit ??
      null,
    locality: localityLabel,
    pickupDetails: localityByListingId.value.get(listing.id) ?? null,
    originLatitude: origin?.latitude ?? null,
    originLongitude: origin?.longitude ?? null,
    approximateDistanceKm: distanceKm,
  };
};

// Reactive to Buyer location updates even while the product dialog is open.
const selectedRecommendation = computed<RecommendationItem | null>(() => {
  if (selectedListingId.value === null) return null;
  const entry = allFilteredListings.value.find(
    (item) => item.listing.id === selectedListingId.value,
  );
  if (entry) return toRecommendation(entry);

  const fallbackListing = listingsStore.listings.find(
    (item) => item.id === selectedListingId.value,
  );
  if (!fallbackListing) return null;
  const fallbackEntry = applyProximityDiscovery([fallbackListing], {
    buyerPoint: buyerPoint.value,
    localityByListingId: localityByListingId.value,
    sort: "newest",
  })[0];
  return fallbackEntry ? toRecommendation(fallbackEntry) : null;
});

const openListing = (entry: ListingWithProximity) => {
  selectedListingId.value = entry.listing.id;
  showDialog.value = true;
};

const handleAddToCart = (item: RecommendationItem) => {
  if (item.price == null || item.purchaseEligible !== true) return;
  showDialog.value = false;
  const existing = cartStore.getItemById(item.id);
  if (existing) {
    cartStore.updateQuantity(item.id, existing.quantity + 1);
  } else {
    cartStore.addItem({
      id: item.id,
      // Marketplace cards use the listing-{id} presentation id; preserve the
      // database identifier for the server-authoritative checkout RPC.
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

watch([category, sort, maxDistanceKm], () => {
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
  await Promise.all([
    listingsStore.fetchAllMarketplaceListings(),
    publicLocalitiesStore.fetchPublicLocalities().catch(() => []),
    transactionsStore.fetchTransactions(true),
  ]);
  await ratingsStore.loadSummaries(listingsStore.listings.map((item) => item.id));
});
</script>

<style scoped>
.listings-widget {
  width: 100%;
}

.discovery-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 216px;
  align-items: center;
  gap: 12px;
  padding: 12px 0 0;
  background: transparent;
}

.toolbar-search {
  min-width: 0;
}

.toolbar-select {
  width: 216px;
}

.toolbar-select :deep(.v-field) {
  height: 44px;
  min-height: 44px;
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
  font-size: 0.9rem;
}

.toolbar-select :deep(.v-field__input) {
  height: 44px;
  min-height: 44px;
  padding-top: 0;
  padding-bottom: 0;
  align-items: center;
}

.toolbar-select :deep(.v-select__selection) {
  white-space: nowrap;
  overflow: visible;
}

.marketplace-section {
  margin-top: 14px;
  margin-bottom: 36px;
}

.listings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 12px;
}

.listings-info {
  min-width: 0;
}

.listings-count {
  flex-shrink: 0;
}

.listing-count-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.25rem 0.75rem;
  border-radius: 0;
  background: transparent;
  border: 0;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.78rem;
  font-weight: 600;
}

.listings-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}
.load-more-row { display: flex; justify-content: center; padding: 24px 0 0; }
.load-more-row .v-btn { min-height: 44px; border-radius: 3px; text-transform: none; }
.category-strip { display: flex; align-items: center; gap: 5px; overflow-x: auto; padding: 10px 0 3px; scrollbar-width: thin; }
.category-strip::-webkit-scrollbar { display: none; }
.category-label { flex: 0 0 auto; margin-right: 11px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
.category-button { flex: 0 0 auto; min-height: 36px; padding: 6px 11px; border: 1px solid rgba(var(--v-theme-on-surface), .22); border-radius: 3px; background: transparent; color: rgb(var(--v-theme-on-surface)); font: inherit; font-size: 12px; font-weight: 650; cursor: pointer; }
.category-button:hover { border-color: rgb(var(--v-theme-primary)); }
.category-button--active { background: #203d2d; color: #fff; border-color: #203d2d; }
.category-button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.section-kicker { margin: 0 0 4px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .14em; }
.listings-heading h2 { margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: clamp(1.6rem, 2.4vw, 2.2rem); font-weight: 400; letter-spacing: -.035em; line-height: 1.2; }
.listing-feedback { padding: 28px; border: 1px solid rgba(var(--v-theme-on-surface), .16); color: rgb(var(--v-theme-on-surface-variant)); font-size: 14px; }

.empty-state {
  background: rgba(var(--v-theme-surface-variant), 0.3);
  border-radius: 12px;
}

.listing-card {
  height: 100%;
  border: 1px solid rgba(var(--v-border-color), 0.16) !important;
  border-radius: 12px !important;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 4px 16px rgba(39, 61, 49, 0.05);
  overflow: hidden;
  transition:
    transform 0.2s ease-in-out,
    box-shadow 0.2s ease-in-out,
    border-color 0.2s ease-in-out;
}

.listing-card:hover {
  transform: translateY(-2px);
  border-color: rgba(var(--v-theme-primary), 0.35) !important;
  box-shadow: 0 10px 24px rgba(39, 61, 49, 0.12);
}

.listing-card:focus-visible {
  outline: 3px solid rgb(var(--v-theme-primary));
  outline-offset: 3px;
}

.listing-media {
  position: relative;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: rgba(var(--v-theme-surface-variant), 0.35);
}

.listing-media-placeholder {
  height: 100%;
  background: rgba(var(--v-theme-surface-variant), 0.35);
}

.listing-image {
  width: 100%;
  height: 100%;
  transition: transform 0.3s ease-in-out;
}

.listing-card:hover .listing-image {
  transform: scale(1.04);
}

.listing-body {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.875rem;
}

.listing-title {
  min-height: 3em;
  margin-bottom: 0;
  font-size: 0.95rem;
  line-height: 1.5;
}

.listing-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  min-height: 22px;
}

.listing-price-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: auto;
  padding-top: 0.25rem;
}

.listing-price {
  color: rgb(var(--v-theme-primary));
  font-size: 1.05rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.listing-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  border-top: 1px solid rgba(var(--v-border-color), 0.1);
  padding-top: 0.5rem;
}

.listing-rating {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  min-width: 0;
}

.listing-date {
  white-space: nowrap;
}

.line-clamp-2 {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-clamp: 2;
  overflow: hidden;
}

@media (max-width: 1199px) {
  .listings-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .discovery-toolbar {
    grid-template-columns: minmax(0, 1fr) 184px;
    gap: 12px;
  }

  .toolbar-search { grid-column: auto; }

  .toolbar-select {
    width: 100%;
  }
}

@media (max-width: 950px) { .listings-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

@media (max-width: 719px) {
  .discovery-toolbar {
    grid-template-columns: minmax(0, 1fr);
  }

  .toolbar-search {
    grid-column: auto;
  }
  .listings-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 11px; }
  .listings-header { align-items: end; }
  .category-label { display: none; }
  .category-button { min-height: 44px; }
}
@media (max-width: 470px) { .listings-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
