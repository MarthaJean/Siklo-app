<script setup lang="ts">
import { computed, ref, watch } from "vue";

const props = defineProps<{
  modelValue: boolean;
  title: string;
  prompt: string;
  loading?: boolean;
  confirmLabel?: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "confirm", reason: string): void;
}>();

const reason = ref("");
const open = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit("update:modelValue", value),
});
const valid = computed(() => reason.value.trim().length >= 5);

watch(open, (isOpen) => {
  if (isOpen) reason.value = "";
});

const confirm = () => {
  if (valid.value && !props.loading) emit("confirm", reason.value.trim());
};
</script>

<template>
  <v-dialog v-model="open" max-width="440" :persistent="loading">
    <v-card class="reason-dialog" variant="flat">
      <div class="reason-header"><p>{{ $tx('SIKLO / ORDER ACTION') }}</p><h2><v-icon icon="mdi-close-circle" size="20" color="error" />{{ $tx(title) }}</h2></div>
      <v-card-text class="pt-1">
        <p class="reason-prompt">{{ prompt }}</p>
        <label class="reason-label" for="order-action-reason">{{ $tx('Reason') }}</label>
        <v-textarea
          v-model="reason"
          id="order-action-reason"
          variant="outlined"
          density="comfortable"
          rows="3"
          counter="300"
          maxlength="300"
          :hint="$tx('At least 5 characters. The reason is shown to the other party.')"
          persistent-hint
        />
      </v-card-text>
      <v-card-actions class="px-5 pb-5">
        <v-spacer />
        <v-btn variant="text" :disabled="loading" @click="open = false">{{ $tx('Back') }}</v-btn>
        <v-btn color="error" variant="flat" :disabled="!valid || loading" :loading="loading" @click="confirm">
          {{ confirmLabel || $tx('Confirm') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.reason-dialog { border-radius: 3px !important; background: rgb(var(--v-theme-surface)); }
.reason-header { padding: 20px 20px 8px; }.reason-header p { margin: 0 0 5px; color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .1em; }.reason-header h2 { display: flex; align-items: center; gap: 8px; margin: 0; font: 400 25px/1.2 Georgia, serif; }
.reason-label { display: block; margin: 0 0 6px; font-size: 12px; font-weight: 700; }
.reason-prompt { margin: 0 0 16px; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; line-height: 1.5; }
.reason-dialog :deep(.v-field), .reason-dialog :deep(.v-btn) { border-radius: 3px; }
.reason-dialog :deep(.v-btn) { min-height: 42px; text-transform: none; letter-spacing: 0; }
</style>
