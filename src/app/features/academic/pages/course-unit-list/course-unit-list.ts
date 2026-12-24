import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { Observable, firstValueFrom, map, of, switchMap } from 'rxjs';
import { FacultyScopeService } from '@/app/core/auth/services/faculty-scope.service';
import { writeAuthorities } from '@/app/core/permissions/permission-scope';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { ImportConfig } from '@/app/shared/import/import.model';
import { referenceParse } from '@/app/shared/import/reference-parse';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { copyCode } from '@/app/shared/utils/copy-code';
import { CourseUnit, CourseUnitDetail, CreateCourseUnitRequest, KnowledgeSkillsBloc, UE_BLOC_OPTIONS, blocLabel } from '../../models/course-unit.model';
import { Faculty } from '../../models/faculty.model';
import { Program } from '../../models/program.model';
import { CourseUnitService } from '../../services/course-unit.service';
import { FacultyService } from '../../services/faculty.service';
import { ProgramService } from '../../services/program.service';
import { levelLabel } from '../../utils/promotion-label';

/**
 * Une ligne de la liste : une UE du catalogue de la faculté, ou une UE du curriculum de la
 * promotion choisie (avec alors son bloc, ses cours et leurs crédits dans cette promotion).
 */
export interface CourseUnitRow {
    id: string;
    code: string;
    /** Promotions où l'UE est inscrite, en clair ; mode catalogue. */
    promotions: string;
    /** Mode promotion. */
    bloc: KnowledgeSkillsBloc | null;
    courseCount: number | null;
    credits: number | null;
}

const CODE_COLUMN: ColumnDef<CourseUnitRow> = { key: 'code', label: 'Code', type: 'text', value: (row) => row.code, searchable: true, hideable: false };

/** Colonnes du catalogue d'une faculté (aucun niveau choisi). */
export const COURSE_UNIT_CATALOGUE_COLUMNS: ColumnDef<CourseUnitRow>[] = [
    CODE_COLUMN,
    { key: 'promotions', label: 'Promotions', type: 'text', value: (row) => row.promotions, format: (row) => row.promotions || 'Aucune promotion', searchable: true, exportWidth: 3 }
];

/** Colonnes du curriculum d'une promotion (un niveau choisi). */
export const COURSE_UNIT_PROMOTION_COLUMNS: ColumnDef<CourseUnitRow>[] = [
    CODE_COLUMN,
    { key: 'bloc', label: 'Bloc', type: 'enum', value: (row) => row.bloc, options: UE_BLOC_OPTIONS.map((option) => ({ label: option.label, value: option.value })) },
    { key: 'courseCount', label: 'Cours', type: 'number', value: (row) => row.courseCount },
    { key: 'credits', label: 'Crédits', type: 'number', value: (row) => row.credits }
];

/** Colonnes du modèle d'import ; la faculté est absente pour un compte limité à la sienne. */
export function courseUnitImportColumns(faculties: readonly Faculty[], withFaculty: boolean): ColumnDef<CourseUnitRow>[] {
    return [
        { ...CODE_COLUMN, import: { required: true, example: 'UE-INFO-01' } },
        ...(withFaculty
            ? [
                  {
                      key: 'faculty_id',
                      label: 'Faculté',
                      type: 'text',
                      value: () => null,
                      import: { required: true, example: faculties[0]?.code ?? 'FSI', parse: referenceParse('Faculté', faculties) }
                  } as ColumnDef<CourseUnitRow>
              ]
            : [])
    ];
}

/** Le corps de `POST /course-units`, construit au même endroit pour le formulaire, l'import et la duplication. */
export function toCourseUnitPayload(source: { code: string; faculty_id: string }): CreateCourseUnitRequest {
    return { code: source.code.trim(), faculty_id: source.faculty_id };
}

