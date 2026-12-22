import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ButtonModule } from 'primeng/button';
import { PermissionMode, PermissionValue } from '@/app/core/permissions/permission.model';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { apiErrorMessage } from '../../http/api-error';

/** Une action sur les lignes cochées (supprimer, changer de statut…). */
export interface BulkAction {
    label: string;
    icon: string;
    severity?: 'secondary' | 'danger' | 'warn' | 'success' | 'info' | 'contrast';
    /** Droits demandés pour voir l'action ; absente, l'action est toujours proposée. */
    permissions?: readonly PermissionValue[];
    mode?: PermissionMode;
    command: () => void;
}

/** Libellés accordés : « 1 utilisateur sélectionné », « 3 utilisateurs sélectionnés ». */
export interface BulkLabels {
    one: string;
    many: string;
}

/**
 * La barre de la sélection, à poser dans le caption du tableau. Les cases servent aussi à choisir
 * les lignes à imprimer : sans action autorisée, la barre le rappelle. Elle n'affiche rien tant que
 * rien n'est coché ; la page masque alors son titre quand `count > 0`. La zone reste dans la page
 * (`aria-live`) pour que les lecteurs d'écran annoncent le nombre de lignes cochées.
 */
@Component({
    selector: 'app-bulk-actions',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonModule],
    template: `
        <div class="bulk-actions" aria-live="polite">
            @if (count() > 0) {
            <div class="bulk-actions-bar" role="toolbar" [attr.aria-label]="'Actions sur la sélection'">
                <span class="bulk-actions-count">{{ countLabel() }}</span>
                @if (!allowedActions().length) {
                <span class="bulk-actions-hint">L'impression et l'export porteront sur la sélection</span>
                }
                @for (action of allowedActions(); track action.label) {
                <p-button [label]="action.label" [icon]="action.icon" [severity]="action.severity ?? 'secondary'" size="small"
                    [outlined]="true" [disabled]="disabled()" (onClick)="action.command()" />
                }
                <p-button label="Désélectionner" icon="pi pi-times" severity="secondary" [text]="true" size="small" [disabled]="disabled()"
                    (onClick)="clear.emit()" />
            </div>
            }
        </div>
    `,
    styles: [
        `
            .bulk-actions-bar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 0.5rem;
            }
            .bulk-actions-hint {
                color: var(--p-text-muted-color);
            }
            .bulk-actions-count {
                font-weight: 600;
                margin-right: 0.5rem;
            }
        `
    ]
})
export class BulkActions {
    private readonly permissionService = inject(PermissionService);

    /** Nombre de lignes cochées. */
    readonly count = input(0);
    readonly actions = input<readonly BulkAction[]>([]);
    readonly labels = input<BulkLabels>({ one: 'élément sélectionné', many: 'éléments sélectionnés' });
    /** Pendant une opération : pas de double envoi. */
    readonly disabled = input(false);
    readonly clear = output<void>();

    readonly allowedActions = computed(() => allowedBulkActions(this.permissionService, this.actions()));
    readonly countLabel = computed(() => `${this.count()} ${this.count() > 1 ? this.labels().many : this.labels().one}`);
}

/** Les actions que l'utilisateur a le droit de lancer ; aucune : la page n'affiche pas de cases à cocher. */
export function allowedBulkActions(permissions: PermissionService, actions: readonly BulkAction[]): BulkAction[] {
    return actions.filter((action) => permissions.canAccess({ permissions: action.permissions, mode: action.mode }));
}

/** Résultat d'une opération lancée sur chaque ligne cochée. */
export interface BulkOutcome<T> {
    succeeded: T[];
    failed: { row: T; error: unknown }[];
}

/** Lance l'opération sur chaque ligne, sans s'arrêter au premier échec. */
export async function runBulk<T>(rows: readonly T[], operation: (row: T) => Promise<unknown>): Promise<BulkOutcome<T>> {
    const results = await Promise.allSettled(rows.map((row) => operation(row)));
    const outcome: BulkOutcome<T> = { succeeded: [], failed: [] };
    results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
            outcome.succeeded.push(rows[index]);
        } else {
            outcome.failed.push({ row: rows[index], error: result.reason });
        }
    });
    return outcome;
}

/** Raison lisible d'un échec : le détail du serveur, un message pour le 409, sinon le message par défaut. */
export function bulkFailureReason(error: unknown, conflictMessage: string, fallback: string): string {
    const message = apiErrorMessage(error, fallback);
    return message === fallback && error instanceof HttpErrorResponse && error.status === 409 ? conflictMessage : message;
}

/** Noms cités dans une confirmation : tous jusqu'à 5, puis « et 3 autres ». */
export function bulkNames(names: readonly string[], limit = 5): string {
    if (names.length <= limit) {
        return names.join(', ');
    }
    const rest = names.length - limit;
    return `${names.slice(0, limit).join(', ')} et ${rest} autre${rest > 1 ? 's' : ''}`;
}
