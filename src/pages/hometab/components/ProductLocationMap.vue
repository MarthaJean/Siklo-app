<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useAuthUserStore } from "@/stores/authUser";
import { useI18n } from "@/stores/locale";
import {
  fetchProductRoutePreview,
  type ProductRouteResult,
} from "@/services/productRouteService";
import {
  formatApproximateDistance,
  formatTravelDuration,
  haversineDistanceKm,
} from "@/utils/proximity";
import {
  formatLocationShort,
  isValidCoordinatePair,
} from "@/utils/userLocation";

type Props = {
  listingId?: number | null;
  sellerId?: string | null;
  locality?: string | null;
  originLatitude?: number | null;
  originLongitude?: number | null;
  approximateDistanceKm?: number | null;
};

const props = withDefaults(defineProps<Props>(), {
  listingId: null,
  sellerId: null,
  locality: null,
  originLatitude: null,
  originLongitude: null,
  approximateDistanceKm: null,
});

const emit = defineEmits<{
  "set-location": [];
}>();

const authStore = useAuthUserStore();
const { t, distanceText } = useI18n();
const mapContainer = ref<HTMLDivElement | null>(null);
const routeLoading = ref(false);
const routeResult = ref<ProductRouteResult | null>(null);

let map: L.Map | null = null;
let layer: L.LayerGroup | null = null;
let routeRequestSeq = 0;
let resizeFrame = 0;

const buyerLocation = computed(() => authStore.savedLocation);
const buyerLabel = computed(() =>
  buyerLocation.value ? formatLocationShort(buyerLocation.value) : "",
);

const hasOriginPoint = computed(() =>
  isValidCoordinatePair(props.originLatitude, props.originLongitude),
);

const hasBuyerPoint = computed(
  () =>
    buyerLocation.value !== null &&
    isValidCoordinatePair(
      buyerLocation.value.latitude,
      buyerLocation.value.longitude,
    ),
);

const straightLineKm = computed<number | null>(() => {
  if (
    typeof props.approximateDistanceKm === "number" &&
    Number.isFinite(props.approximateDistanceKm)
  ) {
    return props.approximateDistanceKm;
  }
  if (!hasBuyerPoint.value || !hasOriginPoint.value) return null;
  return haversineDistanceKm(
    {
      latitude: buyerLocation.value!.latitude,
      longitude: buyerLocation.value!.longitude,
    },
    {
      latitude: props.originLatitude!,
      longitude: props.originLongitude!,
    },
  );
});

const routedInfo = computed(() =>
  routeResult.value?.status === "routed" ? routeResult.value : null,
);

const fallbackReason = computed(() =>
  routeResult.value?.status === "fallback" ? routeResult.value.reason : "",
);

const shouldRenderMap = computed(() => hasOriginPoint.value);

const fitMapToContent = () => {
  if (!map) return;

  if (routedInfo.value?.geometry) {
    try {
      const tempLayer = L.geoJSON(routedInfo.value.geometry);
      const routeBounds = tempLayer.getBounds();
      if (routeBounds.isValid()) {
        if (hasBuyerPoint.value) {
          routeBounds.extend([
            buyerLocation.value!.latitude,
            buyerLocation.value!.longitude,
          ]);
        }
        if (hasOriginPoint.value) {
          routeBounds.extend([props.originLatitude!, props.originLongitude!]);
        }
        map.fitBounds(routeBounds, { padding: [30, 30], maxZoom: 14 });
        return;
      }
    } catch {
      // Fall through to point bounds.
    }
  }

  const points: L.LatLngTuple[] = [];
  if (hasOriginPoint.value) {
    points.push([props.originLatitude!, props.originLongitude!]);
  }
  if (hasBuyerPoint.value) {
    points.push([buyerLocation.value!.latitude, buyerLocation.value!.longitude]);
  }

  if (points.length > 1) {
    map.fitBounds(points, { padding: [34, 34], maxZoom: 13 });
  } else if (points.length === 1) {
    map.setView(points[0], 11);
  } else {
    map.setView([8.95, 125.54], 8);
  }
};

