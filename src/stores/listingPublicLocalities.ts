import { ref } from "vue";
import { defineStore } from "pinia";
import { supabase } from "@/lib/supabase";
import {
  sanitizeListingPickupInput,
  type ListingLocationPrecision,
  type ListingPublicLocality,
} from "@/utils/listingPickupLocation";

export type { ListingPublicLocality, ListingLocationPrecision };

export type SaveListingPublicLocality = Omit<
  ListingPublicLocality,
  "publicly_confirmed"
> & {
  publicly_confirmed?: boolean;
};

const extendedLocalityColumns = [
  "listing_id",
  "pickup_locality",
  "pickup_locality_type",
  "pickup_province",
  "pickup_barangay",
  "pickup_purok_sitio",
  "pickup_street",
  "pickup_place_name",
  "pickup_landmark",
  "pickup_instructions",
  "pickup_latitude",
  "pickup_longitude",
  "location_precision",
  "publicly_confirmed",
].join(",");

const legacyLocalityColumns =
  "listing_id,pickup_locality,pickup_locality_type,pickup_province,publicly_confirmed";

const LOCAL_FALLBACK_STORAGE_KEY = "siklo_listing_public_localities_fallback";

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  const message = String((err as { message?: string }).message || "");
  return (
    code === "42703" ||
    code === "PGRST204" ||
    /pickup_barangay|pickup_purok_sitio|pickup_place_name|location_precision/i.test(message)
  );
}

function isMissingLocalityTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  const message = String((err as { message?: string }).message || "");
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    (message.includes("listing_public_localities") && !isMissingColumnError(err))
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

function mergeLocalDetails(rows: ListingPublicLocality[]): ListingPublicLocality[] {
  const localMap = new Map(readLocalFallback().map((item) => [item.listing_id, item]));
  return rows.map((row) => {
    const hasExtended =
      row.pickup_barangay !== undefined ||
      row.pickup_purok_sitio !== undefined ||
      row.pickup_place_name !== undefined;
    if (hasExtended) return row;
    const local = localMap.get(row.listing_id);
    if (!local) return row;
    return {
      ...row,
      pickup_barangay: local.pickup_barangay ?? null,
      pickup_purok_sitio: local.pickup_purok_sitio ?? null,
      pickup_street: local.pickup_street ?? null,
      pickup_place_name: local.pickup_place_name ?? null,
      pickup_landmark: local.pickup_landmark ?? null,
      pickup_instructions: local.pickup_instructions ?? null,
      pickup_latitude: local.pickup_latitude ?? null,
      pickup_longitude: local.pickup_longitude ?? null,
      location_precision: local.location_precision ?? "locality",
    };
  });
}

