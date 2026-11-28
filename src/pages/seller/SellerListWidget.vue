<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { useDisplay } from "vuetify";
import { storeToRefs } from "pinia";
import { useToast } from "vue-toastification";
import { useAuthUserStore } from "@/stores/authUser";
import {
  useListingsDataStore,
  type ListingType,
} from "@/stores/listingsData";
import { useListingPublicLocalitiesStore } from "@/stores/listingPublicLocalities";
import { useSellerTermsStore } from "@/stores/sellerTerms";
import { getMappedMarketplaceLocalities } from "@/utils/marketplaceLocalities";
import {
  availableStock,
  formatStockUnit,
  INVENTORY_UNIT_OPTIONS,
} from "@/services/inventoryCore";
import { isRepresentativeDemoImage } from "@/utils/demoProductImages";
import SearchBar from "@/components/ui/SearchBar.vue";
import ListingPhotoPicker from "@/pages/seller/ListingPhotoPicker.vue";
import {
  formatPricePhp,
} from "@/pages/hometab/utils/helpers";

const emit = defineEmits<{
  (e: "add-listing"): void;
}>();

const toast = useToast();
const { smAndDown } = useDisplay();
const authStore = useAuthUserStore();
const listingsStore = useListingsDataStore();
const publicLocalitiesStore = useListingPublicLocalitiesStore();
const sellerTermsStore = useSellerTermsStore();

const { userData } = storeToRefs(authStore);
const { listings, loading, error } = storeToRefs(listingsStore);
const { localities: sellerLocalities } = storeToRefs(publicLocalitiesStore);
const { canManageListings } = storeToRefs(sellerTermsStore);
const listingWriteMessage = (fallback: string) =>
  listingsStore.lastErrorCode === "42501" || /permission denied for table listings/i.test(listingsStore.error)
    ? "Listing changes are blocked by server permissions. Your listing was not changed; please contact support."
    : fallback;

const sellerId = computed(() => userData.value?.id || null);
const searchQuery = ref("");
const statusFilter = ref<"all" | "active" | "inactive">("all");
const localityActionError = ref("");
const categoryFilter = ref("");
const sortOrder = ref("newest");
const categoryOptions = computed(() => [
  { title: "All Categories", value: "" },
  ...Array.from(new Set(sellerListings.value.map((item) => item.type || "General"))).sort().map((type) => ({ title: type, value: type })),
]);

const sellerListings = computed(() => {
  if (!sellerId.value) return [];
  return listings.value.filter(
    (listing) => listing.seller_id === sellerId.value,
  );
});

const hasAnyListings = computed(() => sellerListings.value.length > 0);
const activeCount = computed(
  () =>
    sellerListings.value.filter(
      (item) => (item.status || "active").toLowerCase() === "active",
    ).length,
);
const inactiveCount = computed(
  () => sellerListings.value.length - activeCount.value,
);

const filteredListings = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();

  return sellerListings.value.filter((listing) => {
    if (categoryFilter.value && (listing.type || "General") !== categoryFilter.value) return false;
    const normalizedStatus = (listing.status || "active").toLowerCase();
    if (statusFilter.value === "active" && normalizedStatus !== "active") {
      return false;
    }
    if (statusFilter.value === "inactive" && normalizedStatus === "active") {
      return false;
    }

    if (!query) {
      return true;
    }

    const haystack = [
      listing.title,
      listing.type,
      listing.description,
      listing.status,
      listing.quality,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return haystack.includes(query);
  }).sort((a, b) => {
    const first = new Date(a.created_at || 0).getTime();
    const second = new Date(b.created_at || 0).getTime();
    return sortOrder.value === "oldest" ? first - second : second - first;
  });
});

const hasFilteredListings = computed(() => filteredListings.value.length > 0);
const localityByListingId = computed(() =>
  new Map(
    sellerLocalities.value.map((locality) => [locality.listing_id, locality]),
  ),
);

const marketplaceLocalityOptions = getMappedMarketplaceLocalities();
const marketplaceLocalitySelectOptions = [
  { title: "Do not publish public locality", value: "" },
  ...marketplaceLocalityOptions.map((entry) => ({
    title: `${entry.locality}, ${entry.province}`,
    value: `${entry.locality}|${entry.localityType}|${entry.province}`,
  })),
];

