import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { SelectModule } from 'primeng/select';
import { Table, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { ToastModule } from 'primeng/toast';
import { firstValueFrom } from 'rxjs';
import { FacultyScopeService } from '@/app/core/auth/services/faculty-scope.service';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { FacultyService } from '@/app/features/academic/services/faculty.service';
import { BulkAction, BulkActions, allowedBulkActions, bulkFailureReason, bulkNames, runBulk } from '@/app/shared/data-table/bulk-actions/bulk-actions';
import { ColumnDef } from '@/app/shared/data-table/column.model';
import { DataFilter } from '@/app/shared/data-table/data-filter/data-filter';
import { listState } from '@/app/shared/data-table/list-state';
import { resetPageOnChange } from '@/app/shared/data-table/reset-page';
import { FilterRule } from '@/app/shared/data-table/table-query';
import { TableToolbar } from '@/app/shared/data-table/table-toolbar/table-toolbar';
import { apiErrorMessage } from '@/app/shared/http/api-error';
import { DetailNavigationService } from '@/app/shared/navigation/detail-navigation.service';
import { ContentSubtopbar } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { CandidateGender, CandidateListItem, CandidatureStatus } from '../../models/candidate.model';
import { AdmissionPermission } from '../../permissions/permission.model';
import { AdmissionAcademicReferenceService } from '../../services/admission-academic-reference.service';
import { CandidateService } from '../../services/candidate.service';
import { CandidateStatusSeverity, candidateStatusSeverity, formatCandidateDateTime, formatCandidateGender, formatCandidatureStatus } from '../../utils/candidate-format';

/** Candidatures chargées en une fois pour la faculté et le statut choisis. */
export const CANDIDATE_LOAD_LIMIT = 1000;

const fullNameOf = (candidate: CandidateListItem) => [candidate.first_name, candidate.middle_name, candidate.last_name].filter(Boolean).join(' ');

/** Statuts qu'on peut encore valider : les mêmes que dans la fiche. */
export const VALIDATABLE_STATUSES: readonly CandidatureStatus[] = ['DRAFT', 'PENDING'];

const STATUS_VALUES: readonly CandidatureStatus[] = ['DRAFT', 'PENDING', 'VALIDATED', 'REJECTED', 'CANCELLED'];
const GENDER_VALUES: readonly CandidateGender[] = ['FEMALE', 'MALE', 'OTHER'];

/**
 * Les colonnes des candidatures : affichage, recherche, filtres, impression et export.
 * Toutes sont proposées dans les filtres avancés, y compris celles de la recherche (« est vide »,
 * « commence par »… sur une seule colonne). Le statut se filtre ici, en cochant les valeurs.
 */
export const CANDIDATE_COLUMNS: ColumnDef<CandidateListItem>[] = [
    { key: 'name', label: 'Candidat', type: 'text', value: (row) => fullNameOf(row), searchable: true, filterable: true, hideable: false, exportWidth: 2 },
    { key: 'email', label: 'E-mail', type: 'text', value: (row) => row.email, searchable: true, filterable: true, exportWidth: 2 },
    { key: 'phone', label: 'Téléphone', type: 'text', value: (row) => row.phone, searchable: true, filterable: true },
    {
        key: 'submitted',
        label: 'Soumise le',
        type: 'date',
        value: (row) => (row.status === 'DRAFT' ? null : row.submitted_at),
        format: (row) => (row.status === 'DRAFT' || !row.submitted_at ? '' : formatCandidateDateTime(row.submitted_at))
    },
    {
        key: 'status',
        label: 'Statut',
        type: 'enum',
        value: (row) => formatCandidatureStatus(row.status),
        options: STATUS_VALUES.map((status) => ({ label: formatCandidatureStatus(status), value: formatCandidatureStatus(status) }))
    },
    {
        key: 'gender',
        label: 'Genre',
        type: 'enum',
        value: (row) => formatCandidateGender(row.gender),
        options: GENDER_VALUES.map((gender) => ({ label: formatCandidateGender(gender), value: formatCandidateGender(gender) })),
        visible: false
    },
    {
        key: 'created',
        label: 'Créée le',
        type: 'date',
        value: (row) => row.created_at,
        format: (row) => (row.created_at ? formatCandidateDateTime(row.created_at) : ''),
        visible: false
    }
];

/** Filtre « Statut est l'une des valeurs », pour un lien `?status=PENDING`. */
export function statusFilterRule(status: CandidatureStatus): FilterRule {
    return { key: 'status', operator: 'in', values: [formatCandidatureStatus(status)] };
}

type FacultyOption = {
    label: string;
    value: string;
};

/**
 * Les candidatures d'une faculté (choisie par l'API), puis recherchées et filtrées dans le
 * navigateur, statut compris. Un clic sur la ligne ouvre le dossier. Les cases servent à imprimer et
 * exporter une sélection, et à valider en groupe les candidatures encore validables.
 * Pas de création ici : le dépôt passe par le formulaire public `/apply`.
 */
@Component({
    selector: 'app-candidate-management',
    standalone: true,
    imports: [FormsModule, ButtonModule, CardModule, ConfirmDialogModule, SelectModule, TableModule, TagModule, ToastModule, ContentSubtopbar, BulkActions, DataFilter, TableToolbar],
    templateUrl: './candidate-management.html',
    styleUrl: './candidate-management.scss',
    providers: [MessageService, ConfirmationService],
    changeDetection: ChangeDetectionStrategy.OnPush
})
export class CandidateManagement implements OnInit {
    private readonly candidateService = inject(CandidateService);
    private readonly academicReferenceService = inject(AdmissionAcademicReferenceService);
    private readonly facultyService = inject(FacultyService);
    private readonly messageService = inject(MessageService);
    private readonly confirmationService = inject(ConfirmationService);
    private readonly permissionService = inject(PermissionService);
    private readonly router = inject(Router);
    private readonly route = inject(ActivatedRoute);
    private readonly detailNavigation = inject(DetailNavigationService);
    private readonly facultyScope = inject(FacultyScopeService);
    private readonly navigationScope = 'admission.candidates';

    readonly loading = signal(false);
    readonly loadingFaculties = signal(false);
    readonly candidates = signal<CandidateListItem[]>([]);
    /** Recherche, filtres et colonnes affichées. */
    readonly list = listState(CANDIDATE_COLUMNS, this.candidates);
    private readonly table = viewChild(Table);
    readonly faculties = signal<FacultyOption[]>([]);
    readonly facultyFilter = signal<string | null>(null);
    readonly facultyLocked = computed(() => this.facultyScope.isScopedFor('admission:candidate:read'));

    /** Candidatures cochées ; vidé quand la recherche, les filtres ou la faculté changent, et après chaque rechargement. */
    readonly selected = signal<CandidateListItem[]>([]);
    readonly validating = signal(false);
    /** Lignes imprimées et exportées : les cochées s'il y en a, dans l'ordre affiché (pas celui des clics). */
    readonly printedRows = computed(() => {
        const ids = new Set(this.selected().map((candidate) => candidate.id));
        return ids.size ? this.list.rows().filter((candidate) => ids.has(candidate.id)) : this.list.rows();
    });
    readonly printSelection = computed(() => (this.selected().length ? { count: this.printedRows().length, total: this.list.rows().length } : null));

    readonly bulkActions = computed<BulkAction[]>(() =>
        allowedBulkActions(this.permissionService, [
            {
                label: 'Valider',
                icon: 'pi pi-check',
                severity: 'success',
                permissions: [AdmissionPermission.AdmissionCandidateUpdateAll, AdmissionPermission.AdmissionCandidateUpdateFaculty],
                mode: 'any',
                command: () => this.confirmValidateSelected()
            }
        ])
    );

    constructor() {
        resetPageOnChange(this.list.query, this.table);
        // Fiche précédente / suivante : dans l'ordre affiché, filtres compris.
        effect(() => {
            const rows = this.list.rows();
            untracked(() => this.registerNavigationContext(rows));
        });
        // Une ligne cochée ne doit jamais être cachée par un filtre.
        effect(() => {
            this.list.query();
            untracked(() => this.selected.set([]));
        });
    }

    ngOnInit(): void {
        this.applyQueryFilters();
        const locked = this.facultyScope.scopedIdFor('admission:candidate:read');
        if (locked) {
            this.facultyFilter.set(locked);
        } else if (!this.facultyFilter() && this.facultyScope.workingFacultyId()) {
            // Portée all : on reprend la dernière faculté choisie.
            this.facultyFilter.set(this.facultyScope.workingFacultyId());
        }
        this.loadFaculties();
        this.loadCandidates();
    }

    private loadFaculties(): void {
        this.loadingFaculties.set(true);
        const locked = this.facultyScope.scopedIdFor('admission:candidate:read');

        if (locked) {
            this.facultyService.getById(locked).subscribe({
                next: (faculty) => {
                    this.faculties.set([{ label: faculty.code ? `${faculty.code} - ${faculty.name}` : faculty.name, value: faculty.id }]);
                    this.loadingFaculties.set(false);
                },
                error: () => {
                    this.faculties.set([]);
                    this.loadingFaculties.set(false);
                }
            });
            return;
        }

        this.academicReferenceService.getFacultyOptions().subscribe({
            next: (options) => {
                this.faculties.set(options);
                this.loadingFaculties.set(false);
            },
            error: () => {
                this.faculties.set([]);
                this.loadingFaculties.set(false);
            }
        });
    }

    private applyQueryFilters(): void {
        const params = this.route.snapshot.queryParamMap;
        const status = params.get('status');
        const facultyId = params.get('facultyId');

        // Ancien lien `?status=…` : devient un filtre du tableau, que l'utilisateur peut retirer.
        if (status && STATUS_VALUES.includes(status as CandidatureStatus)) {
            this.list.query.set({ ...this.list.query(), filters: [statusFilterRule(status as CandidatureStatus)] });
        }
        if (facultyId) {
            this.facultyFilter.set(facultyId);
        }
    }

    /** Actualiser : recharge les candidatures de la faculté et du statut choisis. */
    loadCandidates(): void {
        this.loading.set(true);
        this.selected.set([]);
        this.candidateService
            .getAll({
                // Fonctionnement mixte : la faculté passe par l'API, le reste (statut, recherche,
                // filtres, pagination) se fait sur les candidatures chargées.
                page: 0,
                size: CANDIDATE_LOAD_LIMIT,
                facultyId: this.facultyScope.scopedIdFor('admission:candidate:read') ?? this.facultyFilter() ?? undefined
            })
            .subscribe({
                next: (response) => {
                    this.candidates.set(response.content);
                    this.selected.set([]);
                    this.loading.set(false);
                },
                error: (error: unknown) => {
                    this.candidates.set([]);
                    this.selected.set([]);
                    this.loading.set(false);
                    this.showError(this.errorDetail(error, 'Impossible de charger les candidatures.'));
                }
            });
    }

    onFacultyChange(facultyId: string | null): void {
        this.facultyScope.rememberFaculty(facultyId);
        this.facultyFilter.set(facultyId);
        void this.router.navigate([], {
            relativeTo: this.route,
            queryParams: { status: null, facultyId: facultyId ?? null },
            queryParamsHandling: 'merge'
        });
        this.loadCandidates();
    }

    openCandidate(candidate: CandidateListItem): void {
        void this.router.navigate(['/admission/candidates', candidate.id]);
    }

    /**
     * Validation groupée, irréversible : seules les candidatures en brouillon ou en attente sont
     * envoyées (comme dans la fiche) ; les autres cochées sont citées comme ignorées.
     */
    confirmValidateSelected(): void {
        const rows = this.selected();
        if (!rows.length || this.validating()) {
            return;
        }
        const eligible = rows.filter((row) => VALIDATABLE_STATUSES.includes(row.status));
        const skipped = rows.length - eligible.length;
        if (!eligible.length) {
            this.messageService.add({
                severity: 'info',
                summary: 'Validation',
                detail: 'Aucune candidature cochée n’est en brouillon ou en attente : rien à valider.',
                life: 5000
            });
            return;
        }
        const count = eligible.length;
        const ignored = skipped ? ` ${skipped} candidature${skipped > 1 ? 's' : ''} déjà traitée${skipped > 1 ? 's' : ''} (validée, rejetée ou annulée) ${skipped > 1 ? 'sont ignorées' : 'est ignorée'}.` : '';
        this.confirmationService.confirm({
            header: count > 1 ? `Valider ${count} candidatures` : 'Valider une candidature',
            message: `Valider ${count > 1 ? `${count} candidatures` : 'la candidature de'} : ${bulkNames(eligible.map(fullNameOf))} ? Chaque personne validée devient étudiante et reçoit un e-mail ; la validation ne peut pas être annulée.${ignored}`,
            icon: 'pi pi-check-circle',
            acceptLabel: 'Valider',
            rejectLabel: 'Annuler',
            rejectButtonStyleClass: 'p-button-text',
            accept: () => void this.validateSelected(eligible)
        });
    }

    private async validateSelected(rows: CandidateListItem[]): Promise<void> {
        this.validating.set(true);
        const outcome = await runBulk(rows, (row) => firstValueFrom(this.candidateService.validate(row.id)));
        this.validating.set(false);
        const done = outcome.succeeded.length;
        const validated = `${done} validée${done > 1 ? 's' : ''}`;
        if (!outcome.failed.length) {
            this.messageService.add({ severity: 'success', summary: 'Validation', detail: validated, life: 4000 });
        } else {
            const failures = outcome.failed.length;
            const reason = bulkFailureReason(outcome.failed[0].error, 'Cette candidature est déjà validée.', 'Impossible de valider la candidature.');
            this.messageService.add({
                severity: done ? 'warn' : 'error',
                summary: 'Validation',
                detail: `${validated}, ${failures} échec${failures > 1 ? 's' : ''} (${fullNameOf(outcome.failed[0].row)} : ${reason})`,
                life: 8000
            });
        }
        this.loadCandidates();
    }

    fullName(candidate: CandidateListItem): string {
        return fullNameOf(candidate);
    }

    statusLabel(status: CandidatureStatus): string {
        return formatCandidatureStatus(status);
    }

    statusSeverity(status: CandidatureStatus): CandidateStatusSeverity {
        return candidateStatusSeverity(status);
    }

    private registerNavigationContext(candidates: readonly CandidateListItem[]): void {
        this.detailNavigation.setContext({
            scope: this.navigationScope,
            listRoute: ['/admission/candidates'],
            page: 0,
            size: Math.max(candidates.length, 1),
            totalElements: candidates.length,
            totalPages: 1,
            items: candidates.map((candidate) => ({ id: candidate.id, label: fullNameOf(candidate) })),
            filters: { facultyId: this.facultyFilter() }
        });
    }

    private errorDetail(error: unknown, fallback: string): string {
        if (error instanceof HttpErrorResponse) {
            return apiErrorMessage(error, fallback);
        }
        if (error instanceof Error) {
            return error.message;
        }
        return fallback;
    }

    private showError(detail: string): void {
        this.messageService.add({ severity: 'error', summary: 'Erreur', detail, life: 5000 });
    }
}
