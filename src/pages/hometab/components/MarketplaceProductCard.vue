<script setup lang="ts">
import { useI18n } from "@/stores/locale";

defineProps<{
  title: string;
  imageUrl: string | null;
  type: string | null;
  quality: string | null;
  price: string;
  unit: string | null;
  stock: string;
  available: boolean;
  reviewLabel: string;
  hasRatings?: boolean;
  layout?: "grid" | "compact";
  locality?: string;
  distanceLabel?: string | null;
  distanceUnavailable?: boolean;
}>();
defineEmits<{ (event: "open"): void }>();
const { t } = useI18n();
</script>

<template>
  <article class="product-card" :class="{ 'product-card--compact': layout === 'compact' }">
    <button type="button" class="product-open" :aria-label="$tx('View details for {name}', { name: title })" @click="$emit('open')">
      <span class="product-media">
        <v-img v-if="imageUrl" :src="imageUrl" :alt="title" cover class="product-image">
          <template #error><span class="product-placeholder"><v-icon icon="mdi-image-off" size="28" /></span></template>
        </v-img>
        <span v-else class="product-placeholder"><v-icon icon="mdi-leaf" size="28" /></span>
      </span>
      <span class="product-content">
        <span v-if="type" class="product-category">{{ type }}</span>
        <span class="product-title">{{ title }}</span>
        <span v-if="quality" class="product-quality">{{ quality }}</span>
        <span class="product-bottom">
          <span class="price-group"><span class="product-price">{{ price }}</span><span v-if="unit" class="product-unit">/ {{ unit }}</span></span>
          <v-icon icon="mdi-arrow-top-right" size="18" aria-hidden="true" />
        </span>
        <span class="product-stock" :class="{ 'product-stock--unavailable': !available }">
          <span class="stock-dot" aria-hidden="true" />{{ stock }}
        </span>
        <span
          class="product-reviews"
          :class="{ 'product-reviews--rated': hasRatings }"
        >
          <v-icon
            :icon="hasRatings ? 'mdi-star' : 'mdi-star-outline'"
            size="13"
            aria-hidden="true"
            class="review-star-icon"
          />
          {{ reviewLabel || t("ratings.noRatingsYet") }}
        </span>
        <span v-if="locality" class="product-locality"><v-icon icon="mdi-map-marker-outline" size="14" aria-hidden="true" />{{ locality }}</span>
        <span v-if="distanceLabel" class="product-distance"><v-icon icon="mdi-map-marker-distance" size="14" aria-hidden="true" />{{ distanceLabel }}</span>
        <span v-else-if="distanceUnavailable" class="product-distance product-distance--unavailable"><v-icon icon="mdi-map-marker-question-outline" size="14" aria-hidden="true" />{{ t("marketplace.distanceUnavailable") }}</span>
      </span>
    </button>
  </article>
</template>

<style scoped>
.product-card { height: 100%; background: rgb(var(--v-theme-surface)); border: 1px solid rgba(var(--v-theme-on-surface), .12); transition: border-color .18s ease, transform .18s ease; }
.product-card:hover { border-color: rgba(var(--v-theme-primary), .5); transform: translateY(-2px); }
.product-open { display: flex; flex-direction: column; width: 100%; height: 100%; padding: 0; border: 0; background: transparent; color: rgb(var(--v-theme-on-surface)); text-align: left; cursor: pointer; }
.product-open:focus-visible { outline: 3px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
.product-media { position: relative; display: block; width: 100%; aspect-ratio: 1.6; overflow: hidden; background: rgb(var(--v-theme-surface-variant)); }
.product-image { width: 100%; height: 100%; transition: transform .25s ease; }
.product-card:hover .product-image { transform: scale(1.035); }
.product-placeholder { display: grid; place-items: center; width: 100%; height: 100%; color: rgb(var(--v-theme-on-surface-variant)); background: repeating-linear-gradient(135deg, transparent 0 22px, rgba(var(--v-theme-on-surface), .025) 22px 23px), rgb(var(--v-theme-surface-variant)); }
.product-content { display: flex; flex: 1; flex-direction: column; min-width: 0; width: 100%; padding: 11px 13px 13px; }
.product-category { margin-bottom: 6px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 10px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
.product-title { display: -webkit-box; min-height: 42px; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; font-size: 15px; font-weight: 700; line-height: 1.35; }
.product-quality { overflow: hidden; margin-top: 3px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; white-space: nowrap; text-overflow: ellipsis; }
.product-bottom { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-top: auto; padding-top: 9px; }
.product-price { color: rgb(var(--v-theme-on-surface)); font-size: 20px; font-weight: 800; letter-spacing: -.04em; line-height: 1.1; }
.price-group { display: inline-flex; align-items: baseline; flex-wrap: wrap; gap: 4px; }
.product-unit { color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; font-weight: 500; }
.product-bottom .v-icon { color: rgb(var(--v-theme-primary)); }
.product-stock { display: flex; align-items: center; gap: 7px; margin-top: 9px; font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.stock-dot { width: 6px; height: 6px; border-radius: 50%; background: #4d8154; }
.product-stock--unavailable .stock-dot { background: #b87948; }
.product-reviews { display: inline-flex; align-items: center; gap: 4px; margin-top: 5px; font-size: 11px; color: rgb(var(--v-theme-on-surface-variant)); }
.product-reviews--rated { font-weight: 600; color: rgb(var(--v-theme-on-surface)); }
.product-reviews--rated .review-star-icon { color: #c78b1b; }
.product-locality { display: flex; align-items: center; gap: 3px; margin-top: 5px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 11px; line-height: 1.3; }
.product-distance { display: flex; align-items: center; gap: 4px; margin-top: 3px; color: rgb(var(--v-theme-primary)); font-size: 11.5px; font-weight: 650; line-height: 1.3; }
.product-distance--unavailable { color: rgb(var(--v-theme-on-surface-variant)); font-weight: 500; opacity: .82; }
.product-card--compact .product-open { flex-direction: row; }
.product-card--compact .product-media { flex: 0 0 35%; width: 35%; min-height: 135px; aspect-ratio: auto; }
.product-card--compact .product-content { padding: 10px 12px; }
.product-card--compact .product-title { min-height: 0; }
.product-card--compact .product-bottom { margin-top: auto; padding-top: 5px; }
.product-card--compact .product-price { font-size: 18px; }
@media (prefers-reduced-motion: reduce) { .product-card, .product-image { transition: none; } .product-card:hover, .product-card:hover .product-image { transform: none; } }
@media (max-width: 470px) {
  .product-open { flex-direction: row; }
  .product-media { flex: 0 0 38%; width: 38%; min-height: 145px; aspect-ratio: auto; }
  .product-content { padding: 10px 12px; }
  .product-title { min-height: 0; }
  .product-bottom { margin-top: auto; padding-top: 6px; }
  .product-price { font-size: 18px; }
}
</style>
