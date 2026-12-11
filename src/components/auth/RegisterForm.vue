<template>
  <v-form ref="formRef" v-model="formValid" @submit.prevent="handleRegister">
    <div class="auth-inputs register-inputs">
      <v-text-field
        v-model="registerForm.username"
        :label="$tx('Username')"
        autocomplete="username"
        name="username"
        :spellcheck="false"
        autocapitalize="none"
        hide-details="auto"
        variant="outlined"
        density="comfortable"
        :rules="[requiredValidator, usernameValidator]"
        :error-messages="$tx(errors.username)"
        prepend-inner-icon="mdi-account"
        :hint="$tx('3 to 20 letters, digits, dots, hyphens or underscores.')"
        persistent-hint
      />

      <v-text-field
        v-model="registerForm.email"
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

      <fieldset class="user-type-field">
        <legend>{{ $tx('Choose your account type') }}</legend>
        <div class="user-type-grid">
          <label
            v-for="option in userTypeOptions"
            :key="option.value"
            class="user-type-card"
            :class="{ 'is-selected': registerForm.userType === option.value }"
          >
            <input
              v-model="registerForm.userType"
              type="radio"
              name="userType"
              :value="option.value"
              :aria-describedby="`${option.value}-description`"
            />
            <v-icon class="user-type-icon" size="30" aria-hidden="true">
              {{ option.icon }}
            </v-icon>
            <span class="user-type-copy">
              <strong>{{ $tx(option.label) }}</strong>
              <span :id="`${option.value}-description`">{{ $tx(option.description) }}</span>
            </span>
            <v-icon
              v-if="registerForm.userType === option.value"
              class="user-type-check"
              size="20"
              aria-hidden="true"
            >
              mdi-check-circle
            </v-icon>
          </label>
        </div>
        <p v-if="errors.userType" class="user-type-error">{{ $tx(errors.userType) }}</p>
      </fieldset>

      <LocationPicker
        ref="locationPickerRef"
        v-model="registerForm.location"
        compact
        required
        legend="Location Information"
        purpose-text="Helps connect nearby buyers and sellers across the marketplace. GPS is optional."
        :error-message="errors.location"
      />

      <v-text-field
        v-model="registerForm.password"
        :label="$tx('Password')"
        :type="showPassword ? 'text' : 'password'"
        autocomplete="new-password"
        name="password"
        hide-details="auto"
        variant="outlined"
        density="comfortable"
        :rules="[requiredValidator, passwordValidator]"
        :error-messages="$tx(errors.password)"
        prepend-inner-icon="mdi-lock"
        :hint="$tx('8+ characters with uppercase, lowercase, a number and a symbol (! @ # $ % &amp; * ( )).')"
        persistent-hint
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

      <v-text-field
        v-model="registerForm.confirmPassword"
        :label="$tx('Confirm Password')"
        :type="showConfirmPassword ? 'text' : 'password'"
        autocomplete="new-password"
        name="confirmPassword"
        hide-details="auto"
        variant="outlined"
        density="comfortable"
        :rules="[
          requiredValidator,
          (v) => confirmedValidator(v, registerForm.password),
        ]"
        :error-messages="$tx(errors.confirmPassword)"
        prepend-inner-icon="mdi-shield-check"
      >
        <template #append-inner>
          <button
            type="button"
            class="password-toggle"
            :aria-label="showConfirmPassword ? $tx('Hide confirmation password') : $tx('Show confirmation password')"
            :aria-pressed="showConfirmPassword"
            @click="showConfirmPassword = !showConfirmPassword"
          >
            <v-icon size="21" aria-hidden="true">{{ showConfirmPassword ? 'mdi-eye-off' : 'mdi-eye' }}</v-icon>
          </button>
        </template>
      </v-text-field>
    </div>
    <v-btn
      type="submit"
      class="auth-submit"
      variant="flat"
      block
      :loading="isLoading"
      :disabled="!canSubmit || isLoading"
    >
      {{ $tx('Create account') }}
    </v-btn>
    <p class="auth-switch">
      {{ $tx('Already have an account?') }}
      <button type="button" @click="$emit('switch-to-login')">{{ $tx('Sign in') }}</button>
    </p>
  </v-form>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch } from "vue";
