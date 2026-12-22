import { CommonModule } from '@angular/common';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { writeAuthorities } from '@/app/core/permissions/permission-scope';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputNumber } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { TextareaModule } from 'primeng/textarea';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom } from 'rxjs';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { AcademicPermission } from '../../permissions/permission.model';
import { Course, CreateCourseRequest } from '../../models/course.model';
import { Faculty } from '../../models/faculty.model';
import { Program } from '../../models/program.model';
import { CourseService } from '../../services/course.service';
import { FacultyService } from '../../services/faculty.service';
import { ProgramService } from '../../services/program.service';
import { FacultyScopeService } from '@/app/core/auth/services/faculty-scope.service';
import { levelLabel } from '../../utils/promotion-label';
import { BulkActions } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { ImportConfig } from '@/app/shared/import/import.model';
import { maxLengthParse, referenceParse } from '@/app/shared/import/reference-parse';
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

/** Ce que saisit le formulaire de création, une ligne importée ou une copie. */
export interface CourseDraft {
    faculty_id: string | null;
    code: string;
    name: string;
    description: string;
    credits: number;
}

/** Le corps de `POST /courses`, construit au même endroit pour le formulaire, l'import et la duplication. */
export function toCoursePayload(draft: CourseDraft): CreateCourseRequest {
    return {
        code: draft.code.trim(),
        name: draft.name.trim(),
        description: draft.description.trim(),
        credits: draft.credits,
        faculty_id: draft.faculty_id as string
    };
}

/** Longueur maximale du code d'un cours (API). */
export const COURSE_CODE_MAX = 20;
const COPY_SUFFIX = '-COPIE';

/**
 * Code de la copie : le code d'origine suivi de « -COPIE » (puis « -COPIE2 », « -COPIE3 »… s'il est
 * déjà pris), raccourci pour tenir dans les 20 caractères de l'API.
 */
export function copyCode(code: string, taken: readonly string[]): string {
    const used = new Set(taken.map((item) => item.toUpperCase()));
    for (let index = 1; ; index++) {
        const suffix = index === 1 ? COPY_SUFFIX : `${COPY_SUFFIX}${index}`;
        const candidate = `${code.slice(0, COURSE_CODE_MAX - suffix.length)}${suffix}`;
        if (!used.has(candidate.toUpperCase())) {
            return candidate;
        }
    }
}

/** Colonnes du modèle d'import ; la faculté est absente pour un compte limité à la sienne. */
export function courseImportColumns(faculties: readonly { id: string; code: string; name: string }[], withFaculty: boolean): ColumnDef<Course>[] {
    return [
        { key: 'code', label: 'Code', type: 'text', value: (row) => row.code, import: { required: true, example: 'INF-101', parse: maxLengthParse('Code', COURSE_CODE_MAX) } },
        { key: 'name', label: 'Nom', type: 'text', value: (row) => row.name, import: { required: true, example: 'Algorithmique', parse: maxLengthParse('Nom', 200) } },
        { key: 'description', label: 'Description', type: 'text', value: (row) => row.description, import: { required: true, example: 'Bases de l’algorithmique', parse: maxLengthParse('Description', 500) } },
        {
            key: 'credits',
            label: 'Crédits',
            type: 'number',
            value: (row) => row.credits,
            import: {
                required: true,
                example: '3',
                parse: (text) => {
                    const value = Number(text.replace(',', '.'));
                    return Number.isInteger(value) && value > 0 ? { value } : { error: `Crédits : un nombre entier positif (« ${text} »).` };
                }
            }
        },
        ...(withFaculty
            ? [{ key: 'faculty_id', label: 'Faculté', type: 'text', value: (row: Course) => row.faculty_id ?? null, import: { required: true, example: faculties[0]?.code ?? 'FSI', parse: referenceParse('Faculté', faculties) } } as ColumnDef<Course>]
            : [])
    ];
}

