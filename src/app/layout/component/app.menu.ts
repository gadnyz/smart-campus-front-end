import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter } from 'rxjs/operators';
import { PermissionService } from '@/app/core/permissions/permission.service';
import { FeatureMenuItem } from '@/app/core/modules/app-feature.model';
import { appMenuItems, appSettingsTabs } from '@/app/core/modules/app-feature.registry';
import { LayoutService } from '@/app/layout/service/layout.service';

/** Un module du menu : un accordéon, avec sa pastille de couleur et ses liens. */
export interface MenuModule {
    id: string;
    label: string;
    initial: string;
    tone: string;
    links: MenuLink[];
}

export interface MenuLink {
    label: string;
    icon: string;
    routerLink: string[];
}

const OPEN_STORAGE_KEY = 'layout.menu.open';
/** Couleurs des pastilles, attribuées dans l'ordre des modules. */
const TONES = ['blue', 'teal', 'orange', 'purple', 'pink', 'green'];
const SUBSET_MATCH = { paths: 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' } as const;
const EXACT_MATCH = { paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' } as const;

@Component({
    selector: 'app-menu',
    standalone: true,
    imports: [RouterModule],
    template: `
        <nav class="layout-menu" aria-label="Menu principal">
            <a class="layout-menu-link layout-menu-link--top" routerLink="/" routerLinkActive="active-route"
                [routerLinkActiveOptions]="exactMatch" (click)="closeMobileMenu()">
                <i class="pi pi-home layout-menuitem-icon" aria-hidden="true"></i>
                <span>Tableau de bord</span>
            </a>

            @if (modules.length) {
                <ul class="layout-menu-modules">
                    @for (module of modules; track module.id) {
                        <li class="layout-menu-module" [class.is-open]="isOpen(module.id)">
                            <button type="button" class="layout-menu-module-header" [attr.aria-expanded]="isOpen(module.id)"
                                [attr.aria-controls]="'menu-module-' + module.id" (click)="toggle(module.id)">
                                <span class="layout-menu-tile" [attr.data-tone]="module.tone" aria-hidden="true">{{ module.initial }}</span>
                                <span class="layout-menu-module-label">{{ module.label }}</span>
                                <i class="pi layout-menu-chevron" [class.pi-chevron-up]="isOpen(module.id)"
                                    [class.pi-chevron-down]="!isOpen(module.id)" aria-hidden="true"></i>
                            </button>
                            @if (isOpen(module.id)) {
                                <ul class="layout-menu-links" [id]="'menu-module-' + module.id">
                                    @for (link of module.links; track link.routerLink.join("/")) {
                                        <li>
                                            <a class="layout-menu-link" [routerLink]="link.routerLink" routerLinkActive="active-route"
                                                [routerLinkActiveOptions]="subsetMatch" (click)="closeMobileMenu()">
                                                <i [class]="link.icon + ' layout-menuitem-icon'" aria-hidden="true"></i>
                                                <span>{{ link.label }}</span>
                                            </a>
                                        </li>
                                    }
                                </ul>
                            }
                        </li>
                    }
                </ul>
            }

            @if (hasSettingsAccess) {
                <div class="layout-menu-divider" role="separator"></div>
                <a class="layout-menu-link layout-menu-link--top" routerLink="/settings" routerLinkActive="active-route"
                    [routerLinkActiveOptions]="subsetMatch" (click)="closeMobileMenu()">
                    <i class="pi pi-cog layout-menuitem-icon" aria-hidden="true"></i>
                    <span>Paramètres</span>
                </a>
            }
        </nav>
    `
})
export class AppMenu implements OnInit {
    private readonly permissionService = inject(PermissionService);
    private readonly layoutService = inject(LayoutService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    readonly exactMatch = EXACT_MATCH;
    readonly subsetMatch = SUBSET_MATCH;

    modules: MenuModule[] = [];
    hasSettingsAccess = false;

    /** Modules ouverts ; plusieurs peuvent l'être, comme dans Trello. Gardés d'une visite à l'autre. */
    private readonly open = signal<Set<string>>(readOpen());

    ngOnInit(): void {
        this.hasSettingsAccess = appSettingsTabs.some((tab) =>
            this.permissionService.canAccess({ permissions: tab.permissions, mode: tab.mode })
        );
        this.modules = this.filterMenu(appMenuItems)
            .filter((item) => item.items?.length)
            .map((item, index) => {
                const label = String(item['label'] ?? '');
                return {
                    id: moduleId(label || String(index)),
                    label,
                    initial: label.charAt(0).toUpperCase() || '?',
                    tone: TONES[index % TONES.length],
                    links: (item.items ?? []).map((link) => ({
                        label: String(link['label'] ?? ''),
                        icon: String(link['icon'] ?? 'pi pi-circle'),
                        routerLink: (link['routerLink'] ?? []) as string[]
                    }))
                };
            });

        this.openActiveModule();
        this.router.events
            .pipe(
                filter((event) => event instanceof NavigationEnd),
                takeUntilDestroyed(this.destroyRef)
            )
            .subscribe(() => this.openActiveModule());
    }

    isOpen(id: string): boolean {
        return this.open().has(id);
    }

    toggle(id: string): void {
        this.open.update((current) => {
            const next = new Set(current);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            writeOpen(next);
            return next;
        });
    }

    closeMobileMenu(): void {
        this.layoutService.layoutState.update((state) => ({
            ...state,
            overlayMenuActive: false,
            staticMenuMobileActive: false,
            mobileMenuActive: false,
            menuHoverActive: false
        }));
    }

    /** Le module de la page affichée s'ouvre, pour que le lien actif reste visible. */
    private openActiveModule(): void {
        const active = this.modules.find((module) =>
            module.links.some((link) => link.routerLink.length > 0 && this.router.isActive(this.router.createUrlTree(link.routerLink), SUBSET_MATCH))
        );
        if (active && !this.isOpen(active.id)) {
            this.toggle(active.id);
        }
    }

    private filterMenu(items: FeatureMenuItem[]): FeatureMenuItem[] {
        return items.reduce<FeatureMenuItem[]>((visibleItems, item) => {
            const hasAccess = this.permissionService.canAccess({ permissions: item.permissions, mode: item.mode });
            if (!hasAccess) {
                return visibleItems;
            }

            const hiddenByPermission =
                !!item.hiddenWhenPermissions?.length &&
                this.permissionService.canAccess({ permissions: item.hiddenWhenPermissions, mode: item.hiddenWhenMode });
            if (hiddenByPermission) {
                return visibleItems;
            }

            const children = item.items ? this.filterMenu(item.items) : undefined;
            if (item.items && !children?.length) {
                return visibleItems;
            }

            visibleItems.push({ ...item, items: children });
            return visibleItems;
        }, []);
    }
}

function moduleId(label: string): string {
    return label
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
}

function readOpen(): Set<string> {
    try {
        const stored = JSON.parse(localStorage.getItem(OPEN_STORAGE_KEY) ?? '[]');
        return new Set(Array.isArray(stored) ? stored.filter((value): value is string => typeof value === 'string') : []);
    } catch {
        return new Set();
    }
}

function writeOpen(open: Set<string>): void {
    try {
        localStorage.setItem(OPEN_STORAGE_KEY, JSON.stringify([...open]));
    } catch {
        // Stockage indisponible : l'état ouvert/fermé vaut pour la session seulement.
    }
}
