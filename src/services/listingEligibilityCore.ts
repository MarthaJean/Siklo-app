export type ListingEligibilityReasonCode =
  | "eligible"
  | "listing_not_found"
  | "listing_inactive"
  | "seller_not_eligible"
  | "price_unavailable"
  | "stock_setup_required"
  | "shipment_weight_required"
  | "out_of_stock"
  | "eligibility_unavailable";

export type ListingPurchaseEligibility = {
  listingId: number;
  isEligible: boolean;
  reasonCode: ListingEligibilityReasonCode;
  reasonMessage: string | null;
  availableQuantity: number | null;
  reservedQuantity: number;
  soldQuantity: number;
  measurementUnit: string | null;
};

type EligibilityRpcRow = {
  listing_id?: unknown;
  is_eligible?: unknown;
  reason_code?: unknown;
  reason_message?: unknown;
  available_quantity?: unknown;
  reserved_quantity?: unknown;
  sold_quantity?: unknown;
  measurement_unit?: unknown;
};

const knownReasonCodes = new Set<ListingEligibilityReasonCode>([
  "eligible",
  "listing_not_found",
  "listing_inactive",
  "seller_not_eligible",
  "price_unavailable",
  "stock_setup_required",
  "shipment_weight_required",
  "out_of_stock",
  "eligibility_unavailable",
]);

export const unavailableEligibility = (
  listingId: number,
  reasonMessage = "Purchase availability could not be verified. Please try again.",
): ListingPurchaseEligibility => ({
  listingId,
  isEligible: false,
  reasonCode: "eligibility_unavailable",
  reasonMessage,
  availableQuantity: null,
  reservedQuantity: 0,
  soldQuantity: 0,
  measurementUnit: null,
});

export const normalizeEligibilityRows = (
  data: unknown,
  requestedListingIds: number[],
): Record<number, ListingPurchaseEligibility> => {
  const result: Record<number, ListingPurchaseEligibility> = {};
  const requested = new Set(requestedListingIds);

  if (Array.isArray(data)) {
    for (const raw of data as EligibilityRpcRow[]) {
      const listingId = Number(raw.listing_id);
      if (!Number.isInteger(listingId) || !requested.has(listingId)) continue;

      const rawCode = typeof raw.reason_code === "string" ? raw.reason_code : "eligibility_unavailable";
      const reasonCode = knownReasonCodes.has(rawCode as ListingEligibilityReasonCode)
        ? rawCode as ListingEligibilityReasonCode
        : "eligibility_unavailable";
      const isEligible = raw.is_eligible === true && reasonCode === "eligible";
      const reasonMessage = typeof raw.reason_message === "string" && raw.reason_message.trim()
        ? raw.reason_message.trim()
        : isEligible
          ? null
          : "This product is unavailable for purchase.";

      const availableQuantity = raw.available_quantity === null || raw.available_quantity === undefined
        ? null
        : Number(raw.available_quantity);
      const reservedQuantity = Number(raw.reserved_quantity || 0);
      const soldQuantity = Number(raw.sold_quantity || 0);
      const measurementUnit = typeof raw.measurement_unit === "string" && raw.measurement_unit.trim()
        ? raw.measurement_unit.trim()
        : null;

      result[listingId] = {
        listingId,
        isEligible,
        reasonCode,
        reasonMessage,
        availableQuantity: Number.isFinite(availableQuantity) ? availableQuantity : null,
        reservedQuantity: Number.isFinite(reservedQuantity) ? reservedQuantity : 0,
        soldQuantity: Number.isFinite(soldQuantity) ? soldQuantity : 0,
        measurementUnit,
      };
    }
  }

  for (const listingId of requested) {
    result[listingId] ??= unavailableEligibility(listingId);
  }

  return result;
};

export const partitionItemsByEligibility = <T extends { listingId?: number }>(
  items: T[],
  eligibilityByListingId: Record<number, ListingPurchaseEligibility>,
) => {
  const eligible: T[] = [];
  const unavailable: T[] = [];

  for (const item of items) {
    if (
      Number.isInteger(item.listingId) &&
      eligibilityByListingId[item.listingId as number]?.isEligible === true
    ) {
      eligible.push(item);
    } else {
      unavailable.push(item);
    }
  }

  return { eligible, unavailable };
};
