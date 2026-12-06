import { computed, ref } from "vue";
import type { Ref } from "vue";
import { defineStore } from "pinia";
import { supabase } from "@/lib/supabase";
import { useSellerTermsStore } from "@/stores/sellerTerms";
import { resolveDemoProductImageUrl } from "@/utils/demoProductImages";
import {
  getListingPurchaseEligibility,
  messageFromUnknownError,
  type ListingPurchaseEligibility,
} from "@/services/listingEligibilityService";

// Listing types following the database schema
export type ListingType = {
  id: number;
  created_at: string;
  seller_id: string | null;
  title: string | null;
  type: string | null;
  description: string | null;
  price: number | null;
  quality: string | null;
  status: string | null;
  image_url: string | null;
  estimated_weight_kg: number | null;
  stock_on_hand: number | null;
  stock_reserved: number;
  stock_sold: number;
  measurement_unit: string | null;
  stock_updated_at: string | null;
  archived_at?: string | null;
};

type CreateListingData = {
  seller_id?: string | null;
  title?: string | null;
  type?: string | null;
  description?: string | null;
  price?: number | null;
  quality?: string | null;
  status?: string | null;
  image_url?: string | null;
  estimated_weight_kg?: number | null;
  stock_on_hand?: number | null;
  measurement_unit?: string | null;
};

type UpdateListingData = {
  title?: string | null;
  type?: string | null;
  description?: string | null;
  price?: number | null;
  quality?: string | null;
  status?: string | null;
  image_url?: string | null;
};

type InventoryRpcResult = {
  listing_id?: unknown;
  stock_on_hand?: unknown;
  stock_reserved?: unknown;
  stock_sold?: unknown;
  available_quantity?: unknown;
  measurement_unit?: unknown;
  estimated_weight_kg?: unknown;
  stock_updated_at?: unknown;
};

export type ListingSort = "newest" | "price-asc" | "price-desc";

type UploadListingImageResult = {
  path: string;
  publicUrl: string | null;
};

