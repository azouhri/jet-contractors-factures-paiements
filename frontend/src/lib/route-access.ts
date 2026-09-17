import type { UserRoles } from '@/hooks/useRole';

/**
 * Single source of truth for "which role may open which page".
 *
 * Used by the sidebar (to decide what to show) and by the protected layout
 * (to block direct URL access). The backend enforces the same rules on the
 * API, so this is a UX guard, not the security boundary.
 *
 * Roles: admin (is_staff / superuser), assistant, accountant, manager,
 * treasury, reader (read-only).
 */
type Rule = (r: UserRoles) => boolean;

const everyone: Rule = () => true;
const adminOnly: Rule = (r) => r.isAdmin;
// Management dashboard: administrators and managers (backend: IsManagementViewer)
const managementViewers: Rule = (r) => (r.isAdmin || r.isManager) && !r.isReader;

// Longest prefix wins, so "/advances/new" is checked before "/advances".
export const ROUTE_ACCESS: Array<{ prefix: string; allowed: Rule; match?: RegExp }> = [
  // Administration
  { prefix: '/users', allowed: adminOnly },
  { prefix: '/settings', allowed: adminOnly },
  { prefix: '/audit-trails', allowed: adminOnly },

  // Reporting
  { prefix: '/dashboard', allowed: managementViewers },
  { prefix: '/accounting', allowed: (r) => r.isAdmin || r.isAccountant || r.isManager || r.isReader },
  { prefix: '/hypersoft', allowed: (r) => (r.isAdmin || r.isAccountant) && !r.isReader },

  // Workflow pages: lists and details are open to every role (the API scopes
  // the data), creation pages follow the role that owns the step.
  { prefix: '/invoices/new', allowed: (r) => r.canCreateInvoice },
  { prefix: '/invoices', allowed: everyone },
  { prefix: '/advances/new', allowed: (r) => r.canCreateAdvance || r.isTreasury },
  { prefix: '/advances/*/apply', match: /^\/advances\/[^/]+\/apply(\/|\?|$)/, allowed: (r) => r.isTreasury || r.isAdmin },
  { prefix: '/advances', allowed: everyone },
  { prefix: '/payments/new', allowed: (r) => r.canCreatePayment },
  { prefix: '/payments', allowed: everyone },

  // Common
  { prefix: '/documents', allowed: everyone },
  { prefix: '/profile', allowed: everyone },
  { prefix: '/guide', allowed: everyone },
];

const sorted = [...ROUTE_ACCESS].sort((a, b) => b.prefix.length - a.prefix.length);

/** True when the given roles may open `pathname`. Unknown routes are open. */
export function canAccessRoute(pathname: string | null | undefined, roles: UserRoles): boolean {
  if (!pathname) return true;
  const rule = sorted.find((r) =>
    r.match
      ? r.match.test(pathname)
      : pathname === r.prefix || pathname.startsWith(r.prefix + '/') || pathname.startsWith(r.prefix + '?')
  );
  return rule ? rule.allowed(roles) : true;
}

/** Where to send a user who lands on a page they may not open. */
export const FALLBACK_ROUTE = '/invoices';
