import assert from 'node:assert/strict'
import test from 'node:test'
import { getRoleIdFromUser, hasRoleAccess, ROLE_ADMIN } from '../src/utils/auth.ts'

test('user-editable metadata cannot grant Administrator access', () => {
  const forged = { user_metadata: { role: 1, user_type: 'admin' }, app_metadata: { role: 3 } }
  assert.equal(getRoleIdFromUser(forged), 3)
  assert.equal(hasRoleAccess(getRoleIdFromUser(forged), [ROLE_ADMIN]), false)
})

test('trusted app_metadata determines Administrator access', () => {
  assert.equal(getRoleIdFromUser({ app_metadata: { role: '1' } }), ROLE_ADMIN)
  assert.equal(hasRoleAccess(ROLE_ADMIN, [ROLE_ADMIN]), true)
  assert.equal(hasRoleAccess(2, [ROLE_ADMIN]), false)
  assert.equal(hasRoleAccess(null, [ROLE_ADMIN]), false)
})
