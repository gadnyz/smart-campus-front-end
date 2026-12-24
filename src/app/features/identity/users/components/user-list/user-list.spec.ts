import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { of, throwError } from 'rxjs';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { User } from '../../models/user.model';
import { UsersService } from '../../services/user.service';
import { USER_COLUMNS, UserList, formatProfiles, parseProfiles } from './user-list';

describe('UserList', () => {
    let component: UserList;
    let fixture: ComponentFixture<UserList>;
    let usersService: jasmine.SpyObj<UsersService>;
    let messageService: MessageService;
    let confirmation: ConfirmationService;
    let navigation: jasmine.SpyObj<DetailNavigationService>;
    let router: Router;

    const user = (overrides: Partial<User>): User => ({
        id: 'u-1',
        username: 'campus.admin',
        email: 'admin@unh.edu',
        profiles: ['ADMIN'],
        enabled: true,
        created_at: '2026-05-16T08:00:00.000Z',
        updated_at: '2026-05-16T08:00:00.000Z',
        last_connected_at: null,
        avatar_url: null,
        authorities: [],
        ...overrides
    });
    const users = [
        user({ id: 'u-2', username: 'zoe.kabila', email: 'zoe.kabila@unhorizon.org', profiles: ['PROFESSOR'], last_connected_at: '2026-12-20T09:30:00.000Z' }),
        user({ id: 'u-1', username: 'antoine.bagula', email: 'antoine.bagula@unhorizon.org', profiles: ['PROFESSOR', 'ACADEMIC_SECRETARY'], enabled: false })
    ];

    async function setup(granted: string[] = [], load = of(users)) {
        usersService = jasmine.createSpyObj<UsersService>('UsersService', ['getAllUsers', 'createUser', 'getProfiles', 'deleteUser']);
        usersService.getAllUsers.and.returnValue(load);
        usersService.getProfiles.and.returnValue(
            of({ content: [{ id: 'p-prof', name: 'PROFESSOR', roles: [] }, { id: 'p-sec', name: 'ACADEMIC_SECRETARY', roles: [] }], page: 0, size: 100, total_elements: 2, total_pages: 1 })
        );
        usersService.createUser.and.returnValue(of({ id: 'new', username: 'jean.mukendi', email: 'jean.mukendi@unhorizon.org', profiles: ['PROFESSOR'], created_at: '' }));

        await TestBed.configureTestingModule({
            imports: [UserList],
            providers: [
                provideRouter([]),
                { provide: UsersService, useValue: usersService },
                {
                    provide: PermissionService,
                    useValue: {
                        hasAnyPermission: (keys: string[]) => keys.some((key) => granted.includes(key)),
                        hasPermission: (key: string) => granted.includes(key),
                        canAccess: (check: { permissions?: string[] }) => !check.permissions || check.permissions.some((key) => granted.includes(key))
                    }
                },
                { provide: DetailNavigationService, useValue: jasmine.createSpyObj('DetailNavigationService', ['setContext']) },
                { provide: AuthService, useValue: { currentUser: signal({ id: 'me' }) } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(UserList);
        component = fixture.componentInstance;
        messageService = fixture.debugElement.injector.get(MessageService);
        spyOn(messageService, 'add');
        confirmation = fixture.debugElement.injector.get(ConfirmationService);
        navigation = TestBed.inject(DetailNavigationService) as jasmine.SpyObj<DetailNavigationService>;
        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        fixture.detectChanges();
    }

    it('should load the users sorted by username', async () => {
        await setup();
        expect(component.list.rows().map((row) => row.username)).toEqual(['antoine.bagula', 'zoe.kabila']);
        expect((fixture.nativeElement as HTMLElement).textContent).toContain('Secrétaire académique');
    });

    it('should clear the list and toast an error when loading fails', async () => {
        await setup([], throwError(() => ({ status: 500 })));
        expect(component.users()).toEqual([]);
        expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should search in the browser, without a new API call', async () => {
        await setup();
        component.list.query.set({ search: 'secrétaire', filters: [], sort: null });
        expect(component.list.rows().map((row) => row.id)).toEqual(['u-1']);
        expect(usersService.getAllUsers).toHaveBeenCalledTimes(1);
    });

    it('should go back to the first page when the filters change', async () => {
        await setup();
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: 'zoe', filters: [], sort: null });
        fixture.detectChanges();
        expect(table.first).toBe(0);
    });

    it('should hide « Actif » by default and print only the shown columns', async () => {
        await setup();
        expect(component.list.shownColumns().map((column) => column.key)).toEqual(['username', 'email', 'profiles', 'last_connected_at']);
        component.list.visibleKeys.set(['username', 'enabled']);
        expect(component.list.shownColumns().map((column) => column.label)).toEqual(["Nom d'utilisateur", 'Actif']);
    });

    it('should show « Jamais » for a user who never connected', async () => {
        await setup();
        const column = component.list.columns.find((item) => item.key === 'last_connected_at')!;
        expect(component.list.cellText(column, users[1])).toBe('Jamais');
    });

    it('should format missing profiles as « Sans profil »', () => {
        expect(formatProfiles({ profiles: [] })).toBe('Sans profil');
    });

    it('should offer no import without identity:user:create:all', async () => {
        await setup();
        expect(component.importConfig()).toBeNull();
    });

    it('should create one account per imported line, sending the profile ids', async () => {
        await setup(['identity:user:create:all']);
        const save = component.importConfig()!.save;
        await save({ username: ' jean.mukendi ', email: 'jean.mukendi@unhorizon.org', profiles: ['PROFESSOR', 'ACADEMIC_SECRETARY'] });
        await save({ username: 'marie.kanku', email: 'marie.kanku@unhorizon.org', profiles: ['PROFESSOR'] });
        expect(usersService.createUser).toHaveBeenCalledWith({ username: 'jean.mukendi', email: 'jean.mukendi@unhorizon.org', profiles: ['p-prof', 'p-sec'], faculty_id: null });
        expect(usersService.getProfiles).toHaveBeenCalledTimes(1);
    });

    it('should reject an imported line whose profile does not exist on the platform', async () => {
        await setup(['identity:user:create:all']);
        await expectAsync(component.importConfig()!.save({ username: 'jean.mukendi', email: 'jean.mukendi@unhorizon.org', profiles: ['ADMIN'] })).toBeRejectedWithError(/Profil absent/);
        expect(usersService.createUser).not.toHaveBeenCalled();
    });

    it('should refuse a username that does not start with a letter', () => {
        const parse = USER_COLUMNS.find((column) => column.key === 'username')!.import!.parse!;
        expect(parse('1jean')).toEqual(jasmine.objectContaining({ error: jasmine.any(String) }));
        expect(parse('jean.mukendi')).toEqual({ value: 'jean.mukendi' });
    });

    it('should read imported profiles by code or French label, and reject unknown ones', () => {
        expect(parseProfiles('Professeur, secretaire academique')).toEqual({ value: ['PROFESSOR', 'ACADEMIC_SECRETARY'] });
        expect(parseProfiles('STUDENT')).toEqual({ value: ['STUDENT'] });
        expect(parseProfiles('Doyen')).toEqual({ error: 'Profil inconnu : « Doyen ».' });
    });

    describe('fiche', () => {
        const rowsOf = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr.clickable-row')) as HTMLElement[];

        it('should open the detail from the row and from the « Ouvrir » button, once', async () => {
            await setup();
            (rowsOf()[0].querySelector('td[data-label]') as HTMLElement).click();
            expect(router.navigate).toHaveBeenCalledOnceWith(['/settings/identity/users', 'u-1']);

            (router.navigate as jasmine.Spy).calls.reset();
            (rowsOf()[1].querySelector('[aria-label="Ouvrir zoe.kabila"]') as HTMLElement).click();
            expect(router.navigate).toHaveBeenCalledOnceWith(['/settings/identity/users', 'u-2']);
        });

        it('should not open the detail when ticking a row', async () => {
            await setup(['identity:user:delete:all']);
            (rowsOf()[0].querySelector('td') as HTMLElement).click();
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('should give the detail the displayed order', async () => {
            await setup();
            component.list.query.set({ search: 'zoe', filters: [], sort: null });
            fixture.detectChanges();
            expect(navigation.setContext.calls.mostRecent().args[0].items).toEqual([{ id: 'u-2', label: 'zoe.kabila' }]);
        });
    });

    describe('impression de la sélection', () => {
        it('should print every filtered row without a selection', async () => {
            await setup();
            expect(component.printedRows().map((row) => row.id)).toEqual(['u-1', 'u-2']);
            expect(component.printSelection()).toBeNull();
        });

        it('should print only the ticked rows, in the displayed order, and say so', async () => {
            await setup();
            component.selected.set([users[0], users[1]]); // clic sur zoe puis antoine
            fixture.detectChanges();
            expect(component.printedRows().map((row) => row.id)).toEqual(['u-1', 'u-2']);
            expect(component.printSelection()).toEqual({ count: 2, total: 2 });
            expect((fixture.nativeElement as HTMLElement).querySelector('[aria-label="Imprimer la sélection (2)"]')).not.toBeNull();
        });
    });

    describe('suppression groupée', () => {
        const withMe = [...users, user({ id: 'me', username: 'moi.admin' })];

        it('should offer checkboxes without identity:user:delete:all, but no delete button', async () => {
            await setup();
            expect((fixture.nativeElement as HTMLElement).querySelector('p-tableheadercheckbox')).not.toBeNull();
            component.selected.set([users[0]]);
            fixture.detectChanges();
            const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
            expect(text).not.toContain('impression');
            expect(component.bulkActions()).toEqual([]);
        });

        it('should show the bar only with a selection, and clear it when the filters change', async () => {
            await setup(['identity:user:delete:all']);
            // Pas de titre au-dessus du tableau : le nom de l'écran est dans la sous-barre.
            expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Liste des utilisateurs');
            expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('sélectionné');
            component.selected.set([users[0]]);
            fixture.detectChanges();
            expect((fixture.nativeElement as HTMLElement).textContent).toContain('1 utilisateur sélectionné');

            component.list.query.set({ search: 'zoe', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);
        });

        it('should never delete their own account, even ticked', async () => {
            await setup(['identity:user:delete:all'], of(withMe));
            let asked: Confirmation | undefined;
            spyOn(confirmation, 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation));
            usersService.deleteUser.and.returnValue(of(undefined));

            component.selected.set([withMe[2], withMe[0]]);
            component.confirmDeleteSelected();
            expect(asked?.message).toContain('Supprimer l\'utilisateur : zoe.kabila ?');
            expect(asked?.message).toContain("Votre propre compte, coché, n'est pas supprimé.");
            asked!.accept!();
            await fixture.whenStable();
            expect(usersService.deleteUser.calls.allArgs()).toEqual([['u-2']]);
        });

        it('should refuse to delete when only their own account is ticked', async () => {
            await setup(['identity:user:delete:all'], of(withMe));
            spyOn(confirmation, 'confirm');
            component.selected.set([withMe[2]]);
            component.confirmDeleteSelected();
            expect(confirmation.confirm).not.toHaveBeenCalled();
            expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'info' }));
        });

        it('should delete only after confirmation, then reload', async () => {
            await setup(['identity:user:delete:all']);
            usersService.deleteUser.and.returnValue(of(undefined));
            let asked: Confirmation | undefined;
            spyOn(confirmation, 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation));

            component.selected.set(users);
            component.bulkActions()[0].command();
            expect(asked?.message).toContain('Supprimer 2 utilisateurs : zoe.kabila, antoine.bagula ?');
            expect(usersService.deleteUser).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(usersService.deleteUser.calls.allArgs()).toEqual([['u-2'], ['u-1']]);
            expect(messageService.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 supprimés' }));
            expect(usersService.getAllUsers).toHaveBeenCalledTimes(2);
            expect(component.selected()).toEqual([]);
        });

        it('should report a partial failure with the server reason', async () => {
            await setup(['identity:user:delete:all']);
            usersService.deleteUser.and.callFake((id: string) =>
                id === 'u-1' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)
            );
            spyOn(confirmation, 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation));

            component.selected.set(users);
            component.confirmDeleteSelected();
            await fixture.whenStable();
            expect(messageService.add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 supprimé, 1 échec (antoine.bagula : Ce compte est encore utilisé.)' })
            );
        });
    });
});
