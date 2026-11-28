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
        aria-label="Sort listings"
      />
    </div>

    <nav class="category-strip" aria-label="Filter listings by category">
      <span class="category-label" aria-hidden="true">MATERIALS</span>
      <button
        v-for="option in categoryOptions"
        :key="option.value"
        type="button"
        class="category-button"
        :class="{ 'category-button--active': category === option.value }"
        :aria-pressed="category === option.value"
        @click="category = option.value"
      >{{ option.label }}</button>
    </nav>

    <section aria-labelledby="latest-listings-heading" class="marketplace-section">
      <div class="listings-header">
        <div class="listings-heading">
          <p class="section-kicker">FRESH FROM THE MARKET</p>
          <h2 id="latest-listings-heading">The latest goods</h2>
        </div>
        <div class="listings-count">
          <span class="listing-count-badge">{{ visibleListings.length }} {{ visibleListings.length === 1 ? "listing" : "listings" }}</span>
        </div>
      </div>

      <v-alert
        v-if="listingsStore.eligibilityError"
        type="warning"
        variant="tonal"
        density="compact"
        class="mb-4"
      >
        {{ listingsStore.eligibilityError }}
      </v-alert>
      <v-alert v-if="listingsStore.hasError" type="error" variant="tonal" density="compact" class="mb-4">
        {{ listingsStore.error }}
      </v-alert>

      <div v-if="listingsStore.isLoading" class="listing-feedback" role="status">Loading marketplace goods…</div>
      <div v-else-if="visibleListings.length === 0 && !listingsStore.hasError" class="listing-feedback" role="status">
        No goods in this selection. Choose another category.
        <v-btn v-if="listingsStore.hasMore" variant="outlined" color="primary" :loading="listingsStore.loadingMore" @click="listingsStore.loadMoreListings()">Load more goods</v-btn>
      </div>
      <div v-else-if="visibleListings.length > 0">
        <div class="listings-grid">
          <MarketplaceProductCard
            v-for="listing in visibleListings"
            :key="listing.id"
            :title="listing.title || 'Untitled Listing'"
            :image-url="listing.image_url"
            :type="listing.type"
            :quality="listing.quality"
            :price="formatPricePhp(listing.price)"
            :unit="purchaseEligibilityFor(listing.id)?.measurementUnit ?? null"
            :available="purchaseEligibilityFor(listing.id)?.isEligible === true"
            :stock="purchaseEligibilityFor(listing.id)?.isEligible ? stockLabel(listing.id) : purchaseEligibilityFor(listing.id) ? 'Not available to order' : 'Availability unverified'"
            :review-label="getRatingCountLabel(listingRatings, listing.id)"
            @open="openListing(listing)"
          />
        </div>
        <div v-if="listingsStore.hasMore" class="load-more-row">
          <v-btn variant="outlined" color="primary" :loading="listingsStore.loadingMore" @click="listingsStore.loadMoreListings()">
            Load more goods
          </v-btn>
        </div>
      </div>

      <ViewRecommendationsDialog
        v-model="showDialog"
        :recommendation="selectedRecommendation"
        @add-to-cart="handleAddToCart"
        @chat="handleChat"
      />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useListingsDataStore } from "@/stores/listingsData";
import type { ListingSort } from "@/stores/listingsData";
import { useCartDataStore } from "@/stores/cartData";
import { useTransactionsDataStore } from "@/stores/transactionsData";
import ViewRecommendationsDialog from "@/pages/hometab/dialogs/ViewRecommendationsDialog.vue";
import SearchWidget from "@/pages/hometab/components/SearchWidget.vue";
import MarketplaceProductCard from "@/pages/hometab/components/MarketplaceProductCard.vue";
import type { RecommendationItem } from "@/pages/hometab/data/recommendationsData";
import {
  formatPricePhp,
  getRatingCountLabel,
  getRatingValue,
} from "@/pages/hometab/utils/helpers";

const router = useRouter();
const listingsStore = useListingsDataStore();
const transactionsStore = useTransactionsDataStore();
const cartStore = useCartDataStore();
const showDialog = ref(false);
const selectedRecommendation = ref<RecommendationItem | null>(null);

const category = ref("all");
const sort = ref<ListingSort>("newest");

const sortOptions = [
  { title: "Newest first", value: "newest" },
  { title: "Price: low to high", value: "price-asc" },
  { title: "Price: high to low", value: "price-desc" },
];

const categoryOptions = computed(() => {
  const types = new Set<string>();

  listingsStore.listings.forEach((listing) => {
    if (listing.type) types.add(listing.type);
  });

  return [
    { label: "All categories", value: "all" },
    ...Array.from(types)
      .sort((a, b) => a.localeCompare(b))
      .map((type) => ({ label: type, value: type })),
  ];
});

const visibleListings = computed(() => {
  const filtered =
    category.value === "all"
      ? [...listingsStore.listings]
      : listingsStore.listings.filter(
          (listing) => listing.type === category.value,
        );

  if (sort.value === "price-asc") {
    filtered.sort(
      (a, b) => (a.price ?? Number.POSITIVE_INFINITY) - (b.price ?? Number.POSITIVE_INFINITY),
    );
  } else if (sort.value === "price-desc") {
    filtered.sort(
      (a, b) => (b.price ?? Number.NEGATIVE_INFINITY) - (a.price ?? Number.NEGATIVE_INFINITY),
    );
  } else {
    filtered.sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }

  return filtered;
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
    return "Stock unavailable";
  }
  const unit = eligibility.measurementUnit || "unit";
  return `${eligibility.availableQuantity} ${eligibility.availableQuantity === 1 ? unit : `${unit}s`} available`;
};

const openListing = (listing: (typeof listingsStore.listings)[number]) => {
  selectedRecommendation.value = {
    id: `listing-${listing.id}`,
    title: listing.title || "Untitled Listing",
    subtitle: listing.description || listing.type || "Community listing",
    tag: listing.type || "Listing",
    icon: "mdi-recycle",
    image_url: listing.image_url || "",
    sellerId: listing.seller_id || undefined,
    status: listing.status || "available",
    quality: listing.quality || "standard",
    price: listing.price ?? null,
    rating: getRatingValue(listingRatings.value, listing.id),
    reviews: listingRatings.value.get(listing.id)?.count || 0,
    purchaseEligible: purchaseEligibilityFor(listing.id)?.isEligible === true,
    purchaseMessage: purchaseEligibilityFor(listing.id)?.reasonMessage ?? "Checking purchase availability.",
    availableQuantity: purchaseEligibilityFor(listing.id)?.availableQuantity ?? null,
    measurementUnit: purchaseEligibilityFor(listing.id)?.measurementUnit ?? null,
  };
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

onMounted(async () => {
  await listingsStore.fetchListings(true);
  await transactionsStore.fetchTransactions(true);
});

watch(sort, (value) => { void listingsStore.fetchListings(true, value); });
</script>

<style scoped>
.listings-widget {
  width: 100%;
}

.discovery-toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 184px;
  align-items: center;
  gap: 12px;
  padding: 12px 0 0;
  background: transparent;
}

.toolbar-search {
  min-width: 0;
}

.toolbar-select {
  width: 184px;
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
