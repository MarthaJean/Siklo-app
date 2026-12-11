<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { getMarketplaceLocality } from "@/utils/marketplaceLocalities";
import { formatDistanceBadge } from "@/utils/proximity";
import { isValidCoordinatePair } from "@/utils/userLocation";

export type MarketplaceMapListing = {
  id: number;
  locality: string;
  localityType: "city" | "municipality";
  province: string;
  title: string;
  distanceKm?: number | null;
};

export type MarketplaceMapBuyer = {
  latitude: number;
  longitude: number;
  label: string;
};

type Props = {
  listings: MarketplaceMapListing[];
  selectedListingId: number | null;
  buyerLocation?: MarketplaceMapBuyer | null;
};

const props = withDefaults(defineProps<Props>(), {
  buyerLocation: null,
});
const emit = defineEmits<{
  select: [listingId: number];
}>();

const mapContainer = ref<HTMLDivElement | null>(null);
const unmappedLocalities = ref<string[]>([]);
let map: L.Map | null = null;
let markersLayer: L.LayerGroup | null = null;
let resizeFrame = 0;

const invalidateMapSize = () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    map?.invalidateSize({ pan: false });
  });
};

const renderMarkers = (fitView = true) => {
  if (!map || !markersLayer) return;

  markersLayer.clearLayers();
  const groups = new Map<string, MarketplaceMapListing[]>();

  props.listings.forEach((listing) => {
    const key = `${listing.locality.trim().toLowerCase()}|${listing.province.trim().toLowerCase()}`;
    const group = groups.get(key) || [];
    group.push(listing);
    groups.set(key, group);
  });

  const bounds: L.LatLngTuple[] = [];
  const missingReferences: string[] = [];

  groups.forEach((group) => {
    const first = group[0];
    const locality = getMarketplaceLocality(first.locality, first.province);
    if (!locality) {
      missingReferences.push(`${first.locality}, ${first.province}`);
      return;
    }

    const isSelected = group.some(
      (listing) => listing.id === props.selectedListingId,
    );
    const distanceBadge = formatDistanceBadge(first.distanceKm);
    const marker = L.circleMarker(locality.coordinates, {
      radius: isSelected ? 19 : 16,
      color: "#ffffff",
      weight: 3,
      fillColor: isSelected ? "#203d2d" : "#4f7c5c",
      fillOpacity: 0.96,
    });

    const tooltip = document.createElement("span");
    tooltip.textContent = [
      `${first.locality}, ${first.province}`,
      distanceBadge ? `${distanceBadge} away` : null,
      `${group.length} ${group.length === 1 ? "listing" : "listings"}`,
    ]
      .filter(Boolean)
      .join(" · ");
    marker.bindTooltip(tooltip);
    marker.bindPopup((() => {
      const container = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = `${first.locality}, ${first.province}`;
      container.append(heading);
      if (distanceBadge) {
        const distLine = document.createElement("div");
        distLine.textContent = `${distanceBadge} away (approx.)`;
        distLine.style.fontSize = "12px";
        distLine.style.marginTop = "2px";
        distLine.style.color = "#2d6045";
        distLine.style.fontWeight = "600";
        container.append(distLine);
      }
      const list = document.createElement("ul");
      group.forEach((listing) => {
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = listing.title;
        button.addEventListener("click", () => emit("select", listing.id));
        row.append(button);
        list.append(row);
      });
      container.append(list);
      return container;
    })());
    marker.addTo(markersLayer!);
    bounds.push(locality.coordinates);
  });

  if (
    props.buyerLocation &&
    isValidCoordinatePair(
      props.buyerLocation.latitude,
      props.buyerLocation.longitude,
    )
  ) {
    const buyerCoords: L.LatLngTuple = [
      props.buyerLocation.latitude,
      props.buyerLocation.longitude,
    ];
    const buyerMarker = L.circleMarker(buyerCoords, {
      radius: 10,
      color: "#ffffff",
      weight: 3,
      fillColor: "#b84534",
      fillOpacity: 1,
    });
    const buyerTooltip = document.createElement("span");
    buyerTooltip.textContent = props.buyerLocation.label
      ? `Your saved location: ${props.buyerLocation.label}`
      : "Your saved location";
    buyerMarker.bindTooltip(buyerTooltip);
    buyerMarker.addTo(markersLayer!);
    bounds.push(buyerCoords);
  }

  if (fitView && bounds.length > 1) {
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 11 });
  } else if (fitView && bounds.length === 1) {
    map.setView(bounds[0], 10);
  } else if (fitView) {
    map.setView([8.95, 125.54], 8);
  }

  unmappedLocalities.value = missingReferences;
};

onMounted(() => {
  if (!mapContainer.value) return;

  map = L.map(mapContainer.value, { zoomControl: true }).setView(
    [8.95, 125.54],
    8,
  );
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);
  markersLayer = L.layerGroup().addTo(map);
  renderMarkers();
  window.addEventListener("resize", invalidateMapSize);
  invalidateMapSize();
});

watch(
  mapContainer,
  async (container) => {
    if (!container || !map) return;
    await nextTick();
    requestAnimationFrame(() => map?.invalidateSize({ pan: false }));
  },
  { flush: "post" },
);

watch(() => props.listings, () => renderMarkers(true), { deep: true });
watch(() => props.buyerLocation, () => renderMarkers(true), { deep: true });
watch(() => props.selectedListingId, () => renderMarkers(false));

onUnmounted(() => {
  window.removeEventListener("resize", invalidateMapSize);
  cancelAnimationFrame(resizeFrame);
  map?.remove();
  map = null;
  markersLayer = null;
});
</script>

<template>
  <div class="map-shell">
    <div
      ref="mapContainer"
      class="marketplace-map"
      :aria-label="$tx('Interactive map of listings grouped by city or municipality and your saved location reference. Use the plus and minus buttons to zoom, and drag to pan.')"
    />
    <div v-if="buyerLocation" class="map-legend" aria-hidden="true">
      <span><i class="legend-dot legend-dot--seller" />{{ $tx('Seller areas') }}</span>
      <span><i class="legend-dot legend-dot--buyer" />{{ $tx('Your saved location') }}</span>
    </div>
    <div v-if="unmappedLocalities.length" class="unmapped-notice" role="status">
      {{ $tx('Map marker unavailable for') }} {{ unmappedLocalities.join("; ") }}{{ $tx('. Listings remain available in the results.') }}
    </div>
  </div>
</template>

<style scoped>
.map-shell {
  display: flex;
  flex-direction: column;
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
}

.marketplace-map {
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  min-height: 0;
  border-radius: 3px;
  overflow: hidden;
  background: rgb(var(--v-theme-surface-variant));
}

.map-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  padding: 6px 8px 0;
  font-size: 11px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.map-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1.5px solid #ffffff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
}

.legend-dot--seller {
  background: #4f7c5c;
}

.legend-dot--buyer {
  background: #b84534;
}

.unmapped-notice {
  flex: 0 0 auto;
  padding: 8px 10px;
  border: 1px solid rgba(var(--v-border-color), 0.22);
  border-radius: 3px;
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.75rem;
  line-height: 1.4;
}

.marketplace-map :deep(.leaflet-popup-content ul) {
  margin: 8px 0 0;
  padding-left: 18px;
}

.marketplace-map :deep(.leaflet-popup-content button) {
  min-height: 36px;
  padding: 2px 4px;
  border: 0;
  background: transparent;
  color: rgb(var(--v-theme-primary));
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
}
</style>
