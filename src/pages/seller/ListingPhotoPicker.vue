<script setup lang="ts">
import { ref } from "vue";

withDefaults(defineProps<{
  src?: string | null;
  alt?: string;
  pending?: boolean;
  disabled?: boolean;
  error?: string | null;
  clearLabel?: string;
}>(), { src: null, alt: "Listing photo", pending: false, disabled: false, error: null, clearLabel: "Remove photo" });

const emit = defineEmits<{
  (event: "select", file: File): void;
  (event: "clear"): void;
}>();

const input = ref<HTMLInputElement | null>(null);
const dragging = ref(false);
const openPicker = () => input.value?.click();
const select = (files: FileList | null | undefined) => {
  const file = files?.[0];
  if (file) emit("select", file);
  if (input.value) input.value.value = "";
};
const onInputChange = (event: Event) => {
  select((event.target as HTMLInputElement).files);
};
const drop = (event: DragEvent) => {
  dragging.value = false;
  select(event.dataTransfer?.files);
};
</script>

<template>
  <div class="photo-picker">
    <input ref="input" hidden tabindex="-1" type="file" accept="image/png,image/jpeg,image/webp" :disabled="disabled" @change="onInputChange" />
    <button type="button" class="photo-dropzone" :class="{ 'photo-dropzone--active': dragging, 'photo-dropzone--filled': src }" :disabled="disabled" :aria-label="src ? $tx('Replace listing photo') : $tx('Choose listing photo')" @click="openPicker" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="drop">
      <img v-if="src" :src="src" :alt="alt" />
      <span v-else class="photo-empty"><v-icon icon="mdi-image-plus" size="28" aria-hidden="true" /><strong>{{ $tx('Drop a photo or browse') }}</strong><small>{{ $tx('PNG, JPG or WEBP · up to 5 MB') }}</small></span>
    </button>
    <div v-if="src" class="photo-controls">
      <span><v-icon icon="mdi-check-circle" size="16" aria-hidden="true" />{{ pending ? $tx('New photo selected') : $tx('Current photo') }}</span>
      <button type="button" :disabled="disabled" @click="openPicker">{{ $tx('Replace photo') }}</button>
      <button v-if="pending" type="button" :disabled="disabled" @click="emit('clear')">{{ $tx(clearLabel) }}</button>
    </div>
    <p v-if="error" class="photo-error" role="alert">{{ $tx(error) }}</p>
    <p v-else-if="src" class="photo-hint">{{ $tx('PNG, JPG or WEBP · up to 5 MB') }}</p>
  </div>
</template>

<style scoped>
.photo-picker { min-width: 0; }
.photo-dropzone { display: block; width: 100%; min-height: 168px; padding: 0; border: 1px dashed rgba(var(--v-theme-on-surface), .3); border-radius: 3px; color: rgb(var(--v-theme-on-surface)); background: rgba(var(--v-theme-primary), .025); cursor: pointer; overflow: hidden; }
.photo-dropzone:hover, .photo-dropzone--active { border-color: rgb(var(--v-theme-primary)); background: rgba(var(--v-theme-primary), .07); }
.photo-dropzone:focus-visible, .photo-controls button:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.photo-dropzone--filled { min-height: 0; border-style: solid; }
.photo-dropzone img { display: block; width: 100%; height: 178px; object-fit: cover; }
.photo-empty { display: flex; min-height: 168px; flex-direction: column; align-items: center; justify-content: center; gap: 7px; padding: 16px; }
.photo-empty .v-icon { color: rgb(var(--v-theme-primary)); }
.photo-empty strong { font-size: 13px; }
.photo-empty small, .photo-hint { font-size: 11px; color: rgb(var(--v-theme-on-surface-variant)); }
.photo-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 8px; font-size: 11px; }
.photo-controls span { display: inline-flex; align-items: center; gap: 5px; margin-right: auto; color: rgb(var(--v-theme-on-surface-variant)); }
.photo-controls button { border: 0; padding: 5px 0; color: rgb(var(--v-theme-primary)); background: transparent; font-weight: 700; cursor: pointer; }
.photo-controls button:disabled, .photo-dropzone:disabled { opacity: .55; cursor: not-allowed; }
.photo-hint { margin: 7px 0 0; }
.photo-error { margin: 7px 0 0; color: rgb(var(--v-theme-error)); font-size: 12px; }
</style>
