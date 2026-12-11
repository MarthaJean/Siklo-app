<script setup lang="ts">
import { tx } from "@/stores/locale";
import { computed, onMounted, shallowRef, watch } from 'vue'
import { useDisplay } from 'vuetify'
import { useRoute, useRouter } from 'vue-router'
import { useAuthUserStore } from '@/stores/authUser'
import { getEmailInitials } from '@/utils/helpers'
import { adminDisplayName, adminRoleLabel, changeAccountSuspension, fetchAdminDirectory, sendAccountRecovery } from '@/services/adminUsers'
import type { AdminDirectoryUser } from '@/services/adminUsers'
import { filterDirectory } from '../adminDirectoryModel'

const route = useRoute()
const router = useRouter()
const auth = useAuthUserStore()
const { smAndDown } = useDisplay()
const users = shallowRef<AdminDirectoryUser[]>([])
const loading = shallowRef(true)
const error = shallowRef('')
const notice = shallowRef('')
const search = shallowRef('')
const roleFilter = shallowRef('all')
const statusFilter = shallowRef('all')
const verificationFilter = shallowRef('all')
const sort = shallowRef<'newest' | 'oldest'>('newest')
const page = shallowRef(1)
const selected = shallowRef<AdminDirectoryUser | null>(null)
const recoveryUser = shallowRef<AdminDirectoryUser | null>(null)
const actionUser = shallowRef<AdminDirectoryUser | null>(null)
const sending = shallowRef(false)
const changing = shallowRef(false)
const PAGE_SIZE = 20
// Enable only after the server operation and immediate session enforcement are deployed.
const managementAvailable = import.meta.env.VITE_ADMIN_ACCOUNT_ACTIONS_ENABLED === 'true'

const filtered = computed(() => filterDirectory(users.value, {
  search: search.value,
  role: roleFilter.value,
  status: statusFilter.value,
  verification: verificationFilter.value,
  sort: sort.value,
}))
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))
const visible = computed(() => filtered.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))
const activeFilters = computed(() => Boolean(search.value?.trim()) || roleFilter.value !== 'all' || statusFilter.value !== 'all' || verificationFilter.value !== 'all' || sort.value !== 'newest')
const registeredDate = (value: string) => new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(value))
const distinctUsername = (user: AdminDirectoryUser) => Boolean(user.username && user.username.toLocaleLowerCase() !== adminDisplayName(user).toLocaleLowerCase())
const canManage = (user: AdminDirectoryUser) => (user.role_id === 2 || user.role_id === 3) && user.id !== auth.userData?.id
const actionLabel = (user: AdminDirectoryUser) => user.suspended ? 'Reactivate account' : 'Suspend account'
const queryValue = (value: unknown, allowed: string[], fallback: string) => typeof value === 'string' && allowed.includes(value) ? value : fallback

watch(() => route.query, query => {
  search.value = typeof query.search === 'string' ? query.search : ''
  roleFilter.value = queryValue(query.role, ['1', '2', '3'], 'all')
  statusFilter.value = queryValue(query.status, ['available', 'suspended'], 'all')
  verificationFilter.value = queryValue(query.verification, ['verified', 'unverified'], 'all')
  sort.value = queryValue(query.sort, ['newest', 'oldest'], 'newest') as 'newest' | 'oldest'
  selected.value = typeof query.user === 'string' ? users.value.find(user => user.id === query.user) ?? null : null
}, { immediate: true })

watch([search, roleFilter, statusFilter, verificationFilter, sort], () => {
  page.value = 1
  const next = { ...route.query }
  for (const key of ['search', 'role', 'status', 'verification', 'sort']) delete next[key]
  if (search.value?.trim()) next.search = search.value.trim()
  if (roleFilter.value !== 'all') next.role = roleFilter.value
  if (statusFilter.value !== 'all') next.status = statusFilter.value
  if (verificationFilter.value !== 'all') next.verification = verificationFilter.value
  if (sort.value !== 'newest') next.sort = sort.value
  const same = ['search', 'role', 'status', 'verification', 'sort']
    .every(key => (next[key] ?? null) === (route.query[key] ?? null))
  if (!same) void router.replace({ query: next })
})

