<script setup lang="ts">
const props = withDefaults(defineProps<{ modelValue: boolean; loading?: boolean; announcementTitle?: string; errorMessage?: string }>(), { loading: false, announcementTitle: '', errorMessage: '' })
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; confirm: []; cancel: [] }>()
</script>

<template>
  <v-dialog :model-value="props.modelValue" @update:model-value="value => emit('update:modelValue', value)" max-width="460" persistent>
    <v-card class="admin-delete-card">
      <p class="admin-eyebrow">{{ $tx('SIKLO / ANNOUNCEMENTS') }}</p>
      <h2>{{ $tx('Delete announcement?') }}</h2>
      <p><strong>{{ props.announcementTitle }}</strong> {{ $tx('will be permanently removed from the marketplace. This action cannot be undone.') }}</p>
      <p v-if="props.errorMessage" class="admin-delete-error" role="alert">{{ $tx(props.errorMessage) }}</p>
      <v-card-actions><v-spacer /><v-btn variant="outlined" color="primary" :disabled="props.loading" @click="emit('cancel')">{{ $tx('Cancel') }}</v-btn><v-btn variant="flat" color="error" :loading="props.loading" @click="emit('confirm')">{{ $tx('Delete announcement') }}</v-btn></v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.admin-delete-card { padding: 24px; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); border-radius: 3px; }
.admin-delete-card h2 { margin: 7px 0 14px; font: 400 27px/1.2 Georgia, serif; }
.admin-delete-card > p:not(.admin-eyebrow) { margin: 0 0 20px; font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; }
.admin-delete-card .admin-delete-error { padding: 10px 12px; border-left: 3px solid #b05243; background: rgba(176,82,67,.09); }
.admin-delete-card .v-card-actions { padding: 0; gap: 8px; flex-wrap: wrap; }
.admin-delete-card .v-btn { text-transform: none; letter-spacing: 0; border-radius: 3px; }
@media(max-width: 420px) { .admin-delete-card { padding: 20px; }.admin-delete-card .v-card-actions .v-btn { flex: 1; } }
</style>
