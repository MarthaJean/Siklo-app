<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import { useToast } from 'vue-toastification'
import InnerLayoutWrapper from '@/layouts/InnerLayoutWrapper.vue'
import { useAuthUserStore } from '@/stores/authUser'
import { useAnnouncementsDataStore } from '@/stores/announcementsData'
import type { AnnouncementType } from '@/stores/announcementsData'
import AnnouncementCreateEditDialog from './dialogs/AnnouncementCreateEditDialog.vue'
import AnnouncementDeleteConfirmationDialog from './dialogs/AnnouncementDeleteConfirmationDialog.vue'
import './adminWorkspace.css'

const store = useAnnouncementsDataStore()
const auth = useAuthUserStore()
const toast = useToast()
const search = shallowRef('')
const formOpen = shallowRef(false)
const editing = shallowRef<AnnouncementType | undefined>()
const deleting = shallowRef<AnnouncementType | undefined>()
const saving = shallowRef(false)
const removing = shallowRef(false)
const localError = shallowRef('')

const matches = computed(() => store.searchAnnouncements(search.value || ''))
const dateLabel = (value: string) => new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(value))

function create() {
  editing.value = undefined
  localError.value = ''
  formOpen.value = true
}
function edit(announcement: AnnouncementType) {
  editing.value = announcement
  localError.value = ''
  formOpen.value = true
}
function cancelForm() {
  formOpen.value = false
  editing.value = undefined
  localError.value = ''
}
function openDelete(announcement: AnnouncementType) {
  localError.value = ''
  deleting.value = announcement
}
function cancelDelete() {
  if (removing.value) return
  deleting.value = undefined
  localError.value = ''
}
async function save(data: { id?: number; title: string; description: string; image_url: string }) {
  if (saving.value) return
  saving.value = true
  localError.value = ''
  try {
    let result: AnnouncementType | undefined
    if (editing.value) {
      result = await store.updateAnnouncement(editing.value.id, {
        title: data.title.trim(), description: data.description.trim(), image_url: data.image_url,
      })
    } else {
      const { user, error } = await auth.getCurrentUser()
      if (error || !user?.id) throw new Error('Administrator authentication is required')
      result = await store.createAnnouncement({
        title: data.title.trim(), description: data.description.trim(), image_url: data.image_url, user_id: user.id,
      })
    }
    if (!result) throw new Error(store.error || 'Announcement could not be saved')
    formOpen.value = false
    editing.value = undefined
    toast.success(data.id ? 'Announcement updated.' : 'Announcement published.')
  } catch (cause) {
    console.error('Announcement save failed:', cause)
    localError.value = 'Announcement could not be saved. Your draft is still available.'
  } finally {
    saving.value = false
  }
}
async function confirmDelete() {
  if (!deleting.value || removing.value) return
  removing.value = true
  localError.value = ''
  try {
    const removed = await store.deleteAnnouncement(deleting.value.id)
    if (!removed) throw new Error(store.error || 'Announcement could not be deleted')
    deleting.value = undefined
    toast.success('Announcement deleted.')
  } catch (cause) {
    console.error('Announcement delete failed:', cause)
    localError.value = 'Announcement could not be deleted. It remains published.'
  } finally {
    removing.value = false
  }
}

onMounted(() => { void store.fetchAnnouncements(true) })
</script>

<template>
  <InnerLayoutWrapper>
    <template #content>
      <main class="admin-page admin-announcements">
        <header class="admin-heading admin-heading--actions">
          <div><p class="admin-eyebrow">{{ $tx('SIKLO / ADMINISTRATION') }}</p><h1>{{ $tx('Announcements') }}</h1><p>{{ $tx('Create and manage marketplace announcements.') }}</p></div>
          <v-btn color="primary" variant="flat" prepend-icon="mdi-plus" @click="create">{{ $tx('New announcement') }}</v-btn>
        </header>

        <div v-if="!formOpen && !deleting && (localError || store.error)" class="admin-feedback" role="alert">{{ localError || $tx('Announcements could not be loaded. Please retry.') }} <button type="button" @click="localError = ''; store.clearError()">{{ $tx('Dismiss') }}</button></div>
        <section class="admin-section" :aria-label="$tx('Announcement directory')">
          <div class="admin-announcement-toolbar" role="search">
            <v-text-field v-model="search" :label="$tx('Search announcements')" :placeholder="$tx('Title or description')" prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details clearable />
            <v-btn v-if="search" variant="text" color="primary" @click="search = ''">{{ $tx('Clear search') }}</v-btn>
            <span class="admin-results" aria-live="polite">{{ store.isLoading && !store.announcements.length ? $tx('Loading announcements.') : $tx('{shown} of {total} loaded announcements', { shown: matches.length, total: store.announcements.length }) }}</span>
          </div>
          <div v-if="store.isLoading && !store.announcements.length" class="admin-state" role="status"><v-progress-circular indeterminate size="24" /> {{ $tx('Loading announcements.') }}</div>
          <div v-else-if="store.error && !store.announcements.length" class="admin-state">{{ $tx('Could not load announcements.') }} <v-btn variant="text" color="primary" @click="store.fetchAnnouncements(true)">{{ $tx('Retry') }}</v-btn></div>
          <div v-else-if="!matches.length" class="admin-state">{{ search ? $tx('No announcements match your search.') : $tx('No announcements yet.') }}</div>
          <template v-else>
            <div class="admin-announcement-list">
              <article v-for="announcement in matches" :key="announcement.id" class="admin-announcement-row">
                <div class="admin-announcement-image">
                  <v-img v-if="announcement.image_url" :src="announcement.image_url" :alt="announcement.title" cover><template #error><v-icon icon="mdi-image-broken-variant" size="26" :aria-label="$tx('Image unavailable')" /></template></v-img>
                  <v-icon v-else icon="mdi-bullhorn" size="27" :aria-label="$tx('No image')" />
                </div>
                <div class="admin-announcement-copy"><h2>{{ announcement.title }}</h2><p>{{ announcement.description }}</p><small>{{ $tx('Published') }} {{ dateLabel(announcement.created_at) }}</small></div>
                <div class="admin-announcement-actions"><v-btn variant="text" color="primary" prepend-icon="mdi-pencil" @click="edit(announcement)">{{ $tx('Edit') }}</v-btn><v-btn variant="text" color="error" prepend-icon="mdi-delete" @click="openDelete(announcement)">{{ $tx('Delete') }}</v-btn></div>
              </article>
            </div>
            <div v-if="store.hasMore && !search" class="admin-pagination"><span>{{ $tx('Showing') }} {{ store.announcements.length }} {{ $tx('loaded announcements') }}</span><v-btn variant="outlined" color="primary" :loading="store.loadingMore" @click="store.loadMoreAnnouncements()">{{ $tx('Load more') }}</v-btn></div>
          </template>
        </section>
        <AnnouncementCreateEditDialog v-model="formOpen" :is-editing="Boolean(editing)" :announcement="editing" :loading="saving" :error-message="localError" @save="save" @cancel="cancelForm" />
        <AnnouncementDeleteConfirmationDialog :model-value="Boolean(deleting)" :announcement-title="deleting?.title || ''" :loading="removing" :error-message="localError" @update:model-value="value => { if (!value) cancelDelete() }" @confirm="confirmDelete" @cancel="cancelDelete" />
      </main>
    </template>
  </InnerLayoutWrapper>
</template>
