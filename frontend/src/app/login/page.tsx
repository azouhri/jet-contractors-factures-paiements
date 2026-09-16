'use client';

import { Suspense, useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import { Input } from '@/components/ui/input';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
    <div className="min-h-screen flex flex-col items-center justify-center bg-background">
      <div className="absolute top-4 right-4 flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={handleForceReload}
          disabled={isReloading}
          className="h-9 w-9">
          <RefreshCw
            className={`h-4 w-4 ${isReloading ? 'animate-spin' : ''}`}
          />
          <span className="sr-only">{t('force_reload')}</span>
        </Button>
        <Button
          variant="outline"
          size="icon"
          onClick={toggleLanguage}
          className="h-9 w-9">
          <Globe className="h-4 w-4" />
          <span className="sr-only">{t('toggle_language')}</span>
        </Button>
        <ModeToggle />
      </div>

      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl text-center font-bold">
            {t('title')}
          </CardTitle>
          <CardDescription className="text-center">
            {t('credentials')}
          </CardDescription>
        </CardHeader>

        <CardContent>
          {error && (
            <div className="mb-4 p-3 rounded bg-destructive/10 text-destructive text-sm">
              {error}
            </div>
          )}

          <form noValidate
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{t('email')}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                suppressHydrationWarning
                {...register('email')}
              />
              {errors.email && (
                <p className="text-sm text-destructive">
                  {t(errors.email.message as string)}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{t('password')}</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                suppressHydrationWarning
                {...register('password')}
              />
              {errors.password && (
                <p className="text-sm text-destructive">
                  {t(errors.password.message as string)}
                </p>
              )}
            </div>

            <LoadingButton
              type="submit"
              className="w-full"
              isLoading={isLoading || isTransitioning}
              loadingText={isTransitioning ? t('please_wait') : t('loading')}>
              {t('submit')}
            </LoadingButton>
          </form>
        </CardContent>
      </Card>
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
