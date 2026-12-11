export type RatingDistribution = Record<"1" | "2" | "3" | "4" | "5", number>;

export interface ListingRatingSummary {
  listing_id: number;
  average_rating: number;
  rating_count: number;
  distribution: RatingDistribution;
}

export interface ProductReviewItem {
  id: string;
  listing_id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
  reviewer_name: string;
  verified_purchase: boolean;
  is_own_review?: boolean;
}

export interface BuyerOwnRating {
  id: string;
  listing_id: number;
  fulfillment_order_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
}

export const MAX_RATING_COMMENT_LENGTH = 1000;

export const emptyDistribution = (): RatingDistribution => ({
  "1": 0,
  "2": 0,
  "3": 0,
  "4": 0,
  "5": 0,
});

export const emptyRatingSummary = (listingId: number): ListingRatingSummary => ({
  listing_id: listingId,
  average_rating: 0,
  rating_count: 0,
  distribution: emptyDistribution(),
});

export const isValidStarRating = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= 5;

export const sanitizeReviewComment = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  // Strip control characters except newlines/tabs; Vue renders text safely without v-html.
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_RATING_COMMENT_LENGTH);
};

export interface RatingSubmissionValidation {
  ok: boolean;
  error?: string;
  rating?: number;
  comment?: string | null;
}

export const validateRatingSubmission = (input: {
  listingId?: unknown;
  orderId?: unknown;
  rating?: unknown;
  comment?: unknown;
}): RatingSubmissionValidation => {
  if (typeof input.listingId !== "number" || !Number.isInteger(input.listingId) || input.listingId <= 0) {
    return { ok: false, error: "Invalid product reference." };
  }
  if (typeof input.orderId !== "string" || !input.orderId.trim()) {
    return { ok: false, error: "A completed order is required to rate this product." };
  }
  if (!isValidStarRating(input.rating)) {
    return { ok: false, error: "Rating must be a whole number from 1 to 5 stars." };
  }
  if (typeof input.comment === "string" && input.comment.trim().length > MAX_RATING_COMMENT_LENGTH) {
    return { ok: false, error: `Review comment must be ${MAX_RATING_COMMENT_LENGTH} characters or fewer.` };
  }
  return {
    ok: true,
    rating: input.rating,
    comment: sanitizeReviewComment(input.comment),
  };
};

/**
 * Pure aggregate calculator (mirrors PostgreSQL get_listing_rating_summaries).
 * Computes authoritative average and distribution across ALL ratings for a listing.
 */
export const computeRatingSummary = (
  listingId: number,
  ratings: Array<{ rating: number }>,
): ListingRatingSummary => {
  const distribution = emptyDistribution();
  let sum = 0;
  let count = 0;

  for (const row of ratings) {
    if (!isValidStarRating(row.rating)) continue;
    sum += row.rating;
    count += 1;
    const bucket = String(row.rating) as keyof RatingDistribution;
    distribution[bucket] += 1;
  }

  return {
    listing_id: listingId,
    average_rating: count > 0 ? Math.round((sum / count) * 100) / 100 : 0,
    rating_count: count,
    distribution,
  };
};

/**
 * Client-side eligibility check mirroring the authoritative DB policy
 * (DB RLS + siklo_can_buyer_rate_listing remains the real security boundary).
 */
export const isOrderEligibleForProductRating = (params: {
  buyerId: string | null | undefined;
  orderBuyerId: string | null | undefined;
  orderSellerId?: string | null | undefined;
  fulfillmentStatus: string | null | undefined;
  itemListingIds: number[];
  targetListingId: number;
}): boolean => {
  if (!params.buyerId || !params.orderBuyerId) return false;
  if (params.buyerId !== params.orderBuyerId) return false;
  if (params.orderSellerId && params.orderSellerId === params.buyerId) return false;
  if (String(params.fulfillmentStatus || "").toLowerCase() !== "completed") return false;
  return params.itemListingIds.includes(params.targetListingId);
};
