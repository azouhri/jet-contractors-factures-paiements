'use client';
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';
import { usersApi, User, UpdateUserData } from '@/lib/api';
import { z } from 'zod';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Edit,
  Trash,
  MoreHorizontal,
  UserCog,
  UserX,
  UserCheck,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { PageLoader } from '@/components/ui/loader';
import { formatDate } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// Form validation schemas (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const buildCreateUserSchema = (t: TranslateFn) =>
  z
    .object({
      name: z.string().min(1, t('validation.name_required')),
      email: z.string().email(t('validation.email_invalid')),
      password: z.string().min(8, t('validation.password_min_length')),
      password_confirm: z
        .string()
        .min(8, t('validation.password_confirm_required')),
      is_active: z.boolean().optional(),
      is_staff: z.boolean().optional(),
      groups: z.array(z.string()).optional(),
    })
    .refine((data) => data.password === data.password_confirm, {
      message: t('validation.passwords_mismatch'),
      path: ['password_confirm'],
    });

const buildUpdateUserSchema = (t: TranslateFn) =>
  z
    .object({
      name: z.string().min(1, t('validation.name_required')),
      email: z.string().email(t('validation.email_invalid')),
      password: z.string().optional(),
      password_confirm: z.string().optional(),
      is_active: z.boolean().optional(),
      is_staff: z.boolean().optional(),
      groups: z.array(z.string()).optional(),
    })
    .refine(
      (data) =>
        !data.password ||
        !data.password_confirm ||
        data.password === data.password_confirm,
      {
        message: t('validation.passwords_mismatch'),
        path: ['password_confirm'],
      }
    );

// Create role schema for role assignment modal
const assignRolesSchema = z.object({
  groups: z.array(z.string()).optional(),
});

type CreateUserFormValues = z.infer<ReturnType<typeof buildCreateUserSchema>>;
type UpdateUserFormValues = z.infer<ReturnType<typeof buildUpdateUserSchema>>;
type AssignRolesFormValues = z.infer<typeof assignRolesSchema>;

