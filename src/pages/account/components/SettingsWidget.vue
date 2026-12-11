<script setup lang="ts">
import { tx } from "@/stores/locale";
import { ref, onMounted, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useAuthUserStore } from '@/stores/authUser'
import { supabase } from '@/lib/supabase'
import { getEmailInitials, getErrorMessage } from '@/utils/helpers'
import { passwordValidator } from '@/lib/validator'
import LocationPicker from '@/components/location/LocationPicker.vue'
import LanguageSelector from '@/components/common/LanguageSelector.vue'
import { useI18n } from '@/stores/locale'
import {
  getLocationPrecisionLabel,
  type SavedAccountLocation,
} from '@/utils/userLocation'

const toast = useToast()
const route = useRoute()
const authStore = useAuthUserStore()
const { t } = useI18n()
defineProps<{ sellerPresentation?: boolean }>()

const activeTab = ref(0)
const editingLocation = ref(false)
const savingLocation = ref(false)
const locationError = ref('')
const draftLocation = ref<SavedAccountLocation | null>(null)
const savedLocation = computed(() => authStore.savedLocation)

watch(
  () => route.query.tab,
  (tab) => {
    if (tab === 'location') {
      activeTab.value = 1
      if (!authStore.hasSavedLocation) editingLocation.value = true
    } else if (tab === 'security') {
      activeTab.value = 2
    }
  },
  { immediate: true },
)

const beginEditLocation = () => {
  draftLocation.value = savedLocation.value ? { ...savedLocation.value } : null
  locationError.value = ''
  editingLocation.value = true
}

const cancelEditLocation = () => {
  editingLocation.value = false
  locationError.value = ''
  draftLocation.value = savedLocation.value ? { ...savedLocation.value } : null
}

const saveMyLocation = async () => {
  if (savingLocation.value) return
  if (!draftLocation.value) {
    locationError.value = 'Select and confirm your province, city, and location reference before saving.'
    return
  }
  savingLocation.value = true
  locationError.value = ''
  try {
    const result = await authStore.saveAccountLocation(draftLocation.value)
    if (result.error) {
      locationError.value = getErrorMessage(result.error)
      toast.error('Failed to update location: ' + locationError.value)
      return
    }
    editingLocation.value = false
    toast.success('Saved location updated! Marketplace recommendations will refresh automatically.')
  } finally {
    savingLocation.value = false
  }
}

const userProfile = ref({
  username: '',
  fullName: '',
  email: '',
  phone: ''
})
const savedProfile = ref({
  username: '',
  fullName: '',
  email: ''
})

const passwordForm = ref({
  currentPassword: '',
  newPassword: '',
  confirmPassword: ''
})

const showCurrentPassword = ref(false)
const showNewPassword = ref(false)
const showConfirmPassword = ref(false)
const avatarFailed = ref(false)

const loading = ref(false)
const savingProfile = ref(false)
const changingPassword = ref(false)
const passwordFormRef = ref<any>(null)

const userEmail = computed(() => authStore.userEmail || userProfile.value.email)
const profileName = computed(() => savedProfile.value.fullName || tx('Account profile'))
const sellerDisplayName = computed(() => savedProfile.value.fullName || savedProfile.value.username || (authStore.userRole === 1 ? 'Administrator' : 'Seller'))
const userInitials = computed(() => getEmailInitials(userEmail.value))
const userRole = computed(() => authStore.userRole === 1 ? 'Administrator' : authStore.userType === 'seller' ? 'Seller' : authStore.userType === 'buyer' ? 'Buyer' : 'Account')
const avatarUrl = computed(() => {
  const metadata = authStore.userData?.user_metadata
  const url = metadata?.avatar_url || metadata?.picture || metadata?.avatar
  return typeof url === 'string' && url.trim() && !avatarFailed.value ? url : undefined
})

