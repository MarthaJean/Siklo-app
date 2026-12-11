import { computed, ref } from "vue";
import type { Ref } from "vue";
import { defineStore } from "pinia";
import { useRouter } from "vue-router";
import { supabase } from "@/lib/supabase";
import { getRoleIdFromUser, ROLE_BUYER, ROLE_SELLER } from "@/utils/auth";
import {
  parseSavedAccountLocation,
  sanitizeAccountLocation,
  type SavedAccountLocation,
} from "@/utils/userLocation";
import { useLocaleStore } from "@/stores/locale";
import { clearProductRouteCache } from "@/services/productRouteService";
interface UserData {
  id: string;
  email?: string;
  created_at?: string;
  user_metadata?: Record<string, any>;
  app_metadata?: Record<string, any>;
  full_name?: string;
  role_id?: number;
}

export const useAuthUserStore = defineStore("authUser", () => {
  // States
  const userData: Ref<UserData | null> = ref(null);
  const users: Ref<UserData[]> = ref([]);
  const authPages: Ref<string[]> = ref([]);
  const authBranchIds: Ref<number[]> = ref([]);
  const loading = ref(false);
  const router = useRouter();

  // Computed properties
  const isAuthenticated = computed(() => userData.value !== null);
  const userEmail = computed(() => userData.value?.email || null);
  const userName = computed(() => userData.value?.user_metadata?.full_name || userData.value?.email || null);
  const roleId = computed(() => getRoleIdFromUser(userData.value));
  const userRole = computed(() => roleId.value);
  const userType = computed<"buyer" | "seller" | null>(() => {
    if (roleId.value === ROLE_SELLER) {
      return "seller";
    }

    if (roleId.value === ROLE_BUYER) {
      return "buyer";
    }

    return null;
  });
  const savedLocation = computed<SavedAccountLocation | null>(() =>
    parseSavedAccountLocation(userData.value?.user_metadata),
  );
  const hasSavedLocation = computed(() => savedLocation.value !== null);

 async function registerUser(
    email: string,
    password: string,
    username: string,
    userType: "buyer" | "seller",
    location?: SavedAccountLocation | null,
  ) {
    if (userType !== "buyer" && userType !== "seller") {
      return { error: new Error("Please select a valid account type") };
    }

    const sanitizedLocation = location ? sanitizeAccountLocation(location) : null;
    if (location && !sanitizedLocation) {
      return { error: new Error("Please provide a valid confirmed location") };
    }

    loading.value = true;
    try {
      const emailRedirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/auth` : undefined;

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: username,
            user_type: userType,
            ...(sanitizedLocation ? { location: sanitizedLocation } : {}),
          },
          ...(emailRedirectTo ? { emailRedirectTo } : {}),
        }
      });

      if (signUpError) {
        return { error: signUpError };
      }

      if (!signUpData.user) {
        return { error: new Error("Signup failed") };
      }

      return {
        data: {
          id: signUpData.user.id,
          email,
          requiresEmailConfirmation: !signUpData.session,
        },
      };
    } finally {
      loading.value = false;
    }
  }

  async function signIn(email: string, password: string, rememberMe = false) {
    loading.value = true;
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return { error };
      }

      if (!data.session) {
        return { error: new Error("No session") };
      }

      const user = data.user;
      const authenticatedRoleId = getRoleIdFromUser(user);
      localStorage.setItem("access_token", data.session.access_token);
      localStorage.setItem("refresh_token", data.session.refresh_token);
      localStorage.setItem("auth_id", user.id);

      // Authorization roles come only from app_metadata, which users cannot edit.
      userData.value = {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
        user_metadata: user.user_metadata,
        app_metadata: user.app_metadata,
        full_name: user.user_metadata?.full_name,
        role_id: authenticatedRoleId ?? undefined,
      };
      useLocaleStore().hydrateFromUserMetadata(user.user_metadata);

      return { user, roleId: authenticatedRoleId };
    } finally {
      loading.value = false;
    }
  }

  async function signOut() {
    loading.value = true;
    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        return { error };
      }

      // Clear local storage
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      localStorage.removeItem("auth_id");

      // Clear user data
      userData.value = null;

      // Redirect to home or login page
      router.push("/");

      return { success: true };
    } finally {
      loading.value = false;
    }
  }

  // Initialize auth state on store creation using getCurrentUser
  async function initializeAuth() {
    try {
      const result = await getCurrentUser();

      if (result.error || !result.user) {
        userData.value = null;
        return;
      }

      // Set user data from getCurrentUser result
      userData.value = result.user;
    } catch (error) {
      console.error("Error initializing auth:", error);
      userData.value = null;
    }
  }

  // Get user data by ID using Supabase API
  async function getUser(userId?: string) {
    loading.value = true;
    try {
      // Use the current user's ID if no userId is provided
      const targetUserId = userId || userData.value?.id;

      if (!targetUserId) {
        return { error: new Error("No user ID provided") };
      }

      const { data: { user }, error } = await supabase.auth.admin.getUserById(targetUserId);

      if (error) {
        return { error };
      }

      if (!user) {
        return { error: new Error("User not found") };
      }

      return {
        user: {
          id: user.id,
          email: user.email,
          created_at: user.created_at,
          user_metadata: user.user_metadata,
          app_metadata: user.app_metadata,
          full_name: user.user_metadata?.full_name,
          role_id: getRoleIdFromUser(user) ?? undefined,
        }
      };
    } catch (error) {
      console.error("Error fetching user:", error);
      return { error };
    } finally {
      loading.value = false;
    }
  }

  // Get current authenticated user
  async function getCurrentUser() {
    loading.value = true;
    try {
      let {
        data: { user },
        error,
      } = await supabase.auth.getUser();

      if ((error || !user) && typeof window !== "undefined") {
        const storedAccessToken = localStorage.getItem("access_token");
        const storedRefreshToken = localStorage.getItem("refresh_token");

        if (storedAccessToken && storedRefreshToken) {
          const { data: refreshedData, error: refreshError } =
            await supabase.auth.setSession({
              access_token: storedAccessToken,
              refresh_token: storedRefreshToken,
            });

          if (!refreshError && refreshedData.session && refreshedData.user) {
            user = refreshedData.user;
            error = null;
            localStorage.setItem(
              "access_token",
              refreshedData.session.access_token,
            );
            localStorage.setItem(
              "refresh_token",
              refreshedData.session.refresh_token,
            );
            localStorage.setItem("auth_id", refreshedData.user.id);
          }
        }
      }

      if (error || !user) {
        if (typeof window !== "undefined") {
          localStorage.removeItem("access_token");
          localStorage.removeItem("refresh_token");
          localStorage.removeItem("auth_id");
        }
        userData.value = null;
        return { error: error || new Error("No authenticated user") };
      }

      // OAuth redirects use Supabase's own session storage. Keep the legacy
      // route guard's token cache in sync only after getUser verifies it.
      if (typeof window !== "undefined") {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session) {
          localStorage.setItem("access_token", sessionData.session.access_token);
          localStorage.setItem("refresh_token", sessionData.session.refresh_token);
          localStorage.setItem("auth_id", user.id);
        }
      }

      const resolvedUser: UserData = {
        id: user.id,
        email: user.email,
        created_at: user.created_at,
        user_metadata: user.user_metadata,
        app_metadata: user.app_metadata,
        full_name: user.user_metadata?.full_name,
        role_id: getRoleIdFromUser(user) ?? undefined,
      };

      userData.value = resolvedUser;

      return { user: resolvedUser };
    } catch (error) {
      console.error("Error fetching current user:", error);
      return { error };
    } finally {
      loading.value = false;
    }
  }

  // Get all users requires a server-side endpoint.
  async function getAllUsers() {
    const error = new Error(
      "Listing all users requires a server-side endpoint. The service-role key cannot be used in the browser.",
    );
    return { users: [] as UserData[], error };
  }

  // Delete user requires a server-side endpoint.
  async function deleteUser(userId: string) {
    void userId;
    return {
      error: new Error(
        "Deleting users requires a server-side endpoint. The service-role key cannot be used in the browser.",
      ),
    };
  }

  // Update the signed-in user's profile with their own JWT.
  async function updateUser(userId: string, updateData: {
    email?: string;
    password?: string;
    user_metadata?: Record<string, any>;
  }) {
    if (userId !== userData.value?.id) {
      return {
        error: new Error(
          "Updating other users requires a server-side endpoint. The service-role key cannot be used in the browser.",
        ),
      };
    }
    loading.value = true;
    try {
      const payload: {
        email?: string;
        password?: string;
        data?: Record<string, any>;
      } = {};
      if (updateData.email) payload.email = updateData.email;
      if (updateData.password) payload.password = updateData.password;
      if (updateData.user_metadata) payload.data = updateData.user_metadata;

      const { data, error } = await supabase.auth.updateUser(payload);

      if (error) {
        console.error("Error updating user:", error);
        return { error };
      }

      if (!data.user) {
        return { error: new Error("No user data returned") };
      }

      // Update the user in local state
      const updatedUser: UserData = {
        id: data.user.id,
        email: data.user.email,
        created_at: data.user.created_at,
        user_metadata: data.user.user_metadata,
        app_metadata: data.user.app_metadata,
        full_name: data.user.user_metadata?.full_name,
        role_id: getRoleIdFromUser(data.user) ?? undefined
      };

      const userIndex = users.value.findIndex(user => user.id === userId);
      if (userIndex !== -1) {
        users.value[userIndex] = updatedUser;
      }

      // If updating current user, update userData
      if (userId === userData.value?.id) {
        userData.value = updatedUser;
      }

      return { user: updatedUser };
    } catch (error) {
      console.error("Error updating user:", error);
      return { error };
    } finally {
      loading.value = false;
    }
  }

  async function saveAccountLocation(location: SavedAccountLocation) {
    const targetUserId = userData.value?.id;
    if (!targetUserId) {
      return { error: new Error("You must be signed in to save your location.") };
    }

    const sanitized = sanitizeAccountLocation({
      ...location,
      confirmedAt: location.confirmedAt || new Date().toISOString(),
    });
    if (!sanitized) {
      return { error: new Error("Please confirm a valid location before saving.") };
    }

    const result = await updateUser(targetUserId, {
      user_metadata: {
        ...(userData.value?.user_metadata ?? {}),
        location: sanitized,
      },
    });

    if (!result.error) {
      clearProductRouteCache();
    }

    return result;
  }

  // Call initialize on store creation
  initializeAuth();

  return {
    // State
    userData,
    users,
    authPages,
    authBranchIds,
    loading,

    // Computed
    isAuthenticated,
    userEmail,
    userName,
    roleId,
    userRole,
    userType,
    savedLocation,
    hasSavedLocation,

    // Actions
    registerUser,
    signIn,
    signOut,
    initializeAuth,
    getUser,
    getCurrentUser,
    getAllUsers,
    deleteUser,
    updateUser,
    saveAccountLocation,
  };
});

// Utility function for logout (can be used independently)
export async function doLogout() {
  const authStore = useAuthUserStore();
  return await authStore.signOut();
}
