<template>
  <v-dialog v-model="model" :max-width="isMobile ? undefined : 920" :fullscreen="isMobile" scrollable>
    <v-card v-if="recommendation" class="product-detail-card">
      <div class="pd-layout">
        <div class="pd-media">
          <div class="pd-media-visual">
            <v-img v-if="recommendation.image_url" :src="recommendation.image_url" :alt="recommendation.title" cover class="pd-media-image">
              <template #error><div class="pd-media-placeholder"><v-icon icon="mdi-image-off-outline" size="40" /></div></template>
            </v-img>
            <div v-else class="pd-media-placeholder"><v-icon icon="mdi-leaf" size="40" /></div>
          </div>
          <p v-if="isRepresentativeDemoImage(recommendation.image_url)" class="pd-image-caption">
            {{ t("marketplace.illustrativeImage") }}
          </p>
        </div>
        <div class="pd-info">
          <div class="pd-topline">
            <span class="pd-eyebrow">{{ t("marketplace.marketplaceGood") }}</span>
            <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('common.close')" class="pd-close" @click="close" />
          </div>
          <div class="pd-meta">
            <span v-if="recommendation.tag">{{ recommendation.tag }}</span>
            <span v-if="recommendation.quality">{{ recommendation.quality }}</span>
          </div>
          <h2 class="pd-title">{{ recommendation.title }}</h2>
          <div class="pd-price-line">
            <strong class="pd-price">{{ formatPricePhp(recommendation.price ?? null) }}</strong>
            <span v-if="recommendation.measurementUnit" class="pd-unit">/ {{ recommendation.measurementUnit }}</span>
          </div>
          <div class="pd-facts">
            <p v-if="recommendation.availableQuantity !== null && recommendation.availableQuantity !== undefined">
              <v-icon icon="mdi-package-variant-closed" size="18" aria-hidden="true" />{{ stockLabel }}
            </p>
            <p v-else>
              <v-icon icon="mdi-package-variant-closed" size="18" aria-hidden="true" />{{ t("marketplace.availabilityUnverified") }}
            </p>
            <p v-if="recommendation.locality">
              <v-icon icon="mdi-map-marker-outline" size="18" aria-hidden="true" />
              {{ recommendation.locality }}
              <span class="pd-qualifier">· {{ t("location.publicLocalityQualifier") }}</span>
            </p>
            <p v-if="distanceFactLabel">
              <v-icon icon="mdi-map-marker-distance" size="18" aria-hidden="true" />{{ distanceFactLabel }}
            </p>
            <p v-if="recommendation.seller">
              <v-icon icon="mdi-account-outline" size="18" aria-hidden="true" />{{ recommendation.seller }}
            </p>
            <p>
              <v-icon
                :icon="liveRatingSummary.rating_count > 0 ? 'mdi-star' : 'mdi-star-outline'"
                size="18"
                aria-hidden="true"
                :class="{ 'pd-star-filled': liveRatingSummary.rating_count > 0 }"
              />
              {{ ratingFactLabel }}
            </p>
          </div>
          <div v-if="recommendation.subtitle" class="pd-description">
            <h3>{{ t("marketplace.aboutThisGood") }}</h3>
            <p>{{ recommendation.subtitle }}</p>
            <UgcTranslateButton :text="recommendation.subtitle" content-type="product" compact />
          </div>
          <v-alert v-if="recommendation.purchaseEligible !== true" type="warning" variant="tonal" density="compact" class="pd-alert" icon="mdi-information-outline">
            {{ recommendation.purchaseMessage || t("marketplace.purchaseUnavailable") }}
          </v-alert>
          <div class="pd-actions">
            <v-btn color="primary" variant="flat" class="text-white" prepend-icon="mdi-cart-outline" :disabled="recommendation.price == null || recommendation.purchaseEligible !== true || recommendation.availableQuantity === 0" :title="addToCartTitle" @click="$emit('add-to-cart', recommendation)">
              {{ t("marketplace.addToCart") }}
            </v-btn>
            <v-btn color="primary" variant="outlined" prepend-icon="mdi-chat-outline" @click="$emit('chat', recommendation)">
              {{ t("marketplace.chatWithSupplier") }}
            </v-btn>
          </div>
          <p v-if="recommendation.price == null" class="pd-note">{{ t("marketplace.noPriceNote") }}</p>
        </div>
      </div>

      <!-- Detailed Public Pickup Location Section (Enhancement A) -->
      <section v-if="pickupDetails" class="pd-pickup-details" aria-labelledby="pd-pickup-heading">
        <div class="pd-pickup-header">
          <div>
            <p class="pd-pickup-kicker">{{ t("location.publicLocalityQualifier") }}</p>
            <h3 id="pd-pickup-heading">{{ t("location.pickupLocationDetailsHeading") }}</h3>
          </div>
          <span class="pd-precision-pill">{{ pickupPrecisionLabel }}</span>
        </div>
        <dl class="pd-pickup-grid">
          <div v-if="pickupDetails.pickup_place_name" class="pd-pickup-item">
            <dt>{{ t("location.pickupPointLabel") }}</dt>
            <dd>{{ pickupDetails.pickup_place_name }}</dd>
          </div>
          <div v-if="formattedPickupAddress" class="pd-pickup-item pd-pickup-item--wide">
            <dt>{{ t("location.publicAddressLabel") }}</dt>
            <dd>{{ formattedPickupAddress }}</dd>
          </div>
          <div v-if="pickupDetails.pickup_landmark" class="pd-pickup-item pd-pickup-item--wide">
            <dt>{{ t("location.landmarkLabel") }}</dt>
            <dd>{{ pickupDetails.pickup_landmark }}</dd>
          </div>
          <div v-if="pickupDetails.pickup_instructions" class="pd-pickup-item pd-pickup-item--wide">
            <dt>{{ t("location.instructionsLabel") }}</dt>
            <dd>
              <span>{{ pickupDetails.pickup_instructions }}</span>
              <UgcTranslateButton :text="pickupDetails.pickup_instructions" content-type="pickup" compact />
            </dd>
          </div>
        </dl>
      </section>

      <ProductLocationMap
        v-if="model"
        :listing-id="resolvedListingId"
        :seller-id="recommendation.sellerId ?? null"
        :locality="recommendation.locality ?? null"
        :origin-latitude="recommendation.originLatitude ?? null"
        :origin-longitude="recommendation.originLongitude ?? null"
        :approximate-distance-km="recommendation.approximateDistanceKm ?? null"
        @set-location="$emit('set-location')"
      />

      <!-- Verified Buyer Product Ratings & Reviews Section (Enhancement C) -->
      <ProductRatingsSection v-if="model && resolvedListingId" :listing-id="resolvedListingId" />
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useDisplay } from "vuetify";
import type { RecommendationItem } from "@/pages/hometab/data/recommendationsData";
import { formatPricePhp } from "@/pages/hometab/utils/helpers";
import { isRepresentativeDemoImage } from "@/utils/demoProductImages";
import ProductLocationMap from "@/pages/hometab/components/ProductLocationMap.vue";
import ProductRatingsSection from "@/components/ratings/ProductRatingsSection.vue";
import UgcTranslateButton from "@/components/common/UgcTranslateButton.vue";
import { useProductRatingsStore } from "@/stores/productRatings";
import { tx, useI18n } from "@/stores/locale";
import { formatDetailedPickupAddress } from "@/utils/listingPickupLocation";

