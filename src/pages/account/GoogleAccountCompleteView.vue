<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { supabase } from "@/lib/supabase";
import { useAuthUserStore } from "@/stores/authUser";
import { usernameValidator } from "@/lib/validator";
import { getHomeRouteForRole } from "@/utils/navigation";
import { ROLE_BUYER, ROLE_SELLER } from "@/utils/auth";
import LocationPicker from "@/components/location/LocationPicker.vue";
import type { SavedAccountLocation } from "@/utils/userLocation";

const router = useRouter();
const authStore = useAuthUserStore();
const checking = ref(true);
const saving = ref(false);
const error = ref("");
const locationError = ref("");
const username = ref("");
const accountType = ref<"buyer" | "seller" | null>(null);
const accountLocation = ref<SavedAccountLocation | null>(null);
const canComplete = ref(false);

onMounted(async () => {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) {
      const callbackError = new URLSearchParams(window.location.search).has("error")
        || new URLSearchParams(window.location.hash.slice(1)).has("error");
      error.value = callbackError
        ? "Google sign-in was cancelled or could not be completed. Try again."
        : "Your Google session could not be established. Try again.";
      return;
    }
    const result = await authStore.getCurrentUser();
    if (result.error || !result.user) throw result.error || new Error("No account");
    if (result.user.role_id) {
      await router.replace(getHomeRouteForRole(result.user.role_id));
      return;
    }
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    canComplete.value = Boolean(user?.identities?.some((identity) => identity.provider === "google"));
    if (!canComplete.value) error.value = "This account cannot be completed with Google. Contact support.";
  } catch (cause) {
    console.error("Google sign-in could not be completed:", cause);
    error.value = "Your account could not be loaded. Try signing in again.";
  } finally {
    checking.value = false;
  }
});

async function completeAccount() {
  if (saving.value || !canComplete.value) return;
  locationError.value = "";
  const requestedUsername = username.value.trim();
  if (!accountType.value || !requestedUsername || !/^[A-Za-z0-9]/.test(requestedUsername)
      || usernameValidator(requestedUsername) !== true) {
    error.value = "Choose Buyer or Seller and enter a valid, unique username (3–20 characters).";
    return;
  }
  if (!accountLocation.value) {
    locationError.value = "Select and confirm your location (manually or with GPS) to complete your account.";
    error.value = "Please confirm your location before continuing.";
    return;
  }
  saving.value = true;
  error.value = "";
  try {
    const { data, error: rpcError } = await supabase.rpc("complete_google_marketplace_account", {
      requested_type: accountType.value,
      requested_username: requestedUsername,
    });
    if (rpcError) throw rpcError;
    if (data !== ROLE_BUYER && data !== ROLE_SELLER) throw new Error("Unexpected account role");
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) throw refreshError;
    const current = await authStore.getCurrentUser();
    if (current.error || current.user?.role_id !== data) throw current.error || new Error("Role was not refreshed");

    // Persist the confirmed account location on the newly completed profile.
    const locationResult = await authStore.saveAccountLocation(accountLocation.value);
    if (locationResult.error) {
      console.warn("Account completed, but location could not be saved immediately:", locationResult.error);
    }

    await router.replace(getHomeRouteForRole(data));
  } catch (cause) {
    console.error("Google account completion failed:", cause);
    error.value = "We could not finish this account. Check that your username is available and try again. If your account was saved, sign in again to refresh access.";
  } finally {
    saving.value = false;
  }
}

async function returnToSignIn() {
  const { error: signOutError } = await supabase.auth.signOut();
  if (signOutError) {
    error.value = "Could not sign out. Please try again.";
    return;
  }
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  localStorage.removeItem("auth_id");
  await router.replace("/auth?mode=login");
}
</script>

