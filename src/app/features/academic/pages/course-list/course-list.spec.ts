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
import { Course } from '../../models/course.model';
import { Faculty } from '../../models/faculty.model';
import { CourseService } from '../../services/course.service';
import { FacultyService } from '../../services/faculty.service';
import { ProgramService } from '../../services/program.service';
import { CourseListPage, copyCode } from './course-list';

describe('CourseListPage', () => {
    let fixture: ComponentFixture<CourseListPage>;
    let component: CourseListPage;
    let courseService: jasmine.SpyObj<CourseService>;
    let exporter: jasmine.SpyObj<ExportService>;
    let router: Router;
    let granted: string[];

    const faculties: Faculty[] = [{ id: 'fac-1', code: 'FSI', name: 'Sciences informatiques' }];
    const courses: Course[] = [
        { id: 'c-2', code: 'INF-201', name: 'Réseaux', description: 'Réseaux informatiques', credits: 4, faculty_id: 'fac-1' },
        { id: 'c-1', code: 'INF-101', name: 'Algorithmique', description: 'Bases', credits: 3, faculty_id: 'fac-1' }
    ];

    beforeEach(async () => {
        sessionStorage.removeItem('smartcampus.working-faculty');
        granted = ['academic:course:read:all', 'academic:course:create:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        courseService = jasmine.createSpyObj<CourseService>('CourseService', ['getAll', 'getByProgramLevel', 'create']);
        courseService.getAll.and.returnValue(of(courses));
        const facultyService = jasmine.createSpyObj<FacultyService>('FacultyService', ['getAll', 'getById']);
        facultyService.getAll.and.returnValue(of(faculties));
        facultyService.getById.and.returnValue(of(faculties[0]));
        const programService = jasmine.createSpyObj<ProgramService>('ProgramService', ['getByFaculty']);
        programService.getByFaculty.and.returnValue(of([]));

        await TestBed.configureTestingModule({
            imports: [CourseListPage],
            providers: [
                provideRouter([]),
                DetailNavigationService,
                { provide: CourseService, useValue: courseService },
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
        fixture = TestBed.createComponent(CourseListPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);

    it('should load the courses sorted by code, with no title above the table', () => {
        expect(component.list.rows().map((course) => course.code)).toEqual(['INF-101', 'INF-201']);
        expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Liste des cours');
    });

    it('should clear the list and explain when loading fails', async () => {
        courseService.getAll.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        await create();
        spyOn(messages(), 'add');
        component.reload();
        expect(component.courses()).toEqual([]);
        expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
    });

    it('should search in the browser, without a new API call, and go back to page 1', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: 'réseaux', filters: [], sort: null });
        fixture.detectChanges();
        expect(component.list.rows().map((course) => course.id)).toEqual(['c-2']);
        expect(courseService.getAll).toHaveBeenCalledTimes(1);
        expect(table.first).toBe(0);
    });

    it('should give the detail the displayed order, search included', () => {
        component.list.query.set({ search: 'algo', filters: [], sort: null });
        fixture.detectChanges();
        expect(TestBed.inject(DetailNavigationService).getContext('academic.courses')?.items.map((item) => item.id)).toEqual(['c-1']);
    });

    it('should open the detail from the row, but not from its checkbox or copy button', () => {
        const row = fixture.nativeElement.querySelector('tbody tr.clickable-row') as HTMLElement;
        (row.querySelector('td[data-label]') as HTMLElement).click();
        expect(router.navigate).toHaveBeenCalledWith(['/academic/courses', 'c-1']);

        (router.navigate as jasmine.Spy).calls.reset();
        spyOn(confirmation(), 'confirm');
        (row.querySelector('td') as HTMLElement).click();
        (row.querySelector('[aria-label="Dupliquer le cours INF-101"]') as HTMLElement).click();
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list.visibleKeys.set(['name']);
        fixture.detectChanges();
        (fixture.nativeElement.querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        expect((exporter.print.calls.mostRecent().args[0] as TableExportDocument).columns.map((column) => column.label)).toEqual(['N°', 'Nom']);
    });

    describe('création', () => {
        it('should hide « Nouveau cours », the copy button and the import without the right to create', async () => {
            granted = ['academic:course:read:all'];
            await create();
            expect(component.canCreate()).toBeFalse();
            expect(component.importConfig()).toBeNull();
            expect((fixture.nativeElement as HTMLElement).querySelector('[aria-label^="Dupliquer"]')).toBeNull();
        });

        it('should not send an invalid form, and say what is missing', () => {
            component.openCreateDialog();
            component.submit();
            expect(courseService.create).not.toHaveBeenCalled();
            expect(component.isInvalid('code')).toBeTrue();
        });

        it('should create a trimmed course, then reload', () => {
            courseService.create.and.returnValue(of(courses[0]));
            component.openCreateDialog();
            component.form.patchValue({ faculty_id: 'fac-1', code: ' INF-301 ', name: 'Compilation ', description: 'Analyse', credits: 2 });
            component.submit();
            expect(courseService.create).toHaveBeenCalledWith({ faculty_id: 'fac-1', code: 'INF-301', name: 'Compilation', description: 'Analyse', credits: 2 });
            expect(courseService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should explain a duplicate code without server detail', () => {
            spyOn(messages(), 'add');
            courseService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.openCreateDialog();
            component.form.patchValue({ faculty_id: 'fac-1', code: 'INF-101', name: 'Algo', description: 'Bases', credits: 3 });
            component.submit();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Un cours porte déjà le code INF-101.' }));
        });
    });

    describe('import', () => {
        it('should create a course per line, faculty given by code or name', async () => {
            courseService.create.and.returnValue(of(courses[0]));
            const config = component.importConfig()!;
            expect(config.columns.map((column) => column.label)).toEqual(['Code', 'Nom', 'Description', 'Crédits', 'Faculté']);
            const credits = config.columns.find((column) => column.key === 'credits')!.import!.parse!;
            const code = config.columns.find((column) => column.key === 'code')!.import!.parse!;
            expect(credits('0')).toEqual(jasmine.objectContaining({ error: jasmine.any(String) }));
            expect(code('X'.repeat(21))).toEqual(jasmine.objectContaining({ error: jasmine.any(String) }));
            expect(config.columns.find((column) => column.key === 'faculty_id')!.import!.parse!('sciences informatiques')).toEqual({ value: 'fac-1' });

            await config.save({ code: 'INF-301', name: 'Compilation', description: 'Analyse', credits: 2, faculty_id: 'fac-1' });
            expect(courseService.create).toHaveBeenCalledWith({ code: 'INF-301', name: 'Compilation', description: 'Analyse', credits: 2, faculty_id: 'fac-1' });
        });
    });

    describe('dupliquer', () => {
        it('should build the copy code within 20 characters, skipping taken codes', () => {
            expect(copyCode('INF-101', [])).toBe('INF-101-COPIE');
            expect(copyCode('INF-101', ['inf-101-copie'])).toBe('INF-101-COPIE2');
            expect(copyCode('ABCDEFGHIJKLMNOPQRST', []).length).toBe(20);
        });

        it('should copy after confirmation, without id nor dates, then reload', () => {
            courseService.create.and.returnValue(of({ ...courses[1], id: 'c-9', code: 'INF-101-COPIE' }));
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            component.confirmDuplicate(courses[1]);
            expect(asked?.message).toContain('INF-101-COPIE');
            expect(courseService.create).not.toHaveBeenCalled();

            asked!.accept!();
            expect(courseService.create).toHaveBeenCalledWith({ code: 'INF-101-COPIE', name: 'Algorithmique', description: 'Bases', credits: 3, faculty_id: 'fac-1' });
            expect(courseService.getAll).toHaveBeenCalledTimes(2);
        });

        it('should open the prefilled dialog when the copy code is taken', () => {
            spyOn(messages(), 'add');
            courseService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => (options.accept!(), confirmation()));

            component.confirmDuplicate(courses[1]);
            expect(component.dialogVisible()).toBeTrue();
            expect(component.dialogTitle()).toBe('Dupliquer Algorithmique');
            expect(component.form.getRawValue()).toEqual(jasmine.objectContaining({ code: 'INF-101-COPIE', name: 'Algorithmique', credits: 3 }));
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Un cours porte déjà le code INF-101-COPIE. Choisissez un autre code.' }));
        });
    });

    describe('sélection', () => {
        it('should offer checkboxes with a selection bar, and print only the ticked rows in the displayed order', () => {
            exporter.downloadExcel.and.resolveTo();
            component.selected.set([courses[0], courses[1]]);
            fixture.detectChanges();
            expect((fixture.nativeElement as HTMLElement).textContent).toContain('2 cours sélectionnés');
            (fixture.nativeElement.querySelector('[aria-label="Exporter la sélection en Excel (2)"]') as HTMLElement).click();
            const document = exporter.downloadExcel.calls.mostRecent().args[0] as TableExportDocument;
            expect(document.rows.map((row) => row[1])).toEqual(['INF-101', 'INF-201']);
        });

        it('should clear the selection when the search or the faculty changes', () => {
            component.selected.set([courses[0]]);
            component.list.query.set({ search: 'algo', filters: [], sort: null });
            fixture.detectChanges();
            expect(component.selected()).toEqual([]);

            component.selected.set([courses[0]]);
            component.onFacultyFilterChange('fac-1');
            expect(component.selected()).toEqual([]);
        });
    });
});