// Edit dialog state
const editDialogOpen = ref(false);
const discardDialogOpen = ref(false);
const editSnapshot = ref("");
const editImageFile = ref<File | null>(null);
const editImagePreview = ref("");
const existingImageUrl = ref<string | null>(null);
const editPhotoError = ref<string | null>(null);
const clearEditImage = () => {
  if (editImagePreview.value) URL.revokeObjectURL(editImagePreview.value);
  editImagePreview.value = "";
  editImageFile.value = null;
  editPhotoError.value = null;
};
const selectEditImage = (file: File) => {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    editPhotoError.value = "Choose a PNG, JPG or WEBP image under 5 MB.";
    return;
  }
  clearEditImage();
  editImageFile.value = file;
  editImagePreview.value = URL.createObjectURL(file);
};
const editSaving = ref(false);
const replenishSaving = ref(false);
const replenishQuantity = ref<number | null>(null);
const replenishmentQuantityIsValid = computed(() => {
  const quantity = Number(replenishQuantity.value);
  return Number.isInteger(quantity) && quantity > 0;
});
const editingListingId = ref<number | null>(null);
const editingListing = computed(() => sellerListings.value.find((item) => item.id === editingListingId.value) ?? null);
const originalMeasurementUnit = ref("");
const originalEstimatedWeightKg = ref<number | null>(null);
const editForm = reactive({
  title: "",
  type: "",
  description: "",
  price: 0 as number | null,
  quality: "Good",
  status: "active",
  availableQuantity: null as number | null,
  measurementUnit: "",
  estimatedWeightKg: null as number | null,
  localitySelection: "",
});
const editableSnapshot = computed(() => JSON.stringify({
  title: editForm.title, type: editForm.type, description: editForm.description,
  price: editForm.price, quality: editForm.quality, status: editForm.status,
  measurementUnit: editForm.measurementUnit, estimatedWeightKg: editForm.estimatedWeightKg,
  localitySelection: editForm.localitySelection, imageFile: editImageFile.value?.name ?? null,
}));
const editDirty = computed(() => editDialogOpen.value && editSnapshot.value !== editableSnapshot.value);
const requestCloseEdit = () => {
  if (editSaving.value || replenishSaving.value) return;
  if (editDirty.value) discardDialogOpen.value = true;
  else editDialogOpen.value = false;
};

// Delete confirmation state
const deleteDialogOpen = ref(false);
const deleteSaving = ref(false);
const deleteChecking = ref(false);
const deleteKind = ref<"delete" | "archive" | null>(null);
const deletingListing = ref<ListingType | null>(null);
const statusUpdatingId = ref<number | null>(null);

const loadSellerListings = async () => {
  if (!sellerId.value) {
    return;
  }

  await listingsStore.fetchListingsBySellerId(sellerId.value);
  const ownedListingIds = sellerListings.value.map((listing) => listing.id);
  await publicLocalitiesStore.fetchSellerLocalities(ownedListingIds);
};

const openEditDialog = (listing: ListingType) => {
  if (!canManageListings.value) {
    toast.warning("Please accept the Seller Terms & Conditions first.");
    return;
  }

  editingListingId.value = listing.id;
  editForm.title = listing.title || "";
  editForm.type = listing.type || "";
  editForm.description = listing.description || "";
  editForm.price = listing.price ?? 0;
  editForm.quality = listing.quality || "Good";
  editForm.status = listing.status || "active";
  editForm.availableQuantity = availableStock(listing.stock_on_hand, listing.stock_reserved);
  editForm.measurementUnit = listing.measurement_unit || "";
  editForm.estimatedWeightKg = listing.estimated_weight_kg;
  originalMeasurementUnit.value = editForm.measurementUnit;
  originalEstimatedWeightKg.value = editForm.estimatedWeightKg;
  replenishQuantity.value = null;
  clearEditImage();
  existingImageUrl.value = listing.image_url;

  const existingLocality = localityByListingId.value.get(listing.id);
  editForm.localitySelection = existingLocality
    ? `${existingLocality.pickup_locality}|${existingLocality.pickup_locality_type}|${existingLocality.pickup_province}`
    : "";

  editDialogOpen.value = true;
  editSnapshot.value = editableSnapshot.value;
};
defineExpose({
  refresh: loadSellerListings,
  openListing: (id: number) => {
    const listing = sellerListings.value.find((item) => item.id === id);
    if (listing) openEditDialog(listing);
  },
});

const saveListingEdits = async () => {
  if (!editingListingId.value || editSaving.value) {
    return;
  }

  if (!editForm.title.trim()) {
    toast.error("Listing title is required.");
    return;
  }
  if (!INVENTORY_UNIT_OPTIONS.some((option) => option.value === editForm.measurementUnit)) {
    toast.error("Select a valid measurement unit.");
    return;
  }
  if (
    editForm.estimatedWeightKg === null ||
    !Number.isFinite(Number(editForm.estimatedWeightKg)) ||
    Number(editForm.estimatedWeightKg) <= 0
  ) {
    toast.error("Weight per unit must be greater than zero.");
    return;
  }

  editSaving.value = true;
  try {
    const metadataChanged =
      editForm.measurementUnit !== originalMeasurementUnit.value ||
      Number(editForm.estimatedWeightKg) !== Number(originalEstimatedWeightKg.value);
    if (metadataChanged) {
      const inventory = await listingsStore.updateListingInventoryMetadata(
        editingListingId.value,
        editForm.measurementUnit,
        Number(editForm.estimatedWeightKg),
      );
      if (!inventory) {
        throw new Error(listingsStore.error || "Could not update inventory unit or shipment weight.");
      }
      originalMeasurementUnit.value = editForm.measurementUnit;
      originalEstimatedWeightKg.value = Number(editForm.estimatedWeightKg);
    }

    let imagePath: string | undefined;
    if (editImageFile.value) {
      const uploaded = await listingsStore.uploadListingImage(editImageFile.value, sellerId.value);
      if (!uploaded) throw new Error(listingsStore.error || "Could not upload the new photo.");
      imagePath = uploaded.path;
    }
    const updated = await listingsStore.updateListing(editingListingId.value, {
      title: editForm.title.trim(),
      type: editForm.type.trim() || "General",
      description: editForm.description.trim() || null,
      price:
        editForm.price !== null && Number.isFinite(Number(editForm.price))
          ? Number(editForm.price)
          : 0,
      quality: editForm.quality || "Good",
      status: editForm.status || "active",
      ...(imagePath ? { image_url: imagePath } : {}),
    });

    if (!updated) {
      throw new Error(listingWriteMessage("Could not save this listing. Please try again."));
    }

    if (editForm.localitySelection) {
      const [locality, localityType, province] =
        editForm.localitySelection.split("|");
      if (locality && province) {
        await publicLocalitiesStore.savePublicLocality({
          listing_id: editingListingId.value,
          pickup_locality: locality,
          pickup_locality_type:
            localityType === "municipality" ? "municipality" : "city",
          pickup_province: province,
        });
      }
    } else if (localityByListingId.value.has(editingListingId.value)) {
      await publicLocalitiesStore.revokePublicLocality(editingListingId.value);
    }

    toast.success("Listing updated.");
    editSnapshot.value = editableSnapshot.value;
    editDialogOpen.value = false;
    clearEditImage();
  } catch (cause) {
    const message = listingWriteMessage(cause instanceof Error ? cause.message : "Could not update listing.");
    listingsStore.clearError();
    toast.error(
      message,
    );
  } finally {
    editSaving.value = false;
  }
};

