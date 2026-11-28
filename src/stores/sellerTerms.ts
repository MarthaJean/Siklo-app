import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { supabase } from "@/lib/supabase";
import { useAuthUserStore } from "@/stores/authUser";
import { ROLE_SELLER } from "@/utils/auth";

export const SELLER_TERMS_VERSION = "v1.0";

export type SellerTermsAcceptance = {
  id: number;
  user_id: string;
  terms_version: string;
  accepted_at: string;
};

export const useSellerTermsStore = defineStore("sellerTerms", () => {
  const authStore = useAuthUserStore();

  const accepted = ref(false);
  const acceptedAt = ref<string | null>(null);
  const checkedUserId = ref<string | null>(null);
  const loading = ref(false);
  const submitting = ref(false);
  const error = ref<string | null>(null);

  const isSeller = computed(() => authStore.roleId === ROLE_SELLER);
  const currentUserId = computed(() => authStore.userData?.id || null);

  const hasCheckedCurrentSeller = computed(
    () =>
      Boolean(currentUserId.value) &&
      checkedUserId.value === currentUserId.value,
  );

  const requiresAcceptance = computed(
    () =>
      isSeller.value &&
      Boolean(currentUserId.value) &&
      hasCheckedCurrentSeller.value &&
      !loading.value &&
      !accepted.value,
  );

  const hasAcceptedCurrentVersion = computed(
    () => isSeller.value && accepted.value,
  );
  const canManageListings = computed(() => isSeller.value && accepted.value);

  const reset = () => {
    accepted.value = false;
    acceptedAt.value = null;
    checkedUserId.value = null;
    loading.value = false;
    submitting.value = false;
    error.value = null;
  };

  const checkAcceptance = async (force = false): Promise<boolean> => {
    const userId = currentUserId.value;
    if (!userId || !isSeller.value) {
      reset();
      return false;
    }

    if (!force && checkedUserId.value === userId && !error.value) {
      return accepted.value;
    }

    loading.value = true;
    error.value = null;

    try {
      const { data, error: queryError } = await supabase
        .from("seller_terms_acceptances")
        .select("id, user_id, terms_version, accepted_at")
        .eq("user_id", userId)
        .eq("terms_version", SELLER_TERMS_VERSION)
        .maybeSingle();

      if (queryError) {
        throw queryError;
      }

      const record = (data as SellerTermsAcceptance | null) ?? null;
      accepted.value = Boolean(record);
      acceptedAt.value = record?.accepted_at ?? null;
      checkedUserId.value = userId;
      return accepted.value;
    } catch (cause) {
      error.value =
        cause instanceof Error
          ? cause.message
          : "Unable to verify Seller Terms acceptance.";
      accepted.value = false;
      acceptedAt.value = null;
      checkedUserId.value = userId;
      return false;
    } finally {
      loading.value = false;
    }
  };

  const acceptTerms = async (): Promise<{
    success: boolean;
    error?: string;
  }> => {
    const userId = currentUserId.value;
    if (!userId || !isSeller.value) {
      return {
        success: false,
        error: "Only authenticated Sellers can accept Seller Terms.",
      };
    }

    submitting.value = true;
    error.value = null;

    try {
      const { data, error: insertError } = await supabase
        .from("seller_terms_acceptances")
        .insert({
          user_id: userId,
          terms_version: SELLER_TERMS_VERSION,
        })
        .select("id, user_id, terms_version, accepted_at")
        .single();

      if (insertError) {
        if ((insertError as { code?: string }).code === "23505") {
          const alreadyAccepted = await checkAcceptance(true);
          if (alreadyAccepted) {
            return { success: true };
          }
        }
        throw insertError;
      }

      const record = data as SellerTermsAcceptance;
      accepted.value = true;
      acceptedAt.value = record.accepted_at;
      checkedUserId.value = userId;
      return { success: true };
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Failed to save Seller Terms acceptance.";
      error.value = message;
      return { success: false, error: message };
    } finally {
      submitting.value = false;
    }
  };

  const ensureAcceptedForWrite = async () => {
    if (!isSeller.value) {
      throw new Error(
        "Only authenticated Seller accounts can create or modify listings.",
      );
    }

    const ok = await checkAcceptance();
    if (!ok) {
      throw new Error(
        "Please accept the Siklo Seller Terms & Conditions before creating or managing listings.",
      );
    }
  };

  const declineAndSignOut = async () => {
    reset();
    await authStore.signOut();
  };

  return {
    accepted,
    acceptedAt,
    checkedUserId,
    loading,
    submitting,
    error,
    isSeller,
    hasCheckedCurrentSeller,
    requiresAcceptance,
    hasAcceptedCurrentVersion,
    canManageListings,
    reset,
    checkAcceptance,
    acceptTerms,
    ensureAcceptedForWrite,
    declineAndSignOut,
  };
});
