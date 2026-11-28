<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import InnerLayoutWrapper from '@/layouts/InnerLayoutWrapper.vue'
import { adminDisplayName, adminRoleLabel, fetchAdminDirectory } from '@/services/adminUsers'
import type { AdminDirectoryUser } from '@/services/adminUsers'
import { getEmailInitials } from '@/utils/helpers'
import './adminWorkspace.css'

const router = useRouter()
const users = shallowRef<AdminDirectoryUser[]>([])
const loading = shallowRef(true)
const error = shallowRef('')
const recentUsers = computed(() => [...users.value]
  .sort((a, b) => new Date(b.registered_at).getTime() - new Date(a.registered_at).getTime())
  .slice(0, 5))
const buyers = computed(() => users.value.filter(user => user.role_id === 3).length)
const sellers = computed(() => users.value.filter(user => user.role_id === 2).length)
const administrators = computed(() => users.value.filter(user => user.role_id === 1).length)
const verified = computed(() => users.value.filter(user => user.email_verified).length)
const unassigned = computed(() => users.value.length - buyers.value - sellers.value - administrators.value)
const metrics = computed(() => [
  { label: 'Registered users', value: users.value.length, icon: 'mdi-account-group', query: {} },
  { label: 'Buyers', value: buyers.value, icon: 'mdi-basket', query: { role: '3' } },
  { label: 'Sellers', value: sellers.value, icon: 'mdi-store', query: { role: '2' } },
  { label: 'Administrators', value: administrators.value, icon: 'mdi-shield-account', query: { role: '1' } },
  { label: 'Verified accounts', value: verified.value, icon: 'mdi-account-check', query: { verification: 'verified' } },
])
const registeredDate = (value: string) => new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' }).format(new Date(value))
const hasDistinctUsername = (user: AdminDirectoryUser) => Boolean(user.username && user.username.toLocaleLowerCase() !== adminDisplayName(user).toLocaleLowerCase())

async function load() {
  loading.value = true
  error.value = ''
  try {
    users.value = await fetchAdminDirectory()
  } catch (cause) {
    console.error('Admin dashboard directory request failed:', cause)
    error.value = 'Account activity could not be loaded. Please try again.'
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <InnerLayoutWrapper>
    <template #content>
      <main class="admin-page">
        <header class="admin-heading admin-heading--actions">
          <div>
            <p class="admin-eyebrow">SIKLO / ADMINISTRATION</p>
            <h1>Administrator dashboard</h1>
            <p>Manage registered users and monitor account activity.</p>
          </div>
          <v-btn variant="outlined" color="primary" prepend-icon="mdi-refresh" :loading="loading" @click="load">Refresh</v-btn>
        </header>

        <div v-if="error" class="admin-feedback" role="alert">
          {{ error }} <button type="button" @click="load">Retry</button>
        </div>
        <section class="admin-overview admin-overview--five" aria-label="Registered account overview">
          <button v-for="metric in metrics" :key="metric.label" type="button" class="admin-metric admin-metric--link" :aria-label="`View ${metric.label.toLowerCase()} in user management`" @click="router.push({ path: '/admin/user-management', query: metric.query })">
            <v-icon :icon="metric.icon" size="21" aria-hidden="true" />
            <div><span>{{ metric.label }}</span><strong>{{ loading || error ? '—' : metric.value }}</strong></div>
            <v-icon icon="mdi-arrow-right" size="16" class="admin-metric-arrow" aria-hidden="true" />
          </button>
        </section>
        <p v-if="!loading && !error && unassigned" class="admin-role-note">{{ unassigned }} {{ unassigned === 1 ? 'account has' : 'accounts have' }} an unassigned role.</p>

        <section class="admin-section" aria-labelledby="admin-recent-heading">
          <header class="admin-section-head">
            <div><p class="admin-eyebrow">ACCOUNT ACTIVITY</p><h2 id="admin-recent-heading">Recently registered</h2></div>
            <v-btn variant="text" color="primary" append-icon="mdi-arrow-right" to="/admin/user-management">View all users</v-btn>
          </header>
          <div v-if="loading" class="admin-state" role="status"><v-progress-circular indeterminate size="24" /> Loading accounts…</div>
          <div v-else-if="error" class="admin-state">Account activity is unavailable.</div>
          <div v-else-if="!recentUsers.length" class="admin-state">No registered accounts yet.</div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Account status</th><th>Registered</th><th>Actions</th></tr></thead>
                <tbody><tr v-for="user in recentUsers" :key="user.id">
                  <td><div class="admin-user"><span class="admin-avatar" aria-hidden="true">{{ getEmailInitials(user.email) }}</span><div class="admin-user-copy"><strong>{{ adminDisplayName(user) }}</strong><small v-if="hasDistinctUsername(user)">@{{ user.username }}</small></div></div></td>
                  <td class="admin-break">{{ user.email }}</td>
                  <td><span class="admin-role" :class="`admin-role--${user.role_id ?? 'unknown'}`">{{ adminRoleLabel(user.role_id) }}</span></td>
                  <td><span class="admin-status" :class="user.suspended ? 'admin-status--suspended' : 'admin-status--available'">{{ user.suspended ? 'Suspended' : 'Available' }}</span></td>
                  <td>{{ registeredDate(user.registered_at) }}</td>
                  <td><v-btn variant="text" color="primary" size="small" @click="router.push({ path: '/admin/user-management', query: { user: user.id } })">View details</v-btn></td>
                </tr></tbody>
              </table>
            </div>
            <div class="admin-mobile-list">
              <article v-for="user in recentUsers" :key="user.id" class="admin-mobile-row">
                <div class="admin-user"><span class="admin-avatar" aria-hidden="true">{{ getEmailInitials(user.email) }}</span><div class="admin-user-copy"><strong>{{ adminDisplayName(user) }}</strong><small v-if="hasDistinctUsername(user)">@{{ user.username }}</small><small>{{ user.email }}</small></div></div>
                <p><span class="admin-role" :class="`admin-role--${user.role_id ?? 'unknown'}`">{{ adminRoleLabel(user.role_id) }}</span><span class="admin-status" :class="user.suspended ? 'admin-status--suspended' : 'admin-status--available'">{{ user.suspended ? 'Suspended' : 'Available' }}</span><span>{{ registeredDate(user.registered_at) }}</span></p>
                <v-btn variant="text" color="primary" size="small" @click="router.push({ path: '/admin/user-management', query: { user: user.id } })">View details</v-btn>
              </article>
            </div>
          </template>
        </section>
      </main>
    </template>
  </InnerLayoutWrapper>
</template>
