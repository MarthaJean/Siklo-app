<script setup lang="ts">
import { computed, onUnmounted, ref } from "vue";
import { useI18n } from "@/stores/locale";
import {
  generateListingSuggestions,
  type AiListingInputMode,
} from "@/services/aiListingService";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_DESCRIPTION_INPUT_LENGTH,
  MAX_IMAGE_BYTES,
  MIN_DESCRIPTION_INPUT_LENGTH,
  type AiListingSuggestion,
  type SellerListingFormValues,
} from "@/services/aiListingCore";

const props = defineProps<{
  imageFile: File | null;
  imagePreviewUrl: string | null;
  currentForm: SellerListingFormValues;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  "select-photo": [file: File];
  "apply-suggestion": [payload: { suggestion: AiListingSuggestion; overwriteExisting: boolean }];
}>();

const shortDescription = ref("");
const { t } = useI18n();
const isGenerating = ref(false);
const errorMessage = ref("");
const appliedMessage = ref("");
const suggestion = ref<AiListingSuggestion | null>(null);
const lastInputMode = ref<AiListingInputMode | null>(null);
const overwriteExisting = ref(false);
const dismissedManual = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

let activeController: AbortController | null = null;

const hasPhoto = computed(() => Boolean(props.imageFile));
const trimmedDescription = computed(() => shortDescription.value.trim());
const hasValidDescription = computed(
  () => trimmedDescription.value.length >= MIN_DESCRIPTION_INPUT_LENGTH,
);

const canGenerate = computed(
  () =>
    !props.disabled &&
    !isGenerating.value &&
    (hasPhoto.value || hasValidDescription.value),
);

const conflictingFields = computed(() => {
  if (!suggestion.value || !suggestion.value.isAgriculturalBiowaste) return [];
  const conflicts: string[] = [];
  if (props.currentForm.title.trim() && suggestion.value.title) {
    conflicts.push("title");
  }
  if (props.currentForm.type.trim() && suggestion.value.category) {
    conflicts.push("category");
  }
  if (props.currentForm.description.trim() && suggestion.value.description) {
    conflicts.push("description");
  }
  if (props.currentForm.quality.trim() && suggestion.value.quality) {
    conflicts.push("condition/quality");
  }
  if (props.currentForm.measurementUnit.trim() && suggestion.value.suggestedUnit) {
    conflicts.push("measurement unit");
  }
  return conflicts;
});

const inputModeLabel = computed(() => {
  switch (lastInputMode.value) {
    case "photo_and_description":
      return "Generated from your photo and description";
    case "photo_only":
      return "Generated from your uploaded photo";
    case "description_only":
      return "Generated from your short description";
    default:
      return "AI suggestion ready to review";
  }
});

const openPhotoPicker = () => {
  if (props.disabled || isGenerating.value) return;
  fileInputRef.value?.click();
};

const onFilePicked = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    errorMessage.value =
      "Unsupported file format. Please choose a PNG, JPG, or WEBP image.";
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    errorMessage.value =
      "Image is too large. Please upload a photo under 5 MB.";
    return;
  }
  errorMessage.value = "";
  emit("select-photo", file);
};

const runGeneration = async () => {
  if (isGenerating.value || props.disabled) return;

  errorMessage.value = "";
  appliedMessage.value = "";

  if (!hasPhoto.value && !hasValidDescription.value) {
    errorMessage.value =
      "Upload a biowaste photo or enter a short description (at least 5 characters) first.";
    return;
  }

  activeController?.abort();
  activeController = new AbortController();
  isGenerating.value = true;

  try {
    const result = await generateListingSuggestions({
      imageFile: props.imageFile,
      description: trimmedDescription.value || undefined,
      signal: activeController.signal,
    });
    suggestion.value = result.suggestion;
    lastInputMode.value = result.inputMode;
    overwriteExisting.value = false;
  } catch (err) {
    errorMessage.value =
      err instanceof Error
        ? err.message
        : "AI suggestions could not be generated. You can continue filling out the form manually.";
  } finally {
    isGenerating.value = false;
    activeController = null;
  }
};

