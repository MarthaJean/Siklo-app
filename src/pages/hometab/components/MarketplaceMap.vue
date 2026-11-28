<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { getMarketplaceLocality } from "@/utils/marketplaceLocalities";

export type MarketplaceMapListing = {
  id: number;
  locality: string;
  localityType: "city" | "municipality";
  province: string;
  title: string;
};

type Props = {
  listings: MarketplaceMapListing[];
  selectedListingId: number | null;
};

const props = defineProps<Props>();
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
    const marker = L.circleMarker(locality.coordinates, {
      radius: isSelected ? 19 : 16,
      color: "#ffffff",
      weight: 3,
      fillColor: isSelected ? "#345b43" : "#6b8f71",
      fillOpacity: 0.96,
    });

    const tooltip = document.createElement("span");
    tooltip.textContent = `${first.locality}, ${first.province} · ${group.length} ${group.length === 1 ? "listing" : "listings"}`;
    marker.bindTooltip(tooltip);
    marker.bindPopup((() => {
      const container = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = `${first.locality}, ${first.province}`;
      container.append(heading);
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

  if (fitView && bounds.length > 1) {
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 10 });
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
      aria-label="Interactive map of listings grouped by city or municipality. Use the plus and minus buttons to zoom, and drag to pan."
    />
    <div v-if="unmappedLocalities.length" class="unmapped-notice" role="status">
      Map marker unavailable for {{ unmappedLocalities.join("; ") }}. Listings remain available in the results.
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
