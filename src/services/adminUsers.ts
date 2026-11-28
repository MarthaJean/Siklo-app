import { supabase } from '@/lib/supabase'

export interface AdminDirectoryUser {
  id: string
  email: string
  username: string | null
  full_name: string | null
  phone: string | null
  role_id: number | null
  registered_at: string
  email_verified: boolean
  suspended: boolean
}

export async function fetchAdminDirectory(): Promise<AdminDirectoryUser[]> {
  const { data, error } = await supabase.rpc('admin_user_directory')
  if (error) throw error
  return (data ?? []) as AdminDirectoryUser[]
}

export async function sendAccountRecovery(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/auth/recovery`,
  })
  if (error) throw error
}

// The caller enables this only after the Administrator-only Edge Function and
// immediate session enforcement have been deployed and independently verified.
export async function changeAccountSuspension(id: string, action: 'suspend' | 'reactivate'): Promise<void> {
  const { data, error } = await supabase.functions.invoke('admin-account-management', {
    body: { targetId: id, action },
  })
  if (error) throw error
  if (data?.targetId !== id || data?.status !== (action === 'suspend' ? 'suspended' : 'available')) {
    throw new Error('Account-management response did not confirm the requested change')
  }
}

export const adminRoleLabel = (role: number | null): string =>
  role === 1 ? 'Administrator' : role === 2 ? 'Seller' : role === 3 ? 'Buyer' : 'Unassigned'

export const adminDisplayName = (user: AdminDirectoryUser): string =>
  user.full_name || user.username || user.email.split('@')[0] || 'Account'
