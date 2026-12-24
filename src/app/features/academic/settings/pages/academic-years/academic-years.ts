import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DatePicker } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { Table, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { BulkActions } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { ContentSubtopbar, SubtopbarAction } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { AcademicYear, CreateAcademicYearRequest, academicYearLabel } from '../../../models/academic-year.model';
import { AcademicPermission } from '../../../permissions/permission.model';
import { AcademicCatalogService } from '../../../services/academic-catalog.service';
import { AcademicYearService } from '../../../services/academic-year.service';

/** Statuts d'une année (`AcademicYear.State` du serveur), en clair. */
export const ACADEMIC_YEAR_STATUS_OPTIONS: { label: string; value: string }[] = [
    { label: 'En préparation', value: 'PLANNING' },
    { label: 'Active', value: 'ACTIVE' },
    { label: 'Clôturée', value: 'CLOSED' }
];

export function academicYearStatusLabel(status: string): string {
    return ACADEMIC_YEAR_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}

/** Les colonnes des années académiques : affichage, recherche, filtres, impression et export. */
export const ACADEMIC_YEAR_COLUMNS: ColumnDef<AcademicYear>[] = [
    { key: 'label', label: 'Libellé', type: 'text', value: (row) => row.label, searchable: true, hideable: false },
    { key: 'start', label: 'Début', type: 'date', value: (row) => row.start_date },
    { key: 'end', label: 'Fin', type: 'date', value: (row) => row.end_date },
    { key: 'status', label: 'Statut', type: 'enum', value: (row) => row.status, options: ACADEMIC_YEAR_STATUS_OPTIONS }
];

/** Date du formulaire au format de l'API (minuit UTC du jour choisi). */
function toApiDate(date: Date): string {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T00:00:00Z`;
}

/** Le corps de `POST /academic-years`. */
export function toAcademicYearPayload(source: { label: string; start_date: Date; end_date: Date }): CreateAcademicYearRequest {
    return { label: source.label.trim(), start_date: toApiDate(source.start_date), end_date: toApiDate(source.end_date) };
}

/**
 * Les années académiques — onglet des Paramètres : la liste (la plus récente en tête), la création,
 * l'activation et la clôture. Pas de fiche, pas de suppression ni de modification dans l'API : les
 * cases servent seulement à choisir les lignes à imprimer et exporter.
 */
@Component({
    selector: 'app-academic-years',
    standalone: true,
    imports: [ReactiveFormsModule, TableModule, ButtonModule, ToastModule, ConfirmDialogModule, DialogModule, InputTextModule, TagModule, DatePicker, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './academic-years.html',
    styleUrl: './academic-years.scss',
    providers: [ConfirmationService, MessageService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class AcademicYearsPage implements OnInit {
    private readonly academicYearService = inject(AcademicYearService);
    private readonly academicCatalog = inject(AcademicCatalogService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly messageService = inject(MessageService);
    private readonly permissionService = inject(PermissionService);
    private readonly fb = inject(FormBuilder);

    readonly years = signal<AcademicYear[]>([]);
    /** Recherche, filtres et colonnes affichées, filtrés dans le navigateur. */
    readonly list = listState(ACADEMIC_YEAR_COLUMNS, this.years);
    private readonly table = viewChild(Table);
    /** Années cochées, pour l'impression et l'export ; vidé quand la recherche ou les filtres changent, et après chaque rechargement. */
    readonly selected = signal<AcademicYear[]>([]);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((year) => year.id));
        return ids.size ? this.list.rows().filter((year) => ids.has(year.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));
    readonly currentYearId = signal<string | null>(null);
    readonly loading = signal(false);
    readonly creating = signal(false);
    readonly createDialogVisible = signal(false);
    readonly mutatingId = signal<string | null>(null);

    readonly canCreate = computed(() =>
        this.permissionService.hasAnyPermission([AcademicPermission.AcademicYearCreateAll])
    );

    readonly canUpdate = computed(() =>
        this.permissionService.hasAnyPermission([AcademicPermission.AcademicYearUpdateAll])
    );

    readonly createForm = this.fb.nonNullable.group(
        {
            label: ['', Validators.required],
            start_date: [null as Date | null, Validators.required],
            end_date: [null as Date | null, Validators.required]
        },
        { validators: [AcademicYearsPage.dateRangeValidator, AcademicYearsPage.labelMatchesDatesValidator] }
    );

    readonly actions = computed<SubtopbarAction[]>(() => [
        {
            label: 'Nouvelle année',
            icon: 'pi pi-plus',
            severity: 'info',
            outlined: false,
            command: () => this.openCreateDialog(),
            permissions: [AcademicPermission.AcademicYearCreateAll],
            mode: 'any'
        }
    ]);

    /** Dernier libellé proposé : tant que l'utilisateur ne l'a pas changé, il suit les dates. */
    private suggestedLabel = '';

    constructor() {
        resetPageOnChange(this.list.query, this.table);
        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list.query();
            untracked(() => this.selected.set([]));
        });
    }

    ngOnInit(): void {
        this.load();
        const suggest = () => {
            const { label, start_date, end_date } = this.createForm.getRawValue();
            const next = academicYearLabel(start_date, end_date);
            if (next && (!label.trim() || label === this.suggestedLabel)) {
                this.createForm.controls.label.setValue(next);
            }
            this.suggestedLabel = next;
        };
        this.createForm.controls.start_date.valueChanges.subscribe(suggest);
        this.createForm.controls.end_date.valueChanges.subscribe(suggest);
    }

    /** Actualiser : recharge les années (la plus récente en tête) et l'année courante. */
    load(): void {
        this.loading.set(true);
        this.selected.set([]);

        this.academicYearService.getAll().subscribe({
            next: (years) => {
                this.years.set([...years].sort((a, b) => b.start_date.localeCompare(a.start_date) || a.label.localeCompare(b.label)));
                this.selected.set([]);
                this.loading.set(false);
            },
            error: (error: HttpErrorResponse) => {
                this.years.set([]);
                this.selected.set([]);
                this.loading.set(false);
                this.showError(apiErrorMessage(error, 'Impossible de charger les années académiques.'));
            }
        });

        this.academicYearService.getCurrent().subscribe({
            next: (year) => this.currentYearId.set(year.id),
            error: () => this.currentYearId.set(null)
        });
    }

    statusSeverity(status: string): 'success' | 'secondary' | 'warn' {
        if (status === 'ACTIVE') {
            return 'success';
        }
        if (status === 'CLOSED') {
            return 'secondary';
        }
        return 'warn';
    }

    statusLabel(status: string): string {
        return academicYearStatusLabel(status);
    }

    openCreateDialog(): void {
        this.suggestedLabel = '';
        this.createForm.reset({ label: '', start_date: null, end_date: null });
        this.createDialogVisible.set(true);
    }

    closeCreateDialog(): void {
        this.createDialogVisible.set(false);
    }

    isInvalid(controlName: 'label' | 'start_date' | 'end_date'): boolean {
        const control = this.createForm.controls[controlName];
        return control.invalid && (control.dirty || control.touched);
    }

    submitCreate(): void {
        if (this.createForm.invalid) {
            this.createForm.markAllAsTouched();
            return;
        }

        const raw = this.createForm.getRawValue();
        this.creating.set(true);

        this.academicYearService
            .create(toAcademicYearPayload({ label: raw.label, start_date: raw.start_date as Date, end_date: raw.end_date as Date }))
            .subscribe({
                next: (year) => {
                    this.academicCatalog.invalidateAcademicYears();
                    this.load();
                    this.creating.set(false);
                    this.createDialogVisible.set(false);
                    this.showSuccess(`Année ${year.label} créée.`);
                },
                error: (error: HttpErrorResponse) => {
                    this.creating.set(false);
                    this.showError(apiErrorMessage(error, 'Impossible de créer l’année académique.'));
                }
            });
    }

    confirmActivate(year: AcademicYear): void {
        this.confirmationService.confirm({
            header: 'Activer l’année',
            message: `Activer ${year.label} ? Elle deviendra l’année académique courante.`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Activer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-info',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.activate(year)
        });
    }

    confirmClose(year: AcademicYear): void {
        this.confirmationService.confirm({
            header: 'Clôturer l’année',
            message: `Clôturer ${year.label} ?`,
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: 'Clôturer',
            rejectLabel: 'Annuler',
            acceptButtonStyleClass: 'p-button-warn',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => this.close(year)
        });
    }

    private activate(year: AcademicYear): void {
        this.mutatingId.set(year.id);

        this.academicYearService.activate(year.id).subscribe({
            next: (updated) => {
                this.replaceYear(updated);
                this.currentYearId.set(updated.id);
                this.academicCatalog.invalidateAcademicYears();
                this.mutatingId.set(null);
                this.showSuccess(`${updated.label} est maintenant active.`);
            },
            error: (error: HttpErrorResponse) => {
                this.mutatingId.set(null);
                this.showError(apiErrorMessage(error, 'Impossible d’activer cette année.'));
            }
        });
    }

    private close(year: AcademicYear): void {
        this.mutatingId.set(year.id);

        this.academicYearService.close(year.id).subscribe({
            next: (updated) => {
                this.replaceYear(updated);
                if (this.currentYearId() === year.id) {
                    this.currentYearId.set(null);
                }
                this.academicCatalog.invalidateAcademicYears();
                this.mutatingId.set(null);
                this.showSuccess(`${updated.label} a été clôturée.`);
            },
            error: (error: HttpErrorResponse) => {
                this.mutatingId.set(null);
                this.showError(apiErrorMessage(error, 'Impossible de clôturer cette année.'));
            }
        });
    }

    private replaceYear(updated: AcademicYear): void {
        this.years.set(this.years().map((item) => (item.id === updated.id ? updated : {
            ...item,
            status: updated.status === 'ACTIVE' && item.status === 'ACTIVE' ? 'CLOSED' : item.status
        })));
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

    /** Le libellé doit correspondre aux dates : « 2026-2026 » pour une année à cheval est refusé. */
    private static labelMatchesDatesValidator(group: AbstractControl): ValidationErrors | null {
        const label = String(group.get('label')?.value ?? '').trim();
        const expected = academicYearLabel(group.get('start_date')?.value as Date | null, group.get('end_date')?.value as Date | null);
        return !label || !expected || label === expected ? null : { labelMismatch: expected };
    }

    canActivate(year: AcademicYear): boolean {
        return year.status !== 'ACTIVE' && year.status !== 'CLOSED';
    }

    canClose(year: AcademicYear): boolean {
        return year.status === 'ACTIVE';
    }
}