import type { AdminDirectoryUser } from '@/services/adminUsers'

export interface DirectoryFilters {
  search: string
  role: string
  status: string
  verification: string
  sort: 'newest' | 'oldest'
}

export function filterDirectory(users: AdminDirectoryUser[], filters: DirectoryFilters): AdminDirectoryUser[] {
  const term = (filters.search ?? '').trim().toLocaleLowerCase()
  return users.filter(user => {
    if (filters.role !== 'all' && user.role_id !== Number(filters.role)) return false
    if (filters.status === 'available' && user.suspended) return false
    if (filters.status === 'suspended' && !user.suspended) return false
    if (filters.verification === 'verified' && !user.email_verified) return false
    if (filters.verification === 'unverified' && user.email_verified) return false
    return !term || [user.full_name, user.username, user.email]
      .some(value => value?.toLocaleLowerCase().includes(term))
  }).sort((a, b) => filters.sort === 'oldest'
    ? new Date(a.registered_at).getTime() - new Date(b.registered_at).getTime()
    : new Date(b.registered_at).getTime() - new Date(a.registered_at).getTime())
}

export function directoryRoleCounts(users: AdminDirectoryUser[]) {
  return {
    total: users.length,
    buyers: users.filter(user => user.role_id === 3).length,
    sellers: users.filter(user => user.role_id === 2).length,
    administrators: users.filter(user => user.role_id === 1).length,
  }
}