import {
  requiredValidator,
  emailValidator,
  passwordValidator,
  usernameValidator,
  confirmedValidator,
  getErrorMessage,
} from "@/lib/validator";
import { useAuthUserStore } from "@/stores/authUser";
import { useToast } from "vue-toastification";
import { useRouter } from "vue-router";
import LocationPicker from "@/components/location/LocationPicker.vue";
import type { SavedAccountLocation } from "@/utils/userLocation";

// Emits
const emit = defineEmits<{
  "switch-to-login": [];
}>();

// Composables
const authStore = useAuthUserStore();
const toast = useToast();
const router = useRouter();

// Form refs and reactive data
const formRef = ref();
const locationPickerRef = ref<InstanceType<typeof LocationPicker> | null>(null);
const formValid = ref(false);
const loading = ref(false);
const showPassword = ref(false);
const showConfirmPassword = ref(false);

// Computed
const isLoading = computed(() => loading.value || authStore.loading);

// Form data
const registerForm = reactive({
  username: "",
  email: "",
  userType: undefined as "buyer" | "seller" | undefined,
  location: null as SavedAccountLocation | null,
  password: "",
  confirmPassword: "",
});

const canSubmit = computed(
  () => Boolean(formValid.value && registerForm.userType && registerForm.location),
);

const userTypeOptions = [
  {
    value: "buyer" as const,
    label: "Buyer",
    description: "Find and purchase reusable materials.",
    icon: "mdi-shopping",
  },
  {
    value: "seller" as const,
    label: "Seller",
    description: "List and sell reusable materials.",
    icon: "mdi-storefront",
  },
];

// Error handling
const errors = reactive({
  username: "",
  email: "",
  userType: "",
  location: "",
  password: "",
  confirmPassword: "",
});

watch(
  () => registerForm.location,
  (next) => {
    if (next) errors.location = "";
  },
);

// Methods
const clearErrors = () => {
  errors.username = "";
  errors.email = "";
  errors.userType = "";
  errors.location = "";
  errors.password = "";
  errors.confirmPassword = "";
};

const handleRegister = async () => {
  if (!formValid.value) {
    toast.error("Please fill in all required fields correctly");
    return;
  }

  if (!registerForm.userType) {
    errors.userType = "Please select a user type";
    toast.error("Please select a user type");
    return;
  }

  if (!registerForm.location) {
    errors.location =
      "Please select and confirm your location (via GPS, manual selection, or map pin).";
    toast.error("Please confirm your location before creating an account");
    return;
  }

  if (registerForm.password !== registerForm.confirmPassword) {
    toast.error("Passwords do not match");
    return;
  }

  loading.value = true;
  clearErrors();

  try {
    const result = await authStore.registerUser(
      registerForm.email,
      registerForm.password,
      registerForm.username,
      registerForm.userType,
      registerForm.location,
    );

    if (result.error) {
      const errorMessage = getErrorMessage(result.error);
      toast.error(errorMessage || "Registration failed");

      // Handle specific error types
      if (errorMessage.toLowerCase().includes("email")) {
        errors.email = errorMessage;
      } else if (errorMessage.toLowerCase().includes("username")) {
        errors.username = errorMessage;
      } else if (errorMessage.toLowerCase().includes("password")) {
        errors.password = errorMessage;
      } else if (errorMessage.toLowerCase().includes("role")) {
        errors.userType = errorMessage;
      } else if (errorMessage.toLowerCase().includes("location")) {
        errors.location = errorMessage;
      }
    } else {
      if (result.data?.requiresEmailConfirmation) {
        toast.success(
          "Registration request received. If this address requires verification, check your inbox and spam folder for the confirmation link.",
        );
      } else {
        toast.success("Account created successfully. You can now sign in.");
      }
      resetForm();
      // Switch back to login form after successful registration
      emit("switch-to-login");
    }
  } catch (error: any) {
    toast.error(error.message || "An unexpected error occurred");
  } finally {
    loading.value = false;
  }
};

// Reset form
const resetForm = () => {
  registerForm.username = "";
  registerForm.email = "";
  registerForm.userType = undefined;
  registerForm.location = null;
  registerForm.password = "";
  registerForm.confirmPassword = "";
  locationPickerRef.value?.reset();
  clearErrors();
  formRef.value?.resetValidation();
};

// Expose methods for parent component
defineExpose({
  resetForm,
});
</script>