/**
 * Les UE d'une faculté (catalogue) ou d'une promotion (curriculum, dès qu'un niveau est choisi),
 * filtrées dans le navigateur. Chaque mode a ses colonnes et son propre état de recherche. Un clic
 * sur la ligne ouvre la fiche. La liste crée (dialogue ou import Excel), duplique directement
 * (code suivi de « -COPIE ») et supprime par lot les UE cochées.
 */
@Component({
    selector: 'app-course-unit-list',
    standalone: true,
    imports: [FormsModule, ReactiveFormsModule, TableModule, ButtonModule, ToastModule, ConfirmDialogModule, DialogModule, InputTextModule, SelectModule, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './course-unit-list.html',
    styleUrl: './course-unit-list.scss',
    providers: [MessageService, ConfirmationService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class CourseUnitListPage implements OnInit {
    private readonly courseUnitService = inject(CourseUnitService);
    private readonly facultyService = inject(FacultyService);
    private readonly programService = inject(ProgramService);
    private readonly router = inject(Router);
    private readonly messageService = inject(MessageService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly permissionService = inject(PermissionService);
    private readonly detailNavigation = inject(DetailNavigationService);
    private readonly fb = inject(FormBuilder);
    private readonly facultyScope = inject(FacultyScopeService);
    private readonly navigationScope = 'academic.course-units';
    readonly facultyLocked = computed(() => this.facultyScope.isScopedFor('academic:course-unit:read'));

    readonly units = signal<CourseUnitRow[]>([]);
    readonly faculties = signal<Faculty[]>([]);
    readonly programs = signal<Program[]>([]);
    readonly selectedFacultyId = signal<string | null>(null);
    readonly selectedProgramId = signal<string | null>(null);
    readonly selectedProgramLevelId = signal<string | null>(null);
    readonly scopedFacultyId = signal<string | null>(null);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);
    readonly editingId = signal<string | null>(null);
    /** Bloc de l'UE en cours de modification, pour ne changer le curriculum que s'il a bougé. */
    private editingBloc: KnowledgeSkillsBloc | null = null;

    readonly blocOptions = UE_BLOC_OPTIONS;

    /** Liste par promotion (bloc, cours, crédits) dès qu'un niveau est choisi ; sinon catalogue. */
    readonly promotionMode = computed(() => !!this.selectedProgramLevelId());

    /** Un état par mode : changer de mode retrouve ses colonnes, sa recherche et ses filtres. */
    readonly catalogueList = listState(COURSE_UNIT_CATALOGUE_COLUMNS, this.units);
    readonly promotionList = listState(COURSE_UNIT_PROMOTION_COLUMNS, this.units);
    readonly list = computed(() => (this.promotionMode() ? this.promotionList : this.catalogueList));
    readonly storageKey = computed(() => (this.promotionMode() ? 'academic.course-units.promotion' : 'academic.course-units'));
    private readonly table = viewChild(Table);

    /** UE cochées ; vidé quand la recherche, les filtres, la faculté, le programme ou le niveau changent, et après chaque rechargement. */
    readonly selected = signal<CourseUnitRow[]>([]);
    readonly deleting = signal(false);
    /** Identifiant de l'UE en cours de duplication : son bouton tourne, pas de double envoi. */
    readonly duplicating = signal<string | null>(null);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const rows = this.list().rows();
        const ids = new Set(this.selected().map((unit) => unit.id));
        return ids.size ? rows.filter((unit) => ids.has(unit.id)) : rows;
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list().rows().length } : null));

    readonly canCreate = computed(() => this.permissionService.canWrite('academic:course-unit:create'));
    readonly canUpdate = computed(() => this.permissionService.canWrite('academic:course-unit:update'));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: writeAuthorities('academic:course-unit:delete'), mode: 'any', command: () => this.confirmDeleteSelected() }
        ])
    );

    /** Import Excel, pour qui peut créer des UE : une ligne = une UE au catalogue d'une faculté. */
    readonly importConfig = computed<ImportConfig<CourseUnitRow> | null>(() => {
        if (!this.canCreate()) {
            return null;
        }
        const locked = this.scopedFacultyId();
        return {
            title: 'Importer des UE',
            templateName: 'ue',
            columns: courseUnitImportColumns(this.faculties(), !locked),
            save: (record) =>
                firstValueFrom(
                    this.courseUnitService.create(
                        toCourseUnitPayload({ code: String(record['code']), faculty_id: (locked ?? record['faculty_id']) as string })
                    )
                )
        };
    });

    readonly dialogTitle = computed(() => (this.editingId() ? 'Modifier l’UE' : 'Nouvelle UE'));

    readonly emptyMessage = computed(() => (this.selectedFacultyId() ? 'Aucune UE.' : 'Choisissez une faculté.'));

    /** En modification, le bloc ne se change que pour la promotion affichée. */
    readonly editingInPromotion = computed(() => !!this.editingId() && this.promotionMode());

    readonly facultyOptions = computed(() => this.faculties().map((faculty) => ({ label: faculty.name, value: faculty.id })));

    readonly programOptions = computed(() => this.programs().map((program) => ({ label: program.name, value: program.id })));

    readonly programLevelOptions = computed(() => this.toLevelOptions(this.selectedProgramId()));

    /**
     * Création : les seuls champs de `POST /course-units` (faculté, code). L'inscription dans une
     * promotion se fait depuis la fiche de l'UE. Modification depuis une promotion : le code et
     * le bloc dans cette promotion.
     */
    readonly form = this.fb.nonNullable.group({
        faculty_id: [null as string | null, Validators.required],
        code: ['', Validators.required],
        knowledge_skills_bloc: [null as KnowledgeSkillsBloc | null]
    });

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouvelle UE',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: writeAuthorities('academic:course-unit:create')
        }
    ]);

    constructor() {
        resetPageOnChange(this.catalogueList.query, this.table);
        resetPageOnChange(this.promotionList.query, this.table);
        // Fiche précédente / suivante : dans l'ordre affiché, recherche et filtres compris.
        effect(() => {
            const rows = this.list().rows();
            untracked(() =>
                this.detailNavigation.setContext({
                    scope: this.navigationScope,
                    listRoute: ['/academic/course-units'],
                    page: 0,
                    size: rows.length,
                    totalElements: rows.length,
                    totalPages: 1,
                    items: rows.map((unit) => ({ id: unit.id, label: unit.code }))
                })
            );
        });
        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list().query();
            untracked(() => this.selected.set([]));
        });
    }

    ngOnInit(): void {
        const locked = this.facultyScope.scopedIdFor('academic:course-unit:read');
        if (locked) {
            this.scopedFacultyId.set(locked);
            this.selectedFacultyId.set(locked);
            this.form.controls.faculty_id.disable({ emitEvent: false });
            this.facultyService.getById(locked).subscribe({
                next: (faculty) => this.faculties.set([faculty]),
                error: () => void this.router.navigate(['/notfound'])
            });
            this.loadPrograms(locked, () => this.load());
            return;
        }

        this.facultyService.getAll().subscribe({
            next: (faculties) => this.faculties.set([...faculties].sort((a, b) => a.name.localeCompare(b.name, 'fr')))
        });
        const working = this.facultyScope.workingFacultyId();
        if (working) {
            this.onFacultyFilterChange(working);
        }
    }

    private syncBlocValidator(): void {
        const required = this.editingInPromotion();
        this.form.controls.knowledge_skills_bloc.setValidators(required ? Validators.required : null);
        this.form.controls.knowledge_skills_bloc.updateValueAndValidity({ emitEvent: false });
    }

    onFacultyFilterChange(facultyId: string | null): void {
        if (!this.facultyLocked()) {
            this.facultyScope.rememberFaculty(facultyId);
        }
        this.selectedFacultyId.set(facultyId);
        this.selectedProgramId.set(null);
        this.selectedProgramLevelId.set(null);
        this.units.set([]);
        this.selected.set([]);
        this.loadPrograms(facultyId, () => this.load());
    }

    onProgramFilterChange(programId: string | null): void {
        this.selectedProgramId.set(programId);
        this.selectedProgramLevelId.set(null);
        this.load();
    }

    onProgramLevelFilterChange(programLevelId: string | null): void {
        this.selectedProgramLevelId.set(programLevelId);
        this.load();
    }

    openDetail(unit: CourseUnitRow): void {
        const promotion = this.selectedProgramLevelId();
        void this.router.navigate(['/academic/course-units', unit.id], promotion ? { queryParams: { promotion } } : {});
    }

    openCreateDialog(): void {
        this.editingId.set(null);
        this.editingBloc = null;
        this.enableFaculty();
        this.form.reset({ faculty_id: this.scopedFacultyId() ?? this.selectedFacultyId(), code: '', knowledge_skills_bloc: null }, { emitEvent: false });
        this.syncBlocValidator();
        this.dialogVisible.set(true);
    }

    openEditDialog(unit: CourseUnitRow): void {
        this.editingId.set(unit.id);
        this.editingBloc = unit.bloc;
        this.form.reset({ faculty_id: this.selectedFacultyId(), code: unit.code, knowledge_skills_bloc: unit.bloc }, { emitEvent: false });
        this.syncBlocValidator();
        // La faculté d'une UE ne change pas (`PUT /course-units/{id}` ne prend que le code).
        this.form.controls.faculty_id.disable({ emitEvent: false });
        this.dialogVisible.set(true);
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
        this.editingId.set(null);
        this.enableFaculty();
    }

    isInvalid(controlName: 'faculty_id' | 'code' | 'knowledge_skills_bloc'): boolean {
        const control = this.form.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const raw = this.form.getRawValue();
        const code = raw.code.trim();
        const bloc = raw.knowledge_skills_bloc;
        const programLevelId = this.selectedProgramLevelId();
        const editingId = this.editingId();
        this.saving.set(true);

        const request$: Observable<string> = editingId
            ? this.courseUnitService.update(editingId, { code }).pipe(
                  switchMap((unit) =>
                      !programLevelId || !bloc || bloc === this.editingBloc
                          ? of(unit.code)
                          : this.courseUnitService.changeBloc(editingId, programLevelId, bloc).pipe(map(() => unit.code))
                  )
              )
            : this.courseUnitService.create(toCourseUnitPayload({ code, faculty_id: raw.faculty_id as string })).pipe(map((unit) => unit.code));

        request$.subscribe({
            next: (savedCode) => {
                this.saving.set(false);
                this.dialogVisible.set(false);
                this.editingId.set(null);
                this.enableFaculty();
                this.load();
                this.showSuccess(editingId ? `UE ${savedCode} modifiée.` : `UE ${savedCode} créée.`);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Une UE porte déjà le code ${code}.` : 'Impossible d’enregistrer l’UE.'));
            }
        });
    }

    /**
     * Copie directe, sans fenêtre : même faculté, code suivi de « -COPIE » (« -COPIE2 »… s'il est
     * pris). Les inscriptions en promotion et les cours rattachés ne sont pas copiés.
     */
    duplicate(unit: CourseUnitRow): void {
        const facultyId = this.scopedFacultyId() ?? this.selectedFacultyId();
        if (this.duplicating() || !facultyId) {
            return;
        }
        const code = copyCode(unit.code, this.units().map((item) => item.code));
        this.duplicating.set(unit.id);
        this.courseUnitService.create(toCourseUnitPayload({ code, faculty_id: facultyId })).subscribe({
            next: (copy) => {
                this.duplicating.set(null);
                this.load();
                this.showSuccess(`${unit.code} dupliquée : ${copy.code}.`);
            },
            error: (error: HttpErrorResponse) => {
                this.duplicating.set(null);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Une UE porte déjà le code ${code}.` : 'Impossible de dupliquer l’UE.'));
            }
        });
    }

    confirmDeleteSelected(): void {
        const rows = this.selected();
        if (!rows.length || this.deleting()) {
            return;
        }
        const count = rows.length;
        this.confirmationService.confirm({
            header: count > 1 ? `Supprimer ${count} UE` : 'Supprimer une UE',
            message: `Supprimer ${count > 1 ? `${count} UE` : 'l’UE'} : ${bulkNames(rows.map((row) => row.code))} ? Elles sont retirées du catalogue et de toutes les promotions.`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(rows)
        });
    }

    private async deleteSelected(rows: CourseUnitRow[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.courseUnitService.delete(row.id)));
        this.deleting.set(false);
        const done = outcome.succeeded.length;
        const deleted = `${done} supprimée${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Cette UE est encore utilisée.', 'Impossible de supprimer l’UE.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.code} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }

    private enableFaculty(): void {
        if (!this.scopedFacultyId()) {
            this.form.controls.faculty_id.enable({ emitEvent: false });
        }
    }

    blocLabel(bloc: string | null): string {
        return blocLabel(bloc);
    }

    private toLevelOptions(programId: string | null): { label: string; value: string }[] {
        const program = this.programs().find((item) => item.id === programId);
        return (program?.levels ?? []).map((item) => ({ label: levelLabel(item.level), value: item.id }));
    }

    private loadPrograms(facultyId: string | null, then?: () => void): void {
        if (!facultyId) {
            this.programs.set([]);
            then?.();
            return;
        }

        this.programService.getByFaculty(facultyId).subscribe({
            next: (programs) => {
                this.programs.set(programs);
                then?.();
            },
            error: () => {
                this.programs.set([]);
                then?.();
            }
        });
    }

    /** « Programme L1 » pour chaque promotion de la faculté. */
    private promotionLabels(): Map<string, string> {
        const labels = new Map<string, string>();
        for (const program of this.programs()) {
            for (const level of program.levels ?? []) {
                labels.set(level.id, `${program.name} ${levelLabel(level.level)}`);
            }
        }
        return labels;
    }

    private toCatalogueRow(unit: CourseUnitDetail, labels: Map<string, string>): CourseUnitRow {
        const promotions = (unit.curriculum ?? []).map((entry) => labels.get(entry.program_level_id) ?? '').filter(Boolean);
        return { id: unit.id, code: unit.code, promotions: promotions.sort().join(', '), bloc: null, courseCount: null, credits: null };
    }

    private toPromotionRow(unit: CourseUnit): CourseUnitRow {
        const courses = unit.courses ?? [];
        return {
            id: unit.id,
            code: unit.code,
            promotions: '',
            bloc: unit.knowledge_skills_bloc,
            courseCount: courses.length,
            credits: courses.reduce((total, course) => total + (course.credits ?? 0), 0)
        };
    }

    /** Actualiser : recharge le catalogue de la faculté, ou le curriculum de la promotion choisie. */
    load(): void {
        const programLevelId = this.selectedProgramLevelId();
        const facultyId = this.selectedFacultyId();
        this.selected.set([]);

        if (!programLevelId && !facultyId) {
            this.units.set([]);
            return;
        }

        const rows$: Observable<CourseUnitRow[]> = programLevelId
            ? this.courseUnitService.getByProgramLevel(programLevelId).pipe(map((units) => units.map((unit) => this.toPromotionRow(unit))))
            : this.courseUnitService.getCatalogue(facultyId as string).pipe(
                  map((units) => {
                      const labels = this.promotionLabels();
                      return units.map((unit) => this.toCatalogueRow(unit, labels));
                  })
              );

        this.loading.set(true);
        rows$.subscribe({
            next: (units) => {
                this.units.set([...units].sort((a, b) => a.code.localeCompare(b.code, 'fr')));
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.units.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les UE.'));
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
