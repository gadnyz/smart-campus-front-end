import { CommonModule } from '@angular/common';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { writeAuthorities } from '@/app/core/permissions/permission-scope';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputNumber } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { TextareaModule } from 'primeng/textarea';
import { ToastModule } from 'primeng/toast';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { AcademicPermission } from '../../permissions/permission.model';
import { Course } from '../../models/course.model';
import { Faculty } from '../../models/faculty.model';
import { Program } from '../../models/program.model';
import { CourseService } from '../../services/course.service';
import { FacultyService } from '../../services/faculty.service';
import { ProgramService } from '../../services/program.service';
import { FacultyScopeService } from '@/app/core/auth/services/faculty-scope.service';
import { levelLabel } from '../../utils/promotion-label';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';

/** Les colonnes des cours : affichage, recherche, filtres, impression et export. */
export const COURSE_COLUMNS: ColumnDef<Course>[] = [
    { key: 'code', label: 'Code', type: 'text', value: (row) => row.code, searchable: true },
    { key: 'name', label: 'Nom', type: 'text', value: (row) => row.name, searchable: true, hideable: false, exportWidth: 3 },
    { key: 'credits', label: 'Crédits', type: 'number', value: (row) => row.credits },
    { key: 'description', label: 'Description', type: 'text', value: (row) => row.description, visible: false, exportWidth: 3 }
];

