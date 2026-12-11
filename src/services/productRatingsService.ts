import { supabase } from "@/lib/supabase";
import {
  emptyRatingSummary,
  validateRatingSubmission,
  type BuyerOwnRating,
  type ListingRatingSummary,
  type ProductReviewItem,
} from "@/services/productRatingsCore";

export interface ListingReviewsPayload {
  summary: ListingRatingSummary;
  reviews: ProductReviewItem[];
  schemaPending?: boolean;
}

const isRatingsSchemaMissing = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  const message = String((err as { message?: string }).message || "");
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42P01" ||
    code === "42883" ||
    /product_ratings|get_listing_rating_summaries|get_listing_reviews/i.test(message)
  );
};

export const fetchListingRatingSummaries = async (
  listingIds: number[],
): Promise<{ summaries: ListingRatingSummary[]; schemaPending: boolean }> => {
  const uniqueIds = [...new Set(listingIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (!uniqueIds.length) {
    return { summaries: [], schemaPending: false };
  }

  const { data, error } = await supabase.rpc("get_listing_rating_summaries", {
    p_listing_ids: uniqueIds,
  });

  if (error) {
    if (isRatingsSchemaMissing(error)) {
      return { summaries: [], schemaPending: true };
    }
    throw error;
  }

  const rows = Array.isArray(data) ? (data as ListingRatingSummary[]) : [];
  return { summaries: rows, schemaPending: false };
};

export const fetchListingReviews = async (
  listingId: number,
  limit = 50,
  offset = 0,
): Promise<ListingReviewsPayload> => {
  const { data, error } = await supabase.rpc("get_listing_reviews", {
    p_listing_id: listingId,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    if (isRatingsSchemaMissing(error)) {
      return {
        summary: emptyRatingSummary(listingId),
        reviews: [],
        schemaPending: true,
      };
    }
    throw error;
  }

  const payload = (data ?? {}) as Partial<ListingReviewsPayload>;
  return {
    summary: payload.summary ?? emptyRatingSummary(listingId),
    reviews: Array.isArray(payload.reviews) ? payload.reviews : [],
    schemaPending: false,
  };
};

export const fetchBuyerOwnRatings = async (
  buyerId: string,
): Promise<{ ratings: BuyerOwnRating[]; schemaPending: boolean }> => {
  if (!buyerId) return { ratings: [], schemaPending: false };

  const { data, error } = await supabase
    .from("product_ratings")
    .select("id, listing_id, fulfillment_order_id, rating, comment, created_at, updated_at")
    .eq("buyer_id", buyerId);

  if (error) {
    if (isRatingsSchemaMissing(error)) {
      return { ratings: [], schemaPending: true };
    }
    throw error;
  }

  return {
    ratings: (Array.isArray(data) ? data : []) as BuyerOwnRating[],
    schemaPending: false,
  };
};

export const submitOrUpdateProductRating = async (params: {
  buyerId: string;
  listingId: number;
  orderId: string;
  rating: number;
  comment?: string | null;
}): Promise<BuyerOwnRating> => {
  const validation = validateRatingSubmission({
    listingId: params.listingId,
    orderId: params.orderId,
    rating: params.rating,
    comment: params.comment,
  });
  if (!validation.ok || !validation.rating) {
    throw new Error(validation.error || "Invalid rating input.");
  }

  const { data, error } = await supabase
    .from("product_ratings")
    .upsert(
      {
        buyer_id: params.buyerId,
        listing_id: params.listingId,
        fulfillment_order_id: params.orderId,
        rating: validation.rating,
        comment: validation.comment ?? null,
      },
      { onConflict: "listing_id,buyer_id" },
    )
    .select("id, listing_id, fulfillment_order_id, rating, comment, created_at, updated_at")
    .single();

  if (error) {
    if (isRatingsSchemaMissing(error)) {
      throw new Error(
        "Product ratings database table is awaiting owner deployment approval.",
      );
    }
    if (error.code === "42501") {
      throw new Error(
        "Only Buyers with a completed order for this product can submit a rating.",
      );
    }
    throw new Error(error.message || "Could not save your rating right now.");
  }

  return data as BuyerOwnRating;
};
