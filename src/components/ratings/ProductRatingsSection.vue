<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { useProductRatingsStore } from "@/stores/productRatings";
import { useI18n } from "@/stores/locale";
import UgcTranslateButton from "@/components/common/UgcTranslateButton.vue";
import type { RatingDistribution } from "@/services/productRatingsCore";

const props = withDefaults(
  defineProps<{
    listingId: number | null;
    sellerReadOnly?: boolean;
  }>(),
  { sellerReadOnly: false },
);

const ratingsStore = useProductRatingsStore();
const { t, formatDate } = useI18n();

const summary = computed(() => ratingsStore.getSummary(props.listingId));
const reviews = computed(() =>
  props.listingId ? ratingsStore.reviewsByListingId[props.listingId] ?? [] : [],
);
const loading = computed(() => ratingsStore.loadingReviews);

const starBuckets: Array<keyof RatingDistribution> = ["5", "4", "3", "2", "1"];

const bucketPercent = (bucket: keyof RatingDistribution): number => {
  const total = summary.value.rating_count;
  if (!total) return 0;
  return Math.round(((summary.value.distribution[bucket] || 0) / total) * 100);
};

const ratingCountLabel = computed(() => {
  const count = summary.value.rating_count;
  if (!count) return t("ratings.noRatingsYet");
  return count === 1
    ? t("ratings.ratingCount", { count })
    : t("ratings.ratingsCount", { count });
});

const fetchReviews = async () => {
  if (!props.listingId) return;
  await ratingsStore.loadListingReviews(props.listingId).catch(() => undefined);
};

onMounted(() => {
  void fetchReviews();
});

watch(
  () => props.listingId,
  () => {
    void fetchReviews();
  },
);
</script>

<template>
  <section class="prs-section" aria-labelledby="prs-heading">
    <div class="prs-header">
      <div>
        <p class="prs-kicker">{{ t("ratings.verifiedPurchase") }}</p>
        <h3 id="prs-heading">
          {{ sellerReadOnly ? t("ratings.sellerReviewsTitle") : t("ratings.title") }}
        </h3>
      </div>
    </div>

    <p v-if="sellerReadOnly" class="prs-readonly-note">
      <v-icon icon="mdi-shield-check-outline" size="15" aria-hidden="true" />
      {{ t("ratings.sellerReadOnlyNote") }}
    </p>

    <div class="prs-overview">
      <div class="prs-score-box">
        <strong class="prs-average">
          {{ summary.rating_count > 0 ? summary.average_rating.toFixed(1) : "—" }}
        </strong>
        <div class="prs-stars" aria-hidden="true">
          <v-icon
            v-for="star in 5"
            :key="star"
            :icon="
              summary.rating_count > 0 && star <= Math.round(summary.average_rating)
                ? 'mdi-star'
                : 'mdi-star-outline'
            "
            size="17"
            class="prs-star-icon"
          />
        </div>
        <span class="prs-count">{{ ratingCountLabel }}</span>
      </div>

      <div class="prs-bars">
        <div v-for="bucket in starBuckets" :key="bucket" class="prs-bar-row">
          <span class="prs-bar-label">{{ bucket }} ★</span>
          <div class="prs-bar-track" aria-hidden="true">
            <div class="prs-bar-fill" :style="{ width: `${bucketPercent(bucket)}%` }" />
          </div>
          <span class="prs-bar-count">{{ summary.distribution[bucket] || 0 }}</span>
        </div>
      </div>
    </div>

    <div v-if="loading && !reviews.length" class="prs-loading">
      <v-progress-circular indeterminate size="18" width="2" />
      <span>{{ t("common.loading") }}</span>
    </div>

    <div v-else-if="!reviews.length" class="prs-empty">
      <v-icon icon="mdi-star-outline" size="22" aria-hidden="true" />
      <p>{{ t("ratings.emptyReviews") }}</p>
    </div>

    <ul v-else class="prs-review-list">
      <li v-for="review in reviews" :key="review.id" class="prs-review-item">
        <div class="prs-review-top">
          <div class="prs-reviewer">
            <strong>{{ review.reviewer_name || t("ratings.anonymousBuyer") }}</strong>
            <span class="prs-verified-tag">
              <v-icon icon="mdi-check-decagram" size="13" aria-hidden="true" />
              {{ t("ratings.verifiedPurchase") }}
            </span>
          </div>
          <span class="prs-date">{{ formatDate(review.updated_at || review.created_at) }}</span>
        </div>
        <div class="prs-review-stars" :aria-label="t('ratings.starsCountLabel', { stars: review.rating })">
          <v-icon
            v-for="s in 5"
            :key="s"
            :icon="s <= review.rating ? 'mdi-star' : 'mdi-star-outline'"
            size="15"
            class="prs-star-icon"
            aria-hidden="true"
          />
        </div>
        <p v-if="review.comment" class="prs-review-comment">{{ review.comment }}</p>
        <UgcTranslateButton
          v-if="review.comment"
          :text="review.comment"
          content-type="review"
          compact
        />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.prs-section {
  padding: 20px 28px 24px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.14);
}

.prs-kicker {
  margin: 0;
  color: rgb(var(--v-theme-primary));
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.prs-header h3 {
  margin: 3px 0 0;
  font: 400 22px/1.2 Georgia, serif;
}

.prs-readonly-note {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: 3px;
  background: rgba(var(--v-theme-primary), 0.08);
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface));
}

.prs-overview {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 18px;
  align-items: center;
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 3px;
  background: rgba(var(--v-theme-surface-variant), 0.25);
}

.prs-score-box {
  display: grid;
  justify-items: center;
  gap: 3px;
}

.prs-average {
  font-size: 32px;
  line-height: 1;
  font-weight: 800;
  color: rgb(var(--v-theme-on-surface));
}

.prs-stars,
.prs-review-stars {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.prs-star-icon {
  color: #c78b1b;
}

.prs-count {
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.prs-bars {
  display: grid;
  gap: 5px;
}

.prs-bar-row {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) 28px;
  align-items: center;
  gap: 8px;
  font-size: 11.5px;
}

.prs-bar-label,
.prs-bar-count {
  color: rgb(var(--v-theme-on-surface-variant));
}

.prs-bar-count {
  text-align: right;
}

.prs-bar-track {
  height: 7px;
  overflow: hidden;
  border-radius: 99px;
  background: rgba(var(--v-theme-on-surface), 0.12);
}

.prs-bar-fill {
  height: 100%;
  background: #c78b1b;
  transition: width 0.2s ease;
}

.prs-loading,
.prs-empty {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
  padding: 14px;
  border: 1px dashed rgba(var(--v-theme-on-surface), 0.18);
  border-radius: 3px;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 13px;
}

.prs-empty p {
  margin: 0;
}

.prs-review-list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: grid;
  gap: 12px;
}

.prs-review-item {
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
}

.prs-review-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.prs-reviewer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}

.prs-verified-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 2px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  font-size: 10.5px;
  font-weight: 700;
}

.prs-date {
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.prs-review-stars {
  margin-top: 5px;
}

.prs-review-comment {
  margin: 7px 0 0;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

@media (max-width: 600px) {
  .prs-section {
    padding: 16px;
  }

  .prs-overview {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
