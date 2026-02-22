/**
 * Single source of truth for the master admin UID.
 * Client code uses NEXT_PUBLIC_MASTER_ADMIN_UID; server code may use MASTER_ADMIN_UID.
 * Both are checked so one helper works in either context.
 */
const DEFAULT_MASTER_ADMIN_UID = 'idl6dc7GX1UWUf6FJcn2XdZ2Hpp2';

export function getMasterAdminUid(): string {
  return (
    process.env.NEXT_PUBLIC_MASTER_ADMIN_UID ||
    process.env.MASTER_ADMIN_UID ||
    DEFAULT_MASTER_ADMIN_UID
  );
}