const replenishInventory = async () => {
  if (!editingListingId.value || replenishSaving.value) return;
  const quantity = Number(replenishQuantity.value);
  if (!replenishmentQuantityIsValid.value) {
    toast.error("Enter a whole replenishment quantity greater than zero.");
    return;
  }

  replenishSaving.value = true;
  try {
    const result = await listingsStore.replenishListingInventory(editingListingId.value, quantity);
    if (!result) throw new Error(listingsStore.error || "Could not replenish inventory.");
    editForm.availableQuantity = Number(result.available_quantity ?? editForm.availableQuantity ?? 0);
    editSnapshot.value = editableSnapshot.value;
    replenishQuantity.value = null;
    toast.success("Inventory replenished.");
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : "Could not replenish inventory.");
  } finally {
    replenishSaving.value = false;
  }
};

const toggleListingStatus = async (listing: ListingType) => {
  if (statusUpdatingId.value !== null) return;
  if (!canManageListings.value) {
    toast.warning("Please accept the Seller Terms & Conditions first.");
    return;
  }

  const currentStatus = (listing.status || "active").toLowerCase();
  const nextStatus = currentStatus === "active" ? "inactive" : "active";
  statusUpdatingId.value = listing.id;

  try {
    const updated = await listingsStore.updateListing(listing.id, {
      status: nextStatus,
    });
    if (!updated) {
      throw new Error(listingWriteMessage("Could not change this listing's status. Please try again."));
    }
    toast.success(
      `Listing marked as ${nextStatus === "active" ? "Active" : "Inactive"}.`,
    );
  } catch (cause) {
    const message = listingWriteMessage(cause instanceof Error ? cause.message : "Could not change this listing's status.");
    listingsStore.clearError();
    toast.error(message);
  } finally {
    statusUpdatingId.value = null;
  }
};

const confirmDeleteListing = async (listing: ListingType) => {
  if (!canManageListings.value) {
    toast.warning("Please accept the Seller Terms & Conditions first.");
    return;
  }
  if (deleteChecking.value || deleteSaving.value) return;
  deleteChecking.value = true;
  deletingListing.value = listing;
  try {
    const kind = await listingsStore.previewListingRemoval(listing.id);
    if (!kind) throw new Error("Listing removal is unavailable. Please try again or contact support.");
    deleteKind.value = kind;
    deleteDialogOpen.value = true;
  } catch (cause) {
    listingsStore.clearError();
    deletingListing.value = null;
    toast.error(cause instanceof Error ? cause.message : "Could not check this listing for removal.");
  } finally {
    deleteChecking.value = false;
  }
};

const executeDeleteListing = async () => {
  if (!deletingListing.value || deleteSaving.value) {
    return;
  }

  deleteSaving.value = true;
  try {
    const id = deletingListing.value.id;
    const result = await listingsStore.deleteListing(id);
    if (!result) throw new Error("Listing removal failed. Please try again or contact support.");
    toast.success(result === "archived" ? "Listing archived. Order history was preserved." : "Listing permanently deleted.");
    deleteDialogOpen.value = false;
    deletingListing.value = null;
    deleteKind.value = null;
    await loadSellerListings();
  } catch (cause) {
    listingsStore.clearError();
    toast.error(
      cause instanceof Error ? cause.message : "Could not remove this listing.",
    );
  } finally {
    deleteSaving.value = false;
  }
};

const revokeLocality = async (listingId: number) => {
  localityActionError.value = "";
  try {
    await publicLocalitiesStore.revokePublicLocality(listingId);
    toast.info("Public pickup locality removed for this listing.");
  } catch (cause) {
    localityActionError.value =
      cause instanceof Error
        ? `Could not stop sharing the locality: ${cause.message}`
        : "Could not stop sharing the locality. Please try again.";
  }
};

onMounted(() => {
  void loadSellerListings();
});
onUnmounted(clearEditImage);

watch(sellerId, () => {
  void loadSellerListings();
});
</script>

