'use client';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';
import { useAuth } from '@/lib/auth-context';
import { useRole } from '@/hooks/useRole';
import { usePathname, useRouter } from 'next/navigation';
import { ModeToggle } from '@/components/ui/mode-toggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuGroup,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  Globe,
  User,
  LayoutDashboard,
  Settings,
  LogOut,
  FileText,
  CreditCard,
  Menu,
  ShieldCheck,
  DoorOpen,
  DoorClosed,
  Users,
  Files,
  Banknote,
  ArrowUpDown,
  FolderSync,
} from 'lucide-react';
import { useSidebar } from '@/components/ui/sidebar';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import Image from 'next/image';
import { LoadingButton } from '@/components/ui/loading-button';
import { NotificationCenter } from '@/components/ui/notification-center';

export function TopBar() {
  const { t: commonT } = useTranslation('common');
  const { t, i18n } = useTranslation('topbar');
  const { user, logout, isLoading, isTransitioning } = useAuth();
  const { isAdmin, isAssistant, isAccountant, isManager, isTreasury } =
    useRole();
  const pathname = usePathname();
  const { state, toggleSidebar: toggleSidebarState } = useSidebar();
  const router = useRouter();
  const isExpanded = state === 'expanded';

  // Get the page title based on the current path
  const getPageTitle = () => {
    if (pathname === '/dashboard') return t('pages.dashboard');
    if (pathname === '/dashboard/insights') return t('pages.insights');
    if (pathname === '/invoices') return t('pages.invoices');
    if (pathname === '/invoices/new') return t('pages.createInvoice');
    if (pathname.startsWith('/invoices/') && pathname !== '/invoices/new')
      return t('pages.invoiceDetails');
    if (pathname === '/payments') return t('pages.payments');
    if (pathname === '/payments/new') return t('pages.createPayment');
    if (pathname.startsWith('/payments/') && pathname !== '/payments/new')
      return t('pages.paymentDetails');
    if (pathname === '/settings') return t('pages.settings');
    if (pathname === '/users') return t('pages.users');
    if (pathname === '/profile') return t('pages.profile');
    if (pathname === '/advances') return t('pages.advances');
    if (pathname === '/advances/new') return t('pages.createAdvance');
    if (pathname === '/documents') return t('pages.documents');
    if (pathname === '/accounting') return t('pages.doubleEntry');
    if (pathname === '/hypersoft') return t('pages.hypersoftSync');
    if (pathname === '/audit-trails') return t('pages.auditTrails');
    if (pathname === '/guide') return commonT('guide.title');
    return t('pages.default');
  };

  // Get the page icon based on the current path
  const getPageIcon = () => {
    if (pathname.startsWith('/dashboard'))
      return <LayoutDashboard className="h-5 w-5 mr-2" />;
    if (pathname.startsWith('/invoices'))
      return <FileText className="h-5 w-5 mr-2" />;
    if (pathname.startsWith('/payments'))
      return <CreditCard className="h-5 w-5 mr-2" />;
    if (pathname.startsWith('/settings'))
      return <Settings className="h-5 w-5 mr-2" />;
    if (pathname.startsWith('/users'))
      return <Users className="h-5 w-5 mr-2" />;
    if (pathname === '/profile') return <User className="h-5 w-5 mr-2" />;
    if (pathname === '/documents') return <Files className="h-5 w-5 mr-2" />;
    if (pathname === '/advances') return <Banknote className="h-5 w-5 mr-2" />;
    if (pathname === '/accounting')
      return <ArrowUpDown className="h-5 w-5 mr-2" />;
    if (pathname === '/hypersoft')
      return <FolderSync className="h-5 w-5 mr-2" />;
    if (pathname === '/guide') return <FileText className="h-5 w-5 mr-2" />;

    return <LayoutDashboard className="h-5 w-5 mr-2" />;
  };

  // Get role badge for the user
  const getRoleBadge = () => {
    if (isAdmin) return <Badge variant="default">Admin</Badge>;
    if (isManager) return <Badge variant="secondary">Manager</Badge>;
    if (isAccountant) return <Badge variant="outline">Accountant</Badge>;
    if (isAssistant) return <Badge variant="outline">Assistant</Badge>;
    if (isTreasury) return <Badge variant="outline">Treasury</Badge>;
    return null;
  };

  const handleLogout = async () => {
    await logout();
  };

  // Toggle sidebar
  const toggleSidebar = () => {
    toggleSidebarState();
  };

  const toggleLanguage = () => {
    const newLocale = i18n.language === 'en' ? 'fr' : 'en';
    i18n.changeLanguage(newLocale);
    if (typeof window !== 'undefined') {
      localStorage.setItem('i18nextLng', newLocale);
    }
  };

  return (
    <div className="sticky top-0 z-50 w-full bg-sidebar text-white shadow-sm border-b-[3px] border-brand">
      <div className="flex h-[61px] items-center justify-between px-4 w-full">
        <div className="flex items-center gap-4">
          {/* Mobile sidebar trigger */}
          <Sheet>
            <SheetTrigger
              asChild
              className="md:hidden">
              <Button
                variant="ghost"
                size="icon"
                className="text-white hover:bg-white/10 hover:text-white">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-[80%] max-w-sm p-0">
              {/* Mobile navigation content */}
              <div className="p-6 border-b">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5" />
                  {t('title')}
                </h2>
              </div>
              {/* Mobile menu items here */}
            </SheetContent>
          </Sheet>

          {/* Company name and sidebar toggle */}
          <div className="flex items-center gap-3">
            <div className="relative h-9 w-[86px] rounded-md bg-white">
              <Image
                src="/logo.png"
                alt={t('title')}
                fill
                sizes="86px"
                className="object-contain p-1"
                priority
              />
            </div>
            <div className="hidden sm:block leading-tight">
              <p className="text-base font-black tracking-tight">Jet Contractors</p>
              <p className="text-[11px] text-white/60">{t('subtitle')}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="ml-1 text-white/80 hover:bg-white/10 hover:text-white"
              title={t('toggle_menu')}
              onClick={toggleSidebar}>
              {isExpanded ? (
                <DoorClosed className="h-5 w-5" />
              ) : (
                <DoorOpen className="h-5 w-5" />
              )}
            </Button>
          </div>

          {/* Page Title with Icon - Moved to the left, no background */}
          <div className="hidden md:flex items-center ml-4 pl-5 border-l border-white/15">
            <span className="text-brand">{getPageIcon()}</span>
            <h1 className="text-lg font-bold">{getPageTitle()}</h1>
          </div>
        </div>

        {/* Right side items */}
        <div className="flex items-center gap-1 md:gap-2 [&_button]:text-white/85 [&_button:hover]:bg-white/10 [&_button:hover]:text-white">
          {/* Notifications */}
          <NotificationCenter />

          {/* Language Switcher */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon">
                <Globe className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => toggleLanguage()}
                className={i18n.language === 'en' ? 'bg-accent' : ''}>
                English
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => toggleLanguage()}
                className={i18n.language === 'fr' ? 'bg-accent' : ''}>
                Français
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Theme Toggle */}
          <ModeToggle />

          {/* User Profile */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="relative h-9 px-2 flex items-center gap-2 rounded-full">
                <Avatar className="h-8 w-8 ring-2 ring-brand">
                  <AvatarFallback className="bg-brand text-brand-foreground font-bold">
                    {user?.name?.charAt(0) || <User className="h-4 w-4" />}
                  </AvatarFallback>
                </Avatar>
                <div className="hidden md:block text-left">
                  <p className="text-sm font-medium leading-none">
                    {user?.name || user?.email}
                  </p>
                </div>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="w-56"
              align="end"
              forceMount>
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium leading-none">
                    {user?.name || user?.email}
                  </p>
                  <p className="text-xs leading-none text-muted-foreground">
                    {user?.email}
                  </p>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => router.push('/profile')}>
                  <User className="mr-2 h-4 w-4" />
                  {t('actions.profile')}
                  <DropdownMenuShortcut>⇧⌘P</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push('/settings')}>
                  <Settings className="mr-2 h-4 w-4" />
                  {t('actions.settings')}
                  <DropdownMenuShortcut>⌘S</DropdownMenuShortcut>
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleLogout}
                asChild>
                <LoadingButton
                  variant="ghost"
                  className="w-full justify-start px-2"
                  isLoading={isLoading || isTransitioning}>
                  <LogOut className="mr-2 h-4 w-4" />
                  {t('actions.logout')}
                  <DropdownMenuShortcut>⇧⌘Q</DropdownMenuShortcut>
                </LoadingButton>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}
