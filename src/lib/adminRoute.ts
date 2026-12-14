/**
 * The address of the back office. Two places cannot read this constant, so change them together with it:
 * the folder `src/app/(payload)/<route>` (Next.js routes by folder name) and the `matcher` in src/proxy.ts (Next.js
 * wants a literal there). tests/int/adminRoute.int.spec.ts fails when one of them is left behind.
 */
export const ADMIN_ROUTE = '/vsq-backoffice'
