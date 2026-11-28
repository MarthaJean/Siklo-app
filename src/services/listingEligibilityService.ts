import { supabase } from "@/lib/supabase";
import {
  normalizeEligibilityRows,
  type ListingPurchaseEligibility,
} from "@/services/listingEligibilityCore";

export const messageFromUnknownError = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message.trim()
  ) {
    return error.message.trim();
  }
  return fallback;
};

export const getListingPurchaseEligibility = async (
  listingIds: number[],
): Promise<Record<number, ListingPurchaseEligibility>> => {
  const uniqueIds = Array.from(new Set(listingIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (!uniqueIds.length) return {};

  const { data, error } = await supabase.rpc("get_listing_purchase_eligibility", {
    p_listing_ids: uniqueIds,
  });
  if (error) {
    throw new Error(messageFromUnknownError(error, "Purchase availability could not be verified."));
  }

  return normalizeEligibilityRows(data, uniqueIds);
};

export type { ListingPurchaseEligibility } from "@/services/listingEligibilityCore";