@Component({
    selector: 'app-course-list',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        TableModule,
        ButtonModule,
        ToastModule,
        DialogModule,
        InputTextModule,
        InputNumber,
        TextareaModule,
        SelectModule,
        IconFieldModule,
        InputIconModule,
        ContentSubtopbar,
        DataFilter,
        TableToolbar
    ],
    templateUrl: './course-list.html',
    styleUrl: './course-list.scss',
    providers: [MessageService]
})
export class CourseListPage implements OnInit {
    private readonly courseService = inject(CourseService);
    private readonly facultyService = inject(FacultyService);
    private readonly programService = inject(ProgramService);
    private readonly router = inject(Router);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);
    private readonly detailNavigation = inject(DetailNavigationService);
    private readonly navigationScope = 'academic.courses';

    readonly courses = signal<Course[]>([]);
    /** Recherche, filtres et colonnes affichées ; `list.rows()` est aussi ce qu'on imprime. */
    readonly list = listState(COURSE_COLUMNS, this.courses);
    private readonly table = viewChild(Table);
    readonly faculties = signal<Faculty[]>([]);
    readonly programs = signal<Program[]>([]);
    readonly selectedFacultyId = signal<string | null>(null);
    readonly selectedProgramId = signal<string | null>(null);
    readonly selectedProgramLevelId = signal<string | null>(null);
    readonly scopedFacultyId = signal<string | null>(null);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);

    readonly canReadAll = computed(() =>
        this.permissionService.hasAnyPermission([AcademicPermission.CourseReadAll])
    );

    readonly facultyOptions = computed(() =>
        this.faculties().map((faculty) => ({
            label: `${faculty.name}`,
            value: faculty.id
        }))
    );

    readonly programOptions = computed(() =>
        this.programs().map((program) => ({
            label: `${program.name}`,
            value: program.id
        }))
    );

    readonly programLevelOptions = computed(() => this.toLevelOptions(this.selectedProgramId()));

    /**
     * Les seuls champs de `POST /courses` : le cours entre au catalogue de la faculté. Son
     * rattachement à une UE se fait depuis la fiche de l'UE.
     */
    readonly form = this.fb.nonNullable.group({
        faculty_id: [null as string | null, Validators.required],
        code: ['', Validators.required],
        name: ['', Validators.required],
        description: ['', Validators.required],
        credits: [1, [Validators.required, Validators.min(1)]]
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouveau cours',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: writeAuthorities('academic:course:create'),
            mode: 'any'
        }
    ]);

    private readonly facultyScope = inject(FacultyScopeService);
    readonly facultyLocked = computed(() => this.facultyScope.isScopedFor('academic:course:read'));

    constructor() {
        resetPageOnChange(this.list.query, this.table);
    }

    /** Actualiser : recharge les cours du périmètre choisi. */
    reload(): void {
        this.load();
    }

    ngOnInit(): void {
        const locked = this.facultyScope.scopedIdFor('academic:course:read');
        if (locked) {
            this.scopedFacultyId.set(locked);
            this.selectedFacultyId.set(locked);
            this.form.controls.faculty_id.disable({ emitEvent: false });
            this.facultyService.getById(locked).subscribe({
                next: (faculty) => this.faculties.set([faculty]),
                error: () => void this.router.navigate(['/notfound'])
            });
            this.loadPrograms(locked);
            this.load();
            return;
        }

        this.facultyService.getAll().subscribe({
            next: (faculties) =>
                this.faculties.set([...faculties].sort((a, b) => a.name.localeCompare(b.name)))
        });
        const working = this.facultyScope.workingFacultyId();
        if (working) {
            this.onFacultyFilterChange(working);
            return;
        }
        this.load();
    }


    onFacultyFilterChange(facultyId: string | null): void {
        if (!this.facultyLocked()) {
            this.facultyScope.rememberFaculty(facultyId);
        }
        this.selectedFacultyId.set(facultyId);
        this.selectedProgramId.set(null);
        this.selectedProgramLevelId.set(null);
        this.courses.set([]);
        this.loadPrograms(facultyId);
        this.load();
    }

    onProgramFilterChange(programId: string | null): void {
        this.selectedProgramId.set(programId);
        this.selectedProgramLevelId.set(null);
        this.courses.set([]);
        this.load();
    }

    onProgramLevelFilterChange(programLevelId: string | null): void {
        this.selectedProgramLevelId.set(programLevelId);
        this.load();
    }

    openDetail(course: Course): void {
        void this.router.navigate(['/academic/courses', course.id]);
    }

    openCreateDialog(): void {
        this.form.reset(
            {
                faculty_id: this.scopedFacultyId() ?? this.selectedFacultyId(),
                code: '',
                name: '',
                description: '',
                credits: 1
            },
            { emitEvent: false }
        );
        this.dialogVisible.set(true);
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
    }

    submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const raw = this.form.getRawValue();
        this.saving.set(true);
        this.courseService
            .create({
                code: raw.code.trim(),
                name: raw.name.trim(),
                description: raw.description.trim(),
                credits: raw.credits,
                faculty_id: raw.faculty_id as string
            })
            .subscribe({
                next: (course) => {
                    this.saving.set(false);
                    this.dialogVisible.set(false);
                    this.load();
                    this.showSuccess(`Cours ${course.code} créé.`);
                },
                error: (error: HttpErrorResponse) => {
                    this.saving.set(false);
                    this.showError(apiErrorMessage(error, 'Impossible d’enregistrer le cours.'));
                }
            });
    }

    private toLevelOptions(programId: string | null): { label: string; value: string }[] {
        const program = this.programs().find((item) => item.id === programId);

        return (program?.levels ?? []).map((item) => ({
            label: levelLabel(item.level),
            value: item.id
        }));
    }

    private loadPrograms(facultyId: string | null): void {
        if (!facultyId) {
            this.programs.set([]);
            return;
        }

        this.programService.getByFaculty(facultyId).subscribe({
            next: (programs) => this.programs.set(programs),
            error: () => this.programs.set([])
        });
    }

    private load(): void {
        const programLevelId = this.selectedProgramLevelId();

        if (!programLevelId) {
            // Sans promotion : les cours de la faculté choisie (ou imposée), sinon tous pour la portée all.
            const facultyId = this.scopedFacultyId() ?? this.selectedFacultyId();
            if (facultyId || (!this.facultyLocked() && this.canReadAll())) {
                this.loading.set(true);
                this.courseService.getAll(facultyId).subscribe({
                    next: (courses) => this.afterCourses(courses, null),
                    error: (error: HttpErrorResponse) => this.onLoadError(error)
                });
                return;
            }

            this.courses.set([]);
            return;
        }

        this.loading.set(true);
        this.courseService.getByProgramLevel(programLevelId).subscribe({
            next: (courses) => this.afterCourses(courses, programLevelId),
            error: (error: HttpErrorResponse) => this.onLoadError(error)
        });
    }

    private afterCourses(courses: Course[], programLevelId: string | null): void {
        const sorted = [...courses].sort((a, b) => a.code.localeCompare(b.code));
        this.courses.set(sorted);
        this.detailNavigation.setContext({
            scope: this.navigationScope,
            listRoute: ['/academic/courses'],
            page: 0,
            size: sorted.length,
            totalElements: sorted.length,
            totalPages: 1,
            items: sorted.map((course) => ({
                id: course.id,
                label: `${course.name}`
            })),
            filters: { programLevelId }
        });
        this.loading.set(false);
    }

    private onLoadError(error: HttpErrorResponse): void {
        this.courses.set([]);
        this.loading.set(false);
        this.showError(apiErrorMessage(error, 'Impossible de charger les cours.'));
    }

    private showSuccess(detail: string): void {
        this.messageService.add({ severity: 'success', summary: 'Succès', detail, life: 3000 });
    }

    private showError(detail: string): void {
        this.messageService.add({ severity: 'error', summary: 'Erreur', detail, life: 5000 });
    }
}
