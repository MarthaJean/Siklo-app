<script setup lang="ts">
import { tx } from "@/stores/locale";
import { computed, reactive, shallowRef, watch } from 'vue'
import { useDisplay } from 'vuetify'
import { supabase } from '@/lib/supabase'
import type { AnnouncementType } from '@/stores/announcementsData'

const props = withDefaults(defineProps<{
  modelValue: boolean
  isEditing?: boolean
  announcement?: AnnouncementType
  loading?: boolean
  errorMessage?: string
}>(), { isEditing: false, loading: false, errorMessage: '' })
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  save: [data: { id?: number; title: string; description: string; image_url: string }]
  cancel: []
}>()
const { smAndDown } = useDisplay()
const form = shallowRef<{ validate: () => Promise<{ valid: boolean }> } | null>(null)
const fileInput = shallowRef<HTMLInputElement | null>(null)
const selectedFile = shallowRef<File | null>(null)
const uploadedPath = shallowRef<string | null>(null)
const previewUrl = shallowRef('')
const uploading = shallowRef(false)
const fileError = shallowRef('')
const isDragging = shallowRef(false)
const draft = reactive({ title: '', description: '', image_url: '' })
const busy = computed(() => props.loading || uploading.value)
const show = computed({ get: () => props.modelValue, set: value => emit('update:modelValue', value) })
const image = computed(() => previewUrl.value || draft.image_url)
const rules = { required: (value: string) => Boolean(value?.trim()) || tx('This field is required') }

function clearLocalPreview() {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
}
watch(() => props.modelValue, open => {
  if (!open) return
  clearLocalPreview()
  draft.title = props.isEditing ? props.announcement?.title ?? '' : ''
  draft.description = props.isEditing ? props.announcement?.description ?? '' : ''
  draft.image_url = props.isEditing ? props.announcement?.image_url ?? '' : ''
  selectedFile.value = null
  uploadedPath.value = null
  fileError.value = ''
})
function chooseFile(file?: File) {
  if (!file) return
  if (!['image/png', 'image/jpeg', 'image/gif'].includes(file.type)) {
    fileError.value = 'Choose a PNG, JPG, or GIF image.'
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    fileError.value = 'The image must be 5 MB or smaller.'
    return
  }
  clearLocalPreview()
  selectedFile.value = file
  previewUrl.value = URL.createObjectURL(file)
  fileError.value = ''
}
function onFileChange(event: Event) {
  chooseFile((event.target as HTMLInputElement).files?.[0])
  if (fileInput.value) fileInput.value.value = ''
}
function onDrop(event: DragEvent) {
  event.preventDefault()
  isDragging.value = false
  chooseFile(event.dataTransfer?.files?.[0])
}
async function cleanupUploadedDraft() {
  if (!uploadedPath.value) return
  const path = uploadedPath.value
  uploadedPath.value = null
  const { error } = await supabase.storage.from('announcements').remove([path])
  if (error) console.error('Could not clean up an unsaved announcement image:', error)
}
async function removeImage() {
  if (busy.value) return
  await cleanupUploadedDraft()
  clearLocalPreview()
  selectedFile.value = null
  draft.image_url = ''
  fileError.value = ''
}
async function cancel() {
  if (busy.value) return
  await cleanupUploadedDraft()
  clearLocalPreview()
  emit('cancel')
}
async function save() {
  if (busy.value || !(await form.value?.validate())?.valid) return
  fileError.value = ''
  if (selectedFile.value) {
    const file = selectedFile.value
    uploading.value = true
    try {
      await cleanupUploadedDraft()
      const extension = file.type === 'image/png' ? 'png' : file.type === 'image/gif' ? 'gif' : 'jpg'
      const path = `${crypto.randomUUID()}.${extension}`
      const { error } = await supabase.storage.from('announcements').upload(path, file, { cacheControl: '3600', upsert: false, contentType: file.type })
      if (error) throw error
      uploadedPath.value = path
      draft.image_url = supabase.storage.from('announcements').getPublicUrl(path).data.publicUrl
      selectedFile.value = null
      clearLocalPreview()
    } catch (cause) {
      console.error('Announcement image upload failed:', cause)
      fileError.value = 'Image upload failed. Your draft is still available; try again.'
      return
    } finally { uploading.value = false }
  }
  emit('save', { id: props.announcement?.id, title: draft.title.trim(), description: draft.description.trim(), image_url: draft.image_url })
}
</script>

