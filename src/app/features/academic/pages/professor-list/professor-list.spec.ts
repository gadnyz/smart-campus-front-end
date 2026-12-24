import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { Table } from 'primeng/table';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { AuthService } from '@/app/core/auth/services/auth.service';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { Faculty } from '../../models/faculty.model';
import { Professor } from '../../models/professor.model';
import { ProfessorGrade } from '../../models/professor-grade.model';
import { FacultyService } from '../../services/faculty.service';
import { ProfessorGradeService } from '../../services/professor-grade.service';
import { ProfessorService } from '../../services/professor.service';
import { EXPORT_SERVICE, ExportService } from '@/app/shared/export/export.service';
import { TableExportDocument } from '@/app/shared/export/export-document.model';
import { referenceParse } from '@/app/shared/import/reference-parse';
import { ProfessorListPage } from './professor-list';

describe('ProfessorListPage', () => {
    let component: ProfessorListPage;
    let fixture: ComponentFixture<ProfessorListPage>;
    let professorService: jasmine.SpyObj<ProfessorService>;
    let gradeService: jasmine.SpyObj<ProfessorGradeService>;
    let facultyService: jasmine.SpyObj<FacultyService>;
    let router: Router;
    let exporter: jasmine.SpyObj<ExportService>;
    let granted: string[];

    const grades: ProfessorGrade[] = [
        { id: 'g-prof', code: 'PROF', name: 'Professeur' },
        { id: 'g-ct', code: 'CT', name: 'Chef de travaux' }
    ];
    const faculties: Faculty[] = [{ id: 'fac-1', code: 'FST', name: 'Sciences' }];
    const professors: Professor[] = [
        {
            id: 'p-2',
            first_name: 'Claire',
            last_name: 'Kalala',
            email: 'claire@unh.edu',
            faculty_id: 'fac-1',
            professor_grade_id: 'g-ct'
        },
        {
            id: 'p-1',
            first_name: 'Jean',
            last_name: 'Mbuyi',
            email: 'jean@unh.edu',
            faculty_id: 'fac-1',
            professor_grade_id: 'g-prof'
        }
    ];

    beforeEach(async () => {
        // La faculté de travail est gardée dans la session : un autre test ne doit pas filtrer celui-ci.
        sessionStorage.removeItem('smartcampus.working-faculty');
        granted = ['academic:professor:create:all'];
        exporter = jasmine.createSpyObj<ExportService>('ExportService', ['print', 'downloadPdf', 'downloadExcel']);
        professorService = jasmine.createSpyObj<ProfessorService>('ProfessorService', [
            'getAll',
            'getByFaculty',
            'create',
            'delete'
        ]);
        gradeService = jasmine.createSpyObj<ProfessorGradeService>('ProfessorGradeService', ['getAll']);
        facultyService = jasmine.createSpyObj<FacultyService>('FacultyService', ['getAll', 'getById']);
        professorService.getAll.and.returnValue(of(professors));
        professorService.getByFaculty.and.returnValue(of(professors));
        gradeService.getAll.and.returnValue(of(grades));
        facultyService.getAll.and.returnValue(of(faculties));
        facultyService.getById.and.returnValue(of(faculties[0]));

        await TestBed.configureTestingModule({
            imports: [ProfessorListPage],
            providers: [
                provideRouter([]),
                DetailNavigationService,
                { provide: ProfessorService, useValue: professorService },
                { provide: ProfessorGradeService, useValue: gradeService },
                { provide: FacultyService, useValue: facultyService },
                { provide: EXPORT_SERVICE, useFactory: () => exporter },
                {
                    provide: AuthService,
                    useValue: {
                        getCurrentUser: () => ({
                            id: 'admin',
                            email: 'admin@unh.edu',
                            get authorities() {
                                return granted;
                            }
                        })
                    }
                }
            ]
        }).compileComponents();

        router = TestBed.inject(Router);
        spyOn(router, 'navigate');
        fixture = TestBed.createComponent(ProfessorListPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    });

    it('should show no title above the table', () => {
        expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Corps enseignant');
    });

    it('should group professors by grade', () => {
        expect(component.rows().map((row) => row.grade_label)).toEqual(['Chef de travaux', 'Professeur']);
        expect(component.rows()[0].display_name).toContain('Kalala');
    });

    it('should list only academic professors', () => {
        expect(component.professors().map((professor) => professor.email)).toEqual([
            'claire@unh.edu',
            'jean@unh.edu'
        ]);
    });

    it('should navigate to the professor detail', () => {
        component.openDetail(component.rows()[0]);
        expect(router.navigate).toHaveBeenCalledWith(['/academic/professors', 'p-2']);
    });

    it('should create a professor', () => {
        professorService.create.and.returnValue(of(professors[1]));
        component.openCreateDialog();
        component.form.patchValue({
            faculty_id: 'fac-1',
            professor_grade_id: 'g-prof',
            first_name: 'Jean',
            last_name: 'Mbuyi',
            email: 'jean@unh.edu'
        });
        component.submit();

        expect(professorService.create).toHaveBeenCalled();
        expect(professorService.getAll).toHaveBeenCalledTimes(2);
    });

    it('should show an error when the catalog fails to load', async () => {
        professorService.getAll.and.returnValue(throwError(() => ({ error: { detail: 'boom' } })));
        fixture = TestBed.createComponent(ProfessorListPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        expect(component.professors()).toEqual([]);
    });

    /** Recrée la page avec d'autres droits. */
    async function recreate(authorities: string[]): Promise<void> {
        granted = authorities;
        fixture = TestBed.createComponent(ProfessorListPage);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
    }

    const messages = () => fixture.debugElement.injector.get(MessageService);
    const confirmation = () => fixture.debugElement.injector.get(ConfirmationService);

    it('should give the detail the displayed order, search included', () => {
        component.list.query.set({ search: 'mbuyi', filters: [], sort: null });
        fixture.detectChanges();
        const context = TestBed.inject(DetailNavigationService).getContext('academic.professors');
        expect(context?.items.map((item) => item.id)).toEqual(['p-1']);
    });

    it('should go back to the first page when the search changes', () => {
        const table = fixture.debugElement.query(By.directive(Table)).componentInstance as Table;
        table.first = 10;
        component.list.query.set({ search: 'claire', filters: [], sort: null });
        fixture.detectChanges();
        expect(table.first).toBe(0);
    });

    it('should print only the shown columns', () => {
        exporter.print.and.resolveTo();
        component.list.visibleKeys.set(['name', 'email']);
        fixture.detectChanges();
        (fixture.nativeElement.querySelector('[aria-label="Imprimer la liste"]') as HTMLElement).click();
        const document = exporter.print.calls.mostRecent().args[0] as TableExportDocument;
        expect(document.columns.map((column) => column.label)).toEqual(['N°', 'Nom', 'E-mail']);
    });

    describe('création', () => {
        it('should not send an invalid form, and say what is missing', () => {
            component.openCreateDialog();
            component.submit();
            fixture.detectChanges();
            expect(professorService.create).not.toHaveBeenCalled();
            expect(component.isInvalid('last_name')).toBeTrue();
        });

        it('should send a trimmed payload with blanks as null', () => {
            professorService.create.and.returnValue(of(professors[1]));
            component.openCreateDialog();
            component.form.patchValue({ faculty_id: 'fac-1', professor_grade_id: 'g-prof', first_name: ' Jean ', last_name: 'Mbuyi', email: 'jean@unh.edu', phone: '  ' });
            component.submit();
            expect(professorService.create).toHaveBeenCalledWith(jasmine.objectContaining({ first_name: 'Jean', phone: null, middle_name: null, faculty_id: 'fac-1' }));
        });

        it('should explain a duplicate without server detail', () => {
            spyOn(messages(), 'add');
            professorService.create.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: {} })));
            component.openCreateDialog();
            component.form.patchValue({ faculty_id: 'fac-1', professor_grade_id: 'g-prof', first_name: 'Jean', last_name: 'Mbuyi', email: 'jean@unh.edu' });
            component.submit();
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Un professeur existe déjà avec cet e-mail.' }));
        });
    });

    describe('import', () => {
        it('should offer no import without the right to create', async () => {
            await recreate([]);
            expect(component.importConfig()).toBeNull();
        });

        it('should create a professor per line, grade and faculty given by code or name', async () => {
            professorService.create.and.returnValue(of(professors[1]));
            const config = component.importConfig()!;
            const columns = config.columns.map((column) => column.label);
            expect(columns).toEqual(['Nom', 'Prénom', 'Postnom', 'Genre', 'Grade', 'Faculté', 'E-mail', 'Matricule', 'Téléphone', 'Nationalité']);
            const grade = config.columns.find((column) => column.key === 'professor_grade_id')!.import!.parse!;
            const faculty = config.columns.find((column) => column.key === 'faculty_id')!.import!.parse!;
            expect(grade('chef de travaux')).toEqual({ value: 'g-ct' });
            expect(faculty('FST')).toEqual({ value: 'fac-1' });

            await config.save({ last_name: 'Kalala', first_name: 'Claire', gender: 'FEMALE', professor_grade_id: 'g-ct', faculty_id: 'fac-1', email: 'claire@unh.edu' });
            expect(professorService.create).toHaveBeenCalledWith(
                jasmine.objectContaining({ last_name: 'Kalala', first_name: 'Claire', gender: 'FEMALE', professor_grade_id: 'g-ct', faculty_id: 'fac-1', email: 'claire@unh.edu', matricule: null })
            );
        });

        it('should refuse an unknown grade', () => {
            expect(referenceParse('Grade', [{ id: 'g', code: 'PO', name: 'Professeur ordinaire' }])('Doyen')).toEqual({ error: 'Grade inconnu(e) : « Doyen ».' });
        });
    });

    describe('sélection et suppression groupée', () => {
        it('should offer checkboxes without the right to delete, but no delete button', () => {
            expect((fixture.nativeElement as HTMLElement).querySelector('p-tableheadercheckbox')).not.toBeNull();
            expect(component.bulkActions()).toEqual([]);
        });

        it('should print only the ticked rows, in the displayed order', () => {
            component.selected.set([component.rows()[1], component.rows()[0]]);
            expect(component.printedRows().map((row) => row.id)).toEqual(['p-2', 'p-1']);
            expect(component.printSelection()).toEqual({ count: 2, total: 2 });
        });

        it('should clear the selection when the faculty changes', () => {
            component.selected.set([component.rows()[0]]);
            component.onFacultyFilterChange('fac-1');
            expect(component.selected()).toEqual([]);
        });

        it('should delete only after confirmation and report a partial failure', async () => {
            await recreate(['academic:professor:delete:all']);
            spyOn(messages(), 'add');
            professorService.delete.and.callFake((id: string) => (id === 'p-1' ? throwError(() => new HttpErrorResponse({ status: 409, error: {} })) : of(undefined)));
            let asked: Confirmation | undefined;
            spyOn(confirmation(), 'confirm').and.callFake((options: Confirmation) => ((asked = options), confirmation()));

            component.selected.set(component.rows());
            component.bulkActions()[0].command();
            expect(asked?.message).toContain('Supprimer 2 professeurs');
            expect(professorService.delete).not.toHaveBeenCalled();

            asked!.accept!();
            await fixture.whenStable();
            expect(professorService.delete).toHaveBeenCalledTimes(2);
            expect(messages().add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'warn', detail: jasmine.stringMatching(/^1 supprimé, 1 échec \(.*Mbuyi.* : Ce professeur est encore utilisé\.\)$/) }));
        });
    });
});
