import { Routes } from '@angular/router';
import { UserManagement } from './users/pages/user-management/user-management';
import { UserCreate } from './users/pages/user-create/user-create';
import { UserDetail } from './users/pages/user-detail/user-detail';
import { permissionGuard } from '@/app/core/permissions/permission.guard';
import { IdentityPermission } from './permissions/permission.model';

/**
 * Admin Identity screens mounted under /settings/identity.
 * Consulter suffit d'une autorité `read:all` ; les actions de chaque écran exigent create, update ou delete.
 */
export const identityAdminRoutes: Routes = [
    {
        path: 'users',
        component: UserManagement,
        canActivate: [permissionGuard],
        data: {
            permissions: [IdentityPermission.UserReadAll, IdentityPermission.UserUpdateAll],
            mode: 'any'
        }
    },
    {
        path: 'users/new',
        component: UserCreate,
        canActivate: [permissionGuard],
        data: {
            permissions: [IdentityPermission.UserCreateAll],
            mode: 'any'
        }
    },
    {
        path: 'users/:id',
        component: UserDetail,
        canActivate: [permissionGuard],
        data: {
            permissions: [IdentityPermission.UserReadAll, IdentityPermission.UserUpdateAll],
            mode: 'any'
        }
    },
    { path: '', redirectTo: 'users', pathMatch: 'full' }
];

export default identityAdminRoutes;
