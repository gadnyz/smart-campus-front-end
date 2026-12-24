import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { AbstractControl, FormBuilder, FormsModule, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DatePicker } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputNumber } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom } from 'rxjs';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef, ImportParse } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { readableApiText } from '@/app/shared/http/readable-api-text';
import { ImportConfig } from '@/app/shared/import/import.model';
import { referenceParse } from '@/app/shared/import/reference-parse';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { copyCode } from '@/app/shared/utils/copy-code';
import { AcademicYear } from '../../../models/academic-year.model';
import { Semester, SemesterRequest } from '../../../models/semester.model';
import { AcademicPermission } from '../../../permissions/permission.model';
import { AcademicYearService } from '../../../services/academic-year.service';
import { SemesterService } from '../../../services/semester.service';

/** Une ligne : le semestre et le libellé de son année, pour la recherche, les filtres et l'export. */
export interface SemesterRow extends Semester {
    year_label: string;
}

/** Ordre d'un semestre à l'import : un entier ≥ 1, comme dans le formulaire. */
const orderParse: ImportParse = (text) => {
    const order = Number(text);
    return Number.isInteger(order) && order >= 1 ? { value: order } : { error: `Ordre : un entier ≥ 1 est attendu (« ${text} »).` };
};

/** Les colonnes des semestres : affichage, recherche, filtres, impression et export. */
export const SEMESTER_COLUMNS: ColumnDef<SemesterRow>[] = [
    { key: 'code', label: 'Code', type: 'text', value: (row) => row.code, searchable: true, hideable: false },
    { key: 'name', label: 'Nom', type: 'text', value: (row) => row.name, searchable: true, exportWidth: 2 },
    { key: 'order', label: 'Ordre', type: 'number', value: (row) => row.semester_order },
    { key: 'year', label: 'Année', type: 'text', value: (row) => row.year_label },
    { key: 'start', label: 'Début', type: 'date', value: (row) => row.start_date },
    { key: 'end', label: 'Fin', type: 'date', value: (row) => row.end_date }
];

/** Colonnes du modèle d'import : l'année se désigne par son libellé (« 2026-2027 »). */
export function semesterImportColumns(years: readonly AcademicYear[]): ColumnDef<SemesterRow>[] {
    const references = years.map((year) => ({ id: year.id, code: year.label, name: year.label }));
    return [
        { ...SEMESTER_COLUMNS[0], import: { required: true, example: 'S1' } },
        { ...SEMESTER_COLUMNS[1], import: { required: true, example: 'Semestre 1' } },
        { ...SEMESTER_COLUMNS[2], import: { required: true, example: '1', parse: orderParse } },
        { ...SEMESTER_COLUMNS[3], key: 'academic_year_id', import: { required: true, example: years[0]?.label ?? '2026-2027', parse: referenceParse('Année', references) } },
        { ...SEMESTER_COLUMNS[4], import: { required: true, example: '15/10/2026' } },
        { ...SEMESTER_COLUMNS[5], import: { required: true, example: '15/03/2027' } }
    ];
}

/** Date du formulaire au format de l'API (`aaaa-mm-jj`). */
function toApiDate(date: Date): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

/** Le corps de `POST` et `PUT /semesters`, construit au même endroit pour le formulaire, l'import et la duplication. */
export function toSemesterPayload(source: {
    academic_year_id: string;
    code: string;
    name: string;
    semester_order: number;
    start_date: string | Date;
    end_date: string | Date;
}): SemesterRequest {
    const day = (value: string | Date) => (value instanceof Date ? toApiDate(value) : value.slice(0, 10));
    return {
        academic_year_id: source.academic_year_id,
        code: source.code.trim(),
        name: source.name.trim(),
        semester_order: source.semester_order,
        start_date: day(source.start_date),
        end_date: day(source.end_date)
    };
}