type Props = {
  modelValue: boolean;
  recommendation?: RecommendationItem | null;
};

const props = withDefaults(defineProps<Props>(), {
  modelValue: false,
  recommendation: null,
});

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  "add-to-cart": [recommendation: RecommendationItem];
  chat: [recommendation: RecommendationItem];
  "set-location": [];
}>();

const { width } = useDisplay();
const ratingsStore = useProductRatingsStore();
const { t, distanceText, ratingSummaryText } = useI18n();
const isMobile = computed(() => width.value < 800);

const model = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit("update:modelValue", value),
});

const close = () => {
  emit("update:modelValue", false);
};

const resolvedListingId = computed<number | null>(() => {
  if (typeof props.recommendation?.listingId === "number") {
    return props.recommendation.listingId;
  }
  const match = props.recommendation?.id?.match(/^listing-(\d+)$/);
  return match ? Number(match[1]) : null;
});

const liveRatingSummary = computed(() => ratingsStore.getSummary(resolvedListingId.value));

const ratingFactLabel = computed(() =>
  ratingSummaryText(
    liveRatingSummary.value.average_rating,
    liveRatingSummary.value.rating_count,
  ),
);

const pickupDetails = computed(() => props.recommendation?.pickupDetails ?? null);

const formattedPickupAddress = computed(() =>
  pickupDetails.value ? formatDetailedPickupAddress(pickupDetails.value) : "",
);

const pickupPrecisionLabel = computed(() => {
  const prec = pickupDetails.value?.location_precision;
  if (prec === "confirmed_pin") return t("location.precisionConfirmedPin");
  if (prec === "barangay" || pickupDetails.value?.pickup_barangay) {
    return t("location.precisionBarangay");
  }
  return t("location.precisionLocality");
});

