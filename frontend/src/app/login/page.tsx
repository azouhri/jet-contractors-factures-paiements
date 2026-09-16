'use client';

import { Suspense, useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModeToggle } from '@/components/ui/mode-toggle';
import { Globe, RefreshCw } from 'lucide-react';
import '@/app/i18n'; // Import i18n initialization

// Zod schema for form validation (messages are translation keys, resolved with t())
const loginSchema = z.object({
  email: z.string().email('errors.invalid_email'),
  password: z.string().min(1, 'errors.password_required'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

// Map an API failure to a translated message
function loginErrorKey(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 400) return 'errors.invalid_credentials';
    if (err.status === 403) return 'errors.account_disabled';
    return 'errors.server_error';
  }
  return 'error';
}

function LoginForm() {
  const { t, i18n } = useTranslation('login');
  const { login, isLoading, isTransitioning } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectPath = searchParams.get('redirect') || '/dashboard';

  const [error, setError] = useState<string | null>(null);
  const [isClient, setIsClient] = useState(false);
  const [isReloading, setIsReloading] = useState(false);

  // Set toggle text after component mounts to prevent hydration mismatch
  useEffect(() => {
    setIsClient(true);
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginFormValues) => {
    try {
      setError(null);
      await login(data);
      router.push(redirectPath);
    } catch (err) {
      // Clear any stale authentication cookies on login error
      if (isClient) {
        document.cookie =
          'authenticated=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
        document.cookie =
          'access_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
        document.cookie =
          'refresh_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      }

      setError(t(loginErrorKey(err)));
      console.error(err);
    }
  };

  const toggleLanguage = () => {
    const newLocale = i18n.language === 'en' ? 'fr' : 'en';
    i18n.changeLanguage(newLocale);
    if (typeof window !== 'undefined') {
      localStorage.setItem('i18nextLng', newLocale);
    }
  };

  const handleForceReload = () => {
    if (typeof window !== 'undefined') {
      setIsReloading(true);
      // Purge cache by forcing a hard reload
      window.location.reload();
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-background">
      {/* Brand panel */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-sidebar p-12 text-white">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, #ffffff 0 2px, transparent 2px 22px)',
          }}
        />
        <div className="relative">
          <div className="inline-flex rounded-lg bg-white/95 px-4 py-3 shadow-sm">
            <Image src="/logo.png" alt="Jet Contractors" width={148} height={42} priority />
          </div>
        </div>
        <div className="relative max-w-md space-y-5">
          <span className="block h-1 w-16 rounded-full bg-brand" />
          <h1 className="text-4xl font-black leading-tight">{t('brand.headline')}</h1>
          <p className="text-base text-white/70">{t('brand.tagline')}</p>
          <ul className="space-y-2 text-sm text-white/80">
            {(['invoices', 'payments', 'accounting'] as const).map((key) => (
              <li key={key} className="flex items-center gap-3">
                <span className="h-2 w-2 rounded-full bg-brand" />
                {t(`brand.points.${key}`)}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/50">
          © {new Date().getFullYear()} Jet Contractors · Cotonou, Bénin
        </p>
      </aside>

      {/* Form */}
      <main className="relative flex flex-col items-center justify-center px-6 py-12">
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={handleForceReload}
            disabled={isReloading}
            className="h-9 w-9"
            title={t('force_reload')}>
            <RefreshCw className={`h-4 w-4 ${isReloading ? 'animate-spin' : ''}`} />
            <span className="sr-only">{t('force_reload')}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleLanguage}
            className="h-9 gap-1.5"
            title={t('toggle_language')}>
            <Globe className="h-4 w-4" />
            <span className="text-xs font-bold uppercase">
              {isClient ? (i18n.language === 'en' ? 'FR' : 'EN') : ''}
            </span>
          </Button>
          <ModeToggle />
        </div>

        <div className="w-full max-w-sm space-y-8">
          <div className="lg:hidden flex justify-center">
            <Image src="/logo.png" alt="Jet Contractors" width={148} height={42} priority />
          </div>
          <div className="space-y-2">
            <h2 className="text-3xl font-black text-foreground">{t('title')}</h2>
            <p className="text-sm text-muted-foreground">{t('credentials')}</p>
          </div>

          {error && (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}

          <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="email">{t('email')}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                placeholder={t('email_placeholder')}
                className="h-11"
                suppressHydrationWarning
                {...register('email')}
              />
              {errors.email && (
                <p className="text-sm text-destructive">{t(errors.email.message as string)}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{t('password')}</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                className="h-11"
                suppressHydrationWarning
                {...register('password')}
              />
              {errors.password && (
                <p className="text-sm text-destructive">{t(errors.password.message as string)}</p>
              )}
            </div>

            <LoadingButton
              type="submit"
              className="h-11 w-full text-base font-bold"
              isLoading={isLoading || isTransitioning}
              loadingText={isTransitioning ? t('please_wait') : t('loading')}>
              {t('submit')}
            </LoadingButton>
          </form>

          <p className="text-center text-xs text-muted-foreground">{t('help')}</p>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  // useSearchParams() requires a Suspense boundary for static prerendering (Next.js 15)
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