const passwordRequirements = computed(() => {
  const password = passwordForm.value.newPassword
  return {
    length: password.length >= 8,
    upperAndLower: /(?=.*[a-z])(?=.*[A-Z])/.test(password),
    number: /(?=.*\d)/.test(password),
    special: /(?=.*[!@#$%&*()_+\-=\[\]{};':"\\|,.<>\/?])/.test(password),
    different: password !== '' && password !== passwordForm.value.currentPassword
  }
})

const isPasswordValid = computed(() => {
  const reqs = passwordRequirements.value
  return reqs.length && reqs.upperAndLower && reqs.number && reqs.special && reqs.different
})

const rules = {
  required: (value: string) => !!value?.trim() || tx('Field is required'),
  email: (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || tx('Invalid email address'),
  username: (value: string) =>
    /^[A-Za-z0-9._-]{3,30}$/.test(value) || tx('Use 3-30 letters, numbers, dots, underscores or hyphens'),
  phone: (value: string) =>
    !value || /^\+?[\d\s-]{7,20}$/.test(value) || tx('Use 7-20 digits, spaces or hyphens'),
  password: (value: string) => passwordValidator(value),
  passwordMatch: (value: string) =>
    value === passwordForm.value.newPassword || tx('Passwords do not match')
}

const loadUserProfile = async () => {
  try {
    loading.value = true
    const result = await authStore.getCurrentUser()
    if (result.error || !result.user) {
      toast.error('Failed to load user profile')
      return
    }
    const metadata = result.user.user_metadata ?? {}
    userProfile.value = {
      username: metadata.username || metadata.full_name || '',
      // Legacy accounts stored the username in full_name; only treat full_name
      // as a real name once a separate username has been persisted.
      fullName: metadata.username ? metadata.full_name || '' : '',
      email: result.user.email || '',
      phone: metadata.phone || ''
    }
    savedProfile.value = {
      username: userProfile.value.username,
      fullName: userProfile.value.fullName,
      email: userProfile.value.email
    }
  } catch (error) {
    console.error('Error loading user profile:', error)
    toast.error('Failed to load user profile')
  } finally {
    loading.value = false
  }
}

const saveProfile = async () => {
  try {
    const profile = userProfile.value
    if (
      rules.username(profile.username) !== true ||
      rules.required(profile.fullName) !== true ||
      rules.phone(profile.phone) !== true
    ) {
      toast.error('Please correct the profile fields before saving.')
      return
    }
    savingProfile.value = true
    if (!authStore.userData?.id) {
      toast.error('User not authenticated')
      return
    }

    // Only mutable, non-authorization metadata is sent. app_metadata (roles)
    // is never accepted from the client, and email stays read-only here.
    const result = await authStore.updateUser(authStore.userData.id, {
      user_metadata: {
        ...authStore.userData.user_metadata,
        username: profile.username.trim(),
        full_name: profile.fullName.trim(),
        phone: profile.phone.trim()
      }
    })

    if (result.error) {
      toast.error('Failed to update profile: ' + getErrorMessage(result.error))
      return
    }

    await authStore.initializeAuth()
    savedProfile.value = {
      username: profile.username.trim(),
      fullName: profile.fullName.trim(),
      email: profile.email
    }
    toast.success('Profile updated successfully!')
  } catch (error) {
    console.error('Error updating profile:', error)
    toast.error('Failed to update profile')
  } finally {
    savingProfile.value = false
  }
}

const resetProfile = async () => {
  await loadUserProfile()
}

const changePassword = async () => {
  try {
    changingPassword.value = true
    const form = passwordForm.value

    if (!authStore.userData?.id || !userEmail.value) {
      toast.error('User not authenticated')
      return
    }
    if (!form.currentPassword) {
      toast.error('Enter your current password')
      return
    }
    if (!isPasswordValid.value) {
      toast.error('Please meet all password requirements')
      return
    }
    if (form.newPassword !== form.confirmPassword) {
      toast.error('Passwords do not match')
      return
    }

    // Verify the current password with Supabase Auth before changing it.
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: userEmail.value,
      password: form.currentPassword
    })
    if (verifyError) {
      toast.error('Current password is incorrect.')
      return
    }

    const result = await authStore.updateUser(authStore.userData.id, {
      password: form.newPassword
    })
    if (result.error) {
      toast.error('Failed to change password: ' + getErrorMessage(result.error))
      return
    }

    const { data: sessionData } = await supabase.auth.getSession()
    if (sessionData.session) {
      localStorage.setItem('access_token', sessionData.session.access_token)
      localStorage.setItem('refresh_token', sessionData.session.refresh_token || '')
    }

    passwordForm.value = { currentPassword: '', newPassword: '', confirmPassword: '' }
    passwordFormRef.value?.resetValidation()
    toast.success('Password changed successfully!')
  } catch (error) {
    console.error('Error changing password:', error)
    toast.error('Failed to change password')
  } finally {
    changingPassword.value = false
  }
}

const clearPasswordForm = () => {
  passwordForm.value = { currentPassword: '', newPassword: '', confirmPassword: '' }
  passwordFormRef.value?.resetValidation()
}

const hasDeliverySettings = computed(() => Boolean(slots.delivery))
const slots = defineSlots<{ delivery?: () => unknown }>()

onMounted(() => {
  void loadUserProfile()
})
</script>

<template>
  <section class="account-settings" :class="{ 'account-settings--seller': sellerPresentation }">
    <header class="profile-overview">
      <v-avatar :size="sellerPresentation ? 54 : 64" color="primary" class="profile-avatar">
        <v-img v-if="avatarUrl" :src="avatarUrl" :alt="$tx('Profile photo')" cover @error="avatarFailed = true" />
        <span v-else class="profile-initials">{{ userInitials }}</span>
      </v-avatar>
      <div class="profile-overview-copy">
        <p v-if="!sellerPresentation" class="settings-kicker mb-1">{{ $tx('PROFILE OVERVIEW') }}</p>
        <h2>{{ sellerPresentation ? sellerDisplayName : profileName }}</h2>
        <p v-if="savedProfile.username && (!sellerPresentation || savedProfile.username.trim().toLowerCase() !== sellerDisplayName.trim().toLowerCase())" class="profile-username">@{{ savedProfile.username }}</p>
        <p v-else-if="!sellerPresentation" class="profile-username">{{ $tx('Username not set') }}</p>
        <p class="profile-email">{{ savedProfile.email || userEmail }}</p>
      </div>
      <div v-if="userRole !== 'Account'" class="profile-role">{{ userRole }}</div>
    </header>

    <v-tabs v-model="activeTab" class="settings-tabs" color="primary" :aria-label="$tx('Account settings sections')">
      <v-tab :value="0" prepend-icon="mdi-account-outline" :aria-label="t('seller.profileInfo')"><span class="tab-label-full">{{ t("seller.profileInfo") }}</span><span class="tab-label-mobile">{{ t("seller.profileInfo") }}</span></v-tab>
      <v-tab :value="1" prepend-icon="mdi-map-marker-account-outline" :aria-label="t('location.myLocation')"><span class="tab-label-full">{{ t("location.myLocation") }}</span><span class="tab-label-mobile">{{ t("location.myLocation") }}</span></v-tab>
      <v-tab :value="2" prepend-icon="mdi-shield-lock-outline">{{ t("seller.security") }}</v-tab>
      <v-tab v-if="hasDeliverySettings" :value="3" prepend-icon="mdi-truck-delivery-outline" :aria-label="t('seller.deliverySettings')"><span class="tab-label-full">{{ t("seller.deliverySettings") }}</span><span class="tab-label-mobile">{{ t("seller.deliverySettings") }}</span></v-tab>
    </v-tabs>

    <div class="settings-language-bar">
      <div>
        <strong>{{ t("lang.settingsHeading") }}</strong>
        <p>{{ t("lang.settingsDesc") }}</p>
      </div>
      <LanguageSelector variant="pill" />
    </div>
    <v-divider />

    <v-tabs-window v-model="activeTab" class="settings-window">
      <v-tabs-window-item :value="0">
        <section class="settings-panel" aria-labelledby="profile-information-heading">
          <div class="panel-heading">
            <div>
              <p v-if="!sellerPresentation" class="settings-kicker">{{ $tx('PERSONAL DETAILS') }}</p>
              <h3 id="profile-information-heading">{{ $tx('Profile information') }}</h3>
              <p>{{ $tx('Keep your account details current. Your email address is read-only.') }}</p>
            </div>
          </div>
          <v-form class="profile-form" @submit.prevent="saveProfile">
            <v-row dense>
              <v-col cols="12" sm="6">
                <v-text-field v-model="userProfile.username" :label="$tx('Username')" prepend-inner-icon="mdi-at" variant="outlined" density="compact" :rules="[rules.required, rules.username]" :loading="loading" autocomplete="username" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="userProfile.fullName" :label="$tx('Full name')" prepend-inner-icon="mdi-card-account-details-outline" variant="outlined" density="compact" :rules="[rules.required]" :loading="loading" autocomplete="name" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="userProfile.email" class="readonly-email" :label="$tx('Email address')" prepend-inner-icon="mdi-email-outline" variant="outlined" density="compact" type="email" readonly :rules="[rules.required, rules.email]" :hint="$tx('Email cannot be changed here')" persistent-hint />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="userProfile.phone" :label="$tx('Phone number')" prepend-inner-icon="mdi-phone-outline" variant="outlined" density="compact" :rules="[rules.phone]" autocomplete="tel" :placeholder="$tx('Enter your phone number')" />
              </v-col>
            </v-row>
            <div class="form-actions">
              <v-btn type="submit" color="primary" variant="flat" :loading="savingProfile" :disabled="loading" prepend-icon="mdi-content-save-outline">{{ $tx('Save changes') }}</v-btn>
              <v-btn variant="outlined" color="primary" :disabled="savingProfile || loading" prepend-icon="mdi-refresh" @click="resetProfile">{{ $tx('Reset') }}</v-btn>
            </div>
          </v-form>
        </section>
      </v-tabs-window-item>

      <v-tabs-window-item :value="1">
        <section class="settings-panel" aria-labelledby="my-location-heading">
          <div class="panel-heading">
            <div>
              <p v-if="!sellerPresentation" class="settings-kicker">{{ $tx('DISCOVERY REFERENCE') }}</p>
              <h3 id="my-location-heading">{{ $tx('My Location') }}</h3>
              <p>
                {{
                  sellerPresentation
                    ? $tx('Your registered account location. Listing pickup localities and private dispatch points remain managed separately.')
                    : $tx('Your saved reference location for nearby seller recommendations and distance sorting. Choosing a temporary delivery address at checkout never overwrites this location.')
                }}
              </p>
            </div>
          </div>

          <div v-if="!editingLocation" class="saved-location-box">
            <template v-if="savedLocation">
              <div class="saved-location-row">
                <v-icon icon="mdi-map-marker-check" size="24" color="primary" aria-hidden="true" />
                <div class="saved-location-copy">
                  <strong>{{ savedLocation.formattedAddress }}</strong>
                  <span v-if="savedLocation.regionName" class="saved-location-meta">{{ savedLocation.regionName }}</span>
                  <span class="saved-location-badge">
                    {{ $tx(getLocationPrecisionLabel(savedLocation.precision)) }}
                  </span>
                </div>
              </div>
              <div class="form-actions">
                <v-btn color="primary" variant="flat" prepend-icon="mdi-pencil-outline" @click="beginEditLocation">
                  {{ $tx('Edit location') }}
                </v-btn>
              </div>
            </template>
            <template v-else>
              <v-alert type="info" variant="tonal" density="compact" class="mb-4">
                {{ $tx('No saved location yet. Add your location manually or with GPS to prioritize nearby sellers and unlock distance sorting.') }}
              </v-alert>
              <div class="form-actions">
                <v-btn color="primary" variant="flat" prepend-icon="mdi-map-marker-plus-outline" @click="beginEditLocation">
                  {{ $tx('Set my location') }}
                </v-btn>
              </div>
            </template>
          </div>

          <v-form v-else class="location-edit-form" @submit.prevent="saveMyLocation">
            <LocationPicker
              v-model="draftLocation"
              show-map-by-default
              required
              legend="Update your saved location"
              purpose-text="Select your location manually or use your current GPS location, then review and confirm."
              :error-message="locationError"
            />
            <div class="form-actions mt-4">
              <v-btn
                type="submit"
                color="primary"
                variant="flat"
                :loading="savingLocation"
                :disabled="!draftLocation || savingLocation"
                prepend-icon="mdi-content-save-outline"
              >
                {{ $tx('Save location') }}
              </v-btn>
              <v-btn
                variant="outlined"
                color="primary"
                :disabled="savingLocation"
                @click="cancelEditLocation"
              >
                {{ $tx('Cancel') }}
              </v-btn>
            </div>
          </v-form>
        </section>
      </v-tabs-window-item>

      <v-tabs-window-item :value="2">
        <section class="settings-panel" aria-labelledby="security-heading">
          <div class="panel-heading">
            <div>
              <p class="settings-kicker">{{ $tx('ACCOUNT ACCESS') }}</p>
              <h3 id="security-heading">{{ $tx('Security') }}</h3>
              <p>{{ $tx('Verify your current password before choosing a new one.') }}</p>
            </div>
          </div>
          <v-form ref="passwordFormRef" class="security-form" @submit.prevent="changePassword">
            <v-row dense>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="passwordForm.currentPassword"
                  :label="$tx('Current password')"
                  prepend-inner-icon="mdi-lock-outline"
                  variant="outlined"
                  density="compact"
                  :type="showCurrentPassword ? 'text' : 'password'"
                  :append-inner-icon="showCurrentPassword ? 'mdi-eye-off' : 'mdi-eye'"
                  :rules="[rules.required]"
                  autocomplete="current-password"
                  @click:append-inner="showCurrentPassword = !showCurrentPassword"
                ></v-text-field>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="passwordForm.newPassword"
                  :label="$tx('New password')"
                  prepend-inner-icon="mdi-lock-plus"
                  variant="outlined"
                  density="compact"
                  :type="showNewPassword ? 'text' : 'password'"
                  :append-inner-icon="showNewPassword ? 'mdi-eye-off' : 'mdi-eye'"
                  :rules="[rules.required, rules.password]"
                  autocomplete="new-password"
                  @click:append-inner="showNewPassword = !showNewPassword"
                ></v-text-field>
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field
                  v-model="passwordForm.confirmPassword"
                  :label="$tx('Confirm new password')"
                  prepend-inner-icon="mdi-lock-check"
                  variant="outlined"
                  density="compact"
                  :type="showConfirmPassword ? 'text' : 'password'"
                  :append-inner-icon="showConfirmPassword ? 'mdi-eye-off' : 'mdi-eye'"
                  :rules="[rules.required, rules.passwordMatch]"
                  autocomplete="new-password"
                  @click:append-inner="showConfirmPassword = !showConfirmPassword"
                ></v-text-field>
              </v-col>
            </v-row>

            <div class="password-requirements">
              <p class="text-caption text-medium-emphasis mb-2">{{ $tx('Password requirements') }}</p>
              <div class="d-flex flex-wrap ga-2">
                <v-chip size="small" :color="passwordRequirements.length ? 'success' : 'default'" :variant="passwordRequirements.length ? 'flat' : 'outlined'">
                  <v-icon :icon="passwordRequirements.length ? 'mdi-check' : 'mdi-circle-outline'" start size="x-small"></v-icon>
                  {{ $tx('8+ chars') }}
                </v-chip>
                <v-chip size="small" :color="passwordRequirements.upperAndLower ? 'success' : 'default'" :variant="passwordRequirements.upperAndLower ? 'flat' : 'outlined'">
                  <v-icon :icon="passwordRequirements.upperAndLower ? 'mdi-check' : 'mdi-circle-outline'" start size="x-small"></v-icon>
                  A-z
                </v-chip>
                <v-chip size="small" :color="passwordRequirements.number ? 'success' : 'default'" :variant="passwordRequirements.number ? 'flat' : 'outlined'">
                  <v-icon :icon="passwordRequirements.number ? 'mdi-check' : 'mdi-circle-outline'" start size="x-small"></v-icon>
                  0-9
                </v-chip>
                <v-chip size="small" :color="passwordRequirements.special ? 'success' : 'default'" :variant="passwordRequirements.special ? 'flat' : 'outlined'">
                  <v-icon :icon="passwordRequirements.special ? 'mdi-check' : 'mdi-circle-outline'" start size="x-small"></v-icon>
                  !@#$
                </v-chip>
                <v-chip size="small" :color="passwordRequirements.different ? 'success' : 'default'" :variant="passwordRequirements.different ? 'flat' : 'outlined'">
                  <v-icon :icon="passwordRequirements.different ? 'mdi-check' : 'mdi-circle-outline'" start size="x-small"></v-icon>
                  {{ $tx('New') }}
                </v-chip>
              </div>
            </div>

            <div class="form-actions">
              <v-btn
                type="submit"
                color="primary"
                variant="flat"
                :loading="changingPassword"
                :disabled="loading || !isPasswordValid || passwordForm.newPassword !== passwordForm.confirmPassword"
                prepend-icon="mdi-key-change"
              >
                {{ $tx('Update password') }}
              </v-btn>
              <v-btn variant="outlined" color="primary" :disabled="changingPassword || loading" prepend-icon="mdi-cancel" @click="clearPasswordForm">
                {{ $tx('Clear') }}
              </v-btn>
            </div>
          </v-form>
        </section>
      </v-tabs-window-item>
      <v-tabs-window-item v-if="hasDeliverySettings" :value="3">
        <section class="settings-panel delivery-panel" aria-labelledby="delivery-settings-heading">
          <slot name="delivery" />
        </section>
      </v-tabs-window-item>
    </v-tabs-window>
  </section>
</template>

<style scoped>
.account-settings {
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), .14);
  background: rgb(var(--v-theme-surface));
  color: rgb(var(--v-theme-on-surface));
}
.profile-overview {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 20px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), .12);
  background: rgb(var(--v-theme-surface-variant));
}
.profile-avatar { flex: none; }
.profile-initials { color: rgb(var(--v-theme-on-primary)); font-size: 22px; font-weight: 800; letter-spacing: .02em; }
.profile-overview-copy { flex: 1; min-width: 0; }
.settings-kicker {
  margin: 0;
  color: rgb(var(--v-theme-primary));
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .12em;
}
.profile-overview h2 {
  margin: 0;
  overflow-wrap: anywhere;
  font: 400 26px/1.2 Georgia, serif;
}
.profile-username, .profile-email {
  margin: 2px 0 0;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 13px;
}
.profile-role {
  flex: none;
  padding: 4px 8px;
  border: 1px solid rgba(var(--v-theme-primary), .42);
  color: rgb(var(--v-theme-primary));
  font-size: 12px;
  font-weight: 700;
}
.account-settings--seller .profile-overview { padding-block: 11px; }
.account-settings--seller .profile-overview h2 { font-size: 22px; font-family: inherit; font-weight: 700; line-height: 1.25; }
.settings-tabs { padding-inline: 12px; }
.settings-tabs :deep(.v-tab) { min-height: 48px; text-transform: none; letter-spacing: 0; }
.tab-label-mobile { display: none; }
.settings-window { min-width: 0; }
.settings-panel { padding: 18px 20px 20px; }
.panel-heading { display: flex; justify-content: space-between; margin-bottom: 12px; }
.panel-heading h3 { margin: 2px 0 4px; font: 400 24px/1.2 Georgia, serif; }
.panel-heading p:last-child { margin: 0; color: rgb(var(--v-theme-on-surface-variant)); font-size: 13px; }
.form-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; }
.account-settings :deep(.v-field) { border-radius: 3px; }
.account-settings :deep(.v-btn) { min-height: 44px; text-transform: none; letter-spacing: 0; }
.readonly-email :deep(.v-field) { background: rgba(var(--v-theme-on-surface), .035); }
.readonly-email :deep(input) { color: rgb(var(--v-theme-on-surface-variant)); opacity: 1; }
.password-requirements { margin-top: 4px; }
.security-form .form-actions { margin-top: 14px; }
.delivery-panel { padding: 0; }
.delivery-panel :deep(.delivery-settings) { max-width: none; border: 0; padding: 0 !important; }
.saved-location-box {
  padding: 16px;
  border: 1px solid rgba(var(--v-theme-on-surface), .14);
  border-radius: 3px;
  background: rgba(var(--v-theme-surface-variant), .32);
}
.saved-location-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 12px;
}
.saved-location-copy {
  display: grid;
  gap: 3px;
  min-width: 0;
}
.saved-location-copy strong {
  font-size: 15px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.saved-location-meta,
.saved-location-badge {
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface-variant));
}
.saved-location-badge {
  color: rgb(var(--v-theme-primary));
  font-weight: 600;
}
.settings-language-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 24px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.1);
  background: rgba(var(--v-theme-surface-variant), 0.25);
}
.settings-language-bar strong {
  display: block;
  font-size: 13px;
}
.settings-language-bar p {
  margin: 2px 0 0;
  font-size: 12px;
  color: rgb(var(--v-theme-on-surface-variant));
}
@media (max-width: 600px) {
  .profile-overview { align-items: center; gap: 12px; padding: 13px 15px; }
  .profile-overview h2 { font-size: 22px; }
  .profile-role { padding: 4px 6px; font-size: 11px; }
  .settings-tabs { padding-inline: 0; }
  .settings-tabs :deep(.v-tab) { min-width: 0; flex: 1 1 0; padding-inline: 6px; font-size: 11px; }
  .settings-tabs :deep(.v-tab__prepend) { margin-inline-end: 4px; }
  .tab-label-full { display: none; }
  .tab-label-mobile { display: inline; }
  .settings-panel { padding: 16px 15px; }
}
</style>
