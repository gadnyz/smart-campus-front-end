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
import { AcademicYear } from '../../../models/academic-year.model';
import { Semester } from '../../../models/semester.model';
import { AcademicYearService } from '../../../services/academic-year.service';
import { SemesterService } from '../../../services/semester.service';
import { SemestersPage } from './semesters';

describe('SemestersPage (Paramètres › Semestres)', () => {
    let fixture: ComponentFixture<SemestersPage>;
    let component: SemestersPage;
    let semesterService: jasmine.SpyObj<SemesterService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let granted: string[];

    const years: AcademicYear[] = [
        { id: 'y-1', label: '2025-2026', start_date: '2025-10-15T00:00:00Z', end_date: '2026-10-14T00:00:00Z', status: 'CLOSED' },
        { id: 'y-2', label: '2026-2027', start_date: '2026-10-15T00:00:00Z', end_date: '2027-10-14T00:00:00Z', status: 'ACTIVE' }
    ];
    const semesters: Semester[] = [
        { id: 's-1', code: 'S1', name: 'Semestre 1', semester_order: 1, start_date: '2025-10-15', end_date: '2026-03-14', academic_year_id: 'y-1' },
        { id: 's-4', code: 'S2', name: 'Semestre 2', semester_order: 2, start_date: '2027-03-15', end_date: '2027-10-14', academic_year_id: 'y-2' },
        { id: 's-3', code: 'S1', name: 'Semestre 1', semester_order: 1, start_date: '2026-10-15', end_date: '2027-03-14', academic_year_id: 'y-2' }
    ];

    beforeEach(async () => {
        granted = ['academic:semester:read:all', 'academic:semester:create:all', 'academic:semester:update:all', 'academic:semester:delete:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        semesterService = jasmine.createSpyObj<SemesterService>('SemesterService', ['getAll', 'getByAcademicYear', 'create', 'update', 'delete']);
        semesterService.getAll.and.returnValue(of(semesters));
        semesterService.getByAcademicYear.and.returnValue(of(semesters.filter((semester) => semester.academic_year_id === 'y-2')));
        const yearService = jasmine.createSpyObj<AcademicYearService>('AcademicYearService', ['getAll']);
        yearService.getAll.and.returnValue(of(years));

        await TestBed.configureTestingModule({
            imports: [SemestersPage],
            providers: [
                provideRouter([]),
                { provide: SemesterService, useValue: semesterService },
                { provide: AcademicYearService, useValue: yearService },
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
        fixture = TestBed.createComponent(SemestersPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const element = () => fixture.nativeElement as HTMLElement;
    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);

    it('should list the most recent year first, then by order, with the year label and no title', () => {
        expect(component.list.rows().map((row) => `${row.year_label} ${row.code}`)).toEqual(['2026-2027 S1', '2026-2027 S2', '2025-2026 S1']);
        expect(element().textContent).not.toContain('Liste des semestres');
    });

    it('should clear the list and explain when loading fails', () => {
        spyOn(messages(), 'add');
        semesterService.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        component.load();
        expect(component.semesters()).toEqual([]);
        expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should load one year through the API, and name the year filter', () => {
        expect(element().querySelector('[aria-label="Filtrer par année"]')).not.toBeNull();
        component.onYearFilterChange('y-2');
        expect(semesterService.getByAcademicYear).toHaveBeenCalledWith('y-2');
        expect(component.list.rows().map((row) => row.id)).toEqual(['s-3', 's-4']);
    });

    it('should search and filter in the browser, and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: '', filters: [{ key: 'year', operator: 'in', values: ['2025-2026'] }], sort: null });
        fixture.detectChanges();
        expect(component.list.rows().map((row) => row.id)).toEqual(['s-1']);
        expect(semesterService.getAll).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list.visibleKeys.set(['code', 'year']);
        fixture.detectChanges();
        (element().querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Code', 'Année']);
    });

    it('should hide the row buttons and the import without the matching permissions', async () => {
        granted = ['academic:semester:read:all'];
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
            expect(semesterService.create).not.toHaveBeenCalled();
            expect(component.isInvalid('code')).toBeTrue();
        });

        it('should create a trimmed semester with API dates, then reload', () => {
            semesterService.create.and.returnValue(of(semesters[0]));
            component.openCreateDialog();
            component.form.setValue({
                academic_year_id: 'y-2',
                code: ' S3 ',
                name: 'Semestre 3 ',
                semester_order: 3,
                start_date: new Date(2027, 5, 1),
                end_date: new Date(2027, 8, 30)
            });
            component.submit();
            expect(semesterService.create).toHaveBeenCalledWith({
                academic_year_id: 'y-2',
                code: 'S3',
                name: 'Semestre 3',
                semester_order: 3,
                start_date: '2027-06-01',
                end_date: '2027-09-30'
            });
            expect(semesterService.update).not.toHaveBeenCalled();
            expect(semesterService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should update the edited semester instead of creating a new one', () => {
            semesterService.update.and.returnValue(of(semesters[2]));
            component.openEditDialog(semesters[2]);
            component.form.patchValue({ name: 'Premier semestre' });
            component.submit();
            expect(semesterService.update).toHaveBeenCalledWith('s-3', jasmine.objectContaining({ code: 'S1', name: 'Premier semestre', academic_year_id: 'y-2' }));
            expect(semesterService.create).not.toHaveBeenCalled();
        });

        it('should explain a duplicate code without server detail', () => {
            spyOn(messages(), 'add');
            semesterService.update.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.openEditDialog(semesters[2]);
            component.submit();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Ce code de semestre existe déjà.' }));
        });
    });

    describe('import', () => {
        it('should create a semester per line, the year given by its label', async () => {
            semesterService.create.and.returnValue(of(semesters[0]));
            const config = component.importConfig()!;
            expect(config.columns.map((column) => column.label)).toEqual(['Code', 'Nom', 'Ordre', 'Année', 'Début', 'Fin']);
            const year = config.columns.find((column) => column.key === 'academic_year_id')!.import!.parse!;
            expect(year('2026-2027')).toEqual({ value: 'y-2' });
            expect(year('2030-2031')).toEqual(jasmine.objectContaining({ error: jasmine.any(String) }));
            expect(config.columns.find((column) => column.key === 'order')!.import!.parse!('0')).toEqual(jasmine.objectContaining({ error: jasmine.any(String) }));

            await config.save({ code: ' S3 ', name: 'Semestre 3', order: 3, academic_year_id: 'y-2', start: '2027-06-01', end: '2027-09-30' });
            expect(semesterService.create).toHaveBeenCalledWith({
                academic_year_id: 'y-2',
                code: 'S3',
                name: 'Semestre 3',
                semester_order: 3,
                start_date: '2027-06-01',
                end_date: '2027-09-30'
            });
        });
    });

    describe('dupliquer', () => {
        it('should copy at once, without any window, in the same year, with code and name followed by « -COPIE »', () => {
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm');
            semesterService.create.and.returnValue(of({ ...semesters[2], id: 's-9', code: 'S1-COPIE' }));

            component.duplicate(semesters[2]);
            expect(confirmation().confirm).not.toHaveBeenCalled();
            expect(component.dialogVisible()).toBeFalse();
            expect(semesterService.create).toHaveBeenCalledOnceWith({
                academic_year_id: 'y-2',
                code: 'S1-COPIE',
                name: 'Semestre 1-COPIE',
                semester_order: 1,
                start_date: '2026-10-15',
                end_date: '2027-03-14'
            });
            expect(semesterService.getAll).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: 'S1 dupliqué : S1-COPIE.' }));
        });

        it('should only consider the codes of the same year, and explain a conflict', () => {
            semesterService.getAll.and.returnValue(of([...semesters, { ...semesters[0], id: 's-5', code: 's1-copie', name: 'Semestre 1-COPIE' }]));
            component.load();
            spyOn(messages(), 'add');
            semesterService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.duplicate(semesters[2]);
            expect(semesterService.create).toHaveBeenCalledWith(jasmine.objectContaining({ code: 'S1-COPIE', academic_year_id: 'y-2' }));
            expect(component.duplicating()).toBeNull();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Un semestre de cette année porte déjà le code S1-COPIE.' }));
        });
    });

    describe('sélection', () => {
        it('should keep the checkboxes but hide « Supprimer » without the right to delete', async () => {
            granted = ['academic:semester:read:all'];
            await create();
            component.selected.set([component.list.rows()[0]]);
            fixture.detectChanges();
            expect(element().querySelector('p-tablecheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
            expect(element().textContent).toContain('1 semestre sélectionné');
        });

        it('should print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            const [first, , last] = component.list.rows();
            component.selected.set([last, first]);
            fixture.detectChanges();
            (element().querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[0])).toEqual(['1', '2']);
            expect(document.rows.map((row) => row[4])).toEqual(['2026-2027', '2025-2026']);
        });

        it('should clear the selection when the search or the year changes', () => {
            component.selected.set([component.list.rows()[0]]);
            component.list.query.set({ search: 'S2', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);

            component.selected.set([component.list.rows()[0]]);
            component.onYearFilterChange('y-2');
            expect(component.selected()).toEqual([]);
        });

        it('should delete the ticked semesters only after confirmation, naming their year, then reload', async () => {
            semesterService.delete.and.returnValue(of(undefined));
            spyOn(messages(), 'add');
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            const [first, second] = component.list.rows();
            component.selected.set([first, second]);
            component.confirmDeleteSelected();
            expect(asked?.message).toBe('Supprimer 2 semestres : S1 (2026-2027), S2 (2026-2027) ?');
            expect(semesterService.delete).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(semesterService.delete).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 supprimés' }));
            expect(semesterService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should report partial failures with the reason', async () => {
            semesterService.delete.and.callFake((id: string) => (id === 's-4' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)));
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation()));

            const [first, second] = component.list.rows();
            component.selected.set([first, second]);
            component.confirmDeleteSelected();
            await fixture.whenStable();
            expect(messages().add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 supprimé, 1 échec (S2 : Ce semestre est encore utilisé.)' })
            );
        });
    });
});