const addToCartTitle = computed(() => {
  if (props.recommendation?.price == null) {
    return t("marketplace.noPriceNote");
  }
  if (props.recommendation.purchaseEligible !== true) {
    return props.recommendation.purchaseMessage || t("marketplace.purchaseUnavailable");
  }
  return undefined;
});

const stockLabel = computed(() => {
  const quantity = props.recommendation?.availableQuantity;
  if (quantity === null || quantity === undefined) return t("marketplace.availabilityUnverified");
  const unit = props.recommendation?.measurementUnit || "unit";
  const unitText = quantity === 1 ? unit : `${unit}s`;
  return t("marketplace.availableStock", { count: quantity, unit: tx(unitText) });
});

const distanceFactLabel = computed(() =>
  distanceText(props.recommendation?.approximateDistanceKm),
);
</script>

<style scoped>
.product-detail-card { max-height: calc(100dvh - 48px); overflow-y: auto; border-radius: 3px !important; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); }
.pd-layout { display: grid; grid-template-columns: minmax(0, 43%) minmax(0, 57%); min-width: 0; }
.pd-media { display: flex; flex-direction: column; min-width: 0; min-height: 360px; background: rgb(var(--v-theme-surface-variant)); }
.pd-media-visual { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
.pd-media-image { width: 100%; height: 100%; }
.pd-image-caption { flex: 0 0 auto; margin: 0; padding: 6px 12px 8px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; line-height: 1.3; }
.pd-media-placeholder { display: grid; place-items: center; width: 100%; height: 100%; color: rgb(var(--v-theme-on-surface-variant)); }
.pd-info { display: flex; flex-direction: column; min-width: 0; padding: 24px 28px 26px; }
.pd-topline { display: flex; align-items: center; justify-content: space-between; min-height: 34px; }
.pd-eyebrow { color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
.pd-close { flex: none; }
.pd-meta { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 14px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em; }
.pd-meta span + span::before { content: '·'; margin-right: 9px; }
.pd-title { margin: 9px 0 12px; overflow-wrap: anywhere; font-family: Georgia, serif; font-size: clamp(28px, 2.7vw, 38px); font-weight: 500; line-height: 1.16; }
.pd-price-line { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; margin-bottom: 19px; }
.pd-price { color: rgb(var(--v-theme-primary)); font-size: 27px; line-height: 1.2; }
.pd-unit, .pd-qualifier { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; font-weight: 400; }
.pd-facts { padding: 12px 0; border-top: 1px solid rgba(var(--v-theme-on-surface), .13); border-bottom: 1px solid rgba(var(--v-theme-on-surface), .13); }
.pd-facts p { display: flex; align-items: center; gap: 8px; margin: 6px 0; font-size: 13px; line-height: 1.45; }
.pd-facts .v-icon { flex: none; color: rgb(var(--v-theme-primary)); }
.pd-facts .pd-star-filled { color: #c78b1b; }
.pd-description { margin: 18px 0 20px; }
.pd-description h3 { margin: 0 0 6px; font-size: 13px; font-weight: 700; }
.pd-description p { margin: 0; font-size: 13.5px; line-height: 1.55; }
.pd-alert { margin-bottom: 16px; }
.pd-actions { display: flex; flex-wrap: wrap; gap: 10px; }
.pd-note { margin: 10px 0 0; font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.pd-pickup-details { padding: 18px 28px; border-top: 1px solid rgba(var(--v-theme-on-surface), .14); background: rgba(var(--v-theme-surface-variant), .18); }
.pd-pickup-header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.pd-pickup-kicker { margin: 0; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
.pd-pickup-header h3 { margin: 3px 0 0; font: 400 20px/1.2 Georgia, serif; }
.pd-precision-pill { padding: 3px 8px; border: 1px solid rgba(var(--v-theme-primary), .35); border-radius: 2px; background: rgba(var(--v-theme-primary), .08); color: rgb(var(--v-theme-primary)); font-size: 11px; font-weight: 700; }
.pd-pickup-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; margin: 0; }
.pd-pickup-item { padding: 9px 12px; border: 1px solid rgba(var(--v-theme-on-surface), .12); border-radius: 3px; background: rgb(var(--v-theme-surface)); }
.pd-pickup-item--wide { grid-column: 1 / -1; }
.pd-pickup-item dt { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: rgb(var(--v-theme-on-surface-variant)); }
.pd-pickup-item dd { margin: 3px 0 0; font-size: 13px; line-height: 1.45; overflow-wrap: anywhere; }
@media (max-width: 799px) { .pd-layout { grid-template-columns: minmax(0, 1fr); } .pd-media { min-height: 220px; max-height: 280px; } .pd-info { padding: 18px 16px 20px; } .pd-pickup-details { padding: 16px; } .pd-pickup-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
