<script setup lang="ts">
import { computed } from "vue";
import { useAuthUserStore } from "@/stores/authUser";
import { useI18n } from "@/stores/locale";
import {
  DISTANCE_RADIUS_OPTIONS,
} from "@/utils/proximity";
import {
  formatLocationShort,
  isApproximateLocation,
} from "@/utils/userLocation";

const props = withDefaults(
  defineProps<{
    maxDistanceKm: number | null;
    showRadiusStrip?: boolean;
    nearbyCount?: number | null;
  }>(),
  {
    showRadiusStrip: true,
    nearbyCount: null,
  },
);

const emit = defineEmits<{
  "update:maxDistanceKm": [value: number | null];
  "change-location": [];
}>();

const authStore = useAuthUserStore();
const { t } = useI18n();
const savedLocation = computed(() => authStore.savedLocation);
const shortLocation = computed(() => formatLocationShort(savedLocation.value));
const isApproximate = computed(() => isApproximateLocation(savedLocation.value));
const radiusOptionLabel = (km: number | null) =>
  km === null ? t("marketplace.anyDistance") : t("marketplace.withinKm", { km });

const selectRadius = (radius: number | null) => {
  if (!savedLocation.value && radius !== null) {
    emit("change-location");
    return;
  }
  emit("update:maxDistanceKm", radius);
};
</script>

<template>
  <section class="location-context" :aria-label="$tx('Marketplace location discovery')">
    <div class="location-context-row">
      <div class="location-context-copy">
        <span class="location-icon-wrap" aria-hidden="true">
          <v-icon
            :icon="savedLocation ? 'mdi-map-marker-radius' : 'mdi-map-marker-alert-outline'"
            size="20"
          />
        </span>
        <div class="location-text">
          <template v-if="savedLocation">
            <div class="location-heading-line">
              <strong>{{ t("marketplace.discoverNearYou") }}</strong>
              <span v-if="nearbyCount !== null" class="location-count-pill">
                {{ t("marketplace.nearbyCount", { count: nearbyCount }) }}
              </span>
            </div>
            <p>
              {{ t("marketplace.showingPrioritizedNear", { location: shortLocation }) }}<template v-if="isApproximate"> ({{ t("location.precisionLocality") }})</template>
            </p>
          </template>
          <template v-else>
            <div class="location-heading-line">
              <strong>{{ t("location.setLocation") }}</strong>
            </div>
            <p>
              {{ t("marketplace.setLocationPrompt") }}
            </p>
          </template>
        </div>
      </div>

      <div class="location-context-actions">
        <v-btn
          :variant="savedLocation ? 'outlined' : 'flat'"
          color="primary"
          size="small"
          :prepend-icon="savedLocation ? 'mdi-map-marker-outline' : 'mdi-map-marker-plus-outline'"
          class="location-change-btn"
          :class="savedLocation ? '' : 'text-white'"
          @click="emit('change-location')"
        >
          {{ savedLocation ? t("location.changeLocation") : t("location.setLocation") }}
        </v-btn>
      </div>
    </div>

    <div
      v-if="showRadiusStrip"
      class="radius-strip"
      role="group"
      :aria-label="$tx('Filter goods by distance radius')"
    >
      <span class="radius-label" aria-hidden="true">{{ t("marketplace.distanceLabel") }}</span>
      <button
        v-for="option in DISTANCE_RADIUS_OPTIONS"
        :key="option.label"
        type="button"
        class="radius-pill"
        :class="{
          'radius-pill--active': props.maxDistanceKm === option.value,
          'radius-pill--locked': !savedLocation && option.value !== null,
        }"
        :aria-pressed="props.maxDistanceKm === option.value"
        :title="
          !savedLocation && option.value !== null
            ? t('marketplace.setLocationForSort')
            : undefined
        "
        @click="selectRadius(option.value)"
      >
        {{ $tx(radiusOptionLabel(option.value)) }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.location-context {
  margin-top: 12px;
  padding: 12px 15px;
  border: 1px solid rgba(var(--v-theme-primary), 0.24);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
}

.location-context-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
}

.location-context-copy {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: 1 1 280px;
  min-width: 0;
}

.location-icon-wrap {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 3px;
  background: rgba(var(--v-theme-primary), 0.11);
  color: rgb(var(--v-theme-primary));
}

.location-text {
  min-width: 0;
}

.location-heading-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.location-heading-line strong {
  font-size: 14px;
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.location-count-pill {
  padding: 2px 7px;
  border-radius: 2px;
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  font-size: 11px;
  font-weight: 700;
}

.location-text p {
  margin: 2px 0 0;
  font-size: 12.5px;
  line-height: 1.4;
  color: rgb(var(--v-theme-on-surface-variant));
}

.location-context-actions {
  flex: none;
}

.location-change-btn {
  min-height: 38px;
  border-radius: 3px;
  text-transform: none;
  letter-spacing: 0;
  font-weight: 650;
}

.radius-strip {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  scrollbar-width: thin;
}

.radius-strip::-webkit-scrollbar {
  display: none;
}

.radius-label {
  flex: 0 0 auto;
  margin-right: 6px;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.radius-pill {
  flex: 0 0 auto;
  min-height: 34px;
  padding: 5px 10px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.22);
  border-radius: 3px;
  background: transparent;
  color: rgb(var(--v-theme-on-surface));
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
}

.radius-pill:hover {
  border-color: rgb(var(--v-theme-primary));
}

.radius-pill--active {
  background: #203d2d;
  border-color: #203d2d;
  color: #ffffff;
}

.radius-pill--locked {
  opacity: 0.72;
}

.radius-pill:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}

@media (max-width: 600px) {
  .location-context {
    padding: 11px 12px;
  }
  .location-context-actions {
    width: 100%;
  }
  .location-change-btn {
    width: 100%;
  }
  .radius-label {
    display: none;
  }
  .radius-pill {
    min-height: 40px;
  }
}
</style>
