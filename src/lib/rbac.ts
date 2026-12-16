import { UserRole } from '@/types/database';

export type PermissionAction =
  | 'manage_settings'
  | 'manage_team'
  | 'manage_inventory'
  | 'manage_parties'
  | 'manage_invoices'
  | 'manage_payments';

const ROLE_PERMISSIONS: Record<UserRole, PermissionAction[]> = {
  owner: [
    'manage_settings',
    'manage_team',
    'manage_inventory',
    'manage_parties',
    'manage_invoices',
    'manage_payments',
  ],
  admin: [
    'manage_settings',
    'manage_team',
    'manage_inventory',
    'manage_parties',
    'manage_invoices',
    'manage_payments',
  ],
  accountant: ['manage_parties', 'manage_invoices', 'manage_payments'],
  inventory_manager: ['manage_inventory'],
  viewer: [],
};

export function hasPermission(
  role: UserRole | null | undefined,
  action: PermissionAction
): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

export function getAllowedRolesFor(action: PermissionAction): UserRole[] {
  return (Object.keys(ROLE_PERMISSIONS) as UserRole[]).filter((role) =>
    ROLE_PERMISSIONS[role].includes(action)
  );
}
