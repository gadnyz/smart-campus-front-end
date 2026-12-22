import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { Confirmation, ConfirmationService } from 'primeng/api';
import { BehaviorSubject, NEVER, of, throwError } from 'rxjs';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { AcademicCatalogService } from '@/app/features/academic/academic.public-api';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { IdentityManagementService } from '../../../services/identity-management.service';
import { User } from '../../models/user.model';
import { UsersService } from '../../services/user.service';
import { UserDetail } from './user-detail';

const READ = 'identity:user:read:all';
const UPDATE = 'identity:user:update:all';
const DELETE = 'identity:user:delete:all';

describe('UserDetail', () => {
    let fixture: ComponentFixture<UserDetail>;
    let component: UserDetail;
    let usersService: jasmine.SpyObj<UsersService>;
    let router: Router;
    let navigation: DetailNavigationService;
    let params: BehaviorSubject<ParamMap>;
    let confirmation: ConfirmationService;

    const user = (overrides: Partial<User> = {}): User => ({
        id: 'u-1',
        username: 'antoine.bagula',
        email: 'antoine.bagula@unhorizon.org',
        profiles: ['PROFESSOR'],
        enabled: true,
        created_at: '2026-05-16T08:00:00.000Z',
        updated_at: '2026-05-16T08:00:00.000Z',
        last_connected_at: null,
        avatar_url: null,
        authorities: [],
        faculty_id: null,
        ...overrides
    });
    const everyone = [user({ id: 'u-2', username: 'zoe.kabila' }), user(), user({ id: 'u-3', username: 'marie.kanku' })];

    async function setup(options: { granted?: string[]; id?: string | null; me?: string; load?: () => ReturnType<UsersService['getUserById']> } = {}) {
        const granted = options.granted ?? [READ, UPDATE, DELETE];
        params = new BehaviorSubject(convertToParamMap(options.id === null ? {} : { id: options.id ?? 'u-1' }));
        usersService = jasmine.createSpyObj<UsersService>('UsersService', ['getUserById', 'getProfiles', 'getAllUsers', 'updateUser', 'deleteUser', 'enableUser', 'disableUser']);
        usersService.getUserById.and.callFake(options.load ?? ((id: string) => of(everyone.find((item) => item.id === id) ?? user({ id }))));
        usersService.getProfiles.and.returnValue(of({ content: [], page: 0, size: 200, total_elements: 0, total_pages: 0 }));
        usersService.getAllUsers.and.returnValue(of(everyone));

        await TestBed.configureTestingModule({
            imports: [UserDetail],
            providers: [
                { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } },
                { provide: UsersService, useValue: usersService },
                { provide: IdentityManagementService, useValue: { getAllPrivileges: () => of([]) } },
                { provide: AcademicCatalogService, useValue: { getFaculties: () => of([]) } },
                { provide: AuthService, useValue: { currentUser: signal({ id: options.me ?? 'me' }) } },
                {
                    provide: PermissionService,
                    useValue: {
                        hasAnyPermission: (keys: string[]) => keys.some((key) => granted.includes(key)),
                        hasAllPermissions: (keys: string[]) => keys.every((key) => granted.includes(key)),
                        canAccess: (check: { permissions?: string[]; mode?: string }) =>
                            !check.permissions || (check.mode === 'all' ? check.permissions.every((key) => granted.includes(key)) : check.permissions.some((key) => granted.includes(key)))
                    }
                }
            ]
        }).compileComponents();

        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        navigation = TestBed.inject(DetailNavigationService);
        fixture = TestBed.createComponent(UserDetail);
        component = fixture.componentInstance;
        confirmation = fixture.debugElement.injector.get(ConfirmationService);
        fixture.detectChanges();
    }

    const labels = (): string[] => component.actions().map((action: SubtopbarAction) => action.label);
    const action = (label: string): SubtopbarAction => component.actions().find((item) => item.label === label)!;

    beforeEach(() => sessionStorage.clear());

    describe('chargement', () => {
        it('should load the user of the URL and title the page with the username', async () => {
            await setup();
            expect(usersService.getUserById).toHaveBeenCalledWith('u-1');
            expect(component.title()).toBe('antoine.bagula');
            expect((fixture.nativeElement as HTMLElement).querySelector('h2')?.textContent).toContain('antoine.bagula');
        });

        it('should go to /notfound without an id', async () => {
            await setup({ id: null });
            expect(router.navigate).toHaveBeenCalledWith(['/notfound']);
            expect(usersService.getUserById).not.toHaveBeenCalled();
        });

        it('should go to /notfound on a 404, but keep the page on another error', async () => {
            await setup({ load: () => throwError(() => new HttpErrorResponse({ status: 404 })) });
            expect(router.navigate).toHaveBeenCalledWith(['/notfound']);

            TestBed.resetTestingModule();
            await setup({ load: () => throwError(() => new HttpErrorResponse({ status: 500 })) });
            expect(router.navigate).not.toHaveBeenCalledWith(['/notfound']);
        });

        it('should reload when the id of the URL changes (Précédent/Suivant)', async () => {
            await setup();
            params.next(convertToParamMap({ id: 'u-3' }));
            expect(usersService.getUserById).toHaveBeenCalledWith('u-3');
            expect(component.title()).toBe('marie.kanku');
        });

        it('should show a skeleton while loading', async () => {
            await setup({ load: () => NEVER });
            expect((fixture.nativeElement as HTMLElement).querySelector('p-skeleton')).not.toBeNull();
        });
    });

    describe('Précédent / Suivant', () => {
        it('should use the order given by the list', async () => {
            // Avant setup() : la liste a déjà transmis son ordre (le service ne lit que sessionStorage).
            new DetailNavigationService().setContext({ scope: 'identity.users', listRoute: ['/settings/identity/users'], page: 0, size: 2, totalElements: 2, totalPages: 1, items: [{ id: 'u-3' }, { id: 'u-1' }] });
            await setup();
            const nav = component.navigation()!;
            expect(nav.position).toBe('2/2');
            expect(nav.hasPrevious).toBeTrue();
            expect(nav.hasNext).toBeFalse();
            nav.previous();
            expect(router.navigate).toHaveBeenCalledWith(['/settings/identity/users', 'u-3']);
            expect(usersService.getAllUsers).not.toHaveBeenCalled();
        });

        it('should rebuild the order from the list on a direct link, sorted by username', async () => {
            await setup();
            expect(usersService.getAllUsers).toHaveBeenCalled();
            expect(component.navigation()?.position).toBe('1/3');
            expect(navigation.getContext('identity.users')!.items.map((item) => item.id)).toEqual(['u-1', 'u-3', 'u-2']);
        });
    });

    describe('actions', () => {
        it('should offer only Liste with read access', async () => {
            await setup({ granted: [READ] });
            expect(labels()).toEqual(['Liste']);
        });

        it('should offer Liste, Modifier, Désactiver and Supprimer, Modifier being the main one', async () => {
            await setup();
            expect(labels()).toEqual(['Liste', 'Modifier', 'Désactiver', 'Supprimer']);
            expect(action('Modifier').primary).toBeTrue();
            expect(action('Supprimer').severity).toBe('danger');
        });

        it('should offer Activer for a disabled account', async () => {
            await setup({ load: () => of(user({ enabled: false })) });
            expect(labels()).toContain('Activer');
            expect(labels()).not.toContain('Désactiver');
        });

        it('should never offer to delete or disable their own account', async () => {
            await setup({ me: 'u-1' });
            expect(labels()).toEqual(['Liste', 'Modifier']);
            component.confirmDelete();
            component.disableUser();
            expect(usersService.disableUser).not.toHaveBeenCalled();
        });
    });

    describe('modification', () => {
        it('should save the form, update the page and the navigation label', async () => {
            await setup();
            usersService.updateUser.and.callFake((_id: string, payload) => of(user({ username: payload.username, email: payload.email, faculty_id: payload.faculty_id ?? null })));
            action('Modifier').command!();
            component.form.patchValue({ username: 'antoine.b' });
            component.save();
            expect(usersService.updateUser).toHaveBeenCalledWith('u-1', { username: 'antoine.b', email: 'antoine.bagula@unhorizon.org', faculty_id: null });
            expect(component.title()).toBe('antoine.b');
            expect(navigation.getContext('identity.users')!.items.find((item) => item.id === 'u-1')?.label).toBe('antoine.b');
        });

        it('should not send an invalid form', async () => {
            await setup();
            action('Modifier').command!();
            component.form.patchValue({ username: '1x' });
            component.save();
            expect(usersService.updateUser).not.toHaveBeenCalled();
        });
    });

    describe('suppression', () => {
        it('should delete only after confirmation, then go back to the list', async () => {
            await setup();
            usersService.deleteUser.and.returnValue(of(undefined));
            let asked: Confirmation | undefined;
            spyOn(confirmation, 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation));

            action('Supprimer').command!();
            expect(asked?.message).toContain('antoine.bagula');
            expect(usersService.deleteUser).not.toHaveBeenCalled();

            asked!.accept!();
            expect(usersService.deleteUser).toHaveBeenCalledWith('u-1');
            expect(router.navigate).toHaveBeenCalledWith(['/settings/identity/users']);
        });
    });
});
