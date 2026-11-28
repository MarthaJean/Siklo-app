import assert from 'node:assert/strict'
import test from 'node:test'
import { directoryRoleCounts, filterDirectory } from '../src/pages/admin/adminDirectoryModel.ts'

const accounts = [
  { id: 'buyer', full_name: 'Ana Field', username: null, email: 'ANA@example.com', role_id: 3, suspended: false, email_verified: true, registered_at: '2026-01-01' },
  { id: 'seller', full_name: null, username: 'FarmSupplier', email: 'farm@example.com', role_id: 2, suspended: true, email_verified: false, registered_at: '2026-02-01' },
  { id: 'admin', full_name: 'Admin', username: 'admin', email: 'admin@example.com', role_id: 1, suspended: false, email_verified: true, registered_at: '2026-03-01' },
  { id: 'unknown', full_name: null, username: null, email: 'unassigned@example.com', role_id: null, suspended: false, email_verified: false, registered_at: '2026-04-01' },
]
const defaults = { search: '', role: 'all', status: 'all', verification: 'all', sort: 'newest' }

test('role counts do not classify an unknown role as a Buyer', () => {
  assert.deepEqual(directoryRoleCounts(accounts), { total: 4, buyers: 1, sellers: 1, administrators: 1 })
})

test('search handles null names and combines role, status and verification filters', () => {
  assert.deepEqual(filterDirectory(accounts, { ...defaults, search: 'FARMSUP', role: '2', status: 'suspended', verification: 'unverified' }).map(user => user.id), ['seller'])
  assert.deepEqual(filterDirectory(accounts, { ...defaults, search: 'ana@EXAMPLE', role: '3', verification: 'verified' }).map(user => user.id), ['buyer'])
  assert.deepEqual(filterDirectory(accounts, { ...defaults, role: '1', status: 'suspended' }), [])
})

test('registration ordering uses persisted timestamps', () => {
  assert.deepEqual(filterDirectory(accounts, defaults).map(user => user.id), ['unknown', 'admin', 'seller', 'buyer'])
  assert.deepEqual(filterDirectory(accounts, { ...defaults, sort: 'oldest' }).map(user => user.id), ['buyer', 'seller', 'admin', 'unknown'])
})