async function load() {
  loading.value = true
  error.value = ''
  try {
    users.value = await fetchAdminDirectory()
    selected.value = typeof route.query.user === 'string' ? users.value.find(user => user.id === route.query.user) ?? null : null
  } catch (cause) {
    console.error('Admin user directory request failed:', cause)
    error.value = 'User accounts could not be loaded. Please try again.'
  } finally { loading.value = false }
}
function clearFilters() {
  search.value = ''
  roleFilter.value = 'all'
  statusFilter.value = 'all'
  verificationFilter.value = 'all'
  sort.value = 'newest'
}
function view(user: AdminDirectoryUser) {
  selected.value = user
  void router.replace({ query: { ...route.query, user: user.id } })
}
function closeDrawer() {
  selected.value = null
  const query = { ...route.query }
  delete query.user
  void router.replace({ query })
}
function onDrawerModelChange(value: boolean) {
  if (!value) closeDrawer()
}
async function sendRecovery() {
  if (!recoveryUser.value || sending.value) return
  sending.value = true
  error.value = ''
  notice.value = ''
  try {
    await sendAccountRecovery(recoveryUser.value.email)
    notice.value = tx('Password recovery requested for {email}.', { email: recoveryUser.value.email })
    recoveryUser.value = null
  } catch (cause) {
    console.error('Admin recovery request failed:', cause)
    error.value = 'The recovery email could not be requested. Please try again.'
    recoveryUser.value = null
  } finally { sending.value = false }
}
async function confirmAccountAction() {
  const target = actionUser.value
  if (!target || !managementAvailable || !canManage(target) || changing.value) return
  changing.value = true
  error.value = ''
  notice.value = ''
  try {
    await changeAccountSuspension(target.id, target.suspended ? 'reactivate' : 'suspend')
    await load()
    const refreshed = users.value.find(user => user.id === target.id)
    if (!refreshed || refreshed.suspended === target.suspended) throw new Error('Account status did not change after refresh')
    actionUser.value = null
    notice.value = tx(target.suspended ? '{name} was reactivated.' : '{name} was suspended.', { name: adminDisplayName(target) })
  } catch (cause) {
    console.error('Admin account action failed:', cause)
    error.value = 'The account could not be updated. Its previous status is unchanged.'
  } finally { changing.value = false }
}
defineExpose({ load })
onMounted(load)
</script>

