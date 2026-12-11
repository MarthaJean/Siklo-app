<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    modelValue: string;
    placeholder?: string;
    suggestionsOpen?: boolean;
    suggestionsId?: string;
    activeDescendant?: string;
  }>(),
  {
    placeholder: "Type your text",
    suggestionsOpen: false,
    suggestionsId: undefined,
    activeDescendant: undefined,
  },
);

const emit = defineEmits<{
  (event: "update:modelValue", value: string): void;
  (event: "submit"): void;
}>();

const onInput = (event: Event) => {
  const target = event.target as HTMLInputElement | null;
  emit("update:modelValue", target?.value ?? "");
};

const onReset = () => {
  emit("update:modelValue", "");
};

const onSubmit = () => {
  emit("submit");
};
</script>

<template>
  <div class="search">
    <input
      type="text"
      class="search__input"
      :aria-label="$tx('Search marketplace goods')"
      :placeholder="props.placeholder"
      :value="props.modelValue"
      :role="props.suggestionsId ? 'combobox' : undefined"
      :aria-autocomplete="props.suggestionsId ? 'list' : undefined"
      :aria-expanded="
        props.suggestionsId ? props.suggestionsOpen : undefined
      "
      :aria-controls="props.suggestionsId"
      :aria-activedescendant="props.activeDescendant"
      @input="onInput"
      @keydown.enter.prevent="onSubmit"
    />
    <button
      class="search__button"
      type="button"
      :aria-label="$tx('Search listings')"
      @click="onSubmit"
    >
      <v-icon class="search__icon" icon="mdi-magnify" size="20" />
    </button>
  </div>
</template>

<style scoped>
.search {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: 44px;
}

.search__input {
  width: 100%;
  height: 44px;
  padding: 0 3rem 0 0.875rem;
  border: 1px solid rgba(var(--v-border-color), 0.16);
  border-radius: 3px;
  background-color: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
  font-family: inherit;
  font-size: 0.9rem;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.search__input:hover {
  border-color: rgba(var(--v-border-color), 0.3);
}

.search__input:focus {
  outline: none;
  border: 2px solid rgb(var(--v-theme-primary));
}

.search__input::placeholder {
  color: rgb(var(--v-theme-on-surface-variant));
}

.search__button {
  position: absolute;
  right: 6px;
  top: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  box-shadow: none;
  transform: translateY(-50%);
  appearance: none;
  cursor: pointer;
}

.search__button:hover .search__icon,
.search__button:focus .search__icon {
  color: rgb(var(--v-theme-primary));
}
.search__button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 1px; }

.search__icon {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.5);
}
</style>