const applySuggestions = () => {
  if (!suggestion.value || !suggestion.value.isAgriculturalBiowaste) return;
  emit("apply-suggestion", {
    suggestion: suggestion.value,
    overwriteExisting: overwriteExisting.value,
  });
  appliedMessage.value =
    "Suggestions applied to the form below. Review and edit any field before publishing.";
};

const continueManually = () => {
  activeController?.abort();
  suggestion.value = null;
  errorMessage.value = "";
  appliedMessage.value = "";
  dismissedManual.value = true;
};

const reopenAssistant = () => {
  dismissedManual.value = false;
};

const reset = () => {
  activeController?.abort();
  shortDescription.value = "";
  suggestion.value = null;
  lastInputMode.value = null;
  errorMessage.value = "";
  appliedMessage.value = "";
  overwriteExisting.value = false;
  dismissedManual.value = false;
};

defineExpose({ reset });

onUnmounted(() => {
  activeController?.abort();
});
</script>

<template>
  <section class="ai-assistant" aria-labelledby="ai-listing-heading">
    <div class="ai-header">
      <div class="ai-heading-group">
        <div class="ai-title-row">
          <v-icon icon="mdi-creation" size="20" color="primary" aria-hidden="true" />
          <h2 id="ai-listing-heading">{{ t("seller.aiTitle") }}</h2>
          <span class="ai-optional-badge">{{ t("common.optional") }}</span>
        </div>
        <p class="ai-subtitle">
          {{ t("seller.aiSubtitle") }}
        </p>
      </div>

      <v-btn
        v-if="dismissedManual"
        variant="outlined"
        color="primary"
        size="small"
        prepend-icon="mdi-creation"
        @click="reopenAssistant"
      >
        {{ t("seller.aiUseAssistant") }}
      </v-btn>
    </div>

    <div v-if="!dismissedManual" class="ai-body">
      <div class="ai-input-grid">
        <div class="ai-photo-status">
          <input
            ref="fileInputRef"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            class="sr-only"
            :aria-label="$tx('Upload biowaste photo for AI analysis')"
            @change="onFilePicked"
          />
          <div class="ai-photo-thumb">
            <img
              v-if="imagePreviewUrl"
              :src="imagePreviewUrl"
              :alt="$tx('Selected biowaste photo for AI analysis')"
            />
            <v-icon v-else icon="mdi-camera-outline" size="24" aria-hidden="true" />
          </div>
          <div class="ai-photo-copy">
            <strong>{{ hasPhoto ? t("seller.aiPhotoAttached") : t("seller.aiPhotoOptional") }}</strong>
            <span>
              {{
                hasPhoto
                  ? t("seller.aiPhotoNoDouble")
                  : t("seller.aiPhotoHint")
              }}
            </span>
          </div>
          <v-btn
            type="button"
            variant="outlined"
            color="primary"
            size="small"
            :disabled="disabled || isGenerating"
            prepend-icon="mdi-upload"
            @click="openPhotoPicker"
          >
            {{ hasPhoto ? t("seller.aiChangePhoto") : t("seller.aiUploadPhoto") }}
          </v-btn>
        </div>

        <div class="ai-description-input">
          <label class="ai-field-label" for="ai-short-description">
            {{ t("seller.aiShortDescLabel") }}
          </label>
          <v-textarea
            id="ai-short-description"
            v-model="shortDescription"
            :placeholder="t('seller.aiShortDescPlaceholder')"
            variant="outlined"
            density="comfortable"
            rows="2"
            auto-grow
            :maxlength="MAX_DESCRIPTION_INPUT_LENGTH"
            :disabled="disabled || isGenerating"
            hide-details="auto"
            :hint="t('seller.aiShortDescHint')"
            persistent-hint
          />
        </div>
      </div>

      <div class="ai-controls">
        <v-btn
          type="button"
          color="primary"
          variant="flat"
          class="ai-primary-btn"
          prepend-icon="mdi-creation"
          :loading="isGenerating"
          :disabled="!canGenerate"
          @click="runGeneration"
        >
          {{ isGenerating ? t("seller.aiGenerating") : t("seller.aiGenerate") }}
        </v-btn>
        <v-btn
          type="button"
          variant="text"
          color="primary"
          :disabled="isGenerating"
          @click="continueManually"
        >
          {{ t("seller.aiContinueManually") }}
        </v-btn>
      </div>

      <v-alert
        v-if="errorMessage"
        type="warning"
        variant="tonal"
        density="compact"
        class="mt-3"
        role="alert"
      >
        {{ $tx(errorMessage) }}
      </v-alert>

      <v-alert
        v-if="appliedMessage"
        type="success"
        variant="tonal"
        density="compact"
        class="mt-3"
        role="status"
      >
        {{ $tx(appliedMessage) }}
      </v-alert>

      <div
        v-if="suggestion && !suggestion.isAgriculturalBiowaste"
        class="ai-non-biowaste mt-3"
        role="status"
      >
        <v-alert type="warning" variant="tonal" density="compact" icon="mdi-alert-circle-outline">
          <strong>{{ t("seller.aiNotBiowaste") }}</strong>
          <p class="mb-0 mt-1">
            {{ suggestion.nonBiowasteReason }}
          </p>
        </v-alert>
      </div>

      <div
        v-if="suggestion && suggestion.isAgriculturalBiowaste"
        class="ai-review-panel mt-4"
        aria-labelledby="ai-review-heading"
      >
        <div class="ai-review-header">
          <div>
            <p class="ai-review-kicker">{{ t("seller.aiReviewKicker") }}</p>
            <h3 id="ai-review-heading">{{ $tx(inputModeLabel) }}</h3>
          </div>
          <span class="ai-draft-pill">{{ t("seller.aiDraftBadge") }}</span>
        </div>

        <p class="ai-disclaimer" role="note">
          <v-icon icon="mdi-information-outline" size="15" aria-hidden="true" />
          {{ t("seller.aiDisclaimer") }}
        </p>

        <dl class="ai-suggestion-grid">
          <div class="ai-field-card">
            <dt>{{ $tx('Suggested title') }}</dt>
            <dd>{{ suggestion.title || $tx('Needs Seller input') }}</dd>
          </div>
          <div class="ai-field-card">
            <dt>{{ $tx('Supported category') }}</dt>
            <dd>{{ suggestion.category || $tx('Uncertain — select manually below') }}</dd>
          </div>
          <div v-if="suggestion.productType" class="ai-field-card">
            <dt>{{ $tx('Detected material type') }}</dt>
            <dd>{{ suggestion.productType }}</dd>
          </div>
          <div class="ai-field-card">
            <dt>{{ $tx('Observable condition (unverified)') }}</dt>
            <dd>{{ suggestion.quality || $tx('Condition requires Seller confirmation') }}</dd>
          </div>
          <div v-if="suggestion.suggestedUnit" class="ai-field-card">
            <dt>{{ $tx('Suggested unit') }}</dt>
            <dd class="text-capitalize">{{ suggestion.suggestedUnit }}</dd>
          </div>
          <div class="ai-field-card ai-field-card--wide">
            <dt>{{ $tx('Suggested description') }}</dt>
            <dd>{{ suggestion.description || $tx('Needs Seller input') }}</dd>
          </div>
        </dl>

        <div v-if="suggestion.observations.length" class="ai-chip-row">
          <span class="ai-chip-label">{{ $tx('Observed cues:') }}</span>
          <span
            v-for="item in suggestion.observations"
            :key="item"
            class="ai-tag"
          >
            {{ item }}
          </span>
        </div>

        <div v-if="suggestion.suggestedUses.length" class="ai-chip-row">
          <span class="ai-chip-label">{{ $tx('Possible reuse:') }}</span>
          <span
            v-for="use in suggestion.suggestedUses"
            :key="use"
            class="ai-tag ai-tag--use"
          >
            {{ use }}
          </span>
        </div>

        <p class="ai-seller-responsibility">
          {{ t("seller.aiSellerResponsibility") }}
        </p>

        <div v-if="conflictingFields.length" class="ai-overwrite-check">
          <v-checkbox
            v-model="overwriteExisting"
            color="primary"
            density="compact"
            hide-details
            :label="$tx('Replace existing text already entered in: {fields}', { fields: conflictingFields.map((field) => $tx(field)).join(', ') })"
          />
        </div>

        <div class="ai-review-actions">
          <v-btn
            type="button"
            color="primary"
            variant="flat"
            class="ai-primary-btn"
            prepend-icon="mdi-check-circle-outline"
            @click="applySuggestions"
          >
            {{ t("seller.aiApply") }}
          </v-btn>
          <v-btn
            type="button"
            variant="outlined"
            color="primary"
            prepend-icon="mdi-refresh"
            :loading="isGenerating"
            @click="runGeneration"
          >
            {{ t("seller.aiRegenerate") }}
          </v-btn>
          <v-btn
            type="button"
            variant="text"
            @click="continueManually"
          >
            {{ t("seller.aiDismiss") }}
          </v-btn>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ai-assistant {
  padding: 18px 20px;
  margin-bottom: 18px;
  border: 1px solid rgba(var(--v-theme-primary), 0.34);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}

