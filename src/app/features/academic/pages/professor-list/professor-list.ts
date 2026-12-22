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
import { DatePicker } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom, forkJoin, map } from 'rxjs';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { Faculty } from '../../models/faculty.model';
import {
    PROFESSOR_GENDER_OPTIONS,
    PROFESSOR_MARITAL_STATUS_OPTIONS,
    Professor,
    ProfessorGender,
    ProfessorMaritalStatus,
    ProfessorRequest,
    professorDisplayName
} from '../../models/professor.model';
import { ProfessorGrade } from '../../models/professor-grade.model';
import { FacultyService } from '../../services/faculty.service';
import { ProfessorGradeService } from '../../services/professor-grade.service';
import { ProfessorService } from '../../services/professor.service';
import { blankToNull, toApiDate } from '../../utils/academic-date';
import { FacultyScopeService } from '@/app/core/auth/services/faculty-scope.service';
import { readableApiText } from '@/app/shared/http/readable-api-text';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { ImportConfig } from '@/app/shared/import/import.model';
import { referenceParse } from '@/app/shared/import/reference-parse';
import { AcademicPermission } from '../../permissions/permission.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';

export interface ProfessorRow extends Professor {
    display_name: string;
    grade_label: string;
}

/** Les colonnes des professeurs : affichage, recherche, filtres, impression et export. */
export const PROFESSOR_COLUMNS: ColumnDef<ProfessorRow>[] = [
    { key: 'name', label: 'Nom', type: 'text', value: (row) => row.display_name, searchable: true, hideable: false, exportWidth: 2 },
    // Le grade regroupe le tableau : on le filtre par valeurs à cocher.
    { key: 'grade', label: 'Grade', type: 'text', value: (row) => row.grade_label },
    { key: 'email', label: 'E-mail', type: 'text', value: (row) => row.email, searchable: true, exportWidth: 2 },
    { key: 'faculty', label: 'Faculté', type: 'text', value: (row) => row.faculty_name, apiKey: 'faculty_id', exportWidth: 2 },
    { key: 'matricule', label: 'Matricule', type: 'text', value: (row) => row.matricule, searchable: true },
    { key: 'phone', label: 'Téléphone', type: 'text', value: (row) => row.phone, visible: false }
];

/** Ce que saisit le formulaire de création ou une ligne importée. */
export interface ProfessorDraft {
    faculty_id: string | null;
    professor_grade_id: string | null;
    first_name: string;
    last_name: string;
    middle_name?: string | null;
    gender: ProfessorGender;
    birth_date?: Date | string | null;
    birth_place?: string | null;
    marital_status?: ProfessorMaritalStatus | null;
    nationality?: string | null;
    email?: string | null;
    phone?: string | null;
    matricule?: string | null;
}

/**
 * Le corps de `POST /professors`, construit au même endroit pour le formulaire et l'import :
 * textes sans espaces autour, champs vides envoyés à `null`, date au format de l'API.
 */
