<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "@/stores/locale";
import {
  translateUserContent,
  type UgcContentType,
} from "@/services/ugcTranslateService";

const props = withDefaults(
  defineProps<{
    text: string | null | undefined;
    contentType?: UgcContentType;
    compact?: boolean;
  }>(),
  {
    contentType: "product",
    compact: false,
  },
);

const { locale, currentOption, t } = useI18n();

const loading = ref(false);
const translatedText = ref<string | null>(null);
const translatedLocale = ref<string | null>(null);
const showTranslated = ref(false);
const errorMessage = ref("");
const privacyDialogOpen = ref(false);

const hasText = computed(() => Boolean(props.text && props.text.trim().length > 0));
const isPrivateMessage = computed(() => props.contentType === "message");

const targetLanguageLabel = computed(() => currentOption.value.label);

// If the user switches app language or text changes, reset toggle cleanly without erasing original text.
watch([() => props.text, locale], () => {
  if (translatedLocale.value !== locale.value) {
    showTranslated.value = false;
    translatedText.value = null;
    translatedLocale.value = null;
    errorMessage.value = "";
  }
});

const executeTranslation = async () => {
  if (!hasText.value || loading.value) return;
  loading.value = true;
  errorMessage.value = "";
  try {
    const result = await translateUserContent({
      text: props.text!.trim(),
      targetLocale: locale.value,
      contentType: props.contentType,
    });
    translatedText.value = result.translatedText;
    translatedLocale.value = result.targetLocale;
    showTranslated.value = true;
  } catch (cause) {
    errorMessage.value =
      cause instanceof Error && cause.message
        ? cause.message
        : t("ugc.unavailable");
    showTranslated.value = false;
  } finally {
    loading.value = false;
  }
};

const onClickTranslate = () => {
  if (showTranslated.value) {
    showTranslated.value = false;
    return;
  }
  if (translatedText.value && translatedLocale.value === locale.value) {
    showTranslated.value = true;
    return;
  }
  if (isPrivateMessage.value) {
    privacyDialogOpen.value = true;
    return;
  }
  void executeTranslation();
};

const confirmPrivateMessageTranslation = () => {
  privacyDialogOpen.value = false;
  void executeTranslation();
};
</script>

<template>
  <div v-if="hasText" class="ugc-translate" :class="{ 'ugc-translate--compact': compact }">
    <div v-if="showTranslated && translatedText" class="ugc-translated-box" role="region" aria-live="polite">
      <span class="ugc-ai-badge">
        <v-icon icon="mdi-translate" size="12" aria-hidden="true" />
        {{ t("ugc.aiTranslatedBadge", { language: targetLanguageLabel }) }}
      </span>
      <p class="ugc-translated-text">{{ translatedText }}</p>
    </div>

    <div class="ugc-actions">
      <button
        type="button"
        class="ugc-trigger"
        :disabled="loading"
        @click="onClickTranslate"
      >
        <v-progress-circular
          v-if="loading"
          indeterminate
          size="12"
          width="2"
          aria-hidden="true"
        />
        <v-icon v-else icon="mdi-translate" size="13" aria-hidden="true" />
        <span>
          {{
            loading
              ? t("ugc.translating")
              : showTranslated
                ? t("ugc.showOriginal")
                : t("ugc.translateTo", { language: targetLanguageLabel })
          }}
        </span>
      </button>
    </div>

    <p v-if="errorMessage" class="ugc-error" role="status">
      {{ errorMessage }}
    </p>

    <v-dialog v-model="privacyDialogOpen" max-width="440">
      <v-card class="ugc-privacy-card">
        <v-card-title class="text-subtitle-1 font-weight-bold">
          {{ t("ugc.messagePrivacyTitle") }}
        </v-card-title>
        <v-card-text class="text-body-2">
          {{ t("ugc.messagePrivacyCopy") }}
        </v-card-text>
        <v-card-actions class="justify-end">
          <v-btn variant="text" @click="privacyDialogOpen = false">
            {{ t("common.cancel") }}
          </v-btn>
          <v-btn
            color="primary"
            variant="flat"
            class="text-white"
            @click="confirmPrivateMessageTranslation"
          >
            {{ t("ugc.messagePrivacyConfirm") }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.ugc-translate {
  margin-top: 6px;
}

.ugc-translated-box {
  margin-bottom: 6px;
  padding: 8px 10px;
  border-left: 3px solid rgb(var(--v-theme-primary));
  border-radius: 3px;
  background: rgba(var(--v-theme-primary), 0.07);
}

.ugc-ai-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
  color: rgb(var(--v-theme-primary));
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.ugc-translated-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: rgb(var(--v-theme-on-surface));
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ugc-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ugc-trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border: 1px solid rgba(var(--v-theme-primary), 0.34);
  border-radius: 3px;
  background: transparent;
  color: rgb(var(--v-theme-primary));
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.ugc-trigger:hover:not(:disabled) {
  background: rgba(var(--v-theme-primary), 0.08);
}

.ugc-trigger:disabled {
  opacity: 0.65;
  cursor: wait;
}

.ugc-error {
  margin: 4px 0 0;
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.ugc-privacy-card {
  border-radius: 4px !important;
}
</style>