.ai-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.ai-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ai-title-row h2 {
  margin: 0;
  font: 400 22px/1.2 Georgia, serif;
}

.ai-optional-badge {
  padding: 2px 7px;
  border-radius: 2px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  font-size: 11px;
  font-weight: 700;
}

.ai-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: rgb(var(--v-theme-on-surface-variant));
}

.ai-body {
  margin-top: 14px;
}

.ai-input-grid {
  display: grid;
  gap: 12px;
}

.ai-photo-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 3px;
  background: rgba(var(--v-theme-surface-variant), 0.3);
}

.ai-photo-thumb {
  display: grid;
  place-items: center;
  flex: none;
  width: 52px;
  height: 52px;
  overflow: hidden;
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  color: rgb(var(--v-theme-primary));
}

.ai-photo-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ai-photo-copy {
  display: grid;
  gap: 2px;
  flex: 1 1 200px;
  min-width: 0;
}

.ai-photo-copy strong {
  font-size: 13px;
  font-weight: 700;
}

.ai-photo-copy span {
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.ai-field-label {
  display: block;
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.ai-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.ai-primary-btn {
  color: #ffffff !important;
}

.ai-non-biowaste :deep(.v-alert) {
  color: #78350f;
}

:global(.v-theme--dark) .ai-non-biowaste :deep(.v-alert) {
  color: #fde68a;
}

.ai-review-panel {
  padding: 14px 16px;
  border: 1px solid rgba(var(--v-theme-primary), 0.3);
  border-radius: 3px;
  background: rgba(var(--v-theme-surface-variant), 0.28);
}

.ai-review-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ai-review-kicker {
  margin: 0;
  color: rgb(var(--v-theme-primary));
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.ai-review-header h3 {
  margin: 2px 0 0;
  font-size: 15px;
  font-weight: 700;
}

.ai-draft-pill {
  padding: 3px 8px;
  border: 1px solid rgba(var(--v-theme-primary), 0.4);
  border-radius: 2px;
  color: rgb(var(--v-theme-primary));
  font-size: 11px;
  font-weight: 700;
}

.ai-disclaimer {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 10px 0 12px;
  padding: 8px 10px;
  border-radius: 3px;
  background: rgba(var(--v-theme-primary), 0.08);
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface));
}

.ai-suggestion-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}

.ai-field-card {
  padding: 9px 11px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
}

.ai-field-card--wide {
  grid-column: 1 / -1;
}

.ai-field-card dt {
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--v-theme-on-surface-variant));
}

.ai-field-card dd {
  margin: 3px 0 0;
  font-size: 13px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.ai-chip-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
}

.ai-chip-label {
  font-size: 11.5px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface-variant));
}

.ai-tag {
  padding: 2px 8px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.18);
  border-radius: 2px;
  background: rgb(var(--v-theme-surface));
  font-size: 11.5px;
}

.ai-tag--use {
  border-color: rgba(var(--v-theme-primary), 0.35);
  color: rgb(var(--v-theme-primary));
}

.ai-seller-responsibility {
  margin: 11px 0 0;
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.ai-overwrite-check {
  margin-top: 8px;
}

.ai-overwrite-check :deep(.v-label) {
  font-size: 12px;
  opacity: 1;
}

.ai-review-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 600px) {
  .ai-assistant {
    padding: 15px;
  }

  .ai-suggestion-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