export default function UsersPage() {
  const { t } = useTranslation('users');
  const { t: tCommon } = useTranslation('common');
  const [users, setUsers] = useState<User[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  // Forms
  const createUserSchema = useMemo(() => buildCreateUserSchema(t), [t]);
  const updateUserSchema = useMemo(() => buildUpdateUserSchema(t), [t]);
  const createForm = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      password_confirm: '',
      is_active: true,
      is_staff: false,
      groups: [],
    },
  });

  const updateForm = useForm<UpdateUserFormValues>({
    resolver: zodResolver(updateUserSchema),
  });

  const rolesForm = useForm<AssignRolesFormValues>({
    resolver: zodResolver(assignRolesSchema),
  });

  // Load users
  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await usersApi.getAll();
      setUsers(data);
    } catch (err) {
      console.error('Failed to fetch users:', err);
      toast.error(tCommon('error'));
    } finally {
      setLoading(false);
    }
  };

  // Load roles
  const fetchRoles = async () => {
    try {
      const availableRoles = await usersApi.getRoles();
      setRoles(availableRoles);
    } catch (err) {
      console.error('Failed to fetch roles:', err);
      toast.error(tCommon('error'));
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchRoles();
  }, []);

  // Handle user creation
  const handleCreateUser = async (data: CreateUserFormValues) => {
    try {
      setLoading(true);
      // Ensure groups is always an array, even if empty
      const userData = {
        ...data,
        groups: data.groups || [],
      };

      await usersApi.create(userData);
      setShowCreateModal(false);
      createForm.reset();
      fetchUsers();
      toast.success(t('messages.user_created'));
    } catch (err) {
      console.error('Failed to create user:', err);
      toast.error(t('messages.create_error'));
    } finally {
      setLoading(false);
    }
  };

  // Handle user update
  const handleUpdateUser = async (data: UpdateUserFormValues) => {
    if (!selectedUser) return;

    try {
      setLoading(true);
      // Filter out empty password fields
      const updateData: UpdateUserData = {
        ...data,
      };

      if (!updateData.password) {
        delete updateData.password;
        delete updateData.password_confirm;
      }

      // Ensure groups is always an array, even if empty
      updateData.groups = updateData.groups || [];

      await usersApi.update(selectedUser.id, updateData);
      setShowEditModal(false);
      updateForm.reset();
      fetchUsers();
      toast.success(t('messages.user_updated'));
    } catch (err) {
      console.error('Failed to update user:', err);
      toast.error(t('messages.update_error'));
    } finally {
      setLoading(false);
    }
  };

  // Handle role assignment
  const handleRoleAssignment = async (data: AssignRolesFormValues) => {
    if (!selectedUser) return;

    try {
      setLoading(true);
      await usersApi.updateRoles(selectedUser.id, data.groups || []);
      setShowRolesModal(false);
      rolesForm.reset();
      fetchUsers();
      toast.success(t('messages.roles_updated'));
    } catch (err) {
      console.error('Failed to update user roles:', err);
      toast.error(t('messages.roles_error'));
    } finally {
      setLoading(false);
    }
  };

  // Handle user deletion
  const handleDeleteUser = async () => {
    if (!selectedUser) return;

    try {
      setLoading(true);
      await usersApi.delete(selectedUser.id);
      setShowDeleteModal(false);
      fetchUsers();
      toast.success(t('messages.user_deleted'));
    } catch (err) {
      console.error('Failed to delete user:', err);
      toast.error(t('messages.delete_error'));
    } finally {
      setLoading(false);
    }
  };

  // Handle user activation/deactivation
  const toggleUserActive = async (user: User) => {
    try {
      setLoading(true);
      if (user.is_active) {
        await usersApi.deactivate(user.id);
        toast.success(t('messages.user_deactivated'));
      } else {
        await usersApi.activate(user.id);
        toast.success(t('messages.user_activated'));
      }
      fetchUsers();
    } catch (err) {
      console.error('Failed to toggle user active status:', err);
      toast.error(t('messages.status_change_error'));
    } finally {
      setLoading(false);
    }
  };

  // Open edit modal with selected user data
  const openEditModal = (user: User) => {
    setSelectedUser(user);
    updateForm.reset({
      name: user.name,
      email: user.email,
      is_active: user.is_active,
      is_staff: user.is_staff,
      groups: user.groups || [],
      password: '',
      password_confirm: '',
    });
    setShowEditModal(true);
  };

  // Open roles modal with selected user data
  const openRolesModal = (user: User) => {
    setSelectedUser(user);
    rolesForm.reset({
      groups: user.groups || [],
    });
    setShowRolesModal(true);
  };

  // Open delete confirmation modal
  const openDeleteModal = (user: User) => {
    setSelectedUser(user);
    setShowDeleteModal(true);
  };

  return (
    <div className="w-full">
      <div className="flex justify-between items-center mb-6">
        <Button
          variant="outline"
          onClick={() => setShowPermissionsModal(true)}>
          {t('view_permissions')}
        </Button>
        <Button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2">
          {t('create')}
        </Button>
      </div>

      {loading && !users.length ? (
        <PageLoader />
      ) : (
        <Card className="w-full overflow-hidden">
          <div className="px-4 py-4 w-full">
            <Table className="w-full">
              <TableHeader>
                <TableRow>
                  <TableHead>{t('name')}</TableHead>
                  <TableHead>{t('email')}</TableHead>
                  <TableHead>{t('is_active')}</TableHead>
                  <TableHead>{t('is_staff')}</TableHead>
                  <TableHead>{t('roles')}</TableHead>
                  <TableHead>{t('created_at')}</TableHead>
                  <TableHead className="text-right">{t('actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">{user.name}</TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell>
                      <Badge
                        variant={user.is_active ? 'default' : 'destructive'}>
                        {user.is_active ? tCommon('yes') : tCommon('no')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={user.is_staff ? 'default' : 'destructive'}>
                        {user.is_staff ? tCommon('yes') : tCommon('no')}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {user.is_staff ? (
                        <Badge
                          variant="default"
                          className="mr-1 mb-1">
                          {t('staff')}
                        </Badge>
                      ) : user.groups && user.groups.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {user.groups.map((role) => (
                            <Badge
                              key={role}
                              variant="secondary"
                              className="mr-1 mb-1">
                              {t(role)}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          {t('no_roles')}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {formatDate(user.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 p-0">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEditModal(user)}>
                            <Edit className="mr-2 h-4 w-4" />
                            {t('edit')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => openRolesModal(user)}>
                            <UserCog className="mr-2 h-4 w-4" />
                            {t('assign_roles')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => toggleUserActive(user)}>
                            {user.is_active ? (
                              <>
                                <UserX className="mr-2 h-4 w-4" />
                                {t('deactivate')}
                              </>
                            ) : (
                              <>
                                <UserCheck className="mr-2 h-4 w-4" />
                                {t('activate')}
                              </>
                            )}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => openDeleteModal(user)}>
                            <Trash className="mr-2 h-4 w-4" />
                            {t('delete')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      {/* Create User Modal */}
      <Dialog
        open={showCreateModal}
        onOpenChange={setShowCreateModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('create')}</DialogTitle>
          </DialogHeader>

          <form noValidate
            onSubmit={createForm.handleSubmit(handleCreateUser)}
            className="space-y-4">
            <div>
              <label
                htmlFor="name"
                className="block text-sm font-medium text-foreground">
                {t('name')}
              </label>
              <input
                type="text"
                id="name"
                {...createForm.register('name')}
                className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
              />
              {createForm.formState.errors.name && (
                <p className="mt-1 text-sm text-destructive">
                  {createForm.formState.errors.name.message}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-foreground">
                {t('email')}
              </label>
              <input
                type="email"
                id="email"
                {...createForm.register('email')}
                className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
              />
              {createForm.formState.errors.email && (
                <p className="mt-1 text-sm text-destructive">
                  {createForm.formState.errors.email.message}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-foreground">
                {t('password')}
              </label>
              <input
                type="password"
                id="password"
                {...createForm.register('password')}
                className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
              />
              {createForm.formState.errors.password && (
                <p className="mt-1 text-sm text-destructive">
                  {createForm.formState.errors.password.message}
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor="password_confirm"
                className="block text-sm font-medium text-foreground">
                {t('password_confirm')}
              </label>
              <input
                type="password"
                id="password_confirm"
                {...createForm.register('password_confirm')}
                className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
              />
              {createForm.formState.errors.password_confirm && (
                <p className="mt-1 text-sm text-destructive">
                  {createForm.formState.errors.password_confirm.message}
                </p>
              )}
            </div>
            <div className="flex items-center space-x-2">
              <Controller
                name="is_active"
                control={createForm.control}
                render={({ field }) => (
                  <Checkbox
                    id="is_active"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                  />
                )}
              />
              <label
                htmlFor="is_active"
                className="block text-sm font-medium text-foreground">
                {t('is_active')}
              </label>
            </div>
            <div className="flex items-center space-x-2">
              <Controller
                name="is_staff"
                control={createForm.control}
                render={({ field }) => (
                  <Checkbox
                    id="is_staff"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                  />
                )}
              />
              <label
                htmlFor="is_staff"
                className="block text-sm font-medium text-foreground">
                {t('is_staff')}
              </label>
            </div>

            {/* Roles selection */}
            <div>
              <label
                htmlFor="groups"
                className="block text-sm font-medium text-foreground mb-2">
                {t('roles')}
              </label>
              <div className="grid grid-cols-1 gap-3 border rounded-md p-3">
                {roles.map((role) => (
                  <div
                    key={role}
                    className="flex items-start space-x-3 p-2 rounded-md hover:bg-accent/10 transition-colors">
                    <Checkbox
                      id={`create-role-${role}`}
                      checked={
                        createForm.watch('groups')?.includes(role) || false
                      }
                      onCheckedChange={(checked) => {
                        const currentGroups = createForm.watch('groups') || [];
                        if (checked) {
                          createForm.setValue('groups', [
                            ...currentGroups,
                            role,
                          ]);
                        } else {
                          createForm.setValue(
                            'groups',
                            currentGroups.filter((r) => r !== role)
                          );
                        }
                      }}
                      className="mt-0.5"
                    />
                    <div className="flex flex-col">
                      <label
                        htmlFor={`create-role-${role}`}
                        className="font-medium cursor-pointer">
                        {t(role)}
                      </label>
                      <p className="text-xs text-muted-foreground mt-1">
                        {t(`permissions.${role}`)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <DialogFooter className="pt-4 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateModal(false)}>
                {t('cancel')}
              </Button>
              <Button
                type="submit"
                disabled={loading}>
                {loading ? tCommon('loading') : t('create')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit User Modal */}
      <Dialog
        open={showEditModal}
        onOpenChange={setShowEditModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('edit')}</DialogTitle>
          </DialogHeader>

          {selectedUser && (
            <form noValidate
              onSubmit={updateForm.handleSubmit(handleUpdateUser)}
              className="space-y-4">
              <div>
                <label
                  htmlFor="edit-name"
                  className="block text-sm font-medium text-foreground">
                  {t('name')}
                </label>
                <input
                  type="text"
                  id="edit-name"
                  {...updateForm.register('name')}
                  className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
                />
                {updateForm.formState.errors.name && (
                  <p className="mt-1 text-sm text-destructive">
                    {updateForm.formState.errors.name.message}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="edit-email"
                  className="block text-sm font-medium text-foreground">
                  {t('email')}
                </label>
                <input
                  type="email"
                  id="edit-email"
                  {...updateForm.register('email')}
                  className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
                />
                {updateForm.formState.errors.email && (
                  <p className="mt-1 text-sm text-destructive">
                    {updateForm.formState.errors.email.message}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="edit-password"
                  className="block text-sm font-medium text-foreground">
                  {t('password')} ({t('password_optional')})
                </label>
                <input
                  type="password"
                  id="edit-password"
                  {...updateForm.register('password')}
                  className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
                />
                {updateForm.formState.errors.password && (
                  <p className="mt-1 text-sm text-destructive">
                    {updateForm.formState.errors.password.message}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="edit-password_confirm"
                  className="block text-sm font-medium text-foreground">
                  {t('password_confirm')}
                </label>
                <input
                  type="password"
                  id="edit-password_confirm"
                  {...updateForm.register('password_confirm')}
                  className="mt-1 block w-full border border-input rounded-md shadow-sm py-2 px-3 bg-background focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary sm:text-sm"
                />
                {updateForm.formState.errors.password_confirm && (
                  <p className="mt-1 text-sm text-destructive">
                    {updateForm.formState.errors.password_confirm.message}
                  </p>
                )}
              </div>
              <div className="flex items-center space-x-2">
                <Controller
                  name="is_active"
                  control={updateForm.control}
                  render={({ field }) => (
                    <Checkbox
                      id="edit-is_active"
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                    />
                  )}
                />
                <label
                  htmlFor="edit-is_active"
                  className="block text-sm font-medium text-foreground">
                  {t('is_active')}
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <Controller
                  name="is_staff"
                  control={updateForm.control}
                  render={({ field }) => (
                    <Checkbox
                      id="edit-is_staff"
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                    />
                  )}
                />
                <label
                  htmlFor="edit-is_staff"
                  className="block text-sm font-medium text-foreground">
                  {t('is_staff')}
                </label>
              </div>

              <DialogFooter className="pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowEditModal(false)}>
                  {t('cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={loading}>
                  {loading ? tCommon('loading') : t('save')}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Assign Roles Modal */}
      <Dialog
        open={showRolesModal}
        onOpenChange={setShowRolesModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('assign_roles')}</DialogTitle>
            <DialogDescription>
              {selectedUser && `${selectedUser.name} (${selectedUser.email})`}
            </DialogDescription>
          </DialogHeader>

          {selectedUser && (
            <form noValidate
              onSubmit={rolesForm.handleSubmit(handleRoleAssignment)}
              className="space-y-6">
              <div className="space-y-4">
                <h3 className="text-sm font-medium leading-none mb-3">
                  {t('select_roles')}:
                </h3>

                <div className="grid grid-cols-1 gap-4">
                  {roles.map((role) => (
                    <div
                      key={role}
                      className="flex items-start space-x-3 p-3 rounded-md border border-input hover:bg-accent/10 transition-colors">
                      <Checkbox
                        id={`assign-role-${role}`}
                        checked={
                          rolesForm.watch('groups')?.includes(role) || false
                        }
                        onCheckedChange={(checked) => {
                          const currentGroups = rolesForm.watch('groups') || [];
                          if (checked) {
                            rolesForm.setValue('groups', [
                              ...currentGroups,
                              role,
                            ]);
                          } else {
                            rolesForm.setValue(
                              'groups',
                              currentGroups.filter((r) => r !== role)
                            );
                          }
                        }}
                        className="mt-0.5"
                      />
                      <div className="flex flex-col">
                        <label
                          htmlFor={`assign-role-${role}`}
                          className="font-medium text-base cursor-pointer">
                          {t(role)}
                        </label>
                        <p className="text-sm text-muted-foreground mt-1">
                          {t(`permissions.${role}`)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <DialogFooter className="pt-2 border-t">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowRolesModal(false)}>
                  {t('cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={loading}>
                  {loading ? tCommon('loading') : t('save')}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete User Modal */}
      <Dialog
        open={showDeleteModal}
        onOpenChange={setShowDeleteModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('delete')}</DialogTitle>
          </DialogHeader>
          {selectedUser && (
            <>
              <p className="text-muted-foreground mb-4">
                {t('confirm_delete')} <br />
                <span className="font-medium text-foreground">
                  {selectedUser.name}
                </span>{' '}
                ({selectedUser.email})
              </p>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowDeleteModal(false)}>
                  {t('cancel')}
                </Button>
                <Button
                  type="submit"
                  onClick={handleDeleteUser}
                  disabled={loading}>
                  {loading ? tCommon('loading') : t('delete')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Role Permissions Information Modal */}
      <Dialog
        open={showPermissionsModal}
        onOpenChange={setShowPermissionsModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('role_permissions')}</DialogTitle>
            <p className="text-sm text-muted-foreground mt-2">
              {t('permissions_info')}
            </p>
          </DialogHeader>

          <div className="space-y-4">
            {/* Assistant Role */}
            <div className="border rounded-md p-3">
              <h3 className="font-semibold">{t('assistant')}</h3>
              <p className="text-sm text-muted-foreground">
                {t('permissions.assistant')}
              </p>
            </div>

            {/* Accountant Role */}
            <div className="border rounded-md p-3">
              <h3 className="font-semibold">{t('accountant')}</h3>
              <p className="text-sm text-muted-foreground">
                {t('permissions.accountant')}
              </p>
            </div>

            {/* Manager Role */}
            <div className="border rounded-md p-3">
              <h3 className="font-semibold">{t('manager')}</h3>
              <p className="text-sm text-muted-foreground">
                {t('permissions.manager')}
              </p>
            </div>

            {/* Treasury Role */}
            <div className="border rounded-md p-3">
              <h3 className="font-semibold">{t('treasury')}</h3>
              <p className="text-sm text-muted-foreground">
                {t('permissions.treasury')}
              </p>
            </div>

            {/* Reader Role */}
            <div className="border rounded-md p-3">
              <h3 className="font-semibold">{t('reader')}</h3>
              <p className="text-sm text-muted-foreground">
                {t('permissions.reader')}
              </p>
            </div>

            {/* Admin Info */}
            <div className="border rounded-md p-3 border-primary/20 bg-primary/5">
              <h3 className="font-semibold">{t('staff')}</h3>
              <p className="text-sm text-muted-foreground">
                {tCommon('yes')} - {tCommon('all_permissions')}
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              onClick={() => setShowPermissionsModal(false)}>
              {t('close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
