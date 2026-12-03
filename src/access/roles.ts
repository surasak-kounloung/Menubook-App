import type { Access, FieldAccess } from 'payload'

export type Role = 'admin' | 'editor'

/** Always allowed. */
export const anyone: Access = () => true

/** Any signed-in user, regardless of role. */
export const isStaff: Access = ({ req: { user } }) => Boolean(user)

/** Only users whose role is 'admin'. */
export const isAdmin: Access = ({ req: { user } }) => user?.role === 'admin'

export const isAdminField: FieldAccess = ({ req: { user } }) => user?.role === 'admin'

/** Collection access for content that only signed-in staff may read or change. */
export const staffOnly: { read: Access; create: Access; update: Access; delete: Access } = {
  read: isStaff,
  create: isStaff,
  update: isStaff,
  delete: isStaff,
}
