import {
  APIError,
  ValidationError,
  type Access,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
  type CollectionConfig,
  type PayloadRequest,
} from 'payload'

import { isAdmin, isAdminField } from '../access/roles'
import { allowedOrigins, secureCookies } from '../lib/origins'
import { deleteGuardsSkipped } from '../hooks/deleteGuards'

/** Admins see/update every user; everyone else only themselves. */
const adminOrSelf: Access = ({ req: { user } }) => {
  if (!user) return false
  if (user.role === 'admin') return true
  return { id: { equals: user.id } }
}

const ONE_ADMIN_RULE = 'ต้องมีผู้ดูแลระบบอย่างน้อยหนึ่งคนเสมอ'

async function otherAdmins(req: PayloadRequest, id: number | string): Promise<number> {
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    req,
    overrideAccess: true,
    where: { role: { equals: 'admin' }, id: { not_equals: id } },
  })
  return totalDocs
}

/** Refuses a role change that would leave no administrator. */
const keepOneAdmin: CollectionBeforeValidateHook = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || originalDoc?.role !== 'admin' || (data?.role ?? originalDoc.role) === 'admin') return data
  if ((await otherAdmins(req, originalDoc.id)) === 0) {
    throw new ValidationError(
      { errors: [{ path: 'role', message: `เปลี่ยนบทบาทไม่ได้ เพราะผู้ใช้นี้เป็นผู้ดูแลระบบคนสุดท้าย ${ONE_ADMIN_RULE}` }] },
      req.t,
    )
  }
  return data
}

/** Refuses to delete the last administrator. */
const lastAdminGuard: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (deleteGuardsSkipped(req)) return
  const user = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: true, depth: 0, disableErrors: true })
  if (user?.role === 'admin' && (await otherAdmins(req, id)) === 0) {
    throw new APIError(`ลบผู้ใช้นี้ไม่ได้ เพราะเป็นผู้ดูแลระบบคนสุดท้าย ${ONE_ADMIN_RULE}`, 400)
  }
}

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'ผู้ใช้', plural: 'ผู้ใช้' },
  admin: {
    useAsTitle: 'name',
    group: 'ระบบ',
    hidden: ({ user }) => user?.role !== 'admin',
  },
  auth: {
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000,
    cookies: { secure: secureCookies(allowedOrigins(process.env.ALLOWED_ORIGINS)) },
  },
  access: {
    create: isAdmin,
    delete: isAdmin,
    read: adminOrSelf,
    update: adminOrSelf,
  },
  hooks: {
    beforeValidate: [keepOneAdmin],
    beforeDelete: [lastAdminGuard],
    beforeChange: [
      async ({ data, operation, req }) => {
        if (operation === 'create') {
          const { totalDocs } = await req.payload.count({ collection: 'users', req, overrideAccess: true })
          if (totalDocs === 0) data.role = 'admin'
        }
        return data
      },
    ],
  },
  fields: [
    { name: 'name', type: 'text', required: true, label: 'ชื่อ' },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'editor',
      saveToJWT: true,
      label: 'บทบาท',
      options: [
        { label: 'ผู้ดูแลระบบ', value: 'admin' },
        { label: 'บรรณาธิการ', value: 'editor' },
      ],
      access: { update: isAdminField },
    },
  ],
}
