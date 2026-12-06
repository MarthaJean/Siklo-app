<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useToast } from "vue-toastification";
import { useAuthUserStore } from "@/stores/authUser";
import { useListingsDataStore } from "@/stores/listingsData";
import {
  getMarketplaceLocality,
  getMappedMarketplaceLocalities,
} from "@/utils/marketplaceLocalities";
import { useListingPublicLocalitiesStore } from "@/stores/listingPublicLocalities";
import { INVENTORY_UNIT_OPTIONS } from "@/services/inventoryCore";
import ListingPhotoPicker from "@/pages/seller/ListingPhotoPicker.vue";
import AiListingAssistant from "@/components/seller/AiListingAssistant.vue";
import {
  mergeAiSuggestionIntoForm,
  SUPPORTED_BIOWASTE_CATEGORIES,
  type AiListingSuggestion,
} from "@/services/aiListingCore";

const emit = defineEmits<{
  (e: "created", listingId: number): void;
}>();

const toast = useToast();
const authStore = useAuthUserStore();
const listingsStore = useListingsDataStore();
const publicLocalitiesStore = useListingPublicLocalitiesStore();

const isSubmitting = ref(false);
const aiAssistantRef = ref<InstanceType<typeof AiListingAssistant> | null>(null);
const imageFile = ref<File | null>(null);
const imagePreviewUrl = ref<string | null>(null);
const photoError = ref<string | null>(null);
const priceFallbackUsed = ref(false);

const pickupLocality = ref("");
const pickupProvince = ref("");
const pickupConsent = ref(false);
const locationError = ref<string | null>(null);
const localityType = ref<"city" | "municipality">("city");
const marketplaceLocalityOptions = getMappedMarketplaceLocalities();
const marketplaceLocalitySelectOptions = marketplaceLocalityOptions.map(
  (entry) => ({
    title: `${entry.locality}, ${entry.province}`,
    value: `${entry.locality}|${entry.localityType}|${entry.province}`,
  }),
);

const form = ref({
  title: "",
  type: "",
  description: "",
  price: null as number | null,
  quality: "",
  status: "active",
  availableQuantity: null as number | null,
  measurementUnit: "",
  estimatedWeightKg: null as number | null,
});

const selectedPublicLocality = computed(() => {
  if (!pickupLocality.value.trim() || !pickupProvince.value.trim()) return null;
  const mapped = getMarketplaceLocality(
    pickupLocality.value,
    pickupProvince.value,
  );

  return {
    locality: mapped?.locality || "",
    localityType: mapped?.localityType || localityType.value,
    province: mapped?.province || "",
  };
});

const selectedMarketplaceLocality = computed(() =>
  marketplaceLocalityOptions.find((entry) =>
    entry.locality === pickupLocality.value &&
    entry.province === pickupProvince.value &&
    entry.localityType === localityType.value,
  ),
);

const selectedMarketplaceLocalityValue = computed(() => {
  const selected = selectedMarketplaceLocality.value;
  return selected
    ? `${selected.locality}|${selected.localityType}|${selected.province}`
    : null;
});

const selectMarketplaceLocality = (value: string | null) => {
  const selected = marketplaceLocalityOptions.find(
    (entry) =>
      `${entry.locality}|${entry.localityType}|${entry.province}` === value,
  );
  pickupLocality.value = selected?.locality || "";
  pickupProvince.value = selected?.province || "";
  localityType.value = selected?.localityType || "city";
};

const sellerId = computed(() => authStore.userData?.id || null);

const formattedPrice = computed(() => {
  if (form.value.price === null) {
    return "";
  }

  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(form.value.price);
});

const resetForm = () => {
  form.value = {
    title: "",
    type: "",
    description: "",
    price: null,
    quality: "",
    status: "active",
    availableQuantity: null,
    measurementUnit: "",
    estimatedWeightKg: null,
  };
  priceFallbackUsed.value = false;
  pickupLocality.value = "";
  pickupProvince.value = "";
  localityType.value = "city";
  pickupConsent.value = false;
  locationError.value = null;
  aiAssistantRef.value?.reset();
  clearImage();
};

