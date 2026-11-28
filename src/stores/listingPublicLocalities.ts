import { ref } from "vue";
import { defineStore } from "pinia";
import { supabase } from "@/lib/supabase";

export type ListingPublicLocality = {
  listing_id: number;
  pickup_locality: string;
  pickup_locality_type: "city" | "municipality";
  pickup_province: string;
  publicly_confirmed: boolean;
};

type SaveListingPublicLocality = Omit<
  ListingPublicLocality,
  "publicly_confirmed"
>;

const publicLocalityColumns =
  "listing_id,pickup_locality,pickup_locality_type,pickup_province,publicly_confirmed";

const LOCAL_FALLBACK_STORAGE_KEY = "siklo_listing_public_localities_fallback";

function isMissingLocalityTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = (err as { code?: string }).code;
  const message = (err as { message?: string }).message || "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    message.includes("listing_public_localities")
  );
}

function readLocalFallback(): ListingPublicLocality[] {
  try {
    const raw = localStorage.getItem(LOCAL_FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ListingPublicLocality[]) : [];
  } catch {
    return [];
  }
}

function writeLocalFallback(items: ListingPublicLocality[]) {
  try {
    localStorage.setItem(LOCAL_FALLBACK_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export const useListingPublicLocalitiesStore = defineStore(
  "listingPublicLocalities",
  () => {
    const localities = ref<ListingPublicLocality[]>(readLocalFallback());
    const loading = ref(false);
    const error = ref("");

    const fetchPublicLocalities = async () => {
      loading.value = true;
      error.value = "";

      try {
        const { data, error: queryError } = await supabase
          .from("listing_public_localities")
          .select(publicLocalityColumns)
          .eq("publicly_confirmed", true);

        if (queryError) {
          if (isMissingLocalityTableError(queryError)) {
            localities.value = readLocalFallback().filter(
              (item) => item.publicly_confirmed,
            );
            return localities.value;
          }
          throw queryError;
        }

        localities.value = (data || []) as ListingPublicLocality[];
        return localities.value;
      } catch (cause) {
        if (isMissingLocalityTableError(cause)) {
          localities.value = readLocalFallback().filter(
            (item) => item.publicly_confirmed,
          );
          return localities.value;
        }
        error.value = cause instanceof Error
          ? cause.message
          : "Failed to load public listing locations.";
        throw cause;
      } finally {
        loading.value = false;
      }
    };

    const fetchSellerLocalities = async (listingIds: number[]) => {
      if (!listingIds.length) {
        localities.value = [];
        return localities.value;
      }

      loading.value = true;
      error.value = "";

      try {
        const { data, error: queryError } = await supabase
          .from("listing_public_localities")
          .select(publicLocalityColumns)
          .in("listing_id", listingIds);

        if (queryError) {
          if (isMissingLocalityTableError(queryError)) {
            const ownedIds = new Set(listingIds);
            const fallback = readLocalFallback().filter((item) =>
              ownedIds.has(item.listing_id),
            );
            localities.value = [
              ...localities.value.filter(
                (entry) => !ownedIds.has(entry.listing_id),
              ),
              ...fallback,
            ];
            return fallback;
          }
          throw queryError;
        }

        const fetched = (data || []) as ListingPublicLocality[];
        const ownedIds = new Set(listingIds);
        localities.value = [
          ...localities.value.filter((entry) => !ownedIds.has(entry.listing_id)),
          ...fetched,
        ];
        return fetched;
      } catch (cause) {
        if (isMissingLocalityTableError(cause)) {
          const ownedIds = new Set(listingIds);
          return readLocalFallback().filter((item) =>
            ownedIds.has(item.listing_id),
          );
        }
        error.value = cause instanceof Error
          ? cause.message
          : "Failed to load seller listing locations.";
        throw cause;
      } finally {
        loading.value = false;
      }
    };

    const savePublicLocality = async (locality: SaveListingPublicLocality) => {
      error.value = "";
      const payload: ListingPublicLocality = {
        ...locality,
        publicly_confirmed: true,
      };

      const { data, error: saveError } = await supabase
        .from("listing_public_localities")
        .upsert(payload, { onConflict: "listing_id" })
        .select(publicLocalityColumns)
        .single();

      if (saveError) {
        if (isMissingLocalityTableError(saveError)) {
          const index = localities.value.findIndex(
            (entry) => entry.listing_id === payload.listing_id,
          );
          if (index === -1) localities.value.push(payload);
          else localities.value[index] = payload;
          writeLocalFallback(localities.value);
          return payload;
        }
        error.value = saveError.message;
        throw saveError;
      }

      const saved = data as ListingPublicLocality;
      const index = localities.value.findIndex(
        (entry) => entry.listing_id === saved.listing_id,
      );
      if (index === -1) localities.value.push(saved);
      else localities.value[index] = saved;
      writeLocalFallback(localities.value);
      return saved;
    };

    const revokePublicLocality = async (listingId: number) => {
      error.value = "";
      const { error: deleteError } = await supabase
        .from("listing_public_localities")
        .delete()
        .eq("listing_id", listingId);

      if (deleteError && !isMissingLocalityTableError(deleteError)) {
        error.value = deleteError.message;
        throw deleteError;
      }

      localities.value = localities.value.filter(
        (entry) => entry.listing_id !== listingId,
      );
      writeLocalFallback(localities.value);
    };

    return {
      localities,
      loading,
      error,
      fetchPublicLocalities,
      fetchSellerLocalities,
      savePublicLocality,
      revokePublicLocality,
    };
  },
);
