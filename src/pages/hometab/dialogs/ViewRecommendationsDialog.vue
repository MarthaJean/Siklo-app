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
          <p v-if="isRepresentativeDemoImage(recommendation.image_url)" class="pd-image-caption">Illustrative product image</p>
        </div>
        <div class="pd-info">
          <div class="pd-topline">
            <span class="pd-eyebrow">MARKETPLACE GOOD</span>
            <v-btn icon="mdi-close" variant="text" size="small" aria-label="Close product details" class="pd-close" @click="close" />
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
            <p v-if="recommendation.availableQuantity !== null && recommendation.availableQuantity !== undefined"><v-icon icon="mdi-package-variant-closed" size="18" aria-hidden="true" />{{ stockLabel }}</p>
            <p v-else><v-icon icon="mdi-package-variant-closed" size="18" aria-hidden="true" />Availability unverified</p>
            <p v-if="recommendation.locality"><v-icon icon="mdi-map-marker-outline" size="18" aria-hidden="true" />{{ recommendation.locality }} <span class="pd-qualifier">· Public locality</span></p>
            <p v-if="distanceFactLabel"><v-icon icon="mdi-map-marker-distance" size="18" aria-hidden="true" />{{ distanceFactLabel }}</p>
            <p v-if="recommendation.seller"><v-icon icon="mdi-account-outline" size="18" aria-hidden="true" />{{ recommendation.seller }}</p>
            <p v-if="hasReviews"><v-icon icon="mdi-star-outline" size="18" aria-hidden="true" />{{ recommendation.rating }} · {{ reviewLabel }}</p>
          </div>
          <div v-if="recommendation.subtitle" class="pd-description">
            <h3>About this good</h3>
            <p>{{ recommendation.subtitle }}</p>
          </div>
          <v-alert v-if="recommendation.purchaseEligible !== true" type="warning" variant="tonal" density="compact" class="pd-alert" icon="mdi-information-outline">
            {{ recommendation.purchaseMessage || "Purchase availability could not be verified. You can still ask the supplier about this good." }}
          </v-alert>
          <div class="pd-actions">
            <v-btn color="primary" variant="flat" prepend-icon="mdi-cart-outline" :disabled="recommendation.price == null || recommendation.purchaseEligible !== true || recommendation.availableQuantity === 0" :title="addToCartTitle" @click="$emit('add-to-cart', recommendation)">Add to Cart</v-btn>
            <v-btn color="primary" variant="outlined" prepend-icon="mdi-chat-outline" @click="$emit('chat', recommendation)">Chat with Supplier</v-btn>
          </div>
          <p v-if="recommendation.price == null" class="pd-note">No price is listed yet. Ask the supplier about pricing.</p>
        </div>
      </div>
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
    </v-card>
  </v-dialog>
</template><script setup lang="ts">
import { computed } from "vue";
import { useDisplay } from "vuetify";
import type { RecommendationItem } from "@/pages/hometab/data/recommendationsData";
import { formatPricePhp } from "@/pages/hometab/utils/helpers";
import { isRepresentativeDemoImage } from "@/utils/demoProductImages";
import ProductLocationMap from "@/pages/hometab/components/ProductLocationMap.vue";
import { formatApproximateDistance } from "@/utils/proximity";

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
const isMobile = computed(() => width.value < 800);

const model = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit("update:modelValue", value),
});

const close = () => {
  emit("update:modelValue", false);
};

const hasReviews = computed(() => (props.recommendation?.reviews || 0) > 0);

const reviewLabel = computed(() => {
  const count = props.recommendation?.reviews || 0;
  if (!count) return "No ratings yet";
  return `${count} ${count === 1 ? "review" : "reviews"}`;
});

const addToCartTitle = computed(() => {
  if (props.recommendation?.price == null) {
    return "A listed price is required before adding to cart";
  }
  if (props.recommendation.purchaseEligible !== true) {
    return props.recommendation.purchaseMessage || "This product is unavailable for purchase";
  }
  return undefined;
});

const stockLabel = computed(() => {
  const quantity = props.recommendation?.availableQuantity;
  if (quantity === null || quantity === undefined) return "Stock unavailable";
  const unit = props.recommendation?.measurementUnit || "unit";
  return `${quantity} ${quantity === 1 ? unit : `${unit}s`} available`;
});

const resolvedListingId = computed<number | null>(() => {
  if (typeof props.recommendation?.listingId === "number") {
    return props.recommendation.listingId;
  }
  const match = props.recommendation?.id?.match(/^listing-(\d+)$/);
  return match ? Number(match[1]) : null;
});

const distanceFactLabel = computed(() =>
  formatApproximateDistance(props.recommendation?.approximateDistanceKm),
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
.pd-eyebrow { color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .12em; }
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
.pd-description { margin: 18px 0 20px; }
.pd-description h3 { margin: 0 0 6px; font-size: 13px; font-weight: 700; }
.pd-description p { margin: 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 14px; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
.pd-alert { margin-bottom: 16px; border-radius: 3px; }
.pd-actions { display: flex; gap: 9px; margin-top: auto; }
.pd-actions .v-btn { flex: 1 1 0; min-width: 0; min-height: 44px; height: auto; padding: 8px 10px; border-radius: 3px; }
.pd-actions :deep(.v-btn__content) { white-space: normal; text-align: center; }
.pd-note { margin: 9px 0 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
@media (max-width: 959px) {
  .product-detail-card { max-height: 100dvh; border-radius: 0 !important; }
  .pd-layout { grid-template-columns: 1fr; }
  .pd-media { min-height: 0; height: min(34dvh, 290px); }
  .pd-info { padding: 14px 18px 22px; }
  .pd-meta { margin-top: 6px; }
  .pd-title { font-size: 29px; }
  .pd-actions { flex-wrap: wrap; }
  .pd-actions .v-btn { flex-basis: 100%; }
}
</style>
