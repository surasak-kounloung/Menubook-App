import { initI18n } from '@payloadcms/translations'
import type { Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { User } from '@/payload-types'

import { omitsDefaults } from '../helpers/createData'
import { expectApiError } from '../helpers/expectApiError'
import { expectFieldError } from '../helpers/expectSlugError'
import { createUser, getTestPayload, resetDb } from '../helpers/testPayload'

let payload: Payload

const THAI = /[฀-๿]/

describe('locales, roles and user access', () => {
  beforeAll(async () => {
    payload = await getTestPayload()
  })

  beforeEach(async () => {
    await resetDb(payload)
  })

  it('configures th as default locale with en and cn', () => {
    expect(payload.config.localization && payload.config.localization.localeCodes).toEqual(['th', 'en', 'cn'])
    expect(payload.config.localization && payload.config.localization.defaultLocale).toBe('th')
    expect(payload.config.localization && payload.config.localization.fallback).toBe(true)
  })

  it('makes the first user an admin and later users editors by default', async () => {
    const first = await payload.create({ collection: 'users', data: { email: 'a@test.local', password: 'Test-pass-1234', name: 'A', role: 'editor' } })
    const second = await payload.create({ collection: 'users', data: omitsDefaults<User>({ email: 'b@test.local', password: 'Test-pass-1234', name: 'B' }) })  // role default is what this test asserts
    expect(first.role).toBe('admin')
    expect(second.role).toBe('editor')
  })

  it('forbids an editor from creating users, changing roles, or reading other users', async () => {
    const admin = await createUser(payload, 'admin')
    const editor = await createUser(payload, 'editor')
    await expect(payload.create({ collection: 'users', data: { email: 'c@test.local', password: 'Test-pass-1234', name: 'C', role: 'editor' }, user: editor, overrideAccess: false })).rejects.toThrow()
    const updated = await payload.update({ collection: 'users', id: editor.id, data: { role: 'admin' }, user: editor, overrideAccess: false })
    expect(updated.role).toBe('editor')
    const visible = await payload.find({ collection: 'users', user: editor, overrideAccess: false })
    expect(visible.docs.map((d) => d.id)).toEqual([editor.id])
    expect(admin.role).toBe('admin')
  })

  it('shows the back office in Thai only', () => {
    expect(Object.keys(payload.config.i18n.supportedLanguages)).toEqual(['th'])
    expect(payload.config.i18n.fallbackLanguage).toBe('th')
  })

  it('shows yes/no fields as enable and disable instead of จริง and เท็จ', async () => {
    const i18n = await initI18n({ config: payload.config.i18n, context: 'client', language: 'th' })
    expect([i18n.t('general:true'), i18n.t('general:false')]).toEqual(['enable', 'disable'])
    expect(i18n.t('general:save')).toBe('บันทึก')
  })

  it('refuses to delete the last administrator', async () => {
    const admin = await createUser(payload, 'admin')
    await createUser(payload, 'editor')
    const error = await expectApiError(payload.delete({ collection: 'users', id: admin.id }), 400, 'ผู้ดูแลระบบคนสุดท้าย')
    expect(error.message).toMatch(THAI)
    await createUser(payload, 'admin')
    await payload.delete({ collection: 'users', id: admin.id })
  })

  it('refuses to demote the last administrator', async () => {
    const admin = await createUser(payload, 'admin')
    await expectFieldError(payload.update({ collection: 'users', id: admin.id, data: { role: 'editor' } }), 'role', 'ผู้ดูแลระบบคนสุดท้าย')
    await createUser(payload, 'admin')
    expect((await payload.update({ collection: 'users', id: admin.id, data: { role: 'editor' } })).role).toBe('editor')
  })

  it('locks an account after 5 failed logins', async () => {
    const editor = await createUser(payload, 'editor', 'lock@test.local')
    for (let i = 0; i < 5; i++) {
      await expect(payload.login({ collection: 'users', data: { email: editor.email, password: 'wrong' } })).rejects.toThrow()
    }
    await expect(payload.login({ collection: 'users', data: { email: editor.email, password: 'Test-pass-1234' } })).rejects.toThrow()
  })
})