export const useListingPublicLocalitiesStore = defineStore(
  "listingPublicLocalities",
  () => {
    const localities = ref<ListingPublicLocality[]>(readLocalFallback());
    const loading = ref(false);
    const error = ref("");
    const extendedSchemaPending = ref(false);

    const fetchPublicLocalities = async () => {
      loading.value = true;
      error.value = "";

      try {
        const extendedRes = await supabase
          .from("listing_public_localities")
          .select(extendedLocalityColumns)
          .eq("publicly_confirmed", true);

        if (!extendedRes.error) {
          extendedSchemaPending.value = false;
          localities.value = (extendedRes.data || []) as unknown as ListingPublicLocality[];
          return localities.value;
        }

        if (isMissingColumnError(extendedRes.error)) {
          extendedSchemaPending.value = true;
          const legacyRes = await supabase
            .from("listing_public_localities")
            .select(legacyLocalityColumns)
            .eq("publicly_confirmed", true);
          if (legacyRes.error) throw legacyRes.error;
          localities.value = mergeLocalDetails(
            (legacyRes.data || []) as unknown as ListingPublicLocality[],
          );
          return localities.value;
        }

        if (isMissingLocalityTableError(extendedRes.error)) {
          localities.value = readLocalFallback().filter((item) => item.publicly_confirmed);
          return localities.value;
        }

        throw extendedRes.error;
      } catch (cause) {
        if (isMissingLocalityTableError(cause)) {
          localities.value = readLocalFallback().filter((item) => item.publicly_confirmed);
          return localities.value;
        }
        error.value =
          cause instanceof Error ? cause.message : "Failed to load public listing locations.";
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
        const extendedRes = await supabase
          .from("listing_public_localities")
          .select(extendedLocalityColumns)
          .in("listing_id", listingIds);

        if (!extendedRes.error) {
          extendedSchemaPending.value = false;
          localities.value = (extendedRes.data || []) as unknown as ListingPublicLocality[];
          return localities.value;
        }

        if (isMissingColumnError(extendedRes.error)) {
          extendedSchemaPending.value = true;
          const legacyRes = await supabase
            .from("listing_public_localities")
            .select(legacyLocalityColumns)
            .in("listing_id", listingIds);
          if (legacyRes.error) throw legacyRes.error;
          localities.value = mergeLocalDetails(
            (legacyRes.data || []) as unknown as ListingPublicLocality[],
          );
          return localities.value;
        }

        if (isMissingLocalityTableError(extendedRes.error)) {
          const ownedIds = new Set(listingIds);
          localities.value = readLocalFallback().filter((item) => ownedIds.has(item.listing_id));
          return localities.value;
        }

        throw extendedRes.error;
      } catch (cause) {
        if (isMissingLocalityTableError(cause)) {
          const ownedIds = new Set(listingIds);
          localities.value = readLocalFallback().filter((item) => ownedIds.has(item.listing_id));
          return localities.value;
        }
        error.value =
          cause instanceof Error ? cause.message : "Failed to load seller listing locations.";
        throw cause;
      } finally {
        loading.value = false;
      }
    };

    const upsertLocalState = (saved: ListingPublicLocality) => {
      const next = [
        ...localities.value.filter((item) => item.listing_id !== saved.listing_id),
        saved,
      ];
      localities.value = next;
    };

    const savePublicLocality = async (input: SaveListingPublicLocality) => {
      error.value = "";
      const sanitized = sanitizeListingPickupInput({
        ...input,
        publicly_confirmed: true,
      });
      if (!sanitized) {
        throw new Error("Province and city or municipality are required for a public pickup location.");
      }

      const extendedPayload: ListingPublicLocality = {
        listing_id: input.listing_id,
        ...sanitized,
        publicly_confirmed: true,
      };

      const extendedRes = await supabase
        .from("listing_public_localities")
        .upsert(extendedPayload, { onConflict: "listing_id" })
        .select(extendedLocalityColumns)
        .single();

      if (!extendedRes.error && extendedRes.data) {
        extendedSchemaPending.value = false;
        const saved = extendedRes.data as unknown as ListingPublicLocality;
        upsertLocalState(saved);
        return saved;
      }

      // Backward compatibility if hosted DB still has legacy 5-column schema
      if (isMissingColumnError(extendedRes.error)) {
        extendedSchemaPending.value = true;
        const legacyPayload = {
          listing_id: extendedPayload.listing_id,
          pickup_locality: extendedPayload.pickup_locality,
          pickup_locality_type: extendedPayload.pickup_locality_type,
          pickup_province: extendedPayload.pickup_province,
          publicly_confirmed: true,
        };
        const legacyRes = await supabase
          .from("listing_public_localities")
          .upsert(legacyPayload, { onConflict: "listing_id" })
          .select(legacyLocalityColumns)
          .single();
        if (legacyRes.error) {
          error.value = legacyRes.error.message || "Failed to save listing pickup location.";
          throw legacyRes.error;
        }
        const mergedFallback = [
          ...readLocalFallback().filter((item) => item.listing_id !== extendedPayload.listing_id),
          extendedPayload,
        ];
        writeLocalFallback(mergedFallback);
        upsertLocalState(extendedPayload);
        return extendedPayload;
      }

      if (isMissingLocalityTableError(extendedRes.error)) {
        const next = [
          ...readLocalFallback().filter((item) => item.listing_id !== extendedPayload.listing_id),
          extendedPayload,
        ];
        writeLocalFallback(next);
        localities.value = next;
        return extendedPayload;
      }

      error.value = extendedRes.error?.message || "Failed to save public pickup location.";
      throw extendedRes.error;
    };

    const removePublicLocality = async (listingId: number) => {
      error.value = "";
      const { error: deleteError } = await supabase
        .from("listing_public_localities")
        .delete()
        .eq("listing_id", listingId);

      if (deleteError && !isMissingLocalityTableError(deleteError)) {
        error.value = deleteError.message || "Failed to remove public pickup location.";
        throw deleteError;
      }

      const nextFallback = readLocalFallback().filter((item) => item.listing_id !== listingId);
      writeLocalFallback(nextFallback);
      localities.value = localities.value.filter((item) => item.listing_id !== listingId);
    };

    return {
      localities,
      loading,
      error,
      extendedSchemaPending,
      fetchPublicLocalities,
      fetchSellerLocalities,
      savePublicLocality,
      removePublicLocality,
      revokePublicLocality: removePublicLocality,
    };
  },
);