<template>
  <section :aria-label="$tx('User directory')">
    <div v-if="error" class="admin-feedback" role="alert">{{ $tx(error) }} <button type="button" @click="load">{{ $tx('Retry') }}</button></div>
    <div v-if="notice" class="admin-feedback admin-feedback--success" role="status">{{ notice }}</div>
    <section class="admin-section">
      <div class="admin-toolbar" role="search" :aria-label="$tx('Filter registered users')">
        <v-text-field v-model="search" :label="$tx('Search users')" :placeholder="$tx('Name, username or email')" prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details clearable />
        <v-select v-model="roleFilter" :item-title="(o) => $tx(o.title)" :label="$tx('Role')" :items="[{title:'All roles',value:'all'},{title:'Administrator',value:'1'},{title:'Buyer',value:'3'},{title:'Seller',value:'2'}]" variant="outlined" density="compact" hide-details />
        <v-select v-model="statusFilter" :item-title="(o) => $tx(o.title)" :label="$tx('Account status')" :items="[{title:'All statuses',value:'all'},{title:'Available',value:'available'},{title:'Suspended',value:'suspended'}]" variant="outlined" density="compact" hide-details />
        <v-select v-model="verificationFilter" :item-title="(o) => $tx(o.title)" :label="$tx('Email verification')" :items="[{title:'All',value:'all'},{title:'Verified',value:'verified'},{title:'Unverified',value:'unverified'}]" variant="outlined" density="compact" hide-details />
        <v-select v-model="sort" :item-title="(o) => $tx(o.title)" :label="$tx('Registered')" :items="[{title:'Newest first',value:'newest'},{title:'Oldest first',value:'oldest'}]" variant="outlined" density="compact" hide-details />
      </div>
      <div class="admin-directory-meta"><p class="admin-results" aria-live="polite">{{ loading ? $tx('Loading accounts.') : error ? $tx('Results unavailable') : $tx('{shown} of {total} registered users', { shown: filtered.length, total: users.length }) }}</p><v-btn v-if="activeFilters" variant="text" color="primary" prepend-icon="mdi-filter-remove" @click="clearFilters">{{ $tx('Clear filters') }}</v-btn></div>
      <div v-if="loading" class="admin-state" role="status"><v-progress-circular indeterminate size="24" /> {{ $tx('Loading users.') }}</div>
      <div v-else-if="error" class="admin-state">{{ $tx('User directory is unavailable.') }}</div>
      <div v-else-if="!filtered.length" class="admin-state">{{ users.length ? $tx('No accounts match these filters.') : $tx('No registered accounts yet.') }}</div>
      <template v-else>
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead><tr><th>{{ $tx('User') }}</th><th>{{ $tx('Email') }}</th><th>{{ $tx('Role') }}</th><th>{{ $tx('Account status') }}</th><th>{{ $tx('Registered') }}</th><th>{{ $tx('Actions') }}</th></tr></thead>
            <tbody><tr v-for="user in visible" :key="user.id">
              <td><div class="admin-user"><span class="admin-avatar" aria-hidden="true">{{ getEmailInitials(user.email) }}</span><div class="admin-user-copy"><strong>{{ adminDisplayName(user) }}</strong><small v-if="distinctUsername(user)">@{{ user.username }}</small></div></div></td>
              <td class="admin-break">{{ user.email }}</td>
              <td><span class="admin-role" :class="`admin-role--${user.role_id ?? 'unknown'}`">{{ $tx(adminRoleLabel(user.role_id)) }}</span></td>
              <td><span class="admin-status" :class="user.suspended ? 'admin-status--suspended' : 'admin-status--available'">{{ user.suspended ? $tx('Suspended') : $tx('Available') }}</span></td>
              <td>{{ registeredDate(user.registered_at) }}</td><td><v-btn variant="text" size="small" color="primary" @click="view(user)">{{ $tx('View details') }}</v-btn></td>
            </tr></tbody>
          </table>
        </div>
        <div class="admin-mobile-list">
          <article v-for="user in visible" :key="user.id" class="admin-mobile-row">
            <div class="admin-user"><span class="admin-avatar" aria-hidden="true">{{ getEmailInitials(user.email) }}</span><div class="admin-user-copy"><strong>{{ adminDisplayName(user) }}</strong><small v-if="distinctUsername(user)">@{{ user.username }}</small><small>{{ user.email }}</small></div></div>
            <p><span class="admin-role" :class="`admin-role--${user.role_id ?? 'unknown'}`">{{ $tx(adminRoleLabel(user.role_id)) }}</span><span class="admin-status" :class="user.suspended ? 'admin-status--suspended' : 'admin-status--available'">{{ user.suspended ? $tx('Suspended') : $tx('Available') }}</span><span>{{ registeredDate(user.registered_at) }}</span></p>
            <v-btn variant="text" size="small" color="primary" @click="view(user)">{{ $tx('View details') }}</v-btn>
          </article>
        </div>
        <nav v-if="pageCount > 1" class="admin-pagination" :aria-label="$tx('User directory pages')"><span>{{ $tx('Page') }} {{ page }} {{ $tx('of') }} {{ pageCount }}</span><div><v-btn size="small" variant="outlined" :disabled="page <= 1" @click="page--">{{ $tx('Previous') }}</v-btn><v-btn size="small" variant="outlined" :disabled="page >= pageCount" @click="page++">{{ $tx('Next') }}</v-btn></div></nav>
      </template>
    </section>

    <v-dialog :model-value="Boolean(selected)" @update:model-value="onDrawerModelChange" location="right" transition="slide-x-reverse-transition" :width="smAndDown ? '100%' : 780" :fullscreen="smAndDown" class="admin-user-dialog" content-class="admin-dialog-content">
      <div v-if="selected" class="admin-drawer">
        <header class="admin-drawer-head"><div><p class="admin-eyebrow">{{ $tx('SIKLO / USER DETAILS') }}</p><h2>{{ adminDisplayName(selected) }}</h2></div><v-btn icon="mdi-close" variant="text" :aria-label="$tx('Close user details')" @click="closeDrawer" /></header>
        <div class="admin-drawer-body">
          <section class="admin-drawer-overview" :aria-label="$tx('Account overview')">
            <span class="admin-avatar" aria-hidden="true">{{ getEmailInitials(selected.email) }}</span>
            <div class="admin-user-copy"><small v-if="selected.username && distinctUsername(selected)">@{{ selected.username }}</small><small>{{ selected.email }}</small></div>
            <div class="admin-overview-status"><span class="admin-role" :class="`admin-role--${selected.role_id ?? 'unknown'}`">{{ $tx(adminRoleLabel(selected.role_id)) }}</span><span class="admin-status" :class="selected.suspended ? 'admin-status--suspended' : 'admin-status--available'">{{ selected.suspended ? $tx('Suspended') : $tx('Available') }}</span></div>
          </section>
          <section class="admin-detail-section"><h3>{{ $tx('Personal information') }}</h3><dl class="admin-detail-grid"><div><dt>{{ $tx('Full name') }}</dt><dd>{{ selected.full_name || $tx('Not provided') }}</dd></div><div><dt>{{ $tx('Username') }}</dt><dd>{{ selected.username || $tx('Not provided') }}</dd></div><div><dt>{{ $tx('Email address') }}</dt><dd>{{ selected.email }}</dd></div><div><dt>{{ $tx('Phone number') }}</dt><dd>{{ selected.phone || $tx('Not provided') }}</dd></div></dl></section>
          <section class="admin-detail-section"><h3>{{ $tx('Account information') }}</h3><dl class="admin-detail-grid"><div><dt>{{ $tx('Account role') }}</dt><dd>{{ $tx(adminRoleLabel(selected.role_id)) }}</dd></div><div><dt>{{ $tx('Registered') }}</dt><dd>{{ registeredDate(selected.registered_at) }}</dd></div><div><dt>{{ $tx('Email verification') }}</dt><dd><span class="admin-status" :class="selected.email_verified ? 'admin-status--available' : 'admin-status--unverified'">{{ selected.email_verified ? $tx('Verified') : $tx('Unverified') }}</span></dd></div><div><dt>{{ $tx('Account status') }}</dt><dd><span class="admin-status" :class="selected.suspended ? 'admin-status--suspended' : 'admin-status--available'">{{ selected.suspended ? $tx('Suspended') : $tx('Available') }}</span></dd></div></dl></section>
          <section class="admin-detail-section admin-management"><h3>{{ $tx('Account management') }}</h3><p v-if="selected.role_id === 1">{{ $tx('Administrator accounts are protected from ordinary account-management actions.') }}</p><p v-else-if="!managementAvailable">{{ $tx('Suspension and reactivation will be available after the server security boundary is deployed and verified.') }}</p><p v-else>{{ $tx('Suspension blocks account access while preserving listings, orders and account history. Reactivation restores the original role and identity.') }}</p></section>
        </div>
        <footer class="admin-drawer-foot"><v-btn variant="outlined" color="primary" @click="closeDrawer">{{ $tx('Close') }}</v-btn><v-btn v-if="selected.role_id !== 1" variant="text" color="primary" prepend-icon="mdi-email-lock" @click="recoveryUser = selected">{{ $tx('Send recovery email') }}</v-btn><v-btn v-if="managementAvailable && canManage(selected)" :color="selected.suspended ? 'primary' : 'error'" variant="flat" @click="actionUser = selected">{{ $tx(actionLabel(selected)) }}</v-btn></footer>
      </div>
    </v-dialog>
    <v-dialog :model-value="Boolean(recoveryUser)" @update:model-value="value => { if (!value) recoveryUser = null }" max-width="440"><v-card v-if="recoveryUser" class="admin-confirm-card"><v-card-title>{{ $tx('Send password recovery?') }}</v-card-title><v-card-text>{{ $tx('A recovery email will be requested for') }} {{ recoveryUser.email }}{{ $tx('. The account holder controls the password change.') }}</v-card-text><v-card-actions><v-spacer /><v-btn variant="text" :disabled="sending" @click="recoveryUser = null">{{ $tx('Cancel') }}</v-btn><v-btn color="primary" :loading="sending" @click="sendRecovery">{{ $tx('Send recovery email') }}</v-btn></v-card-actions></v-card></v-dialog>
    <v-dialog :model-value="Boolean(actionUser)" @update:model-value="value => { if (!value && !changing) actionUser = null }" max-width="460"><v-card v-if="actionUser" class="admin-confirm-card"><v-card-title>{{ actionUser.suspended ? $tx('Reactivate account?') : $tx('Suspend account?') }}</v-card-title><v-card-text><strong>{{ adminDisplayName(actionUser) }}</strong> ({{ actionUser.email }})<p>{{ actionUser.suspended ? $tx('This restores account access with the original role and preserves all records.') : $tx('This blocks access to the marketplace while preserving listings, orders, messages and history.') }}</p></v-card-text><v-card-actions><v-spacer /><v-btn variant="text" :disabled="changing" @click="actionUser = null">{{ $tx('Cancel') }}</v-btn><v-btn :color="actionUser.suspended ? 'primary' : 'error'" :loading="changing" @click="confirmAccountAction">{{ $tx(actionLabel(actionUser)) }}</v-btn></v-card-actions></v-card></v-dialog>
  </section>
</template>