const renderMap = () => {
  if (!map || !layer) return;
  layer.clearLayers();

  const originLatLng: L.LatLngTuple | null = hasOriginPoint.value
    ? [props.originLatitude!, props.originLongitude!]
    : null;
  const buyerLatLng: L.LatLngTuple | null = hasBuyerPoint.value
    ? [buyerLocation.value!.latitude, buyerLocation.value!.longitude]
    : null;

  if (routedInfo.value?.geometry) {
    // Soft outer casing for contrast in both light and dark map viewing.
    L.geoJSON(routedInfo.value.geometry, {
      style: { color: "#ffffff", weight: 7, opacity: 0.75 },
    }).addTo(layer);
    L.geoJSON(routedInfo.value.geometry, {
      style: { color: "#2d6045", weight: 4, opacity: 0.95 },
    })
      .bindTooltip(
        `Driving route: ${routedInfo.value.distanceKm.toFixed(1)} km (${formatTravelDuration(routedInfo.value.durationMinutes)})`,
      )
      .addTo(layer);
  } else if (originLatLng && buyerLatLng) {
    // Explicit dashed straight-line proximity reference when road geometry is unavailable.
    L.polyline([originLatLng, buyerLatLng], {
      color: "#38684e",
      weight: 2.5,
      opacity: 0.7,
      dashArray: "6 6",
    })
      .bindTooltip(
        formatApproximateDistance(straightLineKm.value) ||
          "Approximate geographical proximity",
      )
      .addTo(layer);
  }

  if (originLatLng) {
    L.circleMarker(originLatLng, {
      radius: 9,
      color: "#ffffff",
      weight: 3,
      fillColor: "#2d6045",
      fillOpacity: 1,
    })
      .bindTooltip(
        `Seller pickup area: ${props.locality || "Public pickup locality"}`,
        { direction: "top" },
      )
      .addTo(layer);
  }

  if (buyerLatLng) {
    L.circleMarker(buyerLatLng, {
      radius: 9,
      color: "#ffffff",
      weight: 3,
      fillColor: "#b84534",
      fillOpacity: 1,
    })
      .bindTooltip(`Your saved location: ${buyerLabel.value}`, {
        direction: "top",
      })
      .addTo(layer);
  }

  fitMapToContent();
};

const invalidateSizeSoon = () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    map?.invalidateSize({ pan: false });
    fitMapToContent();
  });
};

const ensureMapInitialized = async () => {
  if (!shouldRenderMap.value) return;
  await nextTick();
  if (!mapContainer.value) return;

  if (!map) {
    map = L.map(mapContainer.value, { zoomControl: true }).setView(
      [8.95, 125.54],
      9,
    );
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);
    layer = L.layerGroup().addTo(map);
  }

  renderMap();
  invalidateSizeSoon();
  // Ensure Leaflet measures correctly after Vuetify dialog open transition settles.
  setTimeout(() => {
    map?.invalidateSize({ pan: false });
    fitMapToContent();
  }, 240);
};

const loadRoutePreview = async () => {
  const seq = ++routeRequestSeq;
  routeResult.value = null;

  if (!hasBuyerPoint.value || !hasOriginPoint.value) {
    routeLoading.value = false;
    return;
  }

  routeLoading.value = true;
  try {
    const result = await fetchProductRoutePreview({
      buyerPoint: {
        latitude: buyerLocation.value!.latitude,
        longitude: buyerLocation.value!.longitude,
      },
      originPoint: {
        latitude: props.originLatitude!,
        longitude: props.originLongitude!,
      },
      originLabel: props.locality || "",
      sellerId: props.sellerId,
      listingId: props.listingId,
    });
    if (seq !== routeRequestSeq) return;
    routeResult.value = result;
    renderMap();
  } finally {
    if (seq === routeRequestSeq) {
      routeLoading.value = false;
    }
  }
};

