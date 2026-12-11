<script setup lang="ts">
import { onMounted, onUnmounted, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { passwordValidator } from '@/lib/validator'

const router = useRouter()
const email = shallowRef('')
const password = shallowRef('')
const confirmation = shallowRef('')
const hasSession = shallowRef(false)
const busy = shallowRef(false)
const notice = shallowRef('')
const error = shallowRef('')
let unsubscribe: (() => void) | undefined

onMounted(async () => {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' || session) hasSession.value = true
  })
  unsubscribe = () => subscription.unsubscribe()
  const { data } = await supabase.auth.getSession()
  if (data.session) hasSession.value = true
})
onUnmounted(() => unsubscribe?.())

async function requestRecovery() {
  if (!email.value.trim() || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const { error: failure } = await supabase.auth.resetPasswordForEmail(email.value.trim(), {
      redirectTo: `${window.location.origin}/auth/recovery`,
    })
    if (failure) throw failure
    notice.value = 'If this account exists, a password setup link has been requested. Check your email.'
  } catch (cause) {
    console.error('Recovery request failed:', cause)
    error.value = 'The recovery request could not be sent. Please try again.'
  } finally { busy.value = false }
}

async function setPassword() {
  if (busy.value) return
  if (passwordValidator(password.value) !== true || password.value !== confirmation.value) {
    error.value = 'Use a valid password and make sure both entries match.'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const { error: failure } = await supabase.auth.updateUser({ password: password.value })
    if (failure) throw failure
    await supabase.auth.signOut()
    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('auth_id')
    await router.replace('/auth')
  } catch (cause) {
    console.error('Password setup failed:', cause)
    error.value = 'The password could not be saved. Request a new link if this one expired.'
  } finally { busy.value = false }
}
</script>

<template>
  <main class="recovery-page">
    <section class="recovery-card">
      <img src="/assets/siklo-wordmark.png" alt="SIKLO" width="100" height="46" />
      <p class="recovery-eyebrow">{{ $tx('SIKLO / ACCOUNT ACCESS') }}</p>
      <h1>{{ hasSession ? $tx('Set your password') : $tx('Recover your account') }}</h1>
      <p>{{ hasSession ? $tx('Choose a private password for your account.') : $tx('Enter your account email to receive a secure setup link.') }}</p>
      <p v-if="error" class="recovery-error" role="alert">{{ $tx(error) }}</p>
      <p v-if="notice" class="recovery-notice" role="status">{{ notice }}</p>
      <form v-if="hasSession" @submit.prevent="setPassword">
        <label for="recovery-password">{{ $tx('New password') }}</label><input id="recovery-password" v-model="password" type="password" autocomplete="new-password" required minlength="8" />
        <label for="recovery-confirm">{{ $tx('Confirm password') }}</label><input id="recovery-confirm" v-model="confirmation" type="password" autocomplete="new-password" required />
        <button type="submit" :disabled="busy">{{ busy ? $tx('Saving…') : $tx('Set password') }}</button>
      </form>
      <form v-else @submit.prevent="requestRecovery">
        <label for="recovery-email">{{ $tx('Email address') }}</label><input id="recovery-email" v-model="email" type="email" autocomplete="email" required />
        <button type="submit" :disabled="busy">{{ busy ? $tx('Sending…') : $tx('Send setup link') }}</button>
      </form>
      <router-link to="/auth">{{ $tx('Back to sign in') }}</router-link>
    </section>
  </main>
</template>

<style scoped>
.recovery-page { min-height: 100dvh; display: grid; place-items: center; padding: 20px; background: rgb(var(--v-theme-background)); color: rgb(var(--v-theme-on-surface)); }
.recovery-card { width: min(100%, 460px); padding: 30px; border: 1px solid rgba(var(--v-theme-on-surface), .15); background: rgb(var(--v-theme-surface)); }
.recovery-card img { object-fit: contain; margin-bottom: 14px; }.recovery-eyebrow { color: rgb(var(--v-theme-primary)); font-size: 10px; font-weight: 800; letter-spacing: .13em; }
.recovery-card h1 { margin: 3px 0 8px; font: 400 32px/1.1 Georgia, serif; }.recovery-card p { font-size: 14px; line-height: 1.5; }
.recovery-card form { display: grid; gap: 8px; margin-top: 22px; }.recovery-card label { font-size: 12px; font-weight: 700; }
.recovery-card input { width: 100%; height: 44px; padding: 0 12px; border: 1px solid rgba(var(--v-theme-on-surface), .4); border-radius: 3px; background: rgb(var(--v-theme-surface)); color: rgb(var(--v-theme-on-surface)); }
.recovery-card button { min-height: 44px; margin-top: 12px; background: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); font-weight: 700; }.recovery-card button:disabled { opacity: .6; }
.recovery-card a { display: inline-block; margin-top: 22px; color: rgb(var(--v-theme-primary)); font-size: 13px; font-weight: 700; }
.recovery-card :is(input,button,a):focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 3px; }
.recovery-error { color: #aa493f; }.recovery-notice { color: rgb(var(--v-theme-primary)); }
.v-theme--dark .recovery-card img { filter: brightness(0) invert(.94) sepia(.08); }
</style>
