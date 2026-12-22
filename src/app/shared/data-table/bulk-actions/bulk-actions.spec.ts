import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkAction, BulkActions, bulkFailureReason, bulkNames, runBulk } from './bulk-actions';

describe('BulkActions', () => {
    let fixture: ComponentFixture<BulkActions>;
    const remove = jasmine.createSpy('remove');
    const actions: BulkAction[] = [
        { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: ['x:delete:all'], command: remove },
        { label: 'Archiver', icon: 'pi pi-box', permissions: ['x:archive:all'], command: () => undefined }
    ];

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [BulkActions],
            providers: [{ provide: PermissionService, useValue: { canAccess: (check: { permissions?: string[] }) => !check.permissions || check.permissions.includes('x:delete:all') } }]
        }).compileComponents();
        fixture = TestBed.createComponent(BulkActions);
        fixture.componentRef.setInput('actions', actions);
        fixture.componentRef.setInput('labels', { one: 'salle sélectionnée', many: 'salles sélectionnées' });
    });

    const text = () => (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ').trim() ?? '';

    it('should show nothing while no row is selected, but keep the live region', () => {
        fixture.detectChanges();
        expect(text()).toBe('');
        expect((fixture.nativeElement as HTMLElement).querySelector('[aria-live="polite"]')).not.toBeNull();
    });

    it('should show the count and only the allowed actions', () => {
        fixture.componentRef.setInput('count', 3);
        fixture.detectChanges();
        expect(text()).toContain('3 salles sélectionnées');
        expect(text()).toContain('Supprimer');
        expect(text()).not.toContain('Archiver');

        fixture.componentRef.setInput('count', 1);
        fixture.detectChanges();
        expect(text()).toContain('1 salle sélectionnée');
    });

    it('should show only the count and « Désélectionner » when no action is allowed', () => {
        fixture.componentRef.setInput('actions', [actions[1]]);
        fixture.componentRef.setInput('count', 2);
        fixture.detectChanges();
        expect(text()).toContain('2 salles sélectionnées');
        expect(text()).not.toContain('Archiver');
        expect(text()).not.toContain('impression');
        expect((fixture.nativeElement as HTMLElement).querySelectorAll('button').length).toBe(1);
    });

    it('should run the action and emit clear', () => {
        const cleared = jasmine.createSpy('clear');
        fixture.componentInstance.clear.subscribe(cleared);
        fixture.componentRef.setInput('count', 2);
        fixture.detectChanges();
        const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
        (buttons[0] as HTMLButtonElement).click();
        (buttons[1] as HTMLButtonElement).click();
        expect(remove).toHaveBeenCalled();
        expect(cleared).toHaveBeenCalled();
    });
});

describe('runBulk', () => {
    it('should run every operation, even after a failure', async () => {
        const outcome = await runBulk(['a', 'b', 'c'], (row) => (row === 'b' ? Promise.reject(new Error('non')) : Promise.resolve()));
        expect(outcome.succeeded).toEqual(['a', 'c']);
        expect(outcome.failed.map((failure) => failure.row)).toEqual(['b']);
    });
});

describe('bulkFailureReason', () => {
    it('should prefer the server detail, then the conflict message, then the fallback', () => {
        expect(bulkFailureReason(new HttpErrorResponse({ status: 409, error: { detail: 'Compte utilisé.' } }), 'Conflit.', 'Échec.')).toBe('Compte utilisé.');
        expect(bulkFailureReason(new HttpErrorResponse({ status: 409, error: {} }), 'Conflit.', 'Échec.')).toBe('Conflit.');
        expect(bulkFailureReason(new HttpErrorResponse({ status: 500, error: {} }), 'Conflit.', 'Échec.')).toBe('Échec.');
    });
});

describe('bulkNames', () => {
    it('should list up to five names', () => {
        expect(bulkNames(['A', 'B'])).toBe('A, B');
        expect(bulkNames(['A', 'B', 'C', 'D', 'E', 'F', 'G'])).toBe('A, B, C, D, E et 2 autres');
    });
});