/**
 * Les semestres — onglet des Paramètres : la liste (filtrée par année par l'API, le reste dans le
 * navigateur), le dialogue de création/modification, l'import Excel, la duplication (directe, code
 * et nom suivis de « -COPIE ») et la suppression, unitaire ou groupée. Pas de fiche : pas de clic
 * sur la ligne. Les cases servent aussi à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-semesters',
    standalone: true,
    imports: [FormsModule, ReactiveFormsModule, TableModule, ButtonModule, ToastModule, ConfirmDialogModule, DialogModule, InputTextModule, InputNumber, SelectModule, DatePicker, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './semesters.html',
    styleUrl: './semesters.scss',
    providers: [ConfirmationService, MessageService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class SemestersPage implements OnInit {
    private readonly semesterService = inject(SemesterService);
    private readonly academicYearService = inject(AcademicYearService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);

    readonly years = signal<AcademicYear[]>([]);
    readonly semesters = signal<Semester[]>([]);
    /** Semestres avec le libellé de leur année, triés : année la plus récente, puis ordre, puis code. */
    readonly rows = computed<SemesterRow[]>(() => {
        const years = new Map(this.years().map((year) => [year.id, year]));
        return this.semesters()
            .map((semester) => ({ ...semester, year_label: years.get(semester.academic_year_id)?.label ?? '' }))
            .sort(
                (a, b) =>
                    (years.get(b.academic_year_id)?.start_date ?? '').localeCompare(years.get(a.academic_year_id)?.start_date ?? '') ||
                    a.semester_order - b.semester_order ||
                    a.code.localeCompare(b.code, 'fr')
            );
    });
    /** Recherche, filtres et colonnes affichées, filtrés dans le navigateur. */
    readonly list = listState(SEMESTER_COLUMNS, this.rows);
    private readonly table = viewChild(Table);
    readonly selectedYearId = signal<string | null>(null);
    readonly loading = signal(false);
    readonly saving = signal(false);
    readonly dialogVisible = signal(false);
    readonly editingId = signal<string | null>(null);

    /** Semestres cochés ; vidé quand la recherche, les filtres ou l'année changent, et après chaque rechargement. */
    readonly selected = signal<SemesterRow[]>([]);
    readonly deleting = signal(false);
    /** Identifiant du semestre en cours de duplication : son bouton tourne, pas de double envoi. */
    readonly duplicating = signal<string | null>(null);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((semester) => semester.id));
        return ids.size ? this.list.rows().filter((semester) => ids.has(semester.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly yearFilterOptions = computed(() => this.years().map((year) => ({ label: `${year.label}${year.status === 'ACTIVE' ? ' (active)' : ''}`, value: year.id })));

    readonly yearFormOptions = computed(() => this.years().map((year) => ({ label: year.label, value: year.id })));

    readonly dialogTitle = computed(() => (this.editingId() ? 'Modifier le semestre' : 'Nouveau semestre'));

    readonly canCreate = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.SemesterCreateAll]));
    readonly canUpdate = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.SemesterUpdateAll]));
    readonly canDelete = computed(() => this.permissionService.hasAnyPermission([AcademicPermission.SemesterDeleteAll]));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            { label: 'Supprimer', icon: 'pi pi-trash', severity: 'danger', permissions: [AcademicPermission.SemesterDeleteAll], command: () => this.confirmDeleteSelected() }
        ])
    );

    /** Import Excel, pour qui peut créer des semestres : une ligne = un semestre d'une année. */
    readonly importConfig = computed<ImportConfig<SemesterRow> | null>(() =>
        this.canCreate()
            ? {
                  title: 'Importer des semestres',
                  templateName: 'semestres',
                  columns: semesterImportColumns(this.years()),
                  save: (record) =>
                      firstValueFrom(
                          this.semesterService.create(
                              toSemesterPayload({
                                  academic_year_id: String(record['academic_year_id']),
                                  code: String(record['code']),
                                  name: String(record['name']),
                                  semester_order: Number(record['order']),
                                  start_date: String(record['start']),
                                  end_date: String(record['end'])
                              })
                          )
                      )
              }
            : null
    );

    readonly form = this.fb.nonNullable.group(
        {
            academic_year_id: [null as string | null, Validators.required],
            code: ['', Validators.required],
            name: ['', Validators.required],
            semester_order: [1 as number | null, [Validators.required, Validators.min(1)]],
            start_date: [null as Date | null, Validators.required],
            end_date: [null as Date | null, Validators.required]
        },
        { validators: SemestersPage.dateRangeValidator }
    );

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouveau semestre',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: [AcademicPermission.SemesterCreateAll],
            mode: 'any'
        }
    ]);

    constructor() {
        resetPageOnChange(this.list.query, this.table);
        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list.query();
            untracked(() => this.selected.set([]));
        });
    }

    ngOnInit(): void {
        this.academicYearService.getAll().subscribe({
            next: (years) => {
                this.years.set(years);
                this.load();
            },
            error: (error: HttpErrorResponse) => {
                this.showError(apiErrorMessage(error, 'Impossible de charger les années académiques.'));
            }
        });
    }

    onYearFilterChange(yearId: string | null): void {
        this.selectedYearId.set(yearId);
        this.load();
    }

    openCreateDialog(): void {
        this.editingId.set(null);
        this.form.reset({ academic_year_id: this.selectedYearId(), code: '', name: '', semester_order: 1, start_date: null, end_date: null });
        this.dialogVisible.set(true);
    }

    openEditDialog(semester: Semester): void {
        this.editingId.set(semester.id);
        this.form.reset({
            academic_year_id: semester.academic_year_id,
            code: semester.code,
            name: semester.name,
            semester_order: semester.semester_order,
            start_date: new Date(semester.start_date),
            end_date: new Date(semester.end_date)
        });
        this.dialogVisible.set(true);
    }

    closeDialog(): void {
        this.dialogVisible.set(false);
        this.editingId.set(null);
    }

    isInvalid(controlName: 'academic_year_id' | 'code' | 'name' | 'semester_order' | 'start_date' | 'end_date'): boolean {
        const control = this.form.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    submit(): void {
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }

        const raw = this.form.getRawValue();
        const payload = toSemesterPayload({
            academic_year_id: raw.academic_year_id as string,
            code: raw.code,
            name: raw.name,
            semester_order: raw.semester_order as number,
            start_date: raw.start_date as Date,
            end_date: raw.end_date as Date
        });
        const editingId = this.editingId();
        this.saving.set(true);
        const request$ = editingId ? this.semesterService.update(editingId, payload) : this.semesterService.create(payload);

        request$.subscribe({
            next: (semester) => {
                this.saving.set(false);
                this.dialogVisible.set(false);
                this.editingId.set(null);
                this.load();
                this.showSuccess(editingId ? `Semestre ${semester.code} modifié.` : `Semestre ${semester.code} créé.`);
            },
            error: (error: HttpErrorResponse) => {
                this.saving.set(false);
                this.showError(
                    (readableApiText(error.error?.detail ?? '') || null) ?? (error.status === 409 ? 'Ce code de semestre existe déjà.' : 'Impossible d’enregistrer le semestre.')
                );
            }
        });
    }

    /**
     * Copie directe, sans fenêtre : même année, mêmes dates et même ordre, code et nom suivis de
     * « -COPIE » (« -COPIE2 »… s'ils sont pris dans cette année).
     */
    duplicate(semester: Semester): void {
        if (this.duplicating()) {
            return;
        }
        const sameYear = this.semesters().filter((item) => item.academic_year_id === semester.academic_year_id);
        const code = copyCode(semester.code, sameYear.map((item) => item.code));
        const name = copyCode(semester.name, sameYear.map((item) => item.name));
        this.duplicating.set(semester.id);
        this.semesterService.create(toSemesterPayload({ ...semester, code, name })).subscribe({
            next: (copy) => {
                this.duplicating.set(null);
                this.load();
                this.showSuccess(`${semester.code} dupliqué : ${copy.code}.`);
            },
            error: (error: HttpErrorResponse) => {
                this.duplicating.set(null);
                this.showError(apiErrorMessage(error, error.status === 409 ? `Un semestre de cette année porte déjà le code ${code}.` : 'Impossible de dupliquer le semestre.'));
            }
        });
    }

    confirmDelete(semester: Semester): void {
        this.confirmationService.confirm({
            header: 'Supprimer le semestre',
            message: `Supprimer ${semester.code} — ${semester.name} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.delete(semester)
        });
    }

    private delete(semester: Semester): void {
        this.semesterService.delete(semester.id).subscribe({
            next: () => {
                this.load();
                this.showSuccess(`Semestre ${semester.code} supprimé.`);
            },
            error: (error: HttpErrorResponse) => {
                this.showError(apiErrorMessage(error, 'Impossible de supprimer ce semestre.'));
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
            header: count > 1 ? `Supprimer ${count} semestres` : 'Supprimer un semestre',
            message: `Supprimer ${count > 1 ? `${count} semestres` : 'le semestre'} : ${bulkNames(rows.map((row) => (row.year_label ? `${row.code} (${row.year_label})` : row.code)))} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Supprimer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-danger',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.deleteSelected(rows)
        });
    }

    private async deleteSelected(rows: SemesterRow[]): Promise<void> {
        this.deleting.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.semesterService.delete(row.id)));
        this.deleting.set(false);
        const done = outcome.succeeded.length;
        const deleted = `${done} supprimé${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Suppression', detail: deleted, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Ce semestre est encore utilisé.', 'Impossible de supprimer le semestre.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Suppression',
                detail: `${deleted}, ${failures} échec${failures > 1 ? 's' : ''} (${outcome.failed[0].row.code} : ${reason})`,
                life: 8000
            });
        }
        this.load();
    }

    /** Actualiser : recharge les semestres de l'année choisie, ou de toutes les années. */
    load(): void {
        this.loading.set(true);
        this.selected.set([]);
        const yearId = this.selectedYearId();
        const request$ = yearId ? this.semesterService.getByAcademicYear(yearId) : this.semesterService.getAll();

        request$.subscribe({
            next: (semesters) => {
                this.semesters.set(semesters);
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.semesters.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les semestres.'));
            }
        });
    }

    private showSuccess(detail: string): void {
        this.messageService.add({ severity: 'success', summary: 'Succès', detail, life: 3000 });
    }

    private showError(detail: string): void {
        this.messageService.add({ severity: 'error', summary: 'Erreur', detail, life: 5000 });
    }

    private static dateRangeValidator(group: AbstractControl): ValidationErrors | null {
        const start = group.get('start_date')?.value as Date | null;
        const end = group.get('end_date')?.value as Date | null;
        if (!start || !end) {
            return null;
        }
        return end.getTime() > start.getTime() ? null : { dateRange: true };
    }
}