export const useListingsDataStore = defineStore("listingsData", () => {
  const configuredImageBaseUrl = String(import.meta.env.VITE_SUPABASE_IMAGE_URL || "").trim();
  const configuredSupabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const supabaseImageBaseUrl = configuredImageBaseUrl
    ? `${configuredImageBaseUrl.replace(/\/+$/, "")}/`
    : configuredSupabaseUrl
      ? `${configuredSupabaseUrl}/storage/v1/object/public/`
      : "";
  const listingsImageBaseUrl = supabaseImageBaseUrl
    ? `${supabaseImageBaseUrl}listings/`
    : "";

  // States
  const listings: Ref<ListingType[]> = ref([]);
  const currentListing: Ref<ListingType | undefined> = ref(undefined);
  const loading = ref(false);
  const loadingMore = ref(false);
  const hasMore = ref(true);
  const currentPage = ref(0);
  const pageSize = ref(12);
  const currentSort = ref<ListingSort>("newest");
  const error: Ref<string> = ref("");
  const lastErrorCode = ref<string | null>(null);
  const eligibilityByListingId: Ref<Record<number, ListingPurchaseEligibility>> = ref({});
  const eligibilityError = ref("");

  // Computed properties
  const listingsCount = computed(() => listings.value.length);
  const hasListings = computed(() => listings.value.length > 0);
  const isLoading = computed(() => loading.value);
  const hasError = computed(() => error.value !== "");

  const normalizeListingImageUrl = (imageUrl?: string | null) => {
    if (!imageUrl) return null;
    if (imageUrl.startsWith("http") || imageUrl.startsWith("/assets/")) return imageUrl;
    if (!listingsImageBaseUrl) return imageUrl;
    return `${listingsImageBaseUrl}${imageUrl.replace(/^\/+/, "")}`;
  };

  const mapListingImageUrl = (listing: ListingType): ListingType => {
    const normalizedListing = {
      ...listing,
      image_url: normalizeListingImageUrl(listing.image_url),
    };
    return {
      ...normalizedListing,
      image_url: resolveDemoProductImageUrl(normalizedListing),
    };
  };

  // Helper function to handle errors
  const handleError = (err: unknown, defaultMessage: string) => {
    lastErrorCode.value = typeof err === "object" && err !== null && "code" in err && typeof err.code === "string"
      ? err.code : null;
    if (import.meta.env.DEV) console.error("Listing request failed", err);
    error.value = messageFromUnknownError(err, defaultMessage);
  };

  const fetchPurchaseEligibility = async (listingIds: number[]) => {
    const uniqueIds = Array.from(new Set(listingIds.filter((id) => Number.isInteger(id) && id > 0)));
    if (!uniqueIds.length) return;

    try {
      const result = await getListingPurchaseEligibility(uniqueIds);
      eligibilityByListingId.value = { ...eligibilityByListingId.value, ...result };
      eligibilityError.value = "";
    } catch (cause) {
      eligibilityError.value = messageFromUnknownError(
        cause,
        "Purchase availability could not be verified. Listings are temporarily browsing-only.",
      );
    }
  };

  const purchaseEligibilityFor = (listingId: number) =>
    eligibilityByListingId.value[listingId];

  // Clear error state
  const clearError = () => {
    error.value = "";
    lastErrorCode.value = null;
  };

  // Upload listing image to Supabase Storage bucket
  const uploadListingImage = async (
    file: File,
    sellerId?: string | null,
  ): Promise<UploadListingImageResult | null> => {
    loading.value = true;
    clearError();

    try {
      const sellerTermsStore = useSellerTermsStore();
      await sellerTermsStore.ensureAcceptedForWrite();

      const safeName = file.name.replace(/\s+/g, "-");
      const timestamp = Date.now();
      const pathParts = [sellerId || "anonymous", `${timestamp}-${safeName}`];
      const path = pathParts.join("/");

      const { error: uploadError } = await supabase.storage
        .from("listings")
        .upload(path, file, { upsert: true });

      if (uploadError) {
        throw uploadError;
      }

      const { data: publicData } = supabase.storage
        .from("listings")
        .getPublicUrl(path);

      return {
        path,
        publicUrl: publicData?.publicUrl || null,
      };
    } catch (err) {
      handleError(err, "Failed to upload listing image");
      return null;
    } finally {
      loading.value = false;
    }
  };

  // Fetch initial listings (first page)
  const fetchListings = async (reset = false, sortOrder: ListingSort = reset ? "newest" : currentSort.value) => {
    if (reset) {
      currentSort.value = sortOrder;
      loading.value = true;
      listings.value = [];
      currentPage.value = 0;
      hasMore.value = true;
    } else {
      loadingMore.value = true;
    }
    clearError();

    try {
      const query = supabase
        .from("listings")
        .select("*");
      const orderedQuery = currentSort.value === "newest"
        ? query.order("created_at", { ascending: false }).order("id", { ascending: false })
        : query.order("price", { ascending: currentSort.value === "price-asc", nullsFirst: false }).order("id", { ascending: false });
      const { data, error: fetchError } = await orderedQuery.range(
          currentPage.value * pageSize.value,
          (currentPage.value + 1) * pageSize.value - 1,
        );

      if (fetchError) {
        throw fetchError;
      }

      const rawListings = data || [];
      const newListings = rawListings.filter((listing) => !listing.archived_at).map(mapListingImageUrl);
      await fetchPurchaseEligibility(newListings.map((listing) => listing.id));

      if (reset) {
        listings.value = newListings;
      } else {
        listings.value = [...listings.value, ...newListings];
      }

      hasMore.value = rawListings.length === pageSize.value;
      if (rawListings.length > 0) {
        currentPage.value += 1;
      }
    } catch (err) {
      handleError(err, "Failed to fetch listings");
    } finally {
      loading.value = false;
      loadingMore.value = false;
    }
  };

  // Load more listings
  const loadMoreListings = async () => {
    if (!hasMore.value || loadingMore.value) return;
    await fetchListings(false);
  };

  // Fetch the complete eligible marketplace catalog so proximity recommendations,
  // distance-radius filters, and Nearest/Farthest sorting evaluate every listing
  // rather than only the first page.
  const fetchAllMarketplaceListings = async () => {
    loading.value = true;
    clearError();

    try {
      const batchSize = 500;
      const allRows: ListingType[] = [];
      for (let start = 0; ; start += batchSize) {
        const { data, error: fetchError } = await supabase
          .from("listings")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(start, start + batchSize - 1);
        if (fetchError) throw fetchError;
        const page = (data || []) as ListingType[];
        allRows.push(...page);
        if (page.length < batchSize) break;
      }

      const normalized = allRows
        .filter((listing) => !listing.archived_at)
        .map(mapListingImageUrl);
      listings.value = normalized;
      hasMore.value = false;
      currentPage.value = Math.ceil(normalized.length / pageSize.value);
      await fetchPurchaseEligibility(normalized.map((listing) => listing.id));
    } catch (err) {
      handleError(err, "Failed to fetch marketplace listings");
    } finally {
      loading.value = false;
    }
  };

  // Fetch listing by ID
  const fetchListingById = async (id: number) => {
    loading.value = true;
    clearError();

    try {
      const { data, error: fetchError } = await supabase
        .from("listings")
        .select("*")
        .eq("id", id)
        .single();

      if (fetchError) {
        throw fetchError;
      }

      const normalized = mapListingImageUrl(data);
      currentListing.value = normalized;
      await fetchPurchaseEligibility([normalized.id]);
      return normalized;
    } catch (err) {
      handleError(err, `Failed to fetch listing with ID ${id}`);
      return undefined;
    } finally {
      loading.value = false;
    }
  };

  // Fetch listings by seller ID
  const fetchListingsBySellerId = async (sellerId: string) => {
    loading.value = true;
    clearError();

    try {
      const pageSize = 1000;
      const allRows: ListingType[] = [];
      for (let start = 0; ; start += pageSize) {
        const { data, error: fetchError } = await supabase
          .from("listings")
          .select("*")
          .eq("seller_id", sellerId)
          .order("created_at", { ascending: false })
          .range(start, start + pageSize - 1);
        if (fetchError) throw fetchError;
        const page = (data || []) as ListingType[];
        allRows.push(...page);
        if (page.length < pageSize) break;
      }

      listings.value = allRows.filter((listing) => !listing.archived_at).map(mapListingImageUrl);
    } catch (err) {
      handleError(err, `Failed to fetch listings for seller ${sellerId}`);
    } finally {
      loading.value = false;
    }
  };

  // Create new listing
  const createListing = async (listingData: CreateListingData) => {
    loading.value = true;
    clearError();

    try {
      const sellerTermsStore = useSellerTermsStore();
      await sellerTermsStore.ensureAcceptedForWrite();

      const payload = {
        ...listingData,
        image_url: normalizeListingImageUrl(listingData.image_url),
      };

      const { data, error: createError } = await supabase
        .from("listings")
        .insert([payload])
        .select()
        .single();

      if (createError) {
        throw createError;
      }

      const normalized = mapListingImageUrl(data);
      listings.value.unshift(normalized);
      await fetchPurchaseEligibility([normalized.id]);
      return normalized;
    } catch (err) {
      handleError(err, "Failed to create listing");
      return undefined;
    } finally {
      loading.value = false;
    }
  };

  // Update listing
  const updateListing = async (id: number, updateData: UpdateListingData) => {
    loading.value = true;
    clearError();

    try {
      const sellerTermsStore = useSellerTermsStore();
      await sellerTermsStore.ensureAcceptedForWrite();

      const payload: UpdateListingData = { ...updateData };
      if ("image_url" in updateData) {
        payload.image_url = normalizeListingImageUrl(updateData.image_url);
      }

      const { data, error: updateError } = await supabase
        .from("listings")
        .update(payload)
        .eq("id", id)
        .select()
        .single();

      if (updateError) {
        throw updateError;
      }

      const index = listings.value.findIndex((listing) => listing.id === id);
      const normalized = mapListingImageUrl(data);

      if (index !== -1) {
        listings.value[index] = normalized;
      }

      if (currentListing.value?.id === id) {
        currentListing.value = normalized;
      }

      await fetchPurchaseEligibility([normalized.id]);

      return normalized;
    } catch (err) {
      handleError(err, `Failed to update listing with ID ${id}`);
      return undefined;
    } finally {
      loading.value = false;
    }
  };

  const mergeInventoryResult = (id: number, raw: InventoryRpcResult) => {
    const index = listings.value.findIndex((listing) => listing.id === id);
    const target = index >= 0 ? listings.value[index] : currentListing.value?.id === id
      ? currentListing.value
      : undefined;
    if (!target) return;

    const updated: ListingType = {
      ...target,
      stock_on_hand: raw.stock_on_hand === null ? null : Number(raw.stock_on_hand ?? target.stock_on_hand),
      stock_reserved: Number(raw.stock_reserved ?? target.stock_reserved ?? 0),
      stock_sold: Number(raw.stock_sold ?? target.stock_sold ?? 0),
      measurement_unit: typeof raw.measurement_unit === "string" ? raw.measurement_unit : target.measurement_unit,
      estimated_weight_kg: raw.estimated_weight_kg === null
        ? null
        : Number(raw.estimated_weight_kg ?? target.estimated_weight_kg),
      stock_updated_at: typeof raw.stock_updated_at === "string"
        ? raw.stock_updated_at
        : target.stock_updated_at,
    };
    if (index >= 0) listings.value[index] = updated;
    if (currentListing.value?.id === id) currentListing.value = updated;
  };

  const setListingInventory = async (
    id: number,
    availableQuantity: number,
    measurementUnit: string,
    estimatedWeightKg: number,
  ) => {
    loading.value = true;
    clearError();
    try {
      const sellerTermsStore = useSellerTermsStore();
      await sellerTermsStore.ensureAcceptedForWrite();
      const { data, error: rpcError } = await supabase.rpc("set_listing_inventory", {
        p_listing_id: id,
        p_available_quantity: availableQuantity,
        p_measurement_unit: measurementUnit,
        p_estimated_weight_kg: estimatedWeightKg,
      });
      if (rpcError) throw rpcError;
      const result = (data || {}) as InventoryRpcResult;
      mergeInventoryResult(id, result);
      await fetchPurchaseEligibility([id]);
      return result;
    } catch (err) {
      handleError(err, `Failed to update inventory for listing ${id}`);
      return undefined;
    } finally {
      loading.value = false;
    }
  };

  const replenishListingInventory = async (id: number, quantity: number) => {
    loading.value = true;
    clearError();
    try {
      const sellerTermsStore = useSellerTermsStore();
      await sellerTermsStore.ensureAcceptedForWrite();
      const { data, error: rpcError } = await supabase.rpc("replenish_listing_inventory", {
        p_listing_id: id,
        p_quantity: quantity,
      });
      if (rpcError) throw rpcError;
      const result = (data || {}) as InventoryRpcResult;
      mergeInventoryResult(id, result);
      await fetchPurchaseEligibility([id]);
      return result;
    } catch (err) {
      handleError(err, `Failed to replenish inventory for listing ${id}`);
      return undefined;
    } finally {
      loading.value = false;
    }
  };

  const updateListingInventoryMetadata = async (
    id: number,
    measurementUnit: string,
    estimatedWeightKg: number,
  ) => {
    loading.value = true;
    clearError();
    try {
      const sellerTermsStore = useSellerTermsStore();
      await sellerTermsStore.ensureAcceptedForWrite();
      const { data, error: rpcError } = await supabase.rpc("update_listing_inventory_metadata", {
        p_listing_id: id,
        p_measurement_unit: measurementUnit,
        p_estimated_weight_kg: estimatedWeightKg,
      });
      if (rpcError) throw rpcError;
      const result = (data || {}) as InventoryRpcResult;
      mergeInventoryResult(id, result);
      await fetchPurchaseEligibility([id]);
      return result;
    } catch (err) {
      handleError(err, `Failed to update inventory metadata for listing ${id}`);
      return undefined;
    } finally {
      loading.value = false;
    }
  };

  const previewListingRemoval = async (id: number): Promise<"delete" | "archive" | undefined> => {
    clearError();
    try {
      const { data, error: rpcError } = await supabase.rpc("remove_seller_listing", {
        p_listing_id: id,
        p_preview: true,
      });
      if (rpcError) throw rpcError;
      if (data !== "delete" && data !== "archive") throw new Error("Removal preview was unavailable.");
      return data;
    } catch (err) {
      handleError(err, "Could not check this listing for removal");
      return undefined;
    }
  };

  // The server locks the listing and decides whether deletion or archive is safe.
  const deleteListing = async (id: number): Promise<"deleted" | "archived" | undefined> => {
    loading.value = true;
    clearError();

    try {
      const sellerTermsStore = useSellerTermsStore();
      await sellerTermsStore.ensureAcceptedForWrite();

      const { data, error: rpcError } = await supabase.rpc("remove_seller_listing", {
        p_listing_id: id,
        p_preview: false,
      });
      if (rpcError) throw rpcError;
      if (data !== "deleted" && data !== "archived") throw new Error("Listing removal was not confirmed by the server.");

      listings.value = listings.value.filter((listing) => listing.id !== id);
      const nextEligibility = { ...eligibilityByListingId.value };
      delete nextEligibility[id];
      eligibilityByListingId.value = nextEligibility;

      if (currentListing.value?.id === id) {
        currentListing.value = undefined;
      }

      return data;
    } catch (err) {
      handleError(err, `Failed to delete listing with ID ${id}`);
      return undefined;
    } finally {
      loading.value = false;
    }
  };

  // Search listings by title or description
  const searchListings = computed(() => {
    return (searchTerm: string) => {
      if (!searchTerm.trim()) return listings.value;

      const term = searchTerm.toLowerCase();
      return listings.value.filter(
        (listing) =>
          (listing.title || "").toLowerCase().includes(term) ||
          (listing.description || "").toLowerCase().includes(term),
      );
    };
  });

  // Clear listings state
  const clearListings = () => {
    listings.value = [];
    currentListing.value = undefined;
    eligibilityByListingId.value = {};
    eligibilityError.value = "";
    clearError();
  };

  // Clear current listing
  const clearCurrentListing = () => {
    currentListing.value = undefined;
  };

  // Reset store to initial state
  const resetStore = () => {
    listings.value = [];
    currentListing.value = undefined;
    loading.value = false;
    loadingMore.value = false;
    hasMore.value = true;
    currentPage.value = 0;
    currentSort.value = "newest";
    error.value = "";
    lastErrorCode.value = null;
    eligibilityByListingId.value = {};
    eligibilityError.value = "";
  };

  return {
    // State
    listings,
    currentListing,
    loading,
    loadingMore,
    hasMore,
    currentPage,
    pageSize,
    error,
    lastErrorCode,
    eligibilityByListingId,
    eligibilityError,

    // Computed
    listingsCount,
    hasListings,
    isLoading,
    hasError,
    searchListings,
    purchaseEligibilityFor,

    // Actions
    fetchListings,
    fetchAllMarketplaceListings,
    loadMoreListings,
    fetchListingById,
    fetchListingsBySellerId,
    createListing,
    updateListing,
    setListingInventory,
    replenishListingInventory,
    updateListingInventoryMetadata,
    deleteListing,
    previewListingRemoval,
    uploadListingImage,
    fetchPurchaseEligibility,
    clearError,
    clearListings,
    clearCurrentListing,
    resetStore,
  };
});
