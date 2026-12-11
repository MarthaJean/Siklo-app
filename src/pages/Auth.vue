<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useTheme } from "vuetify";
import { useToast } from "vue-toastification";
import LoginForm from "@/components/auth/LoginForm.vue";
import RegisterForm from "@/components/auth/RegisterForm.vue";
import LanguageSelector from "@/components/common/LanguageSelector.vue";
import { useI18n } from "@/stores/locale";
import { createDynamicThemeConfigFromExternal } from "@/themes/index";
import { useAuthPageController } from "@/controller/authPageController";
import { supabase } from "@/lib/supabase";

const router = useRouter();
const route = useRoute();
const theme = useTheme();
const toast = useToast();
const { t } = useI18n();
const { data: authPageData, loading: authPageLoading, error: authPageError, fetchAuthPageData } = useAuthPageController();
const isLoginMode = ref(route.query.mode !== "register");
const themeLoading = ref(true);
const themeError = ref<string | null>(null);
const googleBusy = ref(false);
const googleError = ref("");
// Enable only after the Google provider AND roleless-account completion RPC
// have been deployed and verified together.
const googleReady = import.meta.env.VITE_GOOGLE_AUTH_READY === "true";
const isQuoteOnLeft = computed(() => authPageData.value?.layout?.quotePosition === "left");
const formSectionOrder = computed(() => !isLoginMode.value || isQuoteOnLeft.value ? 2 : 1);
const quoteSectionOrder = computed(() => !isLoginMode.value || isQuoteOnLeft.value ? 1 : 2);
watch(() => route.query.mode, (mode) => { isLoginMode.value = mode !== "register"; });
const switchToRegister = () => router.replace({ query: { mode: "register" } });
const switchToLogin = () => router.replace({ query: { mode: "login" } });
const navigateHome = () => router.push("/");
const startGoogleSignIn = async () => {
  if (!googleReady || googleBusy.value) return;
  googleError.value = "";
  googleBusy.value = true;
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/complete` },
    });
    if (error) throw error;
    // Supabase navigates to Google; do not report success before the callback.
  } catch (cause) {
    console.error("Google sign-in initiation failed:", cause);
    googleError.value = "Google sign-in could not start. Please try again or use email and password.";
  } finally {
    googleBusy.value = false;
  }
};
const loadDynamicTheme = async () => {
  try {
    themeLoading.value = true;
    themeError.value = null;
    const themeConfig = await createDynamicThemeConfigFromExternal();
    theme.themes.value.light = themeConfig.themes.light;
    theme.themes.value.dark = themeConfig.themes.dark;
  } catch (error) {
    themeError.value = error instanceof Error ? error.message : "Failed to load theme";
  } finally {
    themeLoading.value = false;
  }
};
const notifyAuthRedirectError = () => {
  const rawHash = window.location.hash.startsWith("#") ? window.location.hash.slice(1) : "";
  if (!rawHash) return;
  const params = new URLSearchParams(rawHash);
  if (!params.get("error")) return;
  toast.error("This verification link is invalid or has expired. Please sign in, or contact support if you still need to verify your email.");
  history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
};
onMounted(async () => {
  notifyAuthRedirectError();
  await Promise.all([fetchAuthPageData(), loadDynamicTheme()]);
});
</script>

<template>
  <main class="auth-page">
    <div v-if="themeLoading || authPageLoading" class="auth-loading" role="status">
      <v-progress-circular indeterminate size="36" color="primary" />
      {{ $tx('Loading Siklo…') }}
    </div>
    <div v-else-if="authPageData || !isLoginMode" class="auth-shell" :class="{ 'is-register': !isLoginMode }">
      <section class="auth-form-side" :style="{ order: formSectionOrder }">
        <div :class="['auth-form-wrap', { 'login-wrap': isLoginMode, 'register-wrap': !isLoginMode }]">
          <div class="auth-nav">
            <button class="auth-back" type="button" @click="navigateHome">
              <v-icon size="20" aria-hidden="true">mdi-arrow-left</v-icon>
              {{ t("common.back") }}
            </button>
            <LanguageSelector variant="pill" />
            <img class="mobile-logo" src="/assets/siklo-wordmark.png" width="74" height="33" alt="Siklo" />
          </div>
          <header class="form-intro">
            <h1>{{ isLoginMode ? t("auth.signInTitle") : t("auth.registerTitle") }}</h1>
            <p>{{ isLoginMode ? t("auth.signInSubtitle") : t("auth.registerSubtitle") }}</p>
          </header>
          <div v-if="!isLoginMode" class="google-section">
            <button class="google-button" type="button" :disabled="!googleReady || googleBusy" @click="startGoogleSignIn">
              <img src="https://developers.google.com/static/identity/images/g-logo.png" width="20" height="20" alt="" aria-hidden="true" />
              {{ googleBusy ? t("common.loading") : t("auth.continueWithGoogle") }}
            </button>
            <span class="auth-divider">{{ $tx('or sign up with email') }}</span>
          </div>
          <LoginForm v-if="isLoginMode" />
          <RegisterForm v-else @switch-to-login="switchToLogin" />
          <div v-if="isLoginMode" class="google-section google-section-login">
            <span class="auth-divider">{{ $tx('or') }}</span>
            <button class="google-button" type="button" :disabled="!googleReady || googleBusy" @click="startGoogleSignIn">
              <img src="https://developers.google.com/static/identity/images/g-logo.png" width="20" height="20" alt="" aria-hidden="true" />
              {{ googleBusy ? $tx('Connecting to Google…') : $tx('Continue with Google') }}
            </button>
          </div>
          <p v-if="isLoginMode" class="auth-switch">{{ $tx('New to Siklo?') }} <button type="button" @click="switchToRegister">{{ $tx('Create an account') }}</button></p>
          <p v-if="!googleReady" class="google-availability">{{ $tx('Google sign-in requires secure account setup before it can be enabled.') }}</p>
          <p v-if="googleError" class="google-error" role="alert">{{ $tx(googleError) }}</p>
          <v-alert v-if="themeError || authPageError" type="warning" variant="tonal" density="compact">
            {{ $tx(themeError || authPageError) }}
          </v-alert>
        </div>
      </section>
      <aside v-if="!isLoginMode" class="register-story" :style="{ order: quoteSectionOrder }">
        <img class="register-wordmark" src="/assets/siklo-wordmark.png" width="110" height="49" alt="Siklo" />
        <div class="register-story-content">
          <img class="register-mascot" src="/assets/siklo-seller-mascot.svg" width="164" height="164" :alt="$tx('A friendly SIKLO carabao')" />
          <h2>{{ $tx('Your harvest.') }}<br />{{ $tx('Your opportunity.') }}</h2>
          <p>{{ $tx('Join a community finding new value in agricultural materials.') }}</p>
        </div>
        <span class="register-story-footer">{{ $tx('SIKLO · Turning farm waste into value.') }}</span>
      </aside>
      <aside v-else class="story" :style="{ order: quoteSectionOrder }">
        <img src="/assets/siklo-wordmark.png" width="108" height="48" alt="Siklo" />
        <div class="story-copy">
          <h2>{{ $tx('Good things') }}<br />{{ $tx('come around.') }}</h2>
          <p>{{ $tx('Find a new use for what’s left after the harvest. Connect with people who can put your materials to work.') }}</p>
        </div>
        <blockquote v-if="authPageData?.quote?.text">
          "{{ authPageData?.quote?.text }}"
          <footer>{{ authPageData?.quote?.author }}</footer>
        </blockquote>
      </aside>
    </div>
    <v-alert v-else type="error">{{ $tx('Unable to load the sign in page. Refresh to try again.') }}</v-alert>
  </main>
</template>

<style scoped>
@import "@/styles/public-botanical.css";

.auth-page {
  min-height: 100svh;
  background: var(--bot-paper);
  color: var(--bot-ink);
  font-family: "DM Sans", "Segoe UI", sans-serif;
}
:global(.v-theme--dark .auth-page) {
  --bot-paper:#18251e; --bot-card:#223329; --bot-sage:#2d4434;
  --bot-ink:#f0f3e9; --bot-muted:#bacdbe; --bot-action:#b6d9be;
}
:global(.v-theme--dark .auth-page .user-type-card.is-selected) { background:#36503d; }
:global(.v-theme--dark .auth-page .v-field__outline) { color:#b0c4b3; }
:global(.v-theme--dark .auth-page .register-wordmark),
:global(.v-theme--dark .auth-page .story > img),
:global(.v-theme--dark .auth-page .mobile-logo) { filter:brightness(0) invert(.94) sepia(.08); }

.auth-shell {
  min-height: 100svh;
  display: flex;
}

.auth-form-side {
  width: 56%;
  display: grid;
  place-items: center;
  min-width: 0;
  padding: clamp(16px, 3vh, 34px) clamp(26px, 4vw, 76px);
}

.auth-form-wrap { width: min(100%, 630px); }
.login-wrap { max-width: 460px; }
.register-wrap { max-width: 650px; }
.is-register .auth-form-side { width: 59%; padding-block: 15px; }

.auth-back, .auth-page :deep(.auth-switch button) {
  min-height: 40px;
  color: var(--bot-action);
  font-weight: 650;
}

.auth-nav { display: flex; align-items: center; justify-content: space-between; }
.mobile-logo { display: none; object-fit: contain; }

.auth-back {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-bottom: clamp(10px, 2.5vh, 30px);
}

.auth-back:hover, .auth-page :deep(.auth-switch button:hover) {
  text-decoration: underline;
}

.auth-page :deep(button:focus-visible) {
  outline: 2px solid var(--bot-action);
  outline-offset: 2px;
}

.form-intro { margin-bottom: 22px; }
.is-register .form-intro { margin-bottom: 12px; }
.is-register .form-intro h1 { font-size: clamp(31px, 3vw, 43px); }
.is-register .auth-back { margin-bottom: 9px; }

.form-intro h1, .story h2 {
  font-family: "Fraunces", Georgia, serif;
  font-weight: 500;
  line-height: 1.08;
  letter-spacing: -.045em;
  text-wrap: balance;
}

.form-intro h1 { font-size: clamp(34px, 3.3vw, 52px); }
.form-intro p { color: var(--bot-muted); margin-top: 8px; }
.auth-page :deep(.auth-inputs) { display: grid; gap: 14px; }
.is-register :deep(.auth-inputs) { column-gap: 13px; row-gap: 7px; }
.auth-page :deep(.register-inputs) {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
}
.auth-page :deep(.user-type-field) {
  grid-column: 1 / -1;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.auth-page :deep(.user-type-field legend) {
  margin-bottom: 8px;
  color: var(--bot-ink);
  font-size: 14px;
  font-weight: 700;
}
.auth-page :deep(.user-type-grid) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.auth-page :deep(.user-type-card) {
  position: relative;
  min-width: 0;
  min-height: 68px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 9px 34px 9px 12px;
  border: 1px solid #879787;
  border-radius: 7px;
  background: var(--bot-card);
  cursor: pointer;
  transition: border-color 160ms ease, background 160ms ease, box-shadow 160ms ease;
}
.auth-page :deep(.user-type-card:hover) {
  border-color: var(--bot-action);
}
.auth-page :deep(.user-type-card.is-selected) {
  border: 2px solid var(--bot-action);
  background: #edf2e8;
  box-shadow: 0 0 0 3px rgba(49, 95, 70, 0.08);
  padding: 8px 33px 8px 11px;
}
.auth-page :deep(.user-type-card input) {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.auth-page :deep(.user-type-card:has(input:focus-visible)) {
  outline: 2px solid var(--bot-action);
  outline-offset: 3px;
}
.auth-page :deep(.user-type-icon) {
  flex: 0 0 auto;
  color: var(--bot-action);
}
.auth-page :deep(.user-type-copy) {
  min-width: 0;
  display: grid;
  gap: 3px;
  line-height: 1.25;
}
.auth-page :deep(.user-type-copy strong) {
  font-size: 15px;
}
.auth-page :deep(.user-type-copy span) {
  color: var(--bot-muted);
  font-size: 12.5px;
}
.auth-page :deep(.user-type-check) {
  position: absolute;
  right: 10px;
  top: 10px;
  color: var(--bot-action);
}
.auth-page :deep(.user-type-error) {
  margin: 5px 1px 0;
  color: #923b33;
  font-size: 13px;
}

.auth-page :deep(.v-field) {
  color: var(--bot-ink);
  background: var(--bot-card);
  border-radius: 7px;
  --v-field-input-min-height: 46px;
}

.auth-page :deep(.v-field__outline) {
  color: #879787;
  --v-field-border-opacity: 1;
}

.auth-page :deep(.v-field--focused .v-field__outline),
.auth-page :deep(.v-field:focus-within .v-field__outline) {
  color: var(--bot-action);
  --v-field-border-width: 2px;
}

.auth-page :deep(.v-input--error .v-field__outline),
.auth-page :deep(.v-input--error .v-messages) { color: #923b33; }

.auth-page :deep(.v-field__prepend-inner > .v-icon) {
  color: var(--bot-action);
  opacity: 1;
  font-size: 21px;
}

.auth-page :deep(.v-label) { opacity: 1; color: var(--bot-muted); }
.auth-page :deep(.v-input__details) { padding: 5px 1px 0; }
.auth-page :deep(.v-messages) { opacity: 1; color: var(--bot-muted); }
.auth-page :deep(.v-messages__message) { font-size: 13px; line-height: 1.35; }

.auth-page :deep(.password-toggle) {
  color: var(--bot-action);
  width: 44px;
  height: 44px;
  margin-inline-end: -8px;
  display: grid;
  place-items: center;
}
.auth-page :deep(.auth-recovery) { display:block; margin-top:8px; color:var(--bot-action); text-align:right; font-size:13px; font-weight:650; }

.auth-page :deep(.auth-submit) {
  background: var(--bot-action);
  color: var(--bot-card);
  border-radius: 7px;
  min-height: 46px;
  font-size: 16px;
  font-weight: 650;
  text-transform: none;
  letter-spacing: normal;
  margin-top: 18px;
}
.is-register :deep(.auth-submit) { margin-top: 10px; }

.auth-page :deep(.auth-submit:disabled) {
  background: #dce1d6;
  color: #485c50;
  opacity: 1;
}
.auth-page :deep(.auth-submit:disabled .v-btn__overlay) { opacity: 0; }
.auth-page :deep(.auth-switch) { margin-top: 4px; text-align: center; }
.auth-page :deep(.auth-switch button) { padding-inline: 6px; }

.google-section { display: grid; gap: 10px; margin: 0 0 10px; }
.google-section-login { margin-top: 10px; }
.google-button {
  display:flex; align-items:center; justify-content:center; gap:10px;
  width:100%; min-height:46px; border:1px solid #747775; border-radius:7px;
  color:#1f1f1f; background:#fff; font:600 14px/20px "DM Sans",sans-serif;
}
.google-button img { flex:none; object-fit:contain; }
.google-button:hover:not(:disabled) { background:#f4f6f3; }
.google-button:disabled { opacity:.7; cursor:not-allowed; }
.auth-divider { display:flex; align-items:center; gap:12px; color:var(--bot-muted); font-size:12px; text-align:center; }
.auth-divider::before,.auth-divider::after { content:""; flex:1; height:1px; background:#b8c7b6; }
.google-availability { margin:5px 0; color:var(--bot-muted); font-size:12px; text-align:center; }
.google-error { margin:6px 0; color:#923b33; font-size:13px; }
.register-story {
  width:41%; display:flex; flex-direction:column; justify-content:space-between;
  gap:20px; padding:clamp(24px,4vw,60px);
  background:var(--bot-sage); color:var(--bot-ink);
}
.register-wordmark { object-fit:contain; }
.register-story-content { display:grid; justify-items:start; align-content:center; }
.register-mascot { width:clamp(104px,13vw,164px); height:auto; margin-bottom:22px; }
.register-story h2 { font:500 clamp(37px,4vw,62px)/1.1 "Fraunces",Georgia,serif; letter-spacing:-.045em; }
.register-story-content p { max-width:35ch; margin-top:16px; line-height:1.5; }
.register-story-footer { font-size:13px; color:var(--bot-muted); }
.story {
  width: 44%;
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 36px;
  padding: clamp(36px, 5vw, 84px);
  background: var(--bot-sage);
}

.story::before {
  content: "";
  position: absolute;
  z-index: -1;
  width: 62vw;
  aspect-ratio: 1;
  right: -49vw;
  bottom: -14vw;
  border-radius: 50%;
  border: 1px solid #91ac96;
  box-shadow: 0 0 0 40px #bdd2b74d, 0 0 0 84px #c9dac258;
}
.story img { object-fit: contain; }
.story h2 { font-size: clamp(50px, 5.5vw, 88px); }
.story-copy p { max-width: 34ch; margin-top: 22px; line-height: 1.55; }
.story blockquote { border-top: 1px solid #a8bba6; padding-top: 20px; }
.story blockquote footer { color: var(--bot-muted); margin-top: 4px; font-size: 14px; }
.auth-loading { min-height: 100svh; display: grid; place-content: center; justify-items: center; gap: 12px; }

@media (max-width: 830px) {
  .story,.register-story { display: none; }
  .mobile-logo { display: block; }
  .auth-form-side,.is-register .auth-form-side { width: 100%; padding: 22px clamp(18px, 6vw, 48px); }
}
@media (min-width:831px) and (max-height:790px) {
  .is-register .auth-form-side { padding-block:8px; }
  .is-register .form-intro { margin-bottom:6px; }
  .is-register .form-intro p { margin-top:3px; }
  .is-register :deep(.auth-inputs) { row-gap:4px; }
  .is-register :deep(.user-type-card) { min-height:60px; }
  .is-register :deep(.v-field) { --v-field-input-min-height:44px; }
  .is-register :deep(.v-input__details) { padding-top:2px; }
  .is-register :deep(.v-messages__message) { font-size:11.5px; }
  .is-register :deep(.auth-submit) { margin-top:6px; }
  .is-register .google-section { gap:6px; margin-bottom:6px; }
  .is-register .register-mascot { width:100px; margin-bottom:12px; }
}
@media (max-width: 560px) {
  .auth-page :deep(.register-inputs) { grid-template-columns: minmax(0, 1fr); }
  .auth-page :deep(.user-type-grid) { grid-template-columns: minmax(0, 1fr); }
  .auth-form-side { padding-block: 12px 28px; }
}
</style>
