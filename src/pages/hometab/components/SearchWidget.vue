<template>
  <div
    ref="widgetRef"
    class="search-widget"
    @focusin="onFocusIn"
    @focusout="onFocusOut"
    @keydown.down.prevent="moveActive(1)"
    @keydown.up.prevent="moveActive(-1)"
    @keydown.esc.prevent="closeSuggestions"
  >
    <SearchBar
      :model-value="query"
      :placeholder="t('marketplace.searchPlaceholder')"
      :suggestions-open="showSuggestions"
      suggestions-id="search-recommendations"
      :active-descendant="activeDescendant"
      @update:model-value="onQueryUpdate"
      @submit="handleSubmit"
    />

    <div
      v-if="showSuggestions"
      id="search-recommendations"
      class="search-suggestions"
      role="listbox"
      :aria-label="$tx('Matching goods from recent listings')"
    >
      <div ref="listRef" class="suggestions-list">
        <div
          v-for="(item, index) in filteredListings"
          :id="`search-suggestion-${index}`"
          :key="item.id"
          class="suggestion-item"
          :class="{ 'suggestion-item--active': index === activeIndex }"
          role="option"
          :aria-selected="index === activeIndex"
          :data-suggestion-index="index"
          @mousedown.prevent
          @click="selectSuggestion(item)"
        >
          <span class="suggestion-thumb">
            <img v-if="item.image_url" :src="item.image_url" alt="" loading="lazy" />
            <v-icon v-else icon="mdi-leaf" size="19" aria-hidden="true" />
          </span>
          <span class="suggestion-copy">
            <span class="suggestion-title">{{ item.title || $tx('Untitled listing') }}</span>
            <span class="suggestion-subtitle">{{ item.type || $tx('Material listing') }}</span>
          </span>
          <span class="suggestion-price">{{ item.price == null ? $tx('Price unavailable') : formatPricePhp(item.price) }}</span>
        </div>

        <p v-if="filteredListings.length === 0" class="suggestion-empty">
          {{ $tx('No recent matches. Press Enter to search all goods.') }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useListingsDataStore } from "@/stores/listingsData";
import type { ListingType } from "@/stores/listingsData";
import { formatPricePhp } from "@/pages/hometab/utils/helpers";
import SearchBar from "@/components/ui/SearchBar.vue";
import { useI18n } from "@/stores/locale";
import { matchesMarketplaceQuery } from "@/pages/hometab/utils/matchesMarketplaceQuery";

const { t } = useI18n();

const props = withDefaults(defineProps<{ modelValue?: string; navigateOnSubmit?: boolean }>(), {
  modelValue: "",
  navigateOnSubmit: true,
});
const emit = defineEmits<{ "update:modelValue": [value: string] }>();
const query = ref(props.modelValue);
watch(() => props.modelValue, (value) => { query.value = value; });
const suggestionsOpen = ref(false);
const activeIndex = ref(-1);
const listRef = ref<HTMLElement | null>(null);
const widgetRef = ref<HTMLElement | null>(null);
const router = useRouter();
const listingsStore = useListingsDataStore();

const filteredListings = computed(() => {
  const term = query.value.trim().toLowerCase();
  if (!term) return [];

  return listingsStore.listings.filter((item) =>
    matchesMarketplaceQuery(term, [item.title, item.description, item.type]),
  ).slice(0, 6);
});

const showSuggestions = computed(
  () => suggestionsOpen.value && query.value.trim().length > 0,
);

const activeDescendant = computed(() =>
  activeIndex.value >= 0 ? `search-suggestion-${activeIndex.value}` : undefined,
);

const closeSuggestions = () => {
  suggestionsOpen.value = false;
  activeIndex.value = -1;
};

const scrollActiveIntoView = async () => {
  await nextTick();
  const list = listRef.value;
  if (!list || activeIndex.value < 0) return;

  const item = list.querySelector<HTMLElement>(
    `[data-suggestion-index="${activeIndex.value}"]`,
  );
  if (!item) return;

  const itemTop = item.offsetTop;
  const itemBottom = itemTop + item.offsetHeight;

  if (itemTop < list.scrollTop) {
    list.scrollTop = itemTop;
  } else if (itemBottom > list.scrollTop + list.clientHeight) {
    list.scrollTop = itemBottom - list.clientHeight;
  }
};

const onQueryUpdate = (value: string) => {
  query.value = value;
  emit("update:modelValue", value);
  activeIndex.value = -1;
  suggestionsOpen.value = value.trim().length > 0;
};

const onFocusIn = () => {
  if (query.value.trim()) {
    suggestionsOpen.value = true;
  }
};

const onFocusOut = (event: FocusEvent) => {
  const root = event.currentTarget as HTMLElement;
  const next = event.relatedTarget as Node | null;

  if (!next || !root.contains(next)) {
    closeSuggestions();
  }
};

const moveActive = (delta: number) => {
  if (!query.value.trim()) return;

  if (!suggestionsOpen.value) {
    suggestionsOpen.value = true;
  }

  const count = filteredListings.value.length;
  if (count === 0) return;

  let next = activeIndex.value + delta;
  if (next < 0) next = -1;
  else if (next >= count) next = 0;

  activeIndex.value = next;
  scrollActiveIntoView();
};

const goToSearch = () => {
  const q = query.value.trim();
  closeSuggestions();
  if (props.navigateOnSubmit) router.push({ path: "/search", query: q ? { q } : {} });
};

const selectSuggestion = (item: ListingType) => {
  query.value = item.title || "";
  emit("update:modelValue", query.value);
  closeSuggestions();
  goToSearch();
};

const handleSubmit = () => {
  if (showSuggestions.value && activeIndex.value >= 0) {
    const item = filteredListings.value[activeIndex.value];
    if (item) {
      selectSuggestion(item);
      return;
    }
  }

  goToSearch();
};

const onDocumentPointerDown = (event: PointerEvent) => {
  const root = widgetRef.value;
  if (root && !root.contains(event.target as Node)) {
    closeSuggestions();
  }
};

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown, true);
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown, true);
});
</script>

<style scoped>
.search-widget {
  position: relative;
  width: 100%;
  min-width: 0;
}

.search-suggestions {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 40;
  max-height: min(320px, 55vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-border-color), 0.18);
  border-radius: 3px;
  box-shadow: 0 12px 30px rgba(39, 61, 49, 0.16);
}

.suggestions-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.suggestion-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  border-radius: 3px;
  cursor: pointer;
}

.suggestion-item:hover,
.suggestion-item--active {
  background: rgba(var(--v-theme-primary), 0.1);
}

.suggestion-thumb {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  overflow: hidden;
  border-radius: 3px;
  background: rgba(var(--v-theme-surface-variant), 0.5);
}

.suggestion-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.suggestion-copy {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  flex-direction: column;
}

.suggestion-title,
.suggestion-subtitle {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.suggestion-title {
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.875rem;
  font-weight: 600;
}

.suggestion-subtitle {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.75rem;
}

.suggestion-price { flex: none; color: rgb(var(--v-theme-on-surface)); font-size: 12px; font-weight: 700; }

.suggestion-empty {
  margin: 0;
  padding: 12px 10px;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 0.875rem;
}
</style>
