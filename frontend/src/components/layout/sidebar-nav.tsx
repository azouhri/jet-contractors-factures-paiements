'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';
import { canAccessRoute } from '@/lib/route-access';
import {
  LayoutDashboard,
  Users,
  User,
  FileText,
  Settings,
  CreditCard,
  Files,
  Banknote,
  ArrowUpDown,
  History,
  HelpCircle,
  FolderSync,
} from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarRail,
  useSidebar,
  SidebarFooter,
} from '@/components/ui/sidebar';
import { useRole } from '@/hooks/useRole';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles?: string[];
  permissions?: string[];
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export function SidebarNav() {
  const pathname = usePathname();
  const { t: commonT } = useTranslation('common');
  const { t } = useTranslation('sidebar');
  const { state } = useSidebar();
  const isExpanded = state === 'expanded';
  const roleData = useRole();
  const {
    isAdmin,
    isAssistant,
    isAccountant,
    isManager,
    isTreasury,
    canCreateInvoice,
    canValidateInvoice,
    canApproveInvoice,
    canCreatePayment,
    canViewReports,
    canManageCurrencies,
  } = roleData;

  // Define navigation sections with role-based visibility
  const navSections: NavSection[] = [
    {
      title: t('sections.main'),
      items: [
        {
          href: '/dashboard',
          label: t('items.dashboard'),
          icon: LayoutDashboard,
          roles: ['isAdmin', 'isManager'],
        },

        {
          href: '/documents',
          label: t('items.documents'),
          icon: Files,
        },
      ],
    },
    {
      title: t('sections.financial'),
      items: [
        {
          href: '/invoices',
          label: t('items.invoices'),
          icon: FileText,
        },
        {
          href: '/advances',
          label: t('items.advances'),
          icon: Banknote,
        },
        {
          href: '/payments',
          label: t('items.payments'),
          icon: CreditCard,
        },
      ],
    },
    {
      title: t('sections.accounting'),
      items: [
        {
          href: '/accounting',
          label: t('items.double_entry'),
          icon: ArrowUpDown,
          roles: ['isAccountant', 'isAdmin'],
        },
        {
          href: '/hypersoft',
          label: t('items.hypersoft_sync'),
          icon: FolderSync,
          roles: ['isAccountant', 'isAdmin'],
        },
      ],
    },
    {
      title: t('sections.administration'),
      items: [
        {
          href: '/users',
          label: t('items.users'),
          icon: Users,
          roles: ['isAdmin'],
        },
        {
          href: '/audit-trails',
          label: t('items.audit_trails'),
          icon: History,
          roles: ['isAdmin'],
        },
        {
          href: '/settings',
          label: t('items.settings'),
          icon: Settings,
          roles: ['isAdmin'],
        },
      ],
    },
    {
      title: t('sections.account'),
      items: [
        {
          href: '/profile',
          label: commonT('profile.title'),
          icon: User,
        },
      ],
    },
    {
      title: t('sections.help'),
      items: [
        {
          href: '/guide',
          label: t('items.guide'),
          icon: HelpCircle,
        },
      ],
    },
  ];

  // Check if user has permission to view a nav item
  const hasPermission = (item: NavItem) => canAccessRoute(item.href, roleData);

  // Filter sections to only show those with at least one visible item
  const visibleSections = navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => hasPermission(item)),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <>
      <SidebarRail />
      <Sidebar
        variant="sidebar"
        collapsible="icon">
        {/* Space under the top bar, which carries the logo */}
        <SidebarHeader className="h-16 shrink-0 p-0" />
        <SidebarContent>
          {visibleSections.map((section) => (
            <div
              key={section.title}
              className="mb-4">
              {isExpanded && (
                <div className="pl-4 pt-3 pb-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-sidebar-foreground/50">
                    {section.title}
                  </p>
                </div>
              )}

              <SidebarMenu>
                {section.items.map((item) => {
                  const isActive = pathname.startsWith(item.href);
                  return (
                    <SidebarMenuButton
                      key={item.href}
                      isActive={isActive}
                      asChild
                      tooltip={item.label}
                      className="my-0.5 relative text-sidebar-foreground hover:bg-sidebar-accent hover:text-white data-[active=true]:bg-sidebar-accent data-[active=true]:text-white data-[active=true]:font-bold data-[active=true]:shadow-[inset_3px_0_0_0_var(--brand)] data-[active=true]:[&_svg]:text-brand">
                      <Link
                        href={item.href}
                        className="flex items-center justify-between">
                        <div className="flex items-center">
                          <item.icon className="mr-3 h-5 w-5 flex-shrink-0" />
                          {isExpanded && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </div>

                      </Link>
                    </SidebarMenuButton>
                  );
                })}
              </SidebarMenu>


            </div>
          ))}
        </SidebarContent>
        <SidebarFooter>
          {isExpanded && (
            <div className="p-4">
              <p className="text-[11px] text-sidebar-foreground/50 text-center">
                {t('footer.copyright', { year: new Date().getFullYear() })}
              </p>
            </div>
          )}
        </SidebarFooter>
      </Sidebar>
    </>
  );
}
