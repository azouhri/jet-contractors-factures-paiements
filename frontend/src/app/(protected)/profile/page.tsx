'use client';

import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';
import { useAuth } from '@/lib/auth-context';
import { usersApi, authApi } from '@/lib/api';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadingButton } from '@/components/ui/loading-button';
import { PageLoader } from '@/components/ui/loader';
import { Button } from '@/components/ui/button';

// Form validation schema (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const buildProfileSchema = (t: TranslateFn) =>
  z
    .object({
      name: z.string().min(1, t('profile.name_required')),
      email: z.string().email(t('profile.email_invalid')).optional(),
      current_password: z
        .string()
        .min(1, t('profile.current_password_required')),
      new_password: z
        .string()
        .min(8, t('profile.new_password_min_length'))
        .optional()
        .or(z.literal('')),
      confirm_password: z.string().optional().or(z.literal('')),
    })
    .refine(
      (data) => {
        // Only validate password match if a new password is provided
        if (!data.new_password || data.new_password === '') return true;
        return data.new_password === data.confirm_password;
      },
      {
        message: t('profile.passwords_mismatch'),
        path: ['confirm_password'],
      }
    );

type ProfileFormValues = z.infer<ReturnType<typeof buildProfileSchema>>;

export default function ProfilePage() {
  const { t } = useTranslation('common');
  const profileSchema = useMemo(() => buildProfileSchema(t), [t]);
  const { user, isLoading, updateUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [nameLoading, setNameLoading] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, dirtyFields },
    reset,
    watch,
    getValues,
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: user?.name || '',
      email: user?.email || '',
      current_password: '',
      new_password: '',
      confirm_password: '',
    },
  });

  // Watch for new password value to conditionally check validation
  const newPassword = watch('new_password');
  const nameChanged = watch('name') !== user?.name;

  // Manual refresh function
  const refreshUserData = async () => {
    try {
      // Clear cached profile to force a fresh fetch
      if (authApi._cachedProfile) {
        authApi._cachedProfileTime = 0;
      }

      // Force refresh by clearing cache and getting fresh profile
      const freshUserData = await authApi.getProfile(false);

      // Update the auth context user data manually
      if (freshUserData) {
        // Update the user in the global context
        updateUser(freshUserData);

        // Update form with fresh data
        reset({
          name: freshUserData.name,
          email: freshUserData.email,
          current_password: '',
          new_password: '',
          confirm_password: '',
        });
      }

      // Trigger a re-render to get the updated user data
      setRefreshTrigger((prev) => prev + 1);
    } catch (error) {
      console.error('Failed to refresh user data:', error);
    }
  };

  // Update profile form values when user data changes
  useEffect(() => {
    if (user && !loading && !nameLoading) {
      reset({
        name: user.name,
        email: user.email,
        current_password: '',
        new_password: '',
        confirm_password: '',
      });
    }
  }, [user, loading, nameLoading, reset, refreshTrigger]);

  const updateNameOnly = async () => {
    if (!user) return;

    const nameValue = getValues('name');

    if (!nameValue || nameValue === user.name) {
      toast.info(t('profile.no_changes'));
      return;
    }

    try {
      setNameLoading(true);

      // Call API to update just the name
      const updatedUser = await usersApi.update(user.id!, {
        name: nameValue,
      });

      // Force clear the cached profile
      if (authApi._cachedProfile) {
        authApi._cachedProfile.name = nameValue;
        authApi._cachedProfileTime = Date.now();
      }

      // Update the user in the global context to refresh the UI throughout the app
      updateUser({ name: nameValue });

      // Update form values with new data
      reset({
        name: nameValue, // Use the new name value
        email: user.email,
        current_password: '',
        new_password: '',
        confirm_password: '',
      });

      // Refresh user data after successful update
      await refreshUserData();

      toast.success(t('profile.name_updated'));
    } catch (err: any) {
      console.error('Failed to update name:', err);

      // More specific error message if available
      const errorMessage =
        err.response?.data?.detail || t('profile.update_error');
      toast.error(errorMessage);
    } finally {
      setNameLoading(false);
    }
  };

  const onSubmit = async (data: ProfileFormValues) => {
    if (!user) return;

    try {
      setLoading(true);

      // Only update the name if it has changed
      let nameUpdated = false;
      if (data.name !== user.name) {
        // Update the name through the user API
        await usersApi.update(user.id!, {
          name: data.name,
        });

        // Update the user in the global context
        updateUser({ name: data.name });
        nameUpdated = true;
      }

      // Handle password change if requested
      let passwordUpdated = false;
      if (data.new_password && data.new_password.length > 0) {
        // Use the dedicated password change endpoint
        await authApi.changePassword(
          data.current_password,
          data.new_password,
          data.confirm_password || ''
        );
        passwordUpdated = true;
      }

      // Show appropriate message
      if (!nameUpdated && !passwordUpdated) {
        toast.info(t('profile.no_changes'));
      } else if (nameUpdated && passwordUpdated) {
        toast.success(t('profile.update_success'));
      } else if (nameUpdated) {
        toast.success(t('profile.name_updated'));
      } else if (passwordUpdated) {
        toast.success(t('profile.update_password_success'));
      }

      // Refresh user data after successful update
      await refreshUserData();

      // Reset form fields
      reset({
        ...data,
        current_password: '',
        new_password: '',
        confirm_password: '',
      });
    } catch (err: any) {
      console.error('Failed to update profile:', err);

      // More specific error message if available
      let errorMessage = t('profile.update_error');
      if (err.response?.data?.detail) {
        errorMessage = err.response.data.detail;
      } else if (err.errorDetails) {
        // Log the complete error details for debugging
        console.error('Error details:', err.errorDetails);
        // Try to extract a more specific message
        if (typeof err.errorDetails === 'string') {
          errorMessage = err.errorDetails;
        } else if (typeof err.errorDetails === 'object') {
          const firstKey = Object.keys(err.errorDetails)[0];
          if (firstKey && Array.isArray(err.errorDetails[firstKey])) {
            errorMessage = err.errorDetails[firstKey][0];
          }
        }
      }

      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full">
      {isLoading ? (
        <PageLoader />
      ) : !user ? (
        <p>{t('error')}</p>
      ) : (
        <>
          <Card className="w-full">
            <CardContent className="p-6">
              <form noValidate
                onSubmit={handleSubmit(onSubmit)}
                className="space-y-6 w-full">
                <div className="space-y-2">
                  <Label htmlFor="name">{t('users.name')}</Label>
                  <div className="flex items-center gap-4">
                    <div className="flex-grow">
                      <Input
                        id="name"
                        type="text"
                        {...register('name')}
                      />
                    </div>
                    <Button
                      type="button"
                      onClick={updateNameOnly}
                      disabled={!nameChanged || nameLoading}
                      className="shrink-0">
                      {nameLoading ? t('loading') : t('profile.update_name')}
                    </Button>
                  </div>
                  {errors.name && (
                    <p className="text-sm text-destructive">
                      {errors.name.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">{t('users.email')}</Label>
                  <Input
                    id="email"
                    type="email"
                    disabled
                    {...register('email')}
                    className="bg-muted cursor-not-allowed"
                  />
                  <p className="text-sm text-muted-foreground">
                    {t('profile.email_readonly')}
                  </p>
                </div>

                <div className="pt-6 border-t border-border">
                  <h3 className="text-lg font-medium mb-4">
                    {t('profile.change_password')}
                  </h3>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="current_password">
                        {t('profile.current_password')}
                      </Label>
                      <Input
                        id="current_password"
                        type="password"
                        {...register('current_password')}
                      />
                      {errors.current_password && (
                        <p className="text-sm text-destructive">
                          {errors.current_password.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="new_password">
                        {t('profile.new_password')}
                      </Label>
                      <Input
                        id="new_password"
                        type="password"
                        {...register('new_password')}
                      />
                      {errors.new_password && (
                        <p className="text-sm text-destructive">
                          {errors.new_password.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="confirm_password">
                        {t('profile.confirm_password')}
                      </Label>
                      <Input
                        id="confirm_password"
                        type="password"
                        {...register('confirm_password')}
                      />
                      {errors.confirm_password && (
                        <p className="text-sm text-destructive">
                          {errors.confirm_password.message}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <LoadingButton
                    type="submit"
                    isLoading={loading}
                    loadingText={t('loading')}
                    disabled={!isDirty || nameLoading}>
                    {t('profile.update_password')}
                  </LoadingButton>
                </div>
              </form>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
