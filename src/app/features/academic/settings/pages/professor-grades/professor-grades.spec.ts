import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { of, throwError } from 'rxjs';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { EXPORT_SERVICE, ExportService } from '@/app/shared/export/export.service';
import { TableExportDocument } from '@/app/shared/export/export-document.model';
import { ProfessorGrade } from '../../../models/professor-grade.model';
import { ProfessorGradeService } from '../../../services/professor-grade.service';
import { ProfessorGradesPage } from './professor-grades';

describe('ProfessorGradesPage (Paramètres › Grades professeurs)', () => {
    let fixture: ComponentFixture<ProfessorGradesPage>;
    let component: ProfessorGradesPage;
    let gradeService: jasmine.SpyObj<ProfessorGradeService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let granted: string[];

    const grades: ProfessorGrade[] = [
        { id: 'g-3', code: 'PO', name: 'Professeur ordinaire' },
        { id: 'g-1', code: 'ASS', name: 'Assistant' },
        { id: 'g-2', code: 'CT', name: 'Chef de travaux' }
    ];

    beforeEach(async () => {
        granted = ['academic:professor-grade:read:all', 'academic:professor-grade:create:all', 'academic:professor-grade:update:all', 'academic:professor-grade:delete:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        gradeService = jasmine.createSpyObj<ProfessorGradeService>('ProfessorGradeService', ['getAll', 'create', 'update', 'delete']);
        gradeService.getAll.and.returnValue(of(grades));

        await TestBed.configureTestingModule({
            imports: [ProfessorGradesPage],
            providers: [
                provideRouter([]),
                { provide: ProfessorGradeService, useValue: gradeService },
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
        await create();
    });

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(ProfessorGradesPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const element = () => fixture.nativeElement as HTMLElement;
    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);

    it('should load the grades sorted by code, with no title above the table', () => {
        expect(component.list.rows().map((grade) => grade.code)).toEqual(['ASS', 'CT', 'PO']);
        expect(element().textContent).not.toContain('Liste des grades');
    });

    it('should clear the list and explain when loading fails', () => {
        spyOn(messages(), 'add');
        gradeService.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        component.load();
        expect(component.grades()).toEqual([]);
        expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should search in the browser, without a new API call, and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: 'travaux', filters: [], sort: null });
        fixture.detectChanges();
        expect(component.list.rows().map((grade) => grade.id)).toEqual(['g-2']);
        expect(gradeService.getAll).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list.visibleKeys.set(['code']);
        fixture.detectChanges();
        (element().querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Code']);
    });

    it('should hide the row buttons and the import without the matching permissions', async () => {
        granted = ['academic:professor-grade:read:all'];
        await create();
        expect(element().querySelector('[aria-label^="Dupliquer"]')).toBeNull();
        expect(element().querySelector('[aria-label^="Modifier"]')).toBeNull();
        expect(element().querySelector('[aria-label^="Supprimer"]')).toBeNull();
        expect(component.importConfig()).toBeNull();
    });

    describe('création et modification', () => {
        it('should not send an invalid form', () => {
            component.openCreateDialog();
            component.submit();
            expect(gradeService.create).not.toHaveBeenCalled();
            expect(component.isInvalid('code')).toBeTrue();
            expect(component.isInvalid('name')).toBeTrue();
        });

        it('should create a trimmed grade, then reload', () => {
            gradeService.create.and.returnValue(of(grades[0]));
            component.openCreateDialog();
            component.form.setValue({ code: ' PA ', name: 'Professeur associé ' });
            component.submit();
            expect(gradeService.create).toHaveBeenCalledWith({ code: 'PA', name: 'Professeur associé' });
            expect(gradeService.update).not.toHaveBeenCalled();
            expect(gradeService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should update the edited grade instead of creating a new one', () => {
            gradeService.update.and.returnValue(of(grades[1]));
            component.openEditDialog(grades[1]);
            expect(component.dialogTitle()).toBe('Modifier le grade');
            component.form.patchValue({ name: 'Assistant d’enseignement' });
            component.submit();
            expect(gradeService.update).toHaveBeenCalledWith('g-1', { code: 'ASS', name: 'Assistant d’enseignement' });
            expect(gradeService.create).not.toHaveBeenCalled();
        });

        it('should explain a duplicate code without server detail', () => {
            spyOn(messages(), 'add');
            gradeService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.openCreateDialog();
            component.form.setValue({ code: 'ASS', name: 'Autre' });
            component.submit();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Ce code de grade existe déjà.' }));
        });

        it('should delete a grade only after confirmation', () => {
            spyOn(confirmation(), 'confirm');
            component.confirmDelete(grades[1]);
            expect(gradeService.delete).not.toHaveBeenCalled();
        });
    });

    describe('import', () => {
        it('should create a grade per line with code and name', async () => {
            gradeService.create.and.returnValue(of(grades[0]));
            const config = component.importConfig()!;
            expect(config.columns.filter((column) => column.import?.required).map((column) => column.label)).toEqual(['Code', 'Nom']);
            await config.save({ code: ' PA ', name: 'Professeur associé' });
            expect(gradeService.create).toHaveBeenCalledWith({ code: 'PA', name: 'Professeur associé' });
        });
    });

    describe('dupliquer', () => {
        it('should copy at once, without any window, with code and name followed by « -COPIE », then reload', () => {
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm');
            gradeService.create.and.returnValue(of({ id: 'g-9', code: 'ASS-COPIE', name: 'Assistant-COPIE' }));

            (element().querySelector('[aria-label="Dupliquer ASS"]') as HTMLElement).click();
            expect(confirmation().confirm).not.toHaveBeenCalled();
            expect(component.dialogVisible()).toBeFalse();
            expect(gradeService.create).toHaveBeenCalledOnceWith({ code: 'ASS-COPIE', name: 'Assistant-COPIE' });
            expect(gradeService.getAll).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: 'ASS dupliqué : ASS-COPIE.' }));
        });

        it('should skip a taken code, and explain a conflict', () => {
            gradeService.getAll.and.returnValue(of([...grades, { id: 'g-4', code: 'ass-copie', name: 'Assistant-COPIE' }]));
            component.load();
            spyOn(messages(), 'add');
            gradeService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.duplicate(grades[1]);
            expect(gradeService.create).toHaveBeenCalledWith({ code: 'ASS-COPIE2', name: 'Assistant-COPIE2' });
            expect(component.duplicating()).toBeNull();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Un grade porte déjà le code ASS-COPIE2.' }));
        });
    });

    describe('sélection', () => {
        it('should keep the checkboxes but hide « Supprimer » without the right to delete', async () => {
            granted = ['academic:professor-grade:read:all'];
            await create();
            component.selected.set([grades[0]]);
            fixture.detectChanges();
            expect(element().querySelector('p-tablecheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
            expect(element().textContent).toContain('1 grade sélectionné');
        });

        it('should print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            component.selected.set([grades[0], grades[1]]);
            fixture.detectChanges();
            (element().querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[1])).toEqual(['ASS', 'PO']);
        });

        it('should clear the selection when the search changes', () => {
            component.selected.set([grades[0]]);
            component.list.query.set({ search: 'professeur', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);
        });

        it('should delete the ticked grades only after confirmation, then reload', async () => {
            gradeService.delete.and.returnValue(of(undefined));
            spyOn(messages(), 'add');
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            component.selected.set([grades[1], grades[0]]);
            component.confirmDeleteSelected();
            expect(asked?.message).toBe('Supprimer 2 grades : ASS, PO ?');
            expect(gradeService.delete).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(gradeService.delete).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 supprimés' }));
            expect(gradeService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should report partial failures with the reason', async () => {
            gradeService.delete.and.callFake((id: string) => (id === 'g-3' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)));
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation()));

            component.selected.set([grades[1], grades[0]]);
            component.confirmDeleteSelected();
            await fixture.whenStable();
            expect(messages().add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 supprimé, 1 échec (PO : Ce grade est encore porté par des professeurs.)' })
            );
        });
    });
});