export function toProfessorPayload(draft: ProfessorDraft): ProfessorRequest {
    return {
        faculty_id: draft.faculty_id as string,
        professor_grade_id: draft.professor_grade_id as string,
        first_name: draft.first_name.trim(),
        last_name: draft.last_name.trim(),
        middle_name: blankToNull(draft.middle_name),
        gender: draft.gender,
        birth_date: toApiDate(draft.birth_date),
        birth_place: blankToNull(draft.birth_place),
        marital_status: draft.marital_status ?? null,
        nationality: blankToNull(draft.nationality),
        email: blankToNull(draft.email),
        phone: blankToNull(draft.phone),
        matricule: blankToNull(draft.matricule)
    };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/**
 * Colonnes du modèle d'import. Grade et faculté sont reconnus par leur code ou leur nom ; la
 * faculté est absente pour un compte limité à la sienne (elle est imposée).
 */
export function professorImportColumns(
    grades: readonly ProfessorGrade[],
    faculties: readonly { id: string; code: string; name: string }[],
    withFaculty: boolean
): ColumnDef<ProfessorRow>[] {
    const text = (key: keyof ProfessorRow, label: string, example: string, required = false): ColumnDef<ProfessorRow> => ({
        key,
        label,
        type: 'text',
        value: (row) => (row[key] as string | null | undefined) ?? null,
        import: { required, example }
    });
    return [
        text('last_name', 'Nom', 'Bagula', true),
        text('first_name', 'Prénom', 'Antoine', true),
        text('middle_name', 'Postnom', ''),
        {
            key: 'gender',
            label: 'Genre',
            type: 'enum',
            value: (row) => row.gender ?? null,
            options: PROFESSOR_GENDER_OPTIONS.map((option) => ({ label: option.label, value: option.value })),
            import: { required: true, example: 'Masculin' }
        },
        { key: 'professor_grade_id', label: 'Grade', type: 'text', value: (row) => row.grade_label, import: { required: true, example: grades[0]?.code ?? 'PO', parse: referenceParse('Grade', grades) } },
        ...(withFaculty
            ? [{ key: 'faculty_id', label: 'Faculté', type: 'text', value: (row: ProfessorRow) => row.faculty_name ?? null, import: { required: true, example: faculties[0]?.code ?? 'FSI', parse: referenceParse('Faculté', faculties) } } as ColumnDef<ProfessorRow>]
            : []),
        {
            key: 'email',
            label: 'E-mail',
            type: 'text',
            value: (row) => row.email ?? null,
            import: {
                required: true,
                example: 'antoine.bagula@unhorizon.org',
                parse: (value) => (EMAIL_PATTERN.test(value) ? { value: value.toLowerCase() } : { error: `E-mail invalide : « ${value} ».` })
            }
        },
        text('matricule', 'Matricule', ''),
        text('phone', 'Téléphone', ''),
        text('nationality', 'Nationalité', 'Congolaise')
    ];
}

/**
 * Corps enseignant, regroupé par grade. Tout est chargé puis filtré dans le navigateur ; un clic
 * sur la ligne ouvre la fiche (modification et suppression d'un professeur). La liste crée
 * (dialogue ou import Excel) et supprime par lot les professeurs cochés ; les cases servent aussi
 * à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-professor-list',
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
        IconFieldModule,
        InputIconModule,
        SelectModule,
        DatePicker,
        ContentSubtopbar,
        BulkActions,
        DataFilter,
        TableToolbar
    ],
    templateUrl: './professor-list.html',
    styleUrl: './professor-list.scss',
    providers: [MessageService, ConfirmationService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProfessorListPage implements OnInit {
    private readonly professorService = inject(ProfessorService);
    private readonly professorGradeService = inject(ProfessorGradeService);
    private readonly facultyService = inject(FacultyService);
    private readonly router = inject(Router);
    private readonly messageService = inject(MessageService);
    private readonly fb = inject(FormBuilder);
    private readonly detailNavigation = inject(DetailNavigationService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly permissionService = inject(PermissionService);
    private readonly navigationScope = 'academic.professors';

    readonly professors = signal<Professor[]>([]);
    readonly grades = signal<ProfessorGrade[]>([]);
    readonly faculties = signal<Faculty[]>([]);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);
    /** Faculté choisie (portée all) : vide, tous les professeurs. */
    readonly selectedFacultyId = signal<string | null>(null);

    readonly genderOptions = PROFESSOR_GENDER_OPTIONS;
    readonly maritalStatusOptions = PROFESSOR_MARITAL_STATUS_OPTIONS;

    readonly facultyOptions = computed(() =>
        this.faculties().map((faculty) => ({
            label: faculty.name,
            value: faculty.id
        }))
    );

    readonly gradeOptions = computed(() =>
        this.grades().map((grade) => ({
            label: `${grade.code} — ${grade.name}`,
            value: grade.id
        }))
    );

    readonly rows = computed<ProfessorRow[]>(() => {
        const gradeById = new Map(this.grades().map((grade) => [grade.id, grade]));
        const facultyById = new Map(this.faculties().map((faculty) => [faculty.id, faculty]));

        const facultyId = this.selectedFacultyId();
        return this.professors()
            .filter((professor) => !facultyId || professor.faculty_id === facultyId)
            .map((professor) => ({
                ...professor,
                faculty_name: professor.faculty_name || facultyById.get(professor.faculty_id)?.name,
                display_name: professorDisplayName(professor),
                grade_label:
                    professor.professor_grade_name ||
                    gradeById.get(professor.professor_grade_id ?? '')?.name ||
                    'Sans grade'
            }))
            .sort(
                (left, right) =>
                    left.grade_label.localeCompare(right.grade_label) ||
                    left.display_name.localeCompare(right.display_name)
            );
    });

    readonly form = this.fb.nonNullable.group({
        faculty_id: [null as string | null, Validators.required],
        professor_grade_id: [null as string | null, Validators.required],
        first_name: ['', Validators.required],
        last_name: ['', Validators.required],
        middle_name: [''],
        gender: ['MALE' as ProfessorGender, Validators.required],
        birth_date: [null as Date | string | null],
        birth_place: [''],
        marital_status: [null as ProfessorMaritalStatus | null],
        nationality: [''],
        email: ['', [Validators.required, Validators.email]],
        phone: [''],
        matricule: ['']
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouveau professeur',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: writeAuthorities('academic:professor:create'),
            mode: 'any'
        }
    ]);

    private readonly facultyScope = inject(FacultyScopeService);

    readonly facultyLocked = computed(() => this.facultyScope.isScopedFor('academic:professor:read'));

    private load(): void {
        this.loading.set(true);
        const locked = this.facultyScope.scopedIdFor('academic:professor:read');
        if (!locked) {
            this.selectedFacultyId.set(this.facultyScope.workingFacultyId());
        }

        forkJoin({
            professors: locked
                ? this.professorService.getByFaculty(locked)
                : this.professorService.getAll(),
            grades: this.professorGradeService.getAll(),
            faculties: locked
                ? this.facultyService.getById(locked).pipe(map((faculty) => [faculty]))
                : this.facultyService.getAll()
        }).subscribe({
            next: ({ professors, grades, faculties }) => {
                const sortedGrades = [...grades].sort((a, b) => a.name.localeCompare(b.name));
                this.grades.set(sortedGrades);
                this.faculties.set([...faculties].sort((a, b) => a.name.localeCompare(b.name)));
                this.professors.set(professors);
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.professors.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les professeurs.'));
            }
        });
    }

    onFacultyFilterChange(facultyId: string | null): void {
        this.facultyScope.rememberFaculty(facultyId);
        this.selectedFacultyId.set(facultyId);
        this.selected.set([]);
    }

    /** Précédent / suivant de la fiche suivent la liste affichée (recherche, filtres et faculté compris). */
    private setNavigation(rows: readonly ProfessorRow[]): void {
        this.detailNavigation.setContext({
            scope: this.navigationScope,
            listRoute: ['/academic/professors'],
            page: 0,
            size: rows.length,
            totalElements: rows.length,
            totalPages: 1,
            items: rows.map((row) => ({
                id: row.id,
                label: row.display_name
            }))
        });
    }

    openCreateDialog(): void {
        this.form.reset({
            faculty_id: this.facultyScope.scopedIdFor('academic:professor:read') ?? this.selectedFacultyId(),
            professor_grade_id: null,
            first_name: '',
            last_name: '',
            middle_name: '',
            gender: 'MALE',
            birth_date: null,
            birth_place: '',
            marital_status: null,
            nationality: '',
            email: '',
            phone: '',
            matricule: ''
        });
        if (this.facultyLocked()) {
            this.form.controls.faculty_id.disable({ emitEvent: false });
        } else {
            this.form.controls.faculty_id.enable({ emitEvent: false });
        }
        this.dialogVisible.set(true);
    }

    /** Recherche, filtres et colonnes affichées. */
    readonly list = listState(PROFESSOR_COLUMNS, this.rows);
    private readonly table = viewChild(Table);

    /** Professeurs cochés ; vidé quand la recherche, les filtres ou la faculté changent, et après chaque rechargement. */
    readonly selected = signal<ProfessorRow[]>([]);
    readonly deleting = signal(false);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((row) => row.id));
        return ids.size ? this.list.rows().filter((row) => ids.has(row.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: [AcademicPermission.ProfessorDeleteAll], command: () => this.confirmDeleteSelected() }
        ])
    );

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission(writeAuthorities('academic:professor:create')));

    /** Import Excel, pour qui peut créer des professeurs : une ligne = un professeur. */
    readonly importConfig = computed<ImportConfig<ProfessorRow> | null>(() => {
        if (!this.canCreate()) {
            return null;
        }
        const locked = this.facultyScope.scopedIdFor('academic:professor:read');
        return {
            title: 'Importer des professeurs',
            templateName: 'professeurs',
            columns: professorImportColumns(this.grades(), this.faculties(), !locked),
            save: (record) =>
                firstValueFrom(
                    this.professorService.create(
                        toProfessorPayload({
                            faculty_id: locked ?? (record['faculty_id'] as string),
                            professor_grade_id: record['professor_grade_id'] as string,
                            first_name: String(record['first_name']),
                            last_name: String(record['last_name']),
                            middle_name: (record['middle_name'] as string | undefined) ?? null,
                            gender: record['gender'] as ProfessorGender,
                            email: (record['email'] as string | undefined) ?? null,
                            matricule: (record['matricule'] as string | undefined) ?? null,
                            phone: (record['phone'] as string | undefined) ?? null,
                            nationality: (record['nationality'] as string | undefined) ?? null
                        })
                    )
                )
        };
    });

    constructor() {
        resetPageOnChange(this.list.query, this.table);
        effect(() => {
            const rows = this.list.rows();
            untracked(() => this.setNavigation(rows));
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

    confirmDeleteSelected(): void {
        const rows = this.selected();
        if (!rows.length || this.deleting()) {
            return;
        }
        const count = rows.length;
        this.confirmationService.confirm({
            header: count > 1 ? `Supprimer ${count} professeurs` : 'Supprimer un professeur',
            message: `Supprimer ${count > 1 ? `${count} professeurs` : 'le professeur'} : ${bulkNames(rows.map((row) => row.display_name))} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(rows)
        });
    }

    private async deleteSelected(rows: ProfessorRow[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.professorService.delete(row.id)));
        this.deleting.set(false);
        const done = outcome.succeeded.length;
        const deleted = `${done} supprimé${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Ce professeur est encore utilisé.', 'Impossible de supprimer le professeur.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.display_name} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }

    ngOnInit(): void {
        this.load();
    }

    /** Actualiser : recharge les professeurs. */
    reload(): void {
        this.load();
    }

    openDetail(professor: ProfessorRow): void {
        void this.router.navigate(['/academic/professors', professor.id]);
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
        this.professorService
            .create(toProfessorPayload(raw))
            .subscribe({
                next: (professor) => {
                    this.saving.set(false);
                    this.dialogVisible.set(false);
                    this.load();
                    this.showSuccess(`${professorDisplayName(professor)} créé.`);
                },
                error: (error: HttpErrorResponse) => {
                    this.saving.set(false);
                    this.showError(
                        (readableApiText(error.error?.detail ?? '') || null) ??
                        (error.status === 409
                            ? 'Un professeur existe déjà avec cet e-mail.'
                            : 'Impossible d’enregistrer le professeur.')
                    );
                }
            });
    }


    private showSuccess(detail: string): void {
        this.messageService.add({ severity: 'success', summary: 'Succès', detail, life: 3000 });
    }

    private showError(detail: string): void {
        this.messageService.add({ severity: 'error', summary: 'Erreur', detail, life: 5000 });
    }
}