<template>
  <main class="completion-page">
    <section class="completion-card">
      <img src="/assets/siklo-wordmark.png" alt="SIKLO" width="100" height="45" />
      <p class="eyebrow">{{ $tx('SIKLO / NEW ACCOUNT') }}</p>
      <h1>{{ $tx('Make Siklo yours.') }}</h1>
      <p>{{ $tx('Choose how you will use the marketplace. Your Google account stays connected to this profile.') }}</p>
      <p v-if="checking" role="status">{{ $tx('Checking your account…') }}</p>
      <p v-if="error" class="completion-error" role="alert">{{ $tx(error) }}</p>
      <form v-if="!checking && canComplete" @submit.prevent="completeAccount">
        <fieldset>
          <legend>{{ $tx('Choose your account type') }}</legend>
          <label v-for="option in [{ value: 'buyer', title: 'Buyer', description: 'Find reusable materials.', icon: 'mdi-shopping' }, { value: 'seller', title: 'Seller', description: 'List reusable materials.', icon: 'mdi-storefront' }]" :key="option.value" :class="{ selected: accountType === option.value }">
            <input v-model="accountType" type="radio" name="accountType" :value="option.value" required />
            <v-icon aria-hidden="true">{{ option.icon }}</v-icon>
            <span><strong>{{ $tx(option.title) }}</strong><small>{{ $tx(option.description) }}</small></span>
          </label>
        </fieldset>
        <label class="username-label" for="google-username">{{ $tx('Username') }}</label>
        <input id="google-username" v-model="username" name="username" autocomplete="username" maxlength="20" required aria-describedby="google-username-hint" />
        <small id="google-username-hint">{{ $tx('3–20 letters, numbers, dots, hyphens or underscores. No repeated or trailing punctuation.') }}</small>
        <div class="google-location-block">
          <LocationPicker
            v-model="accountLocation"
            compact
            required
            legend="Location Information"
            purpose-text="Used to discover nearby sellers and estimate distances. GPS is optional."
            :error-message="locationError"
          />
        </div>
        <button class="complete-button" type="submit" :disabled="saving || !accountLocation">{{ saving ? $tx('Saving account…') : $tx('Continue to Siklo') }}</button>
      </form>
      <button class="return-link" type="button" @click="returnToSignIn">{{ $tx('Back to sign in') }}</button>
    </section>
  </main>
</template>

<style scoped>
@import "@/styles/public-botanical.css";
.completion-page { --bot-paper:#f7f5ec; --bot-card:#fffcf5; --bot-sage:#e1ebdd; --bot-ink:#273d31; --bot-muted:#506258; --bot-action:#38684e; }
:global(.v-theme--dark .completion-page) { --bot-paper:#18251e; --bot-card:#223329; --bot-sage:#36503d; --bot-ink:#f0f3e9; --bot-muted:#bacdbe; --bot-action:#b6d9be; }
:global(.v-theme--dark .completion-card > img) { filter:brightness(0) invert(.94) sepia(.08); }
.completion-page { min-height:100svh; display:grid; place-items:center; padding:20px; background:var(--bot-paper); color:var(--bot-ink); font-family:"DM Sans",sans-serif; }
.completion-card { width:min(100%,640px); padding:clamp(22px,3.5vw,38px); background:var(--bot-card); border:1px solid #a8bba6; border-radius:10px; }
.google-location-block { margin-top: 16px; }
.completion-card > img { object-fit:contain; }
.eyebrow { margin:18px 0 7px; color:var(--bot-action); font-size:12px; font-weight:700; letter-spacing:.12em; }
h1 { font:500 clamp(32px,4vw,44px)/1.1 "Fraunces",Georgia,serif; }
h1 + p { margin:9px 0 22px; color:var(--bot-muted); }
fieldset { display:grid; gap:9px; border:0; padding:0; margin:0 0 18px; }
legend,.username-label { margin-bottom:8px; font-weight:700; }
fieldset label { display:flex; gap:12px; align-items:center; padding:10px 12px; border:1px solid #879787; border-radius:7px; cursor:pointer; }
fieldset label.selected { border-color:var(--bot-action); background:var(--bot-sage); }
fieldset input { accent-color:var(--bot-action); }
fieldset span { display:grid; gap:2px; }
fieldset small,#google-username-hint { color:var(--bot-muted); }
.username-label { display:block; }
#google-username { display:block; width:100%; height:46px; padding:0 12px; color:var(--bot-ink); background:var(--bot-card); border:1px solid #879787; border-radius:7px; }
#google-username-hint { display:block; margin-top:5px; }
.complete-button { width:100%; min-height:46px; margin-top:19px; border-radius:7px; color:white; background:var(--bot-action); font-weight:700; }
.complete-button:disabled { opacity:.65; }
.return-link { display:block; width:100%; margin-top:18px; color:var(--bot-action); text-align:center; }
.completion-error { margin:12px 0; color:#923b33; }
button:focus-visible,input:focus-visible,a:focus-visible,label:focus-within { outline:2px solid var(--bot-action); outline-offset:2px; }
</style>