const applyAiSuggestion = (payload: {
  suggestion: AiListingSuggestion;
  overwriteExisting: boolean;
}) => {
  const { next, appliedFields } = mergeAiSuggestionIntoForm(
    {
      title: form.value.title,
      type: form.value.type,
      description: form.value.description,
      quality: form.value.quality,
      measurementUnit: form.value.measurementUnit,
    },
    payload.suggestion,
    payload.overwriteExisting,
  );
  form.value.title = next.title;
  form.value.type = next.type;
  form.value.description = next.description;
  form.value.quality = next.quality;
  form.value.measurementUnit = next.measurementUnit;
  if (appliedFields.length) {
    toast.success("AI suggestions applied. Review and confirm all details before publishing.");
  }
};

const clearImage = () => {
  if (imagePreviewUrl.value) URL.revokeObjectURL(imagePreviewUrl.value);
  imagePreviewUrl.value = null;
  imageFile.value = null;
  photoError.value = null;
};

const normalizePrice = () => {
  if (form.value.price === null) {
    return;
  }

  if (!Number.isFinite(form.value.price)) {
    form.value.price = 0;
    priceFallbackUsed.value = true;
  }
};

const handleFile = (file: File) => {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
    photoError.value = "Choose a PNG, JPG or WEBP image under 5 MB.";
    return;
  }
  photoError.value = null;
  imageFile.value = file;
  if (imagePreviewUrl.value) {
    URL.revokeObjectURL(imagePreviewUrl.value);
  }
  imagePreviewUrl.value = URL.createObjectURL(file);
};

watch(
  () => form.value.price,
  (value) => {
    if (value !== null && Number.isFinite(value)) {
      priceFallbackUsed.value = false;
    }
  },
);

const createListing = async () => {
  if (!sellerId.value || isSubmitting.value) {
    return;
  }

  if (
    form.value.availableQuantity === null ||
    !Number.isInteger(form.value.availableQuantity) ||
    form.value.availableQuantity < 0 ||
    !form.value.measurementUnit ||
    form.value.estimatedWeightKg === null ||
    !Number.isFinite(form.value.estimatedWeightKg) ||
    form.value.estimatedWeightKg <= 0
  ) {
    locationError.value = "Enter a whole available quantity, measurement unit, and shipment weight greater than zero.";
    return;
  }

  isSubmitting.value = true;
  locationError.value = null;
  const shareLocality = pickupConsent.value;
  const localityToSave = selectedPublicLocality.value;

  try {
    let uploadedImagePath: string | null = null;
    if (imageFile.value) {
      if (typeof listingsStore.uploadListingImage !== "function") {
        photoError.value =
          "Image upload is unavailable. Please restart the dev server.";
        return;
      }

      const uploadResult = await listingsStore.uploadListingImage(
        imageFile.value,
        sellerId.value,
      );

      if (!uploadResult) {
        photoError.value = "Image upload failed. Please try again.";
        return;
      }

      uploadedImagePath = uploadResult.publicUrl || uploadResult.path;
    }

    const listing = await listingsStore.createListing({
      seller_id: sellerId.value,
      title: form.value.title || null,
      type: form.value.type || null,
      description: form.value.description || null,
      price: form.value.price ?? null,
      quality: form.value.quality || null,
      status: form.value.status || null,
      image_url: uploadedImagePath,
      stock_on_hand: form.value.availableQuantity,
      measurement_unit: form.value.measurementUnit,
      estimated_weight_kg: form.value.estimatedWeightKg,
    });

    if (!listing) {
      throw new Error(listingsStore.lastErrorCode === "42501" || /permission denied for table listings/i.test(listingsStore.error)
        ? "Publishing is blocked by server permissions. Your listing was not created; please contact support."
        : "Could not publish this listing. Please try again.");
    }

    resetForm();
    if (shareLocality && localityToSave) {
      try {
        await publicLocalitiesStore.savePublicLocality({
          listing_id: listing.id,
          pickup_locality: localityToSave.locality,
          pickup_locality_type: localityToSave.localityType,
          pickup_province: localityToSave.province,
        });
      } catch (cause) {
        locationError.value =
          `The listing was created, but its locality was not shared: ${cause instanceof Error ? cause.message : "unknown error"}. Use the listing location controls to retry; do not create a duplicate listing.`;
      }
    }
    toast.success("Listing published to Siklo Marketplace!");
    emit("created", listing.id);
  } catch (cause) {
    listingsStore.clearError();
    locationError.value = cause instanceof Error
      ? cause.message
      : "Listing could not be saved.";
  } finally {
    isSubmitting.value = false;
  }
};

