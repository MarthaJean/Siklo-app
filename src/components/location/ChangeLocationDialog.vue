<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useToast } from "vue-toastification";
import { useAuthUserStore } from "@/stores/authUser";
import { useI18n } from "@/stores/locale";
import LocationPicker from "@/components/location/LocationPicker.vue";
import type { SavedAccountLocation } from "@/utils/userLocation";

const props = defineProps<{
  modelValue: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean];
  saved: [location: SavedAccountLocation];
}>();

const toast = useToast();
const authStore = useAuthUserStore();
const { t } = useI18n();

const draftLocation = ref<SavedAccountLocation | null>(null);
const saving = ref(false);
const errorMessage = ref("");

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit("update:modelValue", value),
});

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      draftLocation.value = authStore.savedLocation
        ? { ...authStore.savedLocation }
        : null;
      errorMessage.value = "";
    }
  },
  { immediate: true },
);

const close = () => {
  if (saving.value) return;
  dialogOpen.value = false;
};

const saveLocation = async () => {
  if (saving.value) return;
  if (!draftLocation.value) {
    errorMessage.value =
      "Select your province and city (and confirm the area or map pin) before saving.";
    return;
  }

  saving.value = true;
  errorMessage.value = "";
  try {
    const result = await authStore.saveAccountLocation(draftLocation.value);
    if (result.error) {
      errorMessage.value =
        result.error instanceof Error
          ? result.error.message
          : "Could not save your location. Please try again.";
      return;
    }

    toast.success("Your saved location has been updated.");
    emit("saved", draftLocation.value);
    dialogOpen.value = false;
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <v-dialog v-model="dialogOpen" max-width="680" scrollable>
    <v-card class="change-location-card">
      <div class="cl-header">
        <div>
          <p class="cl-kicker">{{ $tx('SIKLO /') }} {{ t("location.myDiscoveryLocation").toUpperCase() }}</p>
          <h2>{{ t("location.updateTitle") }}</h2>
          <p class="cl-subtitle">
            {{ t("location.updateSubtitle") }}
          </p>
        </div>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          :aria-label="$tx('Close location dialog')"
          @click="close"
        />
      </div>

      <v-divider />

      <div class="cl-body">
        <LocationPicker
          v-if="dialogOpen"
          v-model="draftLocation"
          show-map-by-default
          required
          legend="My discovery location"
          purpose-text="This saved location powers nearby seller recommendations. Changing a delivery address during checkout will never overwrite it."
          :error-message="errorMessage"
        />
      </div>

      <v-divider />

      <div class="cl-footer">
        <v-btn variant="text" :disabled="saving" @click="close">{{ t("common.cancel") }}</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          class="text-white"
          prepend-icon="mdi-content-save-outline"
          :loading="saving"
          :disabled="!draftLocation"
          @click="saveLocation"
        >
          {{ t("location.saveLocation") }}
        </v-btn>
      </div>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.change-location-card {
  border-radius: 3px !important;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}

.cl-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 18px 20px 14px;
}

.cl-kicker {
  margin: 0 0 3px;
  color: rgb(var(--v-theme-primary));
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.cl-header h2 {
  margin: 0;
  font: 400 24px/1.2 Georgia, serif;
}

.cl-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.cl-body {
  padding: 16px 20px;
  max-height: 70dvh;
  overflow-y: auto;
}

.cl-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px;
}

.cl-footer :deep(.v-btn) {
  min-height: 42px;
  border-radius: 3px;
  text-transform: none;
  letter-spacing: 0;
}
</style>
