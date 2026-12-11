<script setup lang="ts">
import { shallowRef } from 'vue'
import InnerLayoutWrapper from '@/layouts/InnerLayoutWrapper.vue'
import UserManagementTable from './components/UserManagementTable.vue'
import './adminWorkspace.css'

const directory = shallowRef<InstanceType<typeof UserManagementTable> | null>(null)
</script>
<template>
  <InnerLayoutWrapper>
    <template #content>
      <main class="admin-page">
        <header class="admin-heading admin-heading--actions"><div><p class="admin-eyebrow">{{ $tx('SIKLO / ADMINISTRATION') }}</p><h1>{{ $tx('User management') }}</h1><p>{{ $tx('Manage registered marketplace accounts.') }}</p></div><v-btn variant="outlined" color="primary" prepend-icon="mdi-refresh" @click="directory?.load()">{{ $tx('Refresh') }}</v-btn></header>
        <UserManagementTable ref="directory" />
      </main>
    </template>
  </InnerLayoutWrapper>
</template>