onMounted(() => {
  if (authStore.userData?.id) {
    void listingsStore.fetchListingsBySellerId(authStore.userData.id);
  }
});

onUnmounted(() => {
  if (imagePreviewUrl.value) {
    URL.revokeObjectURL(imagePreviewUrl.value);
  }
});
</script>

<template>
  <div class="seller-create-panel">
    <aside class="create-preview-column" aria-label="Product photo and preview">
      <section class="create-side-section" aria-labelledby="create-photo-heading">
        <h2 id="create-photo-heading">Product photography</h2>
        <ListingPhotoPicker :src="imagePreviewUrl" :pending="!!imageFile" :error="photoError" :disabled="isSubmitting" :alt="form.title || 'Selected material photo'" @select="handleFile" @clear="clearImage" />
      </section>
      <section class="draft-preview" aria-label="Unpublished listing preview">
        <p class="create-kicker">UNPUBLISHED DRAFT · BUYER VIEW</p>
        <div class="draft-photo">
          <img v-if="imagePreviewUrl" :src="imagePreviewUrl" :alt="form.title || 'Draft material photo'" />
          <v-icon v-else icon="mdi-package-variant-closed" size="34" aria-hidden="true" />
        </div>
        <div class="draft-details">
          <small>{{ form.type.trim() || 'Material category' }}</small>
          <strong>{{ form.title.trim() || 'Your material title' }}</strong>
          <span v-if="form.quality.trim()">{{ form.quality }}</span>
          <p>{{ formattedPrice || 'Set a price' }}<small v-if="form.measurementUnit"> / {{ form.measurementUnit }}</small></p>
          <span>{{ form.availableQuantity === null ? 'Set available stock' : `${form.availableQuantity} ${form.measurementUnit || 'units'} available` }}</span>
        </div>
      </section>
    </aside>
    <div class="create-form-column">
      <AiListingAssistant
        ref="aiAssistantRef"
        :image-file="imageFile"
        :image-preview-url="imagePreviewUrl"
        :current-form="{
          title: form.title,
          type: form.type,
          description: form.description,
          quality: form.quality,
          measurementUnit: form.measurementUnit,
        }"
        :disabled="isSubmitting"
        @select-photo="handleFile"
        @apply-suggestion="applyAiSuggestion"
      />
      <section class="create-section" aria-labelledby="material-heading"><h2 id="material-heading">Material information</h2>
    <v-row dense>
      <v-col cols="12" md="6">
        <label class="field-label" for="create-title">Listing title</label>
        <v-text-field
          v-model="form.title"
          id="create-title"
          placeholder="Name the material"
          variant="outlined"
          density="comfortable"
        />
      </v-col>
      <v-col cols="12" md="6">
        <label class="field-label" for="create-type">Material category</label>
        <v-combobox
          v-model="form.type"
          id="create-type"
          :items="SUPPORTED_BIOWASTE_CATEGORIES"
          placeholder="e.g. Agricultural Residue"
          variant="outlined"
          density="comfortable"
          clearable
        />
      </v-col>
      <v-col cols="12">
        <label class="field-label" for="create-description">Description</label>
        <v-textarea
          v-model="form.description"
          id="create-description"
          placeholder="Describe the material and its condition"
          variant="outlined"
          density="comfortable"
          rows="3"
        />
      </v-col>
      <v-col cols="12" md="6"><label class="field-label" for="create-quality">Condition / quality</label><v-text-field v-model="form.quality" id="create-quality" placeholder="e.g. Clean and dry" variant="outlined" density="comfortable" /></v-col>
    </v-row></section>
    <section class="create-section" aria-labelledby="pricing-heading"><h2 id="pricing-heading">Pricing and inventory</h2><v-row dense>
      <v-col cols="12" md="6">
        <label class="field-label" for="create-price">Price in Philippine pesos</label>
        <v-text-field
          v-model.number="form.price"
          id="create-price"
          placeholder="0.00"
          type="number"
          variant="outlined"
          density="comfortable"
          prefix="₱"
          :hint="formattedPrice ? `PHP ${formattedPrice}` : ''"
          persistent-hint
          @blur="normalizePrice"
        />
        <div
          v-if="priceFallbackUsed"
          class="text-caption text-warning-emphasis"
        >
          Invalid price detected. Fallback applied: ₱0.00
        </div>
      </v-col>
      <v-col cols="12" md="6">
        <label class="field-label" for="create-stock">Available stock</label>
        <v-text-field
          v-model.number="form.availableQuantity"
          id="create-stock"
          placeholder="0"
          type="number"
          min="0"
          step="1"
          variant="outlined"
          density="comfortable"
          prepend-inner-icon="mdi-package-variant-closed"
        />
      </v-col>
      <v-col cols="12" md="6">
        <label class="field-label" for="create-unit">Measurement unit</label>
        <v-select
          v-model="form.measurementUnit"
          id="create-unit"
          :items="INVENTORY_UNIT_OPTIONS"
          item-title="title"
          item-value="value"
          placeholder="Choose a unit"
          variant="outlined"
          density="comfortable"
        />
      </v-col>
      <v-col cols="12" md="6">
        <label class="field-label" for="shipment-weight">Shipment weight per unit</label>
        <v-text-field
          v-model.number="form.estimatedWeightKg"
          id="shipment-weight"
          placeholder="0.00"
          type="number"
          min="0.01"
          step="0.01"
          suffix="kg"
          variant="outlined"
          density="comfortable"
          hint="Used only for delivery capacity and pricing."
          persistent-hint
        />
      </v-col>
    </v-row></section>

    <section class="create-section create-locality" aria-labelledby="locality-heading">
      <div class="map-header">
        <h2 id="locality-heading">Public pickup locality</h2>
        <div v-if="locationError" class="text-caption text-error">
          {{ locationError }}
        </div>
      </div>
      <p class="text-body-2 text-medium-emphasis">
        Choose the city or municipality only. Siklo does not collect or publish device GPS or a home address.
      </p>
      <v-row dense>
        <v-col cols="12" md="7">
          <label class="field-label" for="create-locality">City or municipality (optional)</label>
          <v-select
            :model-value="selectedMarketplaceLocalityValue"
            id="create-locality"
            :items="marketplaceLocalitySelectOptions"
            placeholder="Choose a verified locality"
            variant="outlined"
            density="comfortable"
            @update:model-value="selectMarketplaceLocality"
          />
        </v-col>
        <v-col cols="12" md="5">
          <p v-if="selectedMarketplaceLocality" class="text-body-2 mb-0">
            Selected locality: {{ selectedMarketplaceLocality.localityType }} in {{ selectedMarketplaceLocality.province }}
          </p>
          <p v-else class="text-body-2 text-medium-emphasis mb-0">
            Select a supported city or municipality to share its general area. If yours is not listed, leave this optional location private.
          </p>
        </v-col>
      </v-row>
      <v-checkbox
        v-model="pickupConsent"
        :disabled="!selectedPublicLocality"
        color="primary"
        hide-details
        label="I agree to show this city/municipality on this listing to marketplace visitors."
      />
      <div v-if="selectedPublicLocality" class="text-caption text-medium-emphasis mt-2">
        The map uses a generalized locality center only where Siklo has a verified map reference; this is not your pickup address.
      </div>
    </section>

    </div>

    <div class="create-actions d-flex justify-end ga-2">
      <v-btn variant="text" :disabled="isSubmitting" @click="resetForm">
        Clear
      </v-btn>
      <v-btn
        color="primary"
        variant="flat"
        :loading="isSubmitting"
        @click="createListing"
      >
        Create Listing
      </v-btn>
    </div>
  </div>