<template>
  <v-dialog v-model="show" persistent location="right" transition="slide-x-reverse-transition" :width="smAndDown ? '100%' : 800" :fullscreen="smAndDown" content-class="admin-dialog-content">
    <div class="admin-drawer admin-announcement-drawer">
      <header class="admin-drawer-head"><div><p class="admin-eyebrow">{{ $tx('SIKLO / ANNOUNCEMENTS') }}</p><h2>{{ isEditing ? $tx('Edit announcement') : $tx('New announcement') }}</h2></div><v-btn icon="mdi-close" variant="text" :aria-label="$tx('Close announcement form')" :disabled="busy" @click="cancel" /></header>
      <div class="admin-drawer-body">
        <div v-if="errorMessage" class="admin-feedback" role="alert">{{ $tx(errorMessage) }}</div>
        <div v-if="fileError" class="admin-feedback" role="alert">{{ $tx(fileError) }}</div>
        <v-form ref="form" @submit.prevent="save">
          <section class="admin-detail-section"><h3>{{ $tx('Announcement information') }}</h3><div class="admin-announcement-fields"><v-text-field v-model="draft.title" :label="$tx('Title')" variant="outlined" density="comfortable" :rules="[rules.required]" maxlength="150" counter /><v-textarea v-model="draft.description" :label="$tx('Description')" variant="outlined" density="comfortable" :rules="[rules.required]" rows="5" auto-grow /></div></section>
          <section class="admin-detail-section"><h3>{{ $tx('Announcement image') }}</h3><p class="admin-form-help">{{ $tx('Optional PNG, JPG, or GIF image, up to 5 MB.') }}</p><div class="admin-image-picker" :class="{ 'admin-image-picker--dragging': isDragging }" @dragover.prevent="isDragging = true" @dragleave="isDragging = false" @drop="onDrop"><input ref="fileInput" type="file" accept="image/png,image/jpeg,image/gif" class="admin-file-input" :aria-label="$tx('Choose announcement image')" @change="onFileChange" /><div v-if="image" class="admin-image-preview"><img :src="image" :alt="$tx('Announcement image preview')" /><v-btn variant="text" color="error" :disabled="busy" @click="removeImage">{{ $tx('Remove image') }}</v-btn></div><div v-else class="admin-image-empty"><v-icon icon="mdi-image-plus" size="28" /><span>{{ $tx('Choose an image or drop one here') }}</span></div><v-btn variant="outlined" color="primary" :disabled="busy" @click="fileInput?.click()">{{ image ? $tx('Replace image') : $tx('Choose image') }}</v-btn></div></section>
          <section class="admin-detail-section"><h3>{{ $tx('Preview') }}</h3><p class="admin-form-help">{{ $tx('Unsaved preview · appears on the marketplace after publishing.') }}</p><div class="admin-announcement-preview"><div class="admin-announcement-preview-image"><img v-if="image" :src="image" alt="" /><v-icon v-else icon="mdi-bullhorn" size="28" /></div><div><strong>{{ draft.title || $tx('Announcement title') }}</strong><p>{{ draft.description || $tx('Announcement description') }}</p></div></div></section>
        </v-form>
      </div>
      <footer class="admin-drawer-foot"><v-btn variant="outlined" color="primary" :disabled="busy" @click="cancel">{{ $tx('Cancel') }}</v-btn><v-btn color="primary" variant="flat" :loading="busy" @click="save">{{ isEditing ? $tx('Save changes') : $tx('Publish announcement') }}</v-btn></footer>
    </div>
  </v-dialog>
</template>
