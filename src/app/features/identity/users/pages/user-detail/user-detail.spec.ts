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
const ROLE_READ = 'identity:role:read:all';
const PRIVILEGE_READ = 'identity:privilege:read:all';

const ROOM_READ = 'scheduling:room:read:all';
const ROOM_CREATE = 'scheduling:room:create:all';
const ROLES = [
    { id: 'r-1', name: 'ROLE_STUDENT_SCHEDULING', created_at: null, updated_at: null, privileges: [ROOM_READ] },
    { id: 'r-2', name: 'ROLE_ADMIN_SCHEDULING', created_at: null, updated_at: null, privileges: [ROOM_READ, ROOM_CREATE] }
];
const PRIVILEGES = [
    { id: 'p-read', name: ROOM_READ, created_at: null, updated_at: null },
    { id: 'p-create', name: ROOM_CREATE, created_at: null, updated_at: null }
];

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
        usersService = jasmine.createSpyObj<UsersService>('UsersService', ['getUserById', 'getProfiles', 'getAllUsers', 'updateUser', 'deleteUser', 'enableUser', 'disableUser', 'grantPrivilege', 'revokePrivilege']);
        usersService.grantPrivilege.and.returnValue(of(undefined));
        usersService.revokePrivilege.and.returnValue(of(undefined));
        usersService.getUserById.and.callFake(options.load ?? ((id: string) => of(everyone.find((item) => item.id === id) ?? user({ id }))));
        usersService.getProfiles.and.returnValue(of({ content: [], page: 0, size: 200, total_elements: 0, total_pages: 0 }));
        usersService.getAllUsers.and.returnValue(of(everyone));

        await TestBed.configureTestingModule({
            imports: [UserDetail],
            providers: [
                { provide: ActivatedRoute, useValue: { paramMap: params.asObservable() } },
                { provide: UsersService, useValue: usersService },
                { provide: IdentityManagementService, useValue: { getAllPrivileges: () => of(PRIVILEGES), getAllRoles: () => of(ROLES) } },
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

    describe('en-tête', () => {
        const header = (): HTMLElement => (fixture.nativeElement as HTMLElement).querySelector('.user-header') as HTMLElement;

        it("should show the username's initial when there is no photo", async () => {
            await setup();
            expect(header().querySelector('.user-header__avatar img')).toBeNull();
            expect(header().querySelector('.user-header__avatar')?.textContent?.trim()).toBe('A');
        });

        it("should show the user's photo when there is one", async () => {
            await setup({ load: () => of(user({ avatar_url: 'https://cdn.unhorizon.org/a.png' })) });
            expect(header().querySelector('.user-header__avatar img')?.getAttribute('src')).toBe('https://cdn.unhorizon.org/a.png');
        });

        it('should open the photo in a large view when it is clicked', async () => {
            await setup({ load: () => of(user({ avatar_url: 'https://cdn.unhorizon.org/a.png' })) });
            const button = header().querySelector('button.user-header__avatar') as HTMLButtonElement;
            expect(button.getAttribute('aria-label')).toBe('Voir la photo de antoine.bagula en grand');
            expect(component.photoVisible()).toBeFalse();

            button.click();
            fixture.detectChanges();
            await fixture.whenStable();

            expect(component.photoVisible()).toBeTrue();
            expect(document.querySelector('.user-photo-dialog__image')?.getAttribute('src')).toBe('https://cdn.unhorizon.org/a.png');
        });

        it('should not make the initial clickable', async () => {
            await setup();
            expect(header().querySelector('button.user-header__avatar')).toBeNull();
        });

        it('should show the email and the faculty as plain text, without icons', async () => {
            await setup({ load: () => of(user({ faculty_id: 'f-1' })) });
            component.faculties.set([{ label: 'Faculté des Sciences Informatiques', value: 'f-1' }]);
            fixture.detectChanges();
            expect(header().querySelector('.user-header__info')?.textContent).toContain('antoine.bagula@unhorizon.org');
            expect(header().querySelector('.user-header__faculty')?.textContent?.trim()).toBe('Faculté des Sciences Informatiques');
            expect(header().querySelector('.user-header__info i, .user-header__info .pi')).toBeNull();
        });

        it('should say « Aucune faculté » without a faculty', async () => {
            await setup();
            expect(header().querySelector('.user-header__faculty')?.textContent?.trim()).toBe('Aucune faculté');
        });

        it('should show the form fields instead of the plain info while editing', async () => {
            await setup();
            expect(header().querySelector('#username')).toBeNull();
            component.toggleEdit();
            fixture.detectChanges();
            expect(header().querySelector('#username')).not.toBeNull();
            expect(header().querySelector('.user-header__faculty')).toBeNull();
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

    describe("droits d'accès", () => {
        const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';

        it('should not show the creation, modification and last connection dates', async () => {
            await setup();
            expect(text()).not.toContain('Créé le');
            expect(text()).not.toContain('Modifié le');
            expect(text()).not.toContain('Dernière connexion');
        });

        it('should no longer list the authorities one by one', async () => {
            await setup({ granted: [READ, UPDATE, ROLE_READ, PRIVILEGE_READ] });
            expect(text()).not.toContain('Autorisations');
            expect(text()).not.toContain('Accorder un privilège');
        });

        it('should hide the section without the right to read the roles', async () => {
            await setup();
            expect(text()).not.toContain("Droits d'accès");
        });

        it('should show the role of each module, deduced from the authorities', async () => {
            await setup({ granted: [READ, ROLE_READ], load: () => of(user({ authorities: [ROOM_READ] })) });
            const section = (fixture.nativeElement as HTMLElement).querySelector('.access-section');
            expect(section?.textContent).toContain('Planification');
            expect(section?.textContent).toContain('Étudiant');
        });

        it('should show « Aucun » for a module without its privileges', async () => {
            await setup({ granted: [READ, ROLE_READ] });
            expect((fixture.nativeElement as HTMLElement).querySelector('.access-row__value')?.textContent?.trim()).toBe('Aucun');
        });

        it('should apply a changed role on save: grant its privileges, revoke the other ones of the module', async () => {
            await setup({ granted: [READ, UPDATE, ROLE_READ, PRIVILEGE_READ], load: () => of(user({ authorities: [ROOM_READ, ROOM_CREATE] })) });
            usersService.updateUser.and.callFake(() => of(user({ authorities: [ROOM_READ, ROOM_CREATE] })));
            action('Modifier').command!();
            expect(component.accessDraft()['SCHEDULING']).toBe('ROLE_ADMIN_SCHEDULING');

            component.setAccessDraft('SCHEDULING', 'ROLE_STUDENT_SCHEDULING');
            component.save();
            await fixture.whenStable();

            expect(usersService.revokePrivilege).toHaveBeenCalledOnceWith('u-1', 'p-create');
            expect(usersService.grantPrivilege).toHaveBeenCalledOnceWith('u-1', 'p-read');
        });

        it('should revoke every privilege of the module for « Aucun »', async () => {
            await setup({ granted: [READ, UPDATE, ROLE_READ, PRIVILEGE_READ], load: () => of(user({ authorities: [ROOM_READ] })) });
            usersService.updateUser.and.callFake(() => of(user({ authorities: [ROOM_READ] })));
            action('Modifier').command!();
            component.setAccessDraft('SCHEDULING', null);
            component.save();
            await fixture.whenStable();

            expect(usersService.revokePrivilege.calls.allArgs()).toEqual([['u-1', 'p-create'], ['u-1', 'p-read']]);
            expect(usersService.grantPrivilege).not.toHaveBeenCalled();
        });

        it('should change no right when the roles are left as they are', async () => {
            await setup({ granted: [READ, UPDATE, ROLE_READ, PRIVILEGE_READ], load: () => of(user({ authorities: [ROOM_READ] })) });
            usersService.updateUser.and.callFake(() => of(user({ authorities: [ROOM_READ] })));
            action('Modifier').command!();
            component.save();
            await fixture.whenStable();

            expect(usersService.grantPrivilege).not.toHaveBeenCalled();
            expect(usersService.revokePrivilege).not.toHaveBeenCalled();
        });

        it('should offer the role choice only while editing, with the right to manage privileges', async () => {
            await setup({ granted: [READ, UPDATE, ROLE_READ] });
            action('Modifier').command!();
            fixture.detectChanges();
            expect((fixture.nativeElement as HTMLElement).querySelector('.access-section p-select')).toBeNull();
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