watch(
  () => [
    props.listingId,
    props.sellerId,
    props.locality,
    props.originLatitude,
    props.originLongitude,
    buyerLocation.value?.latitude ?? null,
    buyerLocation.value?.longitude ?? null,
  ],
  async () => {
    if (shouldRenderMap.value) {
      await ensureMapInitialized();
      void loadRoutePreview();
    } else if (map) {
      map.remove();
      map = null;
      layer = null;
    }
  },
);

onMounted(async () => {
  window.addEventListener("resize", invalidateSizeSoon);
  if (shouldRenderMap.value) {
    await ensureMapInitialized();
    void loadRoutePreview();
  }
});

onUnmounted(() => {
  window.removeEventListener("resize", invalidateSizeSoon);
  cancelAnimationFrame(resizeFrame);
  ++routeRequestSeq;
  map?.remove();
  map = null;
  layer = null;
});
</script>

<template>
  <section class="plm-section" aria-labelledby="product-location-heading">
    <div class="plm-header">
      <div>
        <p class="plm-kicker">{{ t("marketplace.locationAndDistance").toUpperCase() }}</p>
        <h3 id="product-location-heading">{{ t("marketplace.routePreviewTitle") }}</h3>
      </div>
      <v-btn
        v-if="shouldRenderMap"
        size="x-small"
        variant="outlined"
        color="primary"
        prepend-icon="mdi-crosshairs-gps"
        class="plm-recenter"
        @click="fitMapToContent"
      >
        {{ t("marketplace.fitRoute") }}
      </v-btn>
    </div>

    <div v-if="!hasOriginPoint" class="plm-empty" role="status">
      <v-icon icon="mdi-map-marker-off-outline" size="20" aria-hidden="true" />
      <p>
        {{ $tx('Public pickup locality has not been shared for this listing yet. Distance and map preview are unavailable; message the supplier to coordinate pickup or delivery.') }}
      </p>
    </div>

    <template v-else>
      <div class="plm-metrics">
        <template v-if="hasBuyerPoint">
          <div v-if="routedInfo" class="plm-metric-grid">
            <div class="plm-metric-card plm-metric-card--primary">
              <span>{{ t("marketplace.estimatedRoadDistance") }}</span>
              <strong>{{ routedInfo.distanceKm.toFixed(1) }} km</strong>
              <small>{{ t("marketplace.drivingRoutePreview") }}</small>
            </div>
            <div class="plm-metric-card">
              <span>{{ t("marketplace.estimatedTravelTime") }}</span>
              <strong>{{ formatTravelDuration(routedInfo.durationMinutes) }}</strong>
              <small>{{ t("marketplace.standardRoadEstimate") }}</small>
            </div>
            <div class="plm-metric-card">
              <span>{{ t("marketplace.routeEndpoints") }}</span>
              <strong>{{ locality || t("marketplace.pickupAreaHeading") }}</strong>
              <small>{{ t("marketplace.toDestination", { destination: buyerLabel }) }}</small>
            </div>
          </div>

          <div v-else class="plm-metric-grid">
            <div class="plm-metric-card plm-metric-card--primary">
              <span>{{ t("marketplace.approximateDistanceHeading") }}</span>
              <strong>{{ distanceText(straightLineKm) || t("common.notAvailable") }}</strong>
              <small v-if="routeLoading" class="plm-loading-inline">
                <v-progress-circular indeterminate size="11" width="2" aria-hidden="true" />
                {{ t("marketplace.checkingRoadRoute") }}
              </small>
              <small v-else>{{ t("marketplace.straightLineFallback") }}</small>
            </div>
            <div class="plm-metric-card">
              <span>{{ t("marketplace.pickupAreaHeading") }}</span>
              <strong>{{ locality || t("marketplace.pickupAreaHeading") }}</strong>
              <small>{{ t("marketplace.toDestination", { destination: buyerLabel }) }}</small>
            </div>
          </div>

          <p v-if="!routeLoading && fallbackReason" class="plm-fallback-note" role="status">
            <v-icon icon="mdi-information-outline" size="15" aria-hidden="true" />
            {{ $tx(fallbackReason) }}
          </p>
        </template>

        <div v-else class="plm-no-buyer-location">
          <div>
            <strong>{{ $tx('Pickup area:') }} {{ locality }}</strong>
            <p>{{ $tx('Set your saved location to see how far this seller is and preview the driving route.') }}</p>
          </div>
          <v-btn
            color="primary"
            variant="flat"
            size="small"
            prepend-icon="mdi-map-marker-plus-outline"
            @click="emit('set-location')"
          >
            {{ $tx('Set My Location') }}
          </v-btn>
        </div>
      </div>

      <div
        ref="mapContainer"
        class="plm-map"
        role="region"
        :aria-label="$tx('Interactive product proximity and route preview map')"
      />

      <div class="plm-legend">
        <span class="plm-legend-item">
          <span class="plm-dot plm-dot--seller" aria-hidden="true" />
          {{ $tx('Seller pickup area (') }}{{ locality }})
        </span>
        <span v-if="hasBuyerPoint" class="plm-legend-item">
          <span class="plm-dot plm-dot--buyer" aria-hidden="true" />
          {{ $tx('Your saved location (') }}{{ buyerLabel }})
        </span>
        <span v-if="routedInfo" class="plm-legend-item">
          <span class="plm-line plm-line--route" aria-hidden="true" />
          {{ $tx('Driving route preview') }}
        </span>
        <span v-else-if="hasBuyerPoint" class="plm-legend-item">
          <span class="plm-line plm-line--approx" aria-hidden="true" />
          {{ $tx('Approximate proximity') }}
        </span>
      </div>

      <p class="plm-privacy-note">
        {{ $tx('Map markers show the Seller\'s public pickup locality and your private reference point. Exact residential addresses and private dispatch coordinates are never disclosed publicly.') }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.plm-section {
  padding: 18px 28px 22px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  background: rgba(var(--v-theme-surface-variant), 0.28);
}

.plm-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.plm-kicker {
  margin: 0 0 2px;
  color: rgb(var(--v-theme-primary));
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.12em;
}

.plm-header h3 {
  margin: 0;
  font: 400 21px/1.2 Georgia, serif;
  color: rgb(var(--v-theme-on-surface));
}

.plm-recenter {
  min-height: 32px;
  border-radius: 3px;
  text-transform: none;
  letter-spacing: 0;
}

.plm-empty {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 13px;
}

.plm-empty p {
  margin: 0;
  line-height: 1.45;
}

.plm-metrics {
  margin-bottom: 12px;
}

.plm-metric-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 8px;
}

