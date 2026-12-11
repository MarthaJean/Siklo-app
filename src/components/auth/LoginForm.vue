<template>
  <v-form ref="formRef" v-model="formValid" @submit.prevent="handleLogin">
    <div class="auth-inputs login-inputs">
      <v-text-field
        v-model="loginForm.email"
        :label="$tx('Email')"
        type="email"
        autocomplete="email"
        name="email"
        :spellcheck="false"
        autocapitalize="none"
        hide-details="auto"
        variant="outlined"
        density="comfortable"
        :rules="[requiredValidator, emailValidator]"
        :error-messages="$tx(errors.email)"
        prepend-inner-icon="mdi-email"
      />

      <v-text-field
        v-model="loginForm.password"
        :label="$tx(passwordLabel)"
        :type="showPassword ? 'text' : 'password'"
        autocomplete="current-password"
        name="password"
        hide-details="auto"
        variant="outlined"
        density="comfortable"
        :rules="[requiredValidator]"
        :error-messages="$tx(errors.password)"
        prepend-inner-icon="mdi-lock"
      >
        <template #append-inner>
          <button
            type="button"
            class="password-toggle"
            :aria-label="showPassword ? $tx('Hide password') : $tx('Show password')"
            :aria-pressed="showPassword"
            @click="showPassword = !showPassword"
          >
            <v-icon size="21" aria-hidden="true">{{ showPassword ? 'mdi-eye-off' : 'mdi-eye' }}</v-icon>
          </button>
        </template>
      </v-text-field>
    </div>
    <router-link class="auth-recovery" to="/auth/recovery">{{ $tx('Forgot password?') }}</router-link>
    <v-btn
      type="submit"
      class="auth-submit"
      variant="flat"
      block
      :loading="isLoading"
      :disabled="!formValid || isLoading"
    >
      {{ $tx('Sign in') }}
    </v-btn>
  </v-form>
</template>

<script setup lang="ts">
import { ref, reactive, computed, nextTick } from "vue";
import {
  requiredValidator,
  emailValidator,
  getErrorMessage,
} from "@/lib/validator";
import { useAuthUserStore } from "@/stores/authUser";
import { useToast } from "vue-toastification";
import { useRouter } from "vue-router";
import { getHomeRouteForRole } from "@/utils/navigation";

// Composables
const authStore = useAuthUserStore();
const toast = useToast();
const router = useRouter();

// Form refs and reactive data
const formRef = ref();
const formValid = ref(false);
const loading = ref(false);
const showPassword = ref(false);

// Form data
const loginForm = reactive({
  email: "",
  password: "",
});

// Error handling
const errors = reactive({
  email: "",
  password: "",
});

// Computed
const isLoading = computed(() => loading.value || authStore.loading);
const passwordLabel = "Password";

// Methods
const clearErrors = () => {
  errors.email = "";
  errors.password = "";
};

const handleLogin = async () => {
  if (!formValid.value) {
    toast.error("Please fill in all required fields correctly");
    return;
  }

  loading.value = true;
  clearErrors();

  try {
    const result = await authStore.signIn(loginForm.email, loginForm.password);

    if (result.error) {
      const errorMessage = getErrorMessage(result.error);
      toast.error(errorMessage || "Login failed");

      // Handle specific error types
      if (errorMessage.toLowerCase().includes("email")) {
        errors.email = errorMessage;
      } else if (errorMessage.toLowerCase().includes("password")) {
        errors.password = errorMessage;
      }
    } else {
      if (!result.roleId) {
        await router.push("/auth/complete");
      } else {
        toast.success("Login successful!");
        await router.push(getHomeRouteForRole(result.roleId));
      }
      await resetForm();
    }
  } catch (error: any) {
    toast.error(error.message || "An unexpected error occurred");
  } finally {
    loading.value = false;
  }
};

// Reset form
const resetForm = async () => {
  formRef.value?.reset();
  formValid.value = false;
  clearErrors();
  await nextTick();
  formRef.value?.resetValidation();
};

// Expose methods for parent component
defineExpose({
  resetForm,
});
</script>
