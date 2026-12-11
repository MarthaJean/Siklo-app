import { ref } from "vue";
import { defineStore } from "pinia";
import {
  emptyRatingSummary,
  type BuyerOwnRating,
  type ListingRatingSummary,
  type ProductReviewItem,
} from "@/services/productRatingsCore";
import {
  fetchBuyerOwnRatings,
  fetchListingRatingSummaries,
  fetchListingReviews,
  submitOrUpdateProductRating,
} from "@/services/productRatingsService";

export const useProductRatingsStore = defineStore("productRatings", () => {
  const summariesByListingId = ref<Record<number, ListingRatingSummary>>({});
  const reviewsByListingId = ref<Record<number, ProductReviewItem[]>>({});
  const buyerOwnRatingsByListingId = ref<Record<number, BuyerOwnRating>>({});
  const schemaPending = ref(false);
  const loadingSummaries = ref(false);
  const loadingReviews = ref(false);

  const getSummary = (listingId: number | null | undefined): ListingRatingSummary => {
    if (!listingId) return emptyRatingSummary(0);
    return summariesByListingId.value[listingId] ?? emptyRatingSummary(listingId);
  };

  const getOwnRating = (listingId: number | null | undefined): BuyerOwnRating | null => {
    if (!listingId) return null;
    return buyerOwnRatingsByListingId.value[listingId] ?? null;
  };

  const loadSummaries = async (listingIds: number[]) => {
    const cleanIds = [...new Set(listingIds.filter((id) => Number.isInteger(id) && id > 0))];
    if (!cleanIds.length) return;
    loadingSummaries.value = true;
    try {
      const res = await fetchListingRatingSummaries(cleanIds);
      schemaPending.value = res.schemaPending;
      const next = { ...summariesByListingId.value };
      for (const id of cleanIds) {
        if (!next[id]) next[id] = emptyRatingSummary(id);
      }
      for (const summary of res.summaries) {
        next[summary.listing_id] = summary;
      }
      summariesByListingId.value = next;
    } catch {
      // Keep marketplace operational even if ratings query temporarily fails
    } finally {
      loadingSummaries.value = false;
    }
  };

  const loadListingReviews = async (listingId: number) => {
    loadingReviews.value = true;
    try {
      const res = await fetchListingReviews(listingId);
      schemaPending.value = Boolean(res.schemaPending);
      summariesByListingId.value = {
        ...summariesByListingId.value,
        [listingId]: res.summary,
      };
      reviewsByListingId.value = {
        ...reviewsByListingId.value,
        [listingId]: res.reviews,
      };
      return res;
    } finally {
      loadingReviews.value = false;
    }
  };

  const loadBuyerOwnRatings = async (buyerId: string) => {
    if (!buyerId) {
      buyerOwnRatingsByListingId.value = {};
      return;
    }
    try {
      const res = await fetchBuyerOwnRatings(buyerId);
      schemaPending.value = res.schemaPending;
      const map: Record<number, BuyerOwnRating> = {};
      for (const item of res.ratings) {
        map[item.listing_id] = item;
      }
      buyerOwnRatingsByListingId.value = map;
    } catch {
      // Ignore transient errors
    }
  };

  const saveRating = async (params: {
    buyerId: string;
    listingId: number;
    orderId: string;
    rating: number;
    comment?: string | null;
  }): Promise<BuyerOwnRating> => {
    const saved = await submitOrUpdateProductRating(params);
    buyerOwnRatingsByListingId.value = {
      ...buyerOwnRatingsByListingId.value,
      [saved.listing_id]: saved,
    };
    // Immediately refresh authoritative aggregate summary & reviews for this listing
    await loadListingReviews(saved.listing_id).catch(() => undefined);
    return saved;
  };

  return {
    summariesByListingId,
    reviewsByListingId,
    buyerOwnRatingsByListingId,
    schemaPending,
    loadingSummaries,
    loadingReviews,
    getSummary,
    getOwnRating,
    loadSummaries,
    loadListingReviews,
    loadBuyerOwnRatings,
    saveRating,
  };
});
