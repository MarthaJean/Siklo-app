<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useToast } from "vue-toastification";
import { useAuthUserStore } from "@/stores/authUser";
import { useProductRatingsStore } from "@/stores/productRatings";
import { useI18n } from "@/stores/locale";
import {
  MAX_RATING_COMMENT_LENGTH,
  type BuyerOwnRating,
} from "@/services/productRatingsCore";

const props = defineProps<{
  modelValue: boolean;
  listingId: number | null;
  orderId: string | null;
  productTitle: string;
  productImage?: string | null;
  existingRating?: BuyerOwnRating | null;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  saved: [rating: BuyerOwnRating];
}>();

const toast = useToast();
const authStore = useAuthUserStore();
const ratingsStore = useProductRatingsStore();
const { t } = useI18n();

const selectedStars = ref(0);
const hoverStars = ref(0);
const comment = ref("");
const saving = ref(false);
const errorMessage = ref("");

const open = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v),
});

const isEditMode = computed(() => Boolean(props.existingRating));

const starDescriptions = computed(() => [
  t("ratings.star1"),
  t("ratings.star2"),
  t("ratings.star3"),
  t("ratings.star4"),
  t("ratings.star5"),
]);

const activeStarCount = computed(() => hoverStars.value || selectedStars.value);
const activeStarCaption = computed(() =>
  activeStarCount.value >= 1 && activeStarCount.value <= 5
    ? starDescriptions.value[activeStarCount.value - 1]
    : t("ratings.selectStarsLabel"),
);

watch(
  () => [props.modelValue, props.existingRating] as const,
  ([isOpen, existing]) => {
    if (isOpen) {
      selectedStars.value = existing?.rating ?? 0;
      hoverStars.value = 0;
      comment.value = existing?.comment ?? "";
      errorMessage.value = "";
    }
  },
  { immediate: true },
);

const submit = async () => {
  if (saving.value) return;
  errorMessage.value = "";

  if (selectedStars.value < 1 || selectedStars.value > 5) {
    errorMessage.value = t("ratings.errSelectStar");
    return;
  }
  const buyerId = authStore.userData?.id;
  if (!buyerId || !props.listingId || !props.orderId) {
    errorMessage.value = t("ratings.errIneligible");
    return;
  }

  saving.value = true;
  try {
    const saved = await ratingsStore.saveRating({
      buyerId,
      listingId: props.listingId,
      orderId: props.orderId,
      rating: selectedStars.value,
      comment: comment.value.trim() || null,
    });
    toast.success(isEditMode.value ? t("ratings.updateSuccess") : t("ratings.submitSuccess"));
    emit("saved", saved);
    open.value = false;
  } catch (cause) {
    errorMessage.value =
      cause instanceof Error && cause.message ? cause.message : t("ratings.errSubmitFailed");
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <v-dialog v-model="open" max-width="500" :persistent="saving">
    <v-card class="rate-dialog-card">
      <header class="rd-header">
        <div>
          <p class="rd-kicker">{{ t("ratings.dialogKicker") }}</p>
          <h2>{{ isEditMode ? t("ratings.dialogEditTitle") : t("ratings.dialogTitle") }}</h2>
        </div>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          :disabled="saving"
          :aria-label="t('common.close')"
          @click="open = false"
        />
      </header>

      <v-divider />

      <div class="rd-body">
        <div class="rd-product-row">
          <div class="rd-thumb">
            <v-img v-if="productImage" :src="productImage" :alt="productTitle" cover />
            <v-icon v-else icon="mdi-package-variant-closed" size="24" aria-hidden="true" />
          </div>
          <div class="rd-product-copy">
            <strong>{{ productTitle }}</strong>
            <span class="rd-verified-pill">
              <v-icon icon="mdi-check-decagram" size="13" aria-hidden="true" />
              {{ t("ratings.verifiedPurchase") }}
            </span>
          </div>
        </div>

        <div class="rd-stars-block">
          <div
            class="rd-stars-row"
            role="radiogroup"
            :aria-label="t('ratings.selectStarsLabel')"
          >
            <button
              v-for="star in 5"
              :key="star"
              type="button"
              role="radio"
              class="rd-star-btn"
              :class="{ 'rd-star-btn--active': star <= activeStarCount }"
              :aria-checked="selectedStars === star"
              :aria-label="starDescriptions[star - 1]"
              :disabled="saving"
              @mouseenter="hoverStars = star"
              @mouseleave="hoverStars = 0"
              @click="selectedStars = star"
            >
              <v-icon
                :icon="star <= activeStarCount ? 'mdi-star' : 'mdi-star-outline'"
                size="34"
                aria-hidden="true"
              />
            </button>
          </div>
          <p class="rd-star-caption">{{ activeStarCaption }}</p>
        </div>

        <v-textarea
          v-model="comment"
          :label="t('ratings.commentLabel')"
          :placeholder="t('ratings.commentPlaceholder')"
          variant="outlined"
          density="comfortable"
          rows="3"
          :maxlength="MAX_RATING_COMMENT_LENGTH"
          counter
          :disabled="saving"
          hide-details="auto"
        />

        <v-alert
          v-if="errorMessage"
          type="error"
          variant="tonal"
          density="compact"
          class="mt-3"
          role="alert"
        >
          {{ errorMessage }}
        </v-alert>
      </div>

      <v-divider />

      <footer class="rd-actions">
        <v-btn variant="text" :disabled="saving" @click="open = false">
          {{ t("common.cancel") }}
        </v-btn>
        <v-btn
          color="primary"
          variant="flat"
          class="text-white"
          :loading="saving"
          :disabled="selectedStars < 1"
          prepend-icon="mdi-star-check-outline"
          @click="submit"
        >
          {{ isEditMode ? t("ratings.updateRating") : t("ratings.submitRating") }}
        </v-btn>
      </footer>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.rate-dialog-card {
  border-radius: 4px !important;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}

.rd-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 12px;
}

.rd-kicker {
  margin: 0 0 4px;
  color: rgb(var(--v-theme-primary));
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.rd-header h2 {
  margin: 0;
  font: 400 22px/1.2 Georgia, serif;
}

.rd-body {
  display: grid;
  gap: 16px;
  padding: 18px 20px;
}

.rd-product-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 3px;
  background: rgba(var(--v-theme-surface-variant), 0.35);
}

.rd-thumb {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: none;
  overflow: hidden;
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-primary));
}

.rd-thumb .v-img {
  width: 100%;
  height: 100%;
}

.rd-product-copy {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.rd-product-copy strong {
  font-size: 14px;
  line-height: 1.3;
}

.rd-verified-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  width: fit-content;
  color: rgb(var(--v-theme-primary));
  font-size: 11.5px;
  font-weight: 700;
}

.rd-stars-block {
  text-align: center;
}

.rd-stars-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rd-star-btn {
  display: grid;
  place-items: center;
  padding: 4px;
  border: 0;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.32);
  cursor: pointer;
  transition: transform 0.12s ease, color 0.12s ease;
}

.rd-star-btn:hover {
  transform: scale(1.1);
}

.rd-star-btn--active {
  color: #c78b1b;
}

.rd-star-caption {
  margin: 6px 0 0;
  font-size: 12.5px;
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface-variant));
}

.rd-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
}
</style>
