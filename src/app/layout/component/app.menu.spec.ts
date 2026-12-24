import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { AppMenu } from './app.menu';

describe('AppMenu', () => {
    let granted: Set<string>;

    beforeEach(() => {
        granted = new Set(['scheduling:timetable-entry:read:own', 'scheduling:timetable:read:promotion']);
        localStorage.removeItem('layout.menu.open');
        TestBed.configureTestingModule({
            imports: [AppMenu],
            providers: [
                provideRouter([]),
                {
                    provide: PermissionService,
                    useValue: {
                        canAccess: ({ permissions, mode }: { permissions?: string[]; mode?: 'any' | 'all' }) =>
                            !permissions?.length ||
                            (mode === 'all' ? permissions.every((p) => granted.has(p)) : permissions.some((p) => granted.has(p)))
                    }
                }
            ]
        });
    });

    afterEach(() => localStorage.removeItem('layout.menu.open'));

    it('should show each visible module as a closed accordion with its tile', () => {
        const fixture = TestBed.createComponent(AppMenu);
        fixture.detectChanges();
        const element: HTMLElement = fixture.nativeElement;

        const header = element.querySelector<HTMLButtonElement>('.layout-menu-module-header');
        expect(header?.textContent).toContain('Planification');
        expect(header?.querySelector('.layout-menu-tile')?.textContent?.trim()).toBe('P');
        expect(header?.getAttribute('aria-expanded')).toBe('false');
        expect(element.querySelector('.layout-menu-links')).toBeNull();
    });

    it('should open and close a module, and remember it', () => {
        const fixture = TestBed.createComponent(AppMenu);
        fixture.detectChanges();
        const element: HTMLElement = fixture.nativeElement;
        const header = element.querySelector<HTMLButtonElement>('.layout-menu-module-header')!;

        header.click();
        fixture.detectChanges();
        expect(header.getAttribute('aria-expanded')).toBe('true');
        expect(element.querySelector('.layout-menu-links')?.textContent).toContain('Mon horaire');
        expect(JSON.parse(localStorage.getItem('layout.menu.open') ?? '[]')).toContain('planification');

        header.click();
        fixture.detectChanges();
        expect(element.querySelector('.layout-menu-links')).toBeNull();
    });

    it('should hide modules without any allowed link and settings without access', () => {
        granted.clear();
        const fixture = TestBed.createComponent(AppMenu);
        fixture.detectChanges();
        const element: HTMLElement = fixture.nativeElement;

        expect(element.querySelector('.layout-menu-module')).toBeNull();
        expect(element.textContent).toContain('Tableau de bord');
        expect(element.textContent).not.toContain('Paramètres');
    });
});