</template>

<style scoped>
.seller-create-panel { display: grid; grid-template-columns: minmax(0, 1.85fr) minmax(285px, 1fr); grid-template-areas: "form preview" "actions preview"; align-items: start; gap: 0 24px; max-width: 1320px; }
.create-kicker { margin: 0; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .1em; }
.create-form-column { grid-area: form; min-width: 0; }
.create-preview-column { grid-area: preview; min-width: 0; display: grid; align-content: start; gap: 18px; }
.create-section { padding: 20px 22px 6px; margin-bottom: 18px; border: 1px solid rgba(var(--v-theme-on-surface), .14); border-radius: 3px; background: rgb(var(--v-theme-surface)); }
.create-section h2, .create-side-section h2 { margin: 0 0 18px; font: 400 22px/1.2 Georgia, serif; }
.create-side-section { padding: 18px; border: 1px solid rgba(var(--v-theme-on-surface), .14); border-radius: 3px; background: rgb(var(--v-theme-surface)); }
.create-side-section h2 { font-size: 20px; margin-bottom: 12px; }
.field-label { display: block; margin: 0 0 6px; font-size: 12px; font-weight: 700; color: rgb(var(--v-theme-on-surface)); }
.create-locality { padding-bottom: 18px; }
.create-locality .map-header { display: flex; align-items: start; justify-content: space-between; gap: 16px; }
.create-locality p { font-size: 12px; line-height: 1.5; }
.create-locality :deep(.v-checkbox .v-label) { font-size: 12px; line-height: 1.4; opacity: 1; }
.draft-preview { min-width: 0; border: 1px solid rgba(var(--v-theme-on-surface), .14); border-radius: 3px; background: rgb(var(--v-theme-surface)); }
.draft-preview > p { padding: 12px 15px; border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12); }
.draft-photo { display: grid; place-items: center; height: 174px; background: rgba(var(--v-theme-primary), .06); color: rgb(var(--v-theme-primary)); }
.draft-photo img { width: 100%; height: 100%; object-fit: cover; }
.draft-details { display: flex; flex-direction: column; gap: 5px; padding: 14px 16px 16px; }
.draft-details > small, .draft-details > span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; }
.draft-details > strong { min-height: 24px; font-size: 15px; line-height: 1.35; overflow-wrap: anywhere; }
.draft-details p { margin: 9px 0 0; font-weight: 800; color: rgb(var(--v-theme-on-surface)); }
.draft-details p small { font-weight: 400; color: rgb(var(--v-theme-on-surface-variant)); }
.create-actions { grid-area: actions; justify-content: flex-end; padding: 12px 0 28px; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); }
.seller-create-panel :deep(.v-field) { border-radius: 3px; }
.seller-create-panel :deep(.v-field--focused .v-field__outline) { color: rgb(var(--v-theme-primary)); }
.seller-create-panel :deep(.v-btn) { min-height: 44px; text-transform: none; letter-spacing: 0; }
@media (max-width: 960px) { .seller-create-panel { grid-template-columns: minmax(0, 1fr); grid-template-areas: "preview" "form" "actions"; } .create-preview-column { grid-template-columns: repeat(2, minmax(0, 1fr)); margin-bottom: 18px; } .create-preview-column > :not(.create-side-section):not(.draft-preview) { grid-column: 1 / -1; } }
@media (max-width: 600px) { .create-section { padding: 16px 15px 2px; } .create-preview-column { grid-template-columns: minmax(0, 1fr); } .draft-photo { height: 150px; } .create-actions { padding-bottom: 16px; } }
</style>