/**
 * Catalogue des cours d'une faculté, d'un programme ou d'une promotion (filtres de l'API) ; la
 * recherche et les filtres se font ensuite dans le navigateur. Un clic sur la ligne ouvre la
 * fiche. La liste crée (dialogue ou import Excel) et duplique ; l'API ne supprime pas de cours.
 * Les cases servent à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-course-list',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        TableModule,
        ButtonModule,
        ConfirmDialogModule,
        ToastModule,
        DialogModule,
        InputTextModule,
        InputNumber,
        TextareaModule,
        SelectModule,
        IconFieldModule,
        InputIconModule,
        ContentSubtopbar,
        BulkActions,
        DataFilter,
        TableToolbar
    ],
    templateUrl: './course-list.html',
    styleUrl: './course-list.scss',
    providers: [MessageService, ConfirmationService],
    changeDetection: ChangeDetectionStrategy.OnPush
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
    private readonly confirmationService = inject(ConfirmationService);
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
    /** Copie en cours d'enregistrement : pas de double envoi. */
    readonly duplicating = signal<string | null>(null);
    /** Cours cochés ; vidé quand la recherche, les filtres ou le périmètre changent. */
    readonly selected = signal<Course[]>([]);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((course) => course.id));
        return ids.size ? this.list.rows().filter((course) => ids.has(course.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission(writeAuthorities('academic:course:create')));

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
        code: ['', [Validators.required, Validators.maxLength(COURSE_CODE_MAX)]],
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

    /** Import Excel, pour qui peut créer des cours : une ligne = un cours du catalogue. */
    readonly importConfig = computed<ImportConfig<Course> | null>(() => {
        if (!this.canCreate()) {
            return null;
        }
        const locked = this.scopedFacultyId();
        return {
            title: 'Importer des cours',
            templateName: 'cours',
            columns: courseImportColumns(this.faculties(), !locked),
            save: (record) =>
                firstValueFrom(
                    this.courseService.create(
                        toCoursePayload({
                            faculty_id: locked ?? (record['faculty_id'] as string),
                            code: String(record['code']),
                            name: String(record['name']),
                            description: String(record['description']),
                            credits: record['credits'] as number
                        })
                    )
                )
        };
    });

    constructor() {
        resetPageOnChange(this.list.query, this.table);
        // Précédent / Suivant de la fiche : dans l'ordre affiché, recherche et filtres compris.
        effect(() => {
            const rows = this.list.rows();
            untracked(() =>
                this.detailNavigation.setContext({
                    scope: this.navigationScope,
                    listRoute: ['/academic/courses'],
                    page: 0,
                    size: rows.length,
                    totalElements: rows.length,
                    totalPages: 1,
                    items: rows.map((course) => ({ id: course.id, label: course.name })),
                    filters: { programLevelId: this.selectedProgramLevelId() }
                })
            );
        });
        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list.query();
            untracked(() => this.selected.set([]));
        });
    }

    isInvalid(name: keyof typeof this.form.controls): boolean {
        const control = this.form.controls[name];
        return control.invalid && (control.touched || control.dirty);
    }

    /**
     * Duplique un cours : mêmes faculté, nom, description et crédits, code suivi de « -COPIE ». Les
     * rattachements aux UE et les intervenants ne sont pas copiés.
     */
    confirmDuplicate(course: Course): void {
        if (this.duplicating()) {
            return;
        }
        const code = copyCode(course.code, this.courses().map((item) => item.code));
        this.confirmationService.confirm({
            header: 'Dupliquer un cours',
            message: `Dupliquer ${course.code} ? Un nouveau cours sera créé avec les mêmes informations, sous le code ${code}. Les UE et les intervenants ne sont pas copiés.`,
            icon: 'pi pi-copy',
            acceptLabel: 'Dupliquer',
            rejectLabel: 'Annuler',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.duplicate(course, code)
        });
    }

    private duplicate(course: Course, code: string): void {
        const draft: CourseDraft = {
            faculty_id: course.faculty_id ?? this.scopedFacultyId() ?? this.selectedFacultyId(),
            code,
            name: course.name,
            description: course.description,
            credits: course.credits
        };
        this.duplicating.set(course.id);
        this.courseService.create(toCoursePayload(draft)).subscribe({
            next: (copy) => {
                this.duplicating.set(null);
                this.load();
                this.showSuccess(`${course.code} dupliqué : ${copy.code}.`);
            },
            error: (error: HttpErrorResponse) => {
                this.duplicating.set(null);
                if (error.status === 409) {
                    // Code déjà pris : le dialogue prérempli permet d'en choisir un autre.
                    this.showError(`Un cours porte déjà le code ${code}. Choisissez un autre code.`);
                    this.openCreateDialog(draft);
                    return;
                }
                this.showError(apiErrorMessage(error, 'Impossible de dupliquer le cours.'));
            }
        });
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
        this.selected.set([]);
        this.loadPrograms(facultyId);
        this.load();
    }

    onProgramFilterChange(programId: string | null): void {
        this.selectedProgramId.set(programId);
        this.selectedProgramLevelId.set(null);
        this.courses.set([]);
        this.selected.set([]);
        this.load();
    }

    onProgramLevelFilterChange(programLevelId: string | null): void {
        this.selectedProgramLevelId.set(programLevelId);
        this.selected.set([]);
        this.load();
    }

    openDetail(course: Course): void {
        void this.router.navigate(['/academic/courses', course.id]);
    }

    /** Titre du dialogue : « Nouveau cours », ou « Dupliquer … » quand il est prérempli par une copie refusée. */
    readonly dialogTitle = signal('Nouveau cours');

    openCreateDialog(draft?: CourseDraft): void {
        this.dialogTitle.set(draft ? `Dupliquer ${draft.name}` : 'Nouveau cours');
        this.form.reset(
            draft ?? {
                faculty_id: this.scopedFacultyId() ?? this.selectedFacultyId(),
                code: '',
                name: '',
                description: '',
                credits: 1
            },
            { emitEvent: false }
        );
        if (draft) {
            this.form.controls.code.markAsTouched();
        }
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
            .create(toCoursePayload(raw))
            .subscribe({
                next: (course) => {
                    this.saving.set(false);
                    this.dialogVisible.set(false);
                    this.load();
                    this.showSuccess(`Cours ${course.code} créé.`);
                },
                error: (error: HttpErrorResponse) => {
                    this.saving.set(false);
                    this.showError(
                        apiErrorMessage(error, error.status === 409 ? `Un cours porte déjà le code ${raw.code.trim()}.` : 'Impossible d’enregistrer le cours.')
                    );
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
                    next: (courses) => this.afterCourses(courses),
                    error: (error: HttpErrorResponse) => this.onLoadError(error)
                });
                return;
            }

            this.courses.set([]);
            return;
        }

        this.loading.set(true);
        this.courseService.getByProgramLevel(programLevelId).subscribe({
            next: (courses) => this.afterCourses(courses),
            error: (error: HttpErrorResponse) => this.onLoadError(error)
        });
    }

    private afterCourses(courses: Course[]): void {
        const sorted = [...courses].sort((a, b) => a.code.localeCompare(b.code));
        this.courses.set(sorted);
        this.selected.set([]);
        this.loading.set(false);
    }

    private onLoadError(error: HttpErrorResponse): void {
        this.courses.set([]);
        this.selected.set([]);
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