.plm-metric-card {
  display: grid;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.13);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
}

.plm-metric-card--primary {
  border-color: rgba(var(--v-theme-primary), 0.36);
}

.plm-metric-card span {
  font-size: 10.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgb(var(--v-theme-on-surface-variant));
}

.plm-metric-card strong {
  font-size: 16px;
  font-weight: 800;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.25;
}

.plm-metric-card--primary strong {
  color: rgb(var(--v-theme-primary));
}

.plm-metric-card small {
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.plm-loading-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.plm-fallback-note {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0 0;
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.plm-no-buyer-location {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid rgba(var(--v-theme-primary), 0.25);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
}

.plm-no-buyer-location strong {
  display: block;
  font-size: 13.5px;
}

.plm-no-buyer-location p {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.plm-map {
  width: 100%;
  height: 260px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 3px;
  overflow: hidden;
  background: rgb(var(--v-theme-surface-variant));
}

.plm-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  margin-top: 9px;
  font-size: 11.5px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.plm-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.plm-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25);
}

.plm-dot--seller {
  background: #2d6045;
}

.plm-dot--buyer {
  background: #b84534;
}

.plm-line {
  width: 18px;
  height: 0;
}

.plm-line--route {
  border-top: 3px solid #2d6045;
}

.plm-line--approx {
  border-top: 2px dashed #38684e;
}

.plm-privacy-note {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.4;
  color: rgb(var(--v-theme-on-surface-variant));
}

@media (max-width: 959px) {
  .plm-section {
    padding: 16px 18px 22px;
  }

  .plm-map {
    height: 225px;
  }
}
</style>