<template>
  <v-card class="seller-listings-panel" variant="outlined">
    <div class="listing-ledger" aria-label="Inventory overview">
      <div><span>Total listings</span><strong>{{ sellerListings.length }}</strong></div>
      <div><span>Active</span><strong>{{ activeCount }}</strong></div>
      <div><span>Inactive</span><strong>{{ inactiveCount }}</strong></div>
    </div>

    <div class="listing-toolbar px-4 pb-3">
      <div class="listing-filter-grid">
        <SearchBar
          v-model="searchQuery"
          placeholder="Search materials by name or type"
          class="listing-search"
        />
        <v-select
          v-model="categoryFilter"
          :items="categoryOptions"
          label="Category"
          variant="outlined"
          density="compact"
          hide-details
          class="listing-select"
        />
        <v-select
          v-model="sortOrder"
          :items="[
            { title: 'Newest first', value: 'newest' },
            { title: 'Oldest first', value: 'oldest' },
          ]"
          label="Sort by"
          variant="outlined"
          density="compact"
          hide-details
          class="listing-select"
        />
      </div>
      <div
        class="listing-status-row"
        role="group"
        aria-label="Filter listings by status"
      >
        <v-btn
          class="status-filter-btn"
          :color="statusFilter === 'all' ? 'primary' : undefined"
          :variant="statusFilter === 'all' ? 'flat' : 'outlined'"
          :aria-pressed="statusFilter === 'all'"
          @click="statusFilter = 'all'"
        >
          All ({{ sellerListings.length }})
        </v-btn>
        <v-btn
          class="status-filter-btn"
          :color="statusFilter === 'active' ? 'primary' : undefined"
          :variant="statusFilter === 'active' ? 'flat' : 'outlined'"
          :aria-pressed="statusFilter === 'active'"
          @click="statusFilter = 'active'"
        >
          Active ({{ activeCount }})
        </v-btn>
        <v-btn
          class="status-filter-btn"
          :color="statusFilter === 'inactive' ? 'primary' : undefined"
          :variant="statusFilter === 'inactive' ? 'flat' : 'outlined'"
          :aria-pressed="statusFilter === 'inactive'"
          @click="statusFilter = 'inactive'"
        >
          Inactive ({{ inactiveCount }})
        </v-btn>
      </div>
      <p class="listing-result-count" role="status">Showing {{ filteredListings.length }} of {{ sellerListings.length }} listings</p>
    </div>

    <v-divider />

    <v-card-text class="pa-4">
      <v-alert
        v-if="localityActionError"
        type="error"
        variant="tonal"
        class="mb-4"
      >
        {{ localityActionError }}
      </v-alert>

      <v-alert v-if="!sellerId" type="info" variant="tonal">
        Sign in with your Seller account to view and manage your listings.
      </v-alert>

      <v-alert v-else-if="error" type="error" variant="tonal" class="mb-4">
        {{ error }}
      </v-alert>

      <v-progress-linear
        v-if="loading"
        indeterminate
        color="primary"
        class="mb-4"
      />

      <div
        v-if="!loading && sellerId && !hasAnyListings"
        class="empty-listings-state text-center py-8 px-4"
      >
        <v-avatar size="56" color="primary" variant="tonal" class="mb-3">
          <v-icon icon="mdi-storefront-plus-outline" size="28" />
        </v-avatar>
        <h3 class="text-subtitle-1 font-weight-bold mb-1">
          You haven’t published any listings yet
        </h3>
        <p class="text-body-2 text-medium-emphasis mb-4">
          Start offering reusable materials, organic byproducts, or recyclables on Siklo Marketplace.
        </p>
        <v-btn
          color="primary"
          variant="flat"
          prepend-icon="mdi-plus-circle-outline"
          :disabled="!canManageListings"
          @click="emit('add-listing')"
        >
          Create Your First Listing
        </v-btn>
      </div>

      <v-alert
        v-else-if="
          !loading && sellerId && hasAnyListings && !hasFilteredListings
        "
        type="info"
        variant="tonal"
      >
        No listings match your current search or status filter.
      </v-alert>

      <div v-else class="inventory-table">
        <table>
          <thead><tr>
            <th scope="col">Material</th><th scope="col">Price / unit</th><th scope="col">Available</th>
            <th scope="col">Reserved</th><th scope="col">Status</th><th scope="col">Public locality</th><th scope="col">Actions</th>
          </tr></thead>
          <tbody>
            <tr v-for="listing in filteredListings" :key="listing.id">
              <td class="material-column"><div class="material-cell">
                <div class="listing-thumbnail">
                  <v-img v-if="listing.image_url" :src="listing.image_url" :alt="listing.title || 'Material photo'" width="64" height="64" cover>
                    <template #error><div class="image-placeholder"><v-icon icon="mdi-package-variant-closed" size="27" /></div></template>
                  </v-img>
                  <div v-else class="image-placeholder" role="img" :aria-label="`No photo for ${listing.title || 'listing'}`"><v-icon icon="mdi-package-variant-closed" size="27" /></div>
                </div>
                <div class="material-copy">
                  <strong>{{ listing.title || 'Untitled listing' }}</strong>
                  <span>{{ listing.type || 'General' }}</span>
                  <small v-if="isRepresentativeDemoImage(listing.image_url)">Representative demo photo</small>
                </div>
              </div></td>
              <td class="inventory-price"><span class="inventory-mobile-label">Price / unit</span><strong>{{ formatPricePhp(listing.price) }}</strong><small>/ {{ listing.measurement_unit || 'unit' }}</small></td>
              <td class="inventory-quantity"><span class="inventory-mobile-label">Available</span>{{ listing.stock_on_hand == null ? 'Not configured' : formatStockUnit(availableStock(listing.stock_on_hand, listing.stock_reserved) || 0, listing.measurement_unit) }}</td>
              <td class="inventory-quantity inventory-reserved"><span class="inventory-mobile-label">Reserved</span>{{ formatStockUnit(listing.stock_reserved || 0, listing.measurement_unit) }}</td>
              <td><span class="inventory-mobile-label">Status</span><span class="inventory-status" :class="(listing.status || 'active').toLowerCase() === 'active' ? 'inventory-status--active' : 'inventory-status--inactive'">{{ listing.status || 'active' }}</span></td>
              <td><span class="inventory-mobile-label">Public locality</span><span v-if="localityByListingId.get(listing.id)">{{ localityByListingId.get(listing.id)?.pickup_locality }}, {{ localityByListingId.get(listing.id)?.pickup_province }}</span><span v-else class="text-medium-emphasis">Not shared</span></td>
              <td class="inventory-actions">
                <v-btn variant="text" size="small" color="primary" prepend-icon="mdi-pencil" :aria-label="`Edit ${listing.title || 'listing'}`" :disabled="!canManageListings" @click="openEditDialog(listing)">Edit</v-btn>
                <v-menu location="bottom end">
                  <template #activator="{ props }"><v-btn v-bind="props" variant="text" size="small" icon="mdi-dots-vertical" :aria-label="`More actions for ${listing.title || 'listing'}`" :disabled="!canManageListings || statusUpdatingId === listing.id" /></template>
                  <v-list density="compact">
                    <v-list-item :title="(listing.status || 'active').toLowerCase() === 'active' ? 'Set inactive' : 'Set active'" @click="toggleListingStatus(listing)" />
                    <v-list-item v-if="localityByListingId.has(listing.id)" title="Stop sharing locality" @click="revokeLocality(listing.id)" />
                    <v-list-item :title="`Remove ${listing.title || 'listing'}`" base-color="error" :disabled="deleteChecking" @click="confirmDeleteListing(listing)" />
                  </v-list>
                </v-menu>
                <v-progress-circular v-if="statusUpdatingId === listing.id" indeterminate size="16" width="2" aria-label="Updating listing" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </v-card-text>

    <!-- Edit Listing Dialog -->
    <v-dialog
      v-model="editDialogOpen"
      class="edit-listing-dialog"
      location="right"
      :max-width="smAndDown ? undefined : 800"
      :fullscreen="smAndDown"
      persistent
    >
      <v-card class="edit-listing-card" @keydown.esc.stop.prevent="requestCloseEdit">
        <header class="edit-listing-header">
          <div class="edit-listing-heading"><div><p class="edit-eyebrow">SIKLO / INVENTORY</p><h2>Edit listing</h2></div><v-btn icon="mdi-close" variant="text" aria-label="Close edit listing" :disabled="editSaving || replenishSaving" @click="requestCloseEdit" /></div>
          <div class="edit-product-identity">
            <v-img v-if="existingImageUrl" :src="existingImageUrl" :alt="editingListing?.title || 'Current listing photo'" width="42" height="42" cover />
            <v-icon v-else icon="mdi-package-variant-closed" size="24" aria-hidden="true" />
            <span><strong>{{ editingListing?.title || 'Listing' }}</strong><small>{{ editingListing?.type || 'Material' }}</small></span>
            <span class="inventory-status" :class="editForm.status === 'active' ? 'inventory-status--active' : 'inventory-status--inactive'">{{ editForm.status }}</span>
          </div>
        </header>
        <v-card-text class="edit-listing-content">
          <section class="edit-section"><h3 class="edit-section-heading">Material information</h3>
          <label class="edit-field-label" for="edit-title">Listing title</label>
          <v-text-field
            v-model="editForm.title"
            id="edit-title"
            variant="outlined"
            density="comfortable"
            class="mb-1"
          />
          <v-row dense>
            <v-col cols="12" sm="6">
              <label class="edit-field-label" for="edit-type">Material category</label>
              <v-text-field
                v-model="editForm.type"
                id="edit-type"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
            <v-col cols="12" sm="6">
              <label class="edit-field-label" for="edit-quality">Condition / quality</label>
              <v-select
                v-model="editForm.quality"
                id="edit-quality"
                :items="['Excellent', 'Good', 'Fair', 'Scrap']"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
          </v-row>
          <label class="edit-field-label" for="edit-description">Description</label>
          <v-textarea v-model="editForm.description" id="edit-description" rows="3" variant="outlined" density="comfortable" />
          </section>
          <section class="edit-section"><h3 class="edit-section-heading">Pricing and availability</h3>
          <v-row dense><v-col cols="12" sm="6">
              <label class="edit-field-label" for="edit-price">Price in Philippine pesos</label>
              <v-text-field v-model.number="editForm.price" id="edit-price" type="number" min="0" step="0.01" prefix="₱" variant="outlined" density="comfortable" />
            </v-col><v-col cols="12" sm="6">
              <label class="edit-field-label" for="edit-unit">Measurement unit</label>
              <v-select v-model="editForm.measurementUnit" id="edit-unit" :items="INVENTORY_UNIT_OPTIONS" item-title="title" item-value="value" variant="outlined" density="comfortable" />
            </v-col><v-col cols="12" sm="6">
              <label class="edit-field-label" for="edit-weight">Shipment weight per unit</label>
              <v-text-field v-model.number="editForm.estimatedWeightKg" id="edit-weight" type="number" min="0.01" step="0.01" suffix="kg" variant="outlined" density="comfortable" />
            </v-col><v-col cols="12" sm="6">
              <label class="edit-field-label" for="edit-status">Listing status</label>
              <v-select
                v-model="editForm.status"
                id="edit-status"
                :items="[
                  { title: 'Active (Visible)', value: 'active' },
                  { title: 'Inactive (Hidden)', value: 'inactive' },
                ]"
                item-title="title"
                item-value="value"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
          </v-row></section>
          <section class="edit-section"><h3 class="edit-section-heading">Inventory management</h3>
            <p class="edit-section-note">Current stock is read-only. Add stock separately from saving product details.</p>
            <div class="edit-stock-summary"><div><span>Available</span><strong>{{ editForm.availableQuantity ?? 'Not configured' }}</strong><small>{{ editForm.measurementUnit || 'units' }}</small></div><div><span>Reserved</span><strong>{{ editingListing?.stock_reserved ?? 0 }}</strong><small>{{ editForm.measurementUnit || 'units' }}</small></div></div>
            <div class="replenish-section"><h4>Replenish inventory</h4><p>Additions use the existing stock transaction and do not change reserved quantities.</p><label class="edit-field-label" for="edit-replenish">Quantity to add</label><div class="replenish-controls">
              <v-text-field
                v-model.number="replenishQuantity"
                id="edit-replenish"
                type="number"
                min="1"
                step="1"
                hide-details
                variant="outlined"
                density="comfortable"
                :disabled="replenishSaving"
                class="replenish-input"
                @keydown.enter.prevent="replenishInventory"
              />
              <v-btn
                color="primary"
                variant="flat"
                :loading="replenishSaving"
                :disabled="editSaving || replenishSaving || !replenishmentQuantityIsValid"
                @click="replenishInventory"
              >
                Add stock
              </v-btn>
            </div></div>
          </section>
          <section class="edit-section"><h3 class="edit-section-heading">Product photography</h3>
            <ListingPhotoPicker :src="editImagePreview || existingImageUrl" :pending="!!editImageFile" :error="editPhotoError" :disabled="editSaving || replenishSaving" :alt="editForm.title || 'Listing photo'" clear-label="Undo replacement" @select="selectEditImage" @clear="clearEditImage" />
            <p v-if="!editImageFile && isRepresentativeDemoImage(existingImageUrl)" class="edit-section-note">Representative demo photo. Replace it with your own photo whenever available.</p>
          </section>
          <section class="edit-section"><h3 class="edit-section-heading">Public pickup locality</h3><p class="edit-section-note">Share only a general city or municipality. Clear the selection to withdraw it.</p>
          <label class="edit-field-label" for="edit-locality">Public pickup city or municipality (optional)</label>
          <v-select
            v-model="editForm.localitySelection"
            id="edit-locality"
            :items="marketplaceLocalitySelectOptions"
            item-title="title"
            item-value="value"
            hint="Only general city or municipality is shown publicly — never a private street address."
            persistent-hint
            variant="outlined"
            density="comfortable"
          /></section>
        </v-card-text>
        <v-card-actions class="edit-listing-actions">
          <v-btn
            variant="text"
            :disabled="editSaving || replenishSaving"
            @click="requestCloseEdit"
          >
            Cancel
          </v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="editSaving"
            :disabled="replenishSaving"
            @click="saveListingEdits"
          >
            Save Changes
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="discardDialogOpen" max-width="400">
      <v-card>
        <v-card-title>Discard unsaved changes?</v-card-title>
        <v-card-text>Your edits to this listing have not been saved.</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="discardDialogOpen = false">Keep editing</v-btn>
          <v-btn color="error" variant="flat" @click="discardDialogOpen = false; editDialogOpen = false; clearEditImage()">Discard</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Delete Confirmation Dialog -->
    <v-dialog v-model="deleteDialogOpen" max-width="440" :persistent="deleteSaving">
      <v-card class="listing-remove-dialog">
        <p class="listing-remove-eyebrow">SIKLO / INVENTORY</p>
        <h2>{{ deleteKind === 'archive' ? 'Remove listing from inventory?' : 'Delete listing?' }}</h2>
        <p class="listing-remove-copy"><strong>{{ deletingListing?.title || "This listing" }}</strong> — {{ deleteKind === 'archive' ? 'This listing is associated with existing records. It can be archived, but its order history must be preserved.' : 'This listing will be permanently removed from your inventory.' }}</p>
        <v-card-actions class="justify-end pa-0">
          <v-btn
            variant="text"
            :disabled="deleteSaving"
            @click="deleteDialogOpen = false; deletingListing = null; deleteKind = null"
          >
            Cancel
          </v-btn>
          <v-btn
            :color="deleteKind === 'archive' ? 'primary' : 'error'"
            variant="flat"
            :loading="deleteSaving"
            @click="executeDeleteListing"
          >
            {{ deleteKind === 'archive' ? 'Archive listing' : 'Delete listing' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<style scoped>
.listing-remove-dialog { padding: 23px; border-radius: 3px !important; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); }
.listing-remove-eyebrow { margin: 0; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .1em; }
.listing-remove-dialog h2 { margin: 5px 0 12px; font: 400 26px/1.2 Georgia, serif; }
.listing-remove-copy { margin: 0 0 22px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; line-height: 1.6; }
.listing-remove-copy strong { color: rgb(var(--v-theme-on-surface)); }
.listing-remove-dialog :deep(.v-btn) { min-height: 42px; text-transform: none; letter-spacing: 0; }
:global(.edit-listing-dialog .v-overlay__content) { position: fixed !important; inset: 0 0 0 auto !important; margin: 0 !important; max-height: 100dvh !important; overflow: hidden !important; }
:global(.edit-listing-dialog.v-theme--dark .inventory-status--active), :global(.v-theme--dark .edit-listing-dialog .inventory-status--active) { color: #b1dbbb; }
.seller-listings-panel { border-radius: 3px !important; background: rgb(var(--v-theme-surface)); border-color: rgba(var(--v-theme-on-surface), .14) !important; overflow: hidden; box-shadow: none; }
.listing-ledger { display: flex; align-items: center; flex-wrap: wrap; gap: 0; padding: 15px 18px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }
.listing-ledger > div { display: flex; align-items: baseline; gap: 10px; padding: 0 24px; border-left: 1px solid rgba(var(--v-theme-on-surface), .15); }
.listing-ledger > div:first-child { padding-left: 0; border-left: 0; }
.listing-ledger span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; font-weight: 600; }
.listing-ledger strong { font: 400 24px/1 Georgia, serif; font-variant-numeric: tabular-nums; }
.listing-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.listing-header-main { flex: 1 1 260px; min-width: 0; }
.listing-heading { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.listing-heading h2 { font: 400 27px/1.2 Georgia, serif !important; }
.listing-header-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.listing-action-btn { height: 44px !important; padding: 0 18px !important; text-transform: none; letter-spacing: 0; }
.listing-toolbar { display: flex; flex-direction: column; gap: 12px; padding: 16px 18px 13px !important; }
.listing-filter-grid { display: grid; grid-template-columns: minmax(240px, 1fr) minmax(175px, 220px) minmax(175px, 220px); align-items: center; gap: 10px; }
.listing-search, .listing-select { min-width: 0; }
.listing-search :deep(.v-field), .listing-search :deep(input) { min-height: 44px; }
.listing-select :deep(.v-field) { min-height: 44px; border-radius: 3px; background: rgb(var(--v-theme-surface)); font-size: .9rem; }
.listing-select :deep(.v-select__selection) { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.listing-status-row { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.status-filter-btn { height: 36px !important; min-width: 0; padding: 0 13px !important; text-transform: none; letter-spacing: 0; font-size: 12px; }
.listing-result-count { margin: -39px 2px 2px auto; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; text-align: right; pointer-events: none; }
.inventory-table { overflow-x: auto; }
.inventory-table table { width: 100%; table-layout: fixed; border-collapse: collapse; text-align: left; }
.inventory-table th:first-child { width: 26%; }
.inventory-table th:nth-child(2) { width: 12%; }
.inventory-table th:nth-child(3), .inventory-table th:nth-child(4) { width: 11%; text-align: right; }
.inventory-table th:nth-child(5) { width: 10%; }
.inventory-table th:nth-child(6) { width: 16%; }
.inventory-table th:last-child { width: 14%; }
.inventory-table th { padding: 11px 10px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .15); background: rgba(var(--v-theme-primary), .035); color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; font-weight: 800; letter-spacing: .03em; white-space: nowrap; }
.inventory-table td { padding: 10px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .1); font-size: 12px; vertical-align: middle; overflow-wrap: anywhere; }
.inventory-table tbody tr:hover { background: rgba(var(--v-theme-primary), .035); }
.inventory-table tr:last-child td { border-bottom: 0; }
.material-cell { display: flex; align-items: center; gap: 11px; min-width: 0; }
.material-copy { min-width: 0; }
.material-copy strong { display: block; font-size: 13px; line-height: 1.3; overflow-wrap: anywhere; }
.material-copy span, .material-copy small, .inventory-table td small { display: block; margin-top: 3px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.listing-thumbnail { width: 58px; height: 58px; flex: none; overflow: hidden; background: rgba(var(--v-theme-primary), .08); }
.listing-thumbnail :deep(.v-img) { width: 58px !important; height: 58px !important; }
.image-placeholder { height: 64px; display: grid; place-items: center; color: rgb(var(--v-theme-primary)); }
.inventory-status { display: inline-flex; align-items: center; gap: 6px; text-transform: capitalize; white-space: nowrap; }
.inventory-status::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.inventory-status--active { color: #285c40; }
:global(.v-theme--dark .seller-listings-panel .inventory-status--active) { color: #b1dbbb; }
.inventory-quantity { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
.inventory-reserved { color: rgb(var(--v-theme-on-surface-variant)); font-weight: 400; }
.inventory-price strong { font-variant-numeric: tabular-nums; }
.inventory-status--inactive { color: rgb(var(--v-theme-on-surface-variant)); }
.inventory-actions { white-space: nowrap; padding-inline: 4px !important; }
.inventory-actions :deep(.v-btn) { min-height: 40px; text-transform: none; letter-spacing: 0; }
.inventory-actions :deep(.v-btn:not(.v-btn--icon)) { min-width: 0; padding-inline: 6px; }
.inventory-actions :deep(.v-btn--icon) { width: 34px; }
.inventory-mobile-label { display: none; }
.edit-listing-card { width: min(800px, 100vw); height: 100dvh; max-height: 100dvh !important; display: flex; flex-direction: column; border-radius: 0 !important; background: rgb(var(--v-theme-background)); overflow: hidden !important; }
.edit-listing-header { flex: none; padding: 14px 24px 12px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .14); background: rgb(var(--v-theme-surface)); }
.edit-listing-heading { display: flex; align-items: start; justify-content: space-between; gap: 12px; }
.edit-listing-heading h2 { margin: 2px 0 0; font: 400 27px/1.15 Georgia, serif; }
.edit-eyebrow { margin: 0; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .1em; }
.edit-product-identity { display: flex; align-items: center; gap: 9px; margin-top: 12px; min-width: 0; }
.edit-product-identity :deep(.v-img) { flex: none; border-radius: 2px; }
.edit-product-identity > span:nth-child(2) { display: grid; min-width: 0; margin-right: auto; }
.edit-product-identity strong { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.edit-product-identity small { font-size: 11px; color: rgb(var(--v-theme-on-surface-variant)); }
.edit-product-identity .inventory-status { flex: none; font-size: 11px; }
.edit-listing-content { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 16px 24px 32px; }
.edit-section { margin-bottom: 16px; padding: 18px 20px 4px; border: 1px solid rgba(var(--v-theme-on-surface), .14); border-radius: 3px; background: rgb(var(--v-theme-surface)); }
.edit-section-heading { margin: 0 0 15px; font: 400 21px/1.2 Georgia, serif; }
.edit-field-label { display: block; margin: 0 0 6px; color: rgb(var(--v-theme-on-surface)); font-size: 12px; font-weight: 700; }
.edit-section-note { margin: -4px 0 14px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; line-height: 1.45; }
.edit-stock-summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.edit-stock-summary > div { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; padding: 12px 14px; border: 1px solid rgba(var(--v-theme-on-surface), .12); }
.edit-stock-summary span { width: 100%; font-size: 11px; color: rgb(var(--v-theme-on-surface-variant)); }
.edit-stock-summary strong { font: 400 23px/1 Georgia, serif; }
.edit-stock-summary small { font-size: 11px; color: rgb(var(--v-theme-on-surface-variant)); }
.replenish-section { margin-top: 18px; padding: 16px 0 14px; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); }
.replenish-section h4 { margin: 0 0 4px; font-size: 13px; }
.replenish-section p { margin: 0 0 12px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.replenish-controls { display: flex; align-items: start; gap: 10px; }
.replenish-input { flex: 1 1 auto; min-width: 0; }
.replenish-controls :deep(.v-btn) { height: 48px; min-width: 104px; text-transform: none; letter-spacing: 0; }
.edit-listing-actions { flex: none; justify-content: flex-end; gap: 8px; min-height: 64px; padding: 10px 24px; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); background: rgb(var(--v-theme-surface)); }
.edit-listing-card :deep(.v-field) { border-radius: 3px; }
.edit-listing-card :deep(.v-field--focused .v-field__outline) { color: rgb(var(--v-theme-primary)); }
.edit-listing-card :deep(.v-btn) { text-transform: none; letter-spacing: 0; }
@media (max-width: 960px) { .listing-filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .listing-search { grid-column: 1 / -1; } .listing-result-count { margin: 0; text-align: left; } }
@media (max-width: 1200px) {
  .edit-listing-card { height: 100dvh; }
  .inventory-table { overflow: visible; }
  .inventory-table thead { display: none; }
  .inventory-table table, .inventory-table tbody { display: block; }
  .inventory-table tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-bottom: 1px solid rgba(var(--v-theme-on-surface), .14); padding: 10px 2px; gap: 0 10px; }
  .inventory-table td { display: block; border: 0; padding: 5px; text-align: left; }
  .inventory-table td.material-column, .inventory-table td.inventory-actions { grid-column: 1 / -1; }
  .inventory-table td.material-column { padding-bottom: 8px; }
  .inventory-table td.inventory-actions { padding-top: 3px; }
  .inventory-mobile-label { display: block; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; margin-bottom: 3px; }
}
@media (max-width: 600px) {
  .edit-listing-header { padding: 12px 16px; }
  .edit-listing-content { padding: 14px 12px 28px; }
  .edit-section { padding: 16px 14px 2px; }
  .edit-listing-actions { padding: 9px 12px; }
  .replenish-controls { flex-direction: column; align-items: stretch; }
  .replenish-controls :deep(.v-btn) { width: 100%; }
  .listing-ledger { padding: 13px 12px; justify-content: space-between; }
  .listing-ledger > div { display: flex; flex-direction: column; gap: 3px; padding: 0 12px; }
  .listing-ledger > div:first-child { padding-left: 0; }
  .listing-ledger span { font-size: 10px; }
  .listing-ledger strong { font-size: 22px; }
  .listing-toolbar { padding: 12px !important; }
  .listing-filter-grid { grid-template-columns: minmax(0, 1fr); }
  .listing-search { grid-column: auto; }
  .status-filter-btn { flex: 1 1 auto; min-width: 0; padding: 0 7px !important; }
  .inventory-table tr { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .inventory-table td:nth-child(6) { grid-column: 1 / -1; }
}
</style>
