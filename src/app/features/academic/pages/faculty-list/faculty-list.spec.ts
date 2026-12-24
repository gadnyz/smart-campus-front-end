import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { of, throwError } from 'rxjs';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { EXPORT_SERVICE, ExportService } from '@/app/shared/export/export.service';
import { TableExportDocument } from '@/app/shared/export/export-document.model';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { Faculty } from '../../models/faculty.model';
import { FacultyService } from '../../services/faculty.service';
import { FacultyListPage } from './faculty-list';

describe('FacultyListPage', () => {
    let fixture: ComponentFixture<FacultyListPage>;
    let component: FacultyListPage;
    let facultyService: jasmine.SpyObj<FacultyService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let router: Router;
    let granted: string[];

    const faculties: Faculty[] = [
        { id: 'fac-2', code: 'FSI', name: 'Sciences informatiques', created_at: '2026-01-01' },
        { id: 'fac-1', code: 'FD', name: 'Droit', created_at: '2026-01-01' }
    ];

    beforeEach(async () => {
        granted = ['academic:faculty:read:all', 'academic:faculty:create:all', 'academic:faculty:delete:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        facultyService = jasmine.createSpyObj<FacultyService>('FacultyService', ['getAll', 'create', 'delete']);
        facultyService.getAll.and.returnValue(of(faculties));

        await TestBed.configureTestingModule({
            imports: [FacultyListPage],
            providers: [
                provideRouter([]),
                DetailNavigationService,
                { provide: FacultyService, useValue: facultyService },
                { provide: EXPORT_SERVICE, useFactory: () => exporter },
                {
                    provide: AuthService,
                    useValue: {
                        getCurrentUser: () => ({
                            id: 'admin',
                            get authorities() {
                                return granted;
                            }
                        })
                    }
                }
            ]
        }).compileComponents();

        router = TestBed.inject(Router);
        spyOn(router, 'navigate').and.resolveTo(true);
        await create();
    });

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(FacultyListPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

    it('should load the faculties sorted by name, with no title above the table', () => {
        expect(component.list.rows().map((faculty) => faculty.code)).toEqual(['FD', 'FSI']);
        expect(text()).not.toContain('Liste des facultés');
    });

    it('should clear the list and explain when loading fails', () => {
        spyOn(messages(), 'add');
        facultyService.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        component.load();
        expect(component.faculties()).toEqual([]);
        expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should search in the browser, without a new API call, and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: 'informatiques', filters: [], sort: null });
        fixture.detectChanges();
        expect(component.list.rows().map((faculty) => faculty.id)).toEqual(['fac-2']);
        expect(facultyService.getAll).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should give the detail the displayed order, search included', () => {
        const navigation = TestBed.inject(DetailNavigationService);
        expect(navigation.getContext('academic.faculties')?.items).toEqual([
            { id: 'fac-1', label: 'FD — Droit' },
            { id: 'fac-2', label: 'FSI — Sciences informatiques' }
        ]);
        component.list.query.set({ search: 'fsi', filters: [], sort: null });
        fixture.detectChanges();
        expect(navigation.getContext('academic.faculties')?.items.map((item) => item.id)).toEqual(['fac-2']);
    });

    it('should open the detail from the row and its button, but not from its checkbox or copy button', () => {
        const row = fixture.nativeElement.querySelector('tbody tr.clickable-row') as HTMLElement;
        (row.querySelector('td[data-label]') as HTMLElement).click();
        expect(router.navigate).toHaveBeenCalledWith(['/academic/faculties', 'fac-1']);

        (router.navigate as jasmine.Spy).calls.reset();
        facultyService.create.and.returnValue(of({ ...faculties[1], id: 'fac-9', code: 'FD-COPIE' }));
        (row.querySelector('td') as HTMLElement).click();
        (row.querySelector('[aria-label="Dupliquer la faculté FD"]') as HTMLElement).click();
        expect(router.navigate).not.toHaveBeenCalled();

        (row.querySelector('[aria-label="Ouvrir la faculté FD"]') as HTMLElement).click();
        expect(router.navigate).toHaveBeenCalledOnceWith(['/academic/faculties', 'fac-1']);
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list.visibleKeys.set(['name']);
        fixture.detectChanges();
        (fixture.nativeElement.querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Nom']);
    });

    describe('création', () => {
        it('should hide the copy button and the import without the right to create', async () => {
            granted = ['academic:faculty:read:all'];
            await create();
            expect(component.canCreate()).toBeFalse();
            expect(component.importConfig()).toBeNull();
            expect((fixture.nativeElement as HTMLElement).querySelector('[aria-label^="Dupliquer"]')).toBeNull();
        });

        it('should not send an invalid form, and say what is missing', () => {
            component.openCreateDialog();
            component.submit();
            expect(facultyService.create).not.toHaveBeenCalled();
            expect(component.isInvalid('code')).toBeTrue();
            expect(component.isInvalid('name')).toBeTrue();
        });

        it('should create a trimmed faculty, then reload', () => {
            facultyService.create.and.returnValue(of(faculties[0]));
            component.openCreateDialog();
            component.form.setValue({ code: ' FST ', name: 'Sciences et technologies ' });
            component.submit();
            expect(facultyService.create).toHaveBeenCalledWith({ code: 'FST', name: 'Sciences et technologies' });
            expect(facultyService.getAll).toHaveBeenCalledTimes(2);
            expect(component.dialogVisible()).toBeFalse();
        });

        it('should explain a duplicate code without server detail', () => {
            spyOn(messages(), 'add');
            facultyService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.openCreateDialog();
            component.form.setValue({ code: 'FSI', name: 'Autre' });
            component.submit();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Une faculté porte déjà le code FSI.' }));
        });
    });

    describe('import', () => {
        it('should create a faculty per line with code and name', async () => {
            facultyService.create.and.returnValue(of(faculties[0]));
            const config = component.importConfig()!;
            expect(config.columns.filter((column) => column.import?.required).map((column) => column.label)).toEqual(['Code', 'Nom']);
            await config.save({ code: ' FST ', name: 'Sciences et technologies' });
            expect(facultyService.create).toHaveBeenCalledWith({ code: 'FST', name: 'Sciences et technologies' });
        });
    });

    describe('dupliquer', () => {
        it('should copy at once, without any window, with the code and the name followed by « -COPIE », then reload', () => {
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm');
            facultyService.create.and.returnValue(of({ ...faculties[1], id: 'fac-9', code: 'FD-COPIE' }));

            (fixture.nativeElement.querySelector('[aria-label="Dupliquer la faculté FD"]') as HTMLElement).click();
            expect(confirmation().confirm).not.toHaveBeenCalled();
            expect(component.dialogVisible()).toBeFalse();
            expect(facultyService.create).toHaveBeenCalledOnceWith({ code: 'FD-COPIE', name: 'Droit-COPIE' });
            expect(facultyService.getAll).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: 'FD dupliquée : FD-COPIE.' }));
        });

        it('should skip a copy code or name already taken', () => {
            facultyService.getAll.and.returnValue(of([...faculties, { id: 'fac-3', code: 'fd-copie', name: 'Droit-COPIE' }]));
            component.load();
            facultyService.create.and.returnValue(of(faculties[1]));
            component.duplicate(faculties[1]);
            expect(facultyService.create).toHaveBeenCalledWith({ code: 'FD-COPIE2', name: 'Droit-COPIE2' });
        });

        it('should explain a conflict without opening a window', () => {
            spyOn(messages(), 'add');
            facultyService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.duplicate(faculties[1]);
            expect(component.dialogVisible()).toBeFalse();
            expect(component.duplicating()).toBeNull();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Une faculté porte déjà le code FD-COPIE.' }));
        });
    });

    describe('sélection', () => {
        it('should keep the checkboxes but hide the delete action without the right to delete', async () => {
            granted = ['academic:faculty:read:all'];
            await create();
            component.selected.set([faculties[0]]);
            fixture.detectChanges();
            expect((fixture.nativeElement as HTMLElement).querySelector('p-tablecheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
            expect(text()).toContain('1 faculté sélectionnée');
        });

        it('should print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            component.selected.set([faculties[0], faculties[1]]);
            fixture.detectChanges();
            expect(text()).toContain('2 facultés sélectionnées');
            (fixture.nativeElement.querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[1])).toEqual(['FD', 'FSI']);
        });

        it('should clear the selection when the search changes', () => {
            component.selected.set([faculties[0]]);
            component.list.query.set({ search: 'droit', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);
        });

        it('should delete only after confirmation, then reload', async () => {
            facultyService.delete.and.returnValue(of(undefined));
            spyOn(messages(), 'add');
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            component.selected.set([faculties[0], faculties[1]]);
            component.confirmDeleteSelected();
            expect(asked?.message).toBe('Supprimer 2 facultés : FSI, FD ?');
            expect(facultyService.delete).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(facultyService.delete).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 supprimées' }));
            expect(facultyService.getAll).toHaveBeenCalledTimes(2);
            expect(component.selected()).toEqual([]);
        });

        it('should report partial failures with the conflict reason', async () => {
            facultyService.delete.and.callFake((id: string) => (id === 'fac-2' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)));
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation()));

            component.selected.set([faculties[0], faculties[1]]);
            component.confirmDeleteSelected();
            await fixture.whenStable();
            expect(messages().add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 supprimée, 1 échec (FSI : Cette faculté est encore utilisée.)' })
            );
        });
    });
});
