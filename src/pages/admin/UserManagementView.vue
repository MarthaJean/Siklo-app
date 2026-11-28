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
        <header class="admin-heading admin-heading--actions"><div><p class="admin-eyebrow">SIKLO / ADMINISTRATION</p><h1>User management</h1><p>Manage registered marketplace accounts.</p></div><v-btn variant="outlined" color="primary" prepend-icon="mdi-refresh" @click="directory?.load()">Refresh</v-btn></header>
        <UserManagementTable ref="directory" />
      </main>
    </template>
  </InnerLayoutWrapper>
</template>
