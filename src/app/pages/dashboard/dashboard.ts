import { CommonModule, NgComponentOutlet } from '@angular/common';
import { Component, Type, computed, effect, inject, signal } from '@angular/core';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { DashboardWidget } from '@/app/core/modules/app-feature.model';
import { dashboardWidgets } from './dashboard.widgets';

@Component({
    selector: 'app-dashboard',
    standalone: true,
    imports: [CommonModule, NgComponentOutlet],
    template: `
        <div class="grid grid-cols-12 gap-2">
            @for (widget of visibleWidgets(); track widget.key) {
                @if (componentOf(widget); as component) {
                    <div [class]="getWidgetClass(widget.size)">
                        <ng-container *ngComponentOutlet="component" />
                    </div>
                }
            }
        </div>
    `
})
export class Dashboard {
    private readonly permissionService = inject(PermissionService);

    readonly visibleWidgets = computed(() =>
        dashboardWidgets
            .filter(
                (widget) =>
                    this.permissionService.canAccess({ permissions: widget.permissions, mode: widget.mode }) &&
                    // Comme pour les menus : un widget personnel s'efface devant l'écran de gestion.
                    !(widget.hiddenWhenPermissions?.length &&
                        this.permissionService.canAccess({ permissions: widget.hiddenWhenPermissions, mode: widget.hiddenWhenMode }))
            )
            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    );

    /** Composants des widgets chargés à la demande, par clé. */
    private readonly loaded = signal<Record<string, Type<unknown>>>({});

    constructor() {
        effect(() => {
            for (const widget of this.visibleWidgets()) {
                if (widget.component || !widget.loadComponent || this.loaded()[widget.key]) continue;
                widget
                    .loadComponent()
                    .then((component) => this.loaded.update((current) => ({ ...current, [widget.key]: component })))
                    .catch(() => undefined);
            }
        });
    }

    componentOf(widget: DashboardWidget): Type<unknown> | null {
        return widget.component ?? this.loaded()[widget.key] ?? null;
    }

    getWidgetClass(size = 'full'): string {
        const classes = {
            sm: 'col-span-12 md:col-span-6 xl:col-span-3',
            md: 'col-span-12 md:col-span-6',
            lg: 'col-span-12 xl:col-span-8',
            xl: 'col-span-12',
            full: 'col-span-12'
        };

        return classes[size as keyof typeof classes] ?? classes.full;
    }
}