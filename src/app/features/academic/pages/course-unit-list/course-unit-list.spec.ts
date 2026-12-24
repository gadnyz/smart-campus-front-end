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
import { CourseUnit, CourseUnitDetail } from '../../models/course-unit.model';
import { Faculty } from '../../models/faculty.model';
import { Program } from '../../models/program.model';
import { CourseUnitService } from '../../services/course-unit.service';
import { FacultyService } from '../../services/faculty.service';
import { ProgramService } from '../../services/program.service';
import { CourseUnitListPage, CourseUnitRow } from './course-unit-list';

describe('CourseUnitListPage', () => {
    let fixture: ComponentFixture<CourseUnitListPage>;
    let component: CourseUnitListPage;
    let courseUnitService: jasmine.SpyObj<CourseUnitService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let router: Router;
    let granted: string[];

    const faculties: Faculty[] = [{ id: 'fac-1', code: 'FSI', name: 'Sciences informatiques' }];
    const programs: Program[] = [
        { id: 'prog-1', code: 'GL', name: 'Génie logiciel', faculty_id: 'fac-1', levels: [{ id: 'pl-1', level: { id: 'l1', code: 'L1', name: 'Licence 1' } as never, is_common: false }] }
    ];
    const catalogue: CourseUnitDetail[] = [
        { id: 'ue-2', code: 'UE-RES', faculty_id: 'fac-1', curriculum: [] },
        { id: 'ue-1', code: 'UE-ALGO', faculty_id: 'fac-1', curriculum: [{ program_level_id: 'pl-1', knowledge_skills_bloc: 'FONDAMENTAL' }] }
    ];
    const promotionUnits: CourseUnit[] = [
        {
            id: 'ue-1',
            code: 'UE-ALGO',
            program_level_id: 'pl-1',
            knowledge_skills_bloc: 'FONDAMENTAL',
            courses: [
                { course_id: 'c1', code: 'INF-101', name: 'Algorithmique', credits: 3 },
                { course_id: 'c2', code: 'INF-102', name: 'Structures', credits: 4 }
            ]
        }
    ];
    const row = (id: string, code: string): CourseUnitRow => ({ id, code, promotions: '', bloc: null, courseCount: null, credits: null });

    beforeEach(async () => {
        sessionStorage.removeItem('smartcampus.working-faculty');
        granted = ['academic:course-unit:read:all', 'academic:course-unit:create:all', 'academic:course-unit:update:all', 'academic:course-unit:delete:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        courseUnitService = jasmine.createSpyObj<CourseUnitService>('CourseUnitService', ['getCatalogue', 'getByProgramLevel', 'create', 'update', 'delete', 'changeBloc']);
        courseUnitService.getCatalogue.and.returnValue(of(catalogue));
        courseUnitService.getByProgramLevel.and.returnValue(of(promotionUnits));
        const facultyService = jasmine.createSpyObj<FacultyService>('FacultyService', ['getAll', 'getById']);
        facultyService.getAll.and.returnValue(of(faculties));
        facultyService.getById.and.returnValue(of(faculties[0]));
        const programService = jasmine.createSpyObj<ProgramService>('ProgramService', ['getByFaculty']);
        programService.getByFaculty.and.returnValue(of(programs));

        await TestBed.configureTestingModule({
            imports: [CourseUnitListPage],
            providers: [
                provideRouter([]),
                DetailNavigationService,
                { provide: CourseUnitService, useValue: courseUnitService },
                { provide: FacultyService, useValue: facultyService },
                { provide: ProgramService, useValue: programService },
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
        fixture = TestBed.createComponent(CourseUnitListPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        component.onFacultyFilterChange('fac-1');
        fixture.detectChanges();
    }

    const element = () => fixture.nativeElement as HTMLElement;
    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);

    it('should load the faculty catalogue sorted by code, with no title above the table', () => {
        expect(component.list().rows().map((unit) => unit.code)).toEqual(['UE-ALGO', 'UE-RES']);
        expect(component.list().shownColumns().map((column) => column.label)).toEqual(['Code', 'Promotions']);
        expect(component.list().cellText(component.list().columns[1], component.list().rows()[1])).toBe('Aucune promotion');
        expect(element().textContent).not.toContain('Liste des UE');
    });

    it('should switch to the promotion columns once a level is chosen, with its own search', () => {
        component.catalogueList.query.set({ search: 'res', filters: [], sort: null });
        component.onProgramFilterChange('prog-1');
        component.onProgramLevelFilterChange('pl-1');
        fixture.detectChanges();
        expect(courseUnitService.getByProgramLevel).toHaveBeenCalledWith('pl-1');
        expect(component.list().shownColumns().map((column) => column.label)).toEqual(['Code', 'Bloc', 'Cours', 'Crédits']);
        const [unit] = component.list().rows();
        expect(component.list().columns.map((column) => component.list().cellText(column, unit))).toEqual(['UE-ALGO', 'Fondamental', '2', '7']);
        expect(component.storageKey()).toBe('academic.course-units.promotion');
    });

    it('should clear the list and explain when loading fails', () => {
        spyOn(messages(), 'add');
        courseUnitService.getCatalogue.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        component.load();
        expect(component.units()).toEqual([]);
        expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should search in the browser, without a new API call, and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list().query.set({ search: 'génie', filters: [], sort: null });
        fixture.detectChanges();
        expect(component.list().rows().map((unit) => unit.id)).toEqual(['ue-1']);
        expect(courseUnitService.getCatalogue).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should give the detail the displayed order, search included', () => {
        component.list().query.set({ search: 'res', filters: [], sort: null });
        fixture.detectChanges();
        expect(TestBed.inject(DetailNavigationService).getContext('academic.course-units')?.items).toEqual([{ id: 'ue-2', label: 'UE-RES' }]);
    });

    it('should open the detail from the row and its button, but not from its checkbox, copy or edit buttons', () => {
        courseUnitService.create.and.returnValue(of(catalogue[0]));
        const first = element().querySelector('tbody tr.clickable-row') as HTMLElement;
        (first.querySelector('td') as HTMLElement).click();
        (first.querySelector('[aria-label="Modifier l’UE UE-ALGO"]') as HTMLElement).click();
        (first.querySelector('[aria-label="Dupliquer l’UE UE-ALGO"]') as HTMLElement).click();
        expect(router.navigate).not.toHaveBeenCalledWith(['/academic/course-units', 'ue-1'], jasmine.anything());

        (first.querySelector('td[data-label]') as HTMLElement).click();
        expect(router.navigate).toHaveBeenCalledWith(['/academic/course-units', 'ue-1'], {});
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list().visibleKeys.set(['code']);
        fixture.detectChanges();
        (element().querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Code']);
    });

    describe('création', () => {
        it('should hide the copy button and the import without the right to create', async () => {
            granted = ['academic:course-unit:read:all'];
            await create();
            expect(component.canCreate()).toBeFalse();
            expect(component.importConfig()).toBeNull();
            expect(element().querySelector('[aria-label^="Dupliquer"]')).toBeNull();
            expect(element().querySelector('[aria-label^="Modifier"]')).toBeNull();
        });

        it('should not send an invalid form, and say what is missing', () => {
            component.openCreateDialog();
            component.submit();
            expect(courseUnitService.create).not.toHaveBeenCalled();
            expect(component.isInvalid('code')).toBeTrue();
        });

        it('should create a trimmed UE in the chosen faculty, then reload', () => {
            courseUnitService.create.and.returnValue(of(catalogue[0]));
            component.openCreateDialog();
            component.form.patchValue({ code: ' UE-NEW ' });
            component.submit();
            expect(courseUnitService.create).toHaveBeenCalledWith({ code: 'UE-NEW', faculty_id: 'fac-1' });
            expect(courseUnitService.getCatalogue).toHaveBeenCalledTimes(2);
        });

        it('should explain a duplicate code without server detail', () => {
            spyOn(messages(), 'add');
            courseUnitService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.openCreateDialog();
            component.form.patchValue({ code: 'UE-ALGO' });
            component.submit();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Une UE porte déjà le code UE-ALGO.' }));
        });
    });

    describe('import', () => {
        it('should create an UE per line, faculty given by code or name', async () => {
            courseUnitService.create.and.returnValue(of(catalogue[0]));
            const config = component.importConfig()!;
            expect(config.columns.map((column) => column.label)).toEqual(['Code', 'Faculté']);
            expect(config.columns[1].import!.parse!('sciences informatiques')).toEqual({ value: 'fac-1' });
            await config.save({ code: ' UE-IMP ', faculty_id: 'fac-1' });
            expect(courseUnitService.create).toHaveBeenCalledWith({ code: 'UE-IMP', faculty_id: 'fac-1' });
        });
    });

    describe('dupliquer', () => {
        it('should copy at once, without any window, with the code followed by « -COPIE », then reload', () => {
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm');
            courseUnitService.create.and.returnValue(of({ ...catalogue[1], id: 'ue-9', code: 'UE-ALGO-COPIE', curriculum: [] }));

            component.duplicate(component.list().rows()[0]);
            expect(confirmation().confirm).not.toHaveBeenCalled();
            expect(component.dialogVisible()).toBeFalse();
            expect(courseUnitService.create).toHaveBeenCalledOnceWith({ code: 'UE-ALGO-COPIE', faculty_id: 'fac-1' });
            expect(courseUnitService.getCatalogue).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: 'UE-ALGO dupliquée : UE-ALGO-COPIE.' }));
        });

        it('should skip a copy code already taken, and explain a conflict', () => {
            component.units.set([row('ue-1', 'UE-ALGO'), row('ue-3', 'ue-algo-copie')]);
            spyOn(messages(), 'add');
            courseUnitService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.duplicate(row('ue-1', 'UE-ALGO'));
            expect(courseUnitService.create).toHaveBeenCalledWith({ code: 'UE-ALGO-COPIE2', faculty_id: 'fac-1' });
            expect(component.duplicating()).toBeNull();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Une UE porte déjà le code UE-ALGO-COPIE2.' }));
        });
    });

    describe('sélection', () => {
        it('should keep the checkboxes but hide « Supprimer » without the right to delete', async () => {
            granted = ['academic:course-unit:read:all'];
            await create();
            component.selected.set([component.list().rows()[0]]);
            fixture.detectChanges();
            expect(element().querySelector('p-tablecheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
            expect(element().textContent).toContain('1 UE sélectionnée');
        });

        it('should print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            const [algo, res] = component.list().rows();
            component.selected.set([res, algo]);
            fixture.detectChanges();
            (element().querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((line) => line[1])).toEqual(['UE-ALGO', 'UE-RES']);
        });

        it('should clear the selection when the search or the program changes', () => {
            component.selected.set([component.list().rows()[0]]);
            component.list().query.set({ search: 'algo', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);

            component.selected.set([component.list().rows()[0]]);
            component.onProgramFilterChange('prog-1');
            expect(component.selected()).toEqual([]);
        });

        it('should delete the ticked UE only after confirmation, then reload', async () => {
            courseUnitService.delete.and.returnValue(of(undefined));
            spyOn(messages(), 'add');
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            component.selected.set([...component.list().rows()]);
            component.confirmDeleteSelected();
            expect(asked?.message).toBe('Supprimer 2 UE : UE-ALGO, UE-RES ? Elles sont retirées du catalogue et de toutes les promotions.');
            expect(courseUnitService.delete).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(courseUnitService.delete).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success', detail: '2 supprimées' }));
            expect(courseUnitService.getCatalogue).toHaveBeenCalledTimes(2);
        });

        it('should report partial failures with the reason', async () => {
            courseUnitService.delete.and.callFake((id: string) => (id === 'ue-1' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)));
            spyOn(messages(), 'add');
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation()));

            component.selected.set([...component.list().rows()]);
            component.confirmDeleteSelected();
            await fixture.whenStable();
            expect(messages().add).toHaveBeenCalledWith(
                jasmine.objectContaining({ severity: 'warn', detail: '1 supprimée, 1 échec (UE-ALGO : Cette UE est encore utilisée.)' })
            );
        });
    });
});
