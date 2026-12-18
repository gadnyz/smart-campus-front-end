import { CommonModule } from '@angular/common';
import { Router, RouterModule, NavigationEnd } from '@angular/router';

import { Component, inject, computed, signal, effect } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { getUserInitial, resolveAvatarUrl } from '@/app/shared/utils/avatar-url';
import { MenuItem } from 'primeng/api';
import { AvatarModule } from 'primeng/avatar';
import { BadgeModule } from 'primeng/badge';
import { ButtonModule } from 'primeng/button';
import { MenuModule } from 'primeng/menu';
import { LayoutService } from '@/app/layout/service/layout.service';
import { CoreSettingsStore } from '@/app/core/settings/services/core-settings.store';
import { filter, finalize, interval } from 'rxjs';
import { PopoverModule } from 'primeng/popover';
import { NotificationInboxService } from '@/app/core/notifications/notification-inbox.service';
import { NotificationFeed } from '@/app/shared/ui/notifications/notification-feed';
import { OverlayBadgeModule } from 'primeng/overlaybadge';
import { AuthService } from '@/app/core/auth/services/auth.service';

@Component({
    selector: 'app-topbar',
    standalone: true,
    imports: [RouterModule, CommonModule, ButtonModule, MenuModule, AvatarModule, BadgeModule, OverlayBadgeModule, PopoverModule, NotificationFeed],
    template: `
        <header class="layout-topbar">
            <div class="layout-topbar-left">
                <button type="button" class="layout-menu-button layout-topbar-action" (click)="layoutService.onMenuToggle()">
                    <i class="pi pi-th-large"></i>
                </button>

                <a class="layout-topbar-logo" routerLink="/">
                    <img [src]="brand().logos.main" [alt]="brand().appName" />
                    <span>{{ brand().appName }}</span>
                </a>
            </div>

            <div class="layout-topbar-right">
                <button
                    type="button"
                    class="layout-topbar-icon-button layout-topbar-notification"
                    [attr.aria-label]="notificationsLabel()"
                    (click)="notificationsPanel.toggle($event)"
                >
                    @if (inbox.hasUnread()) {
                        <p-overlaybadge [value]="unreadBadge()" severity="danger" styleClass="layout-topbar-overlay-badge">
                            <i class="pi pi-bell"></i>
                        </p-overlaybadge>
                    } @else {
                        <i class="pi pi-bell"></i>
                    }
                </button>

                <p-popover #notificationsPanel appendTo="body" styleClass="layout-topbar-notifications-panel">
                    <!-- Rechargée à chaque ouverture : le contenu n'existe que panneau ouvert. -->
                    <div class="layout-topbar-notifications-feed">
                        <app-notification-feed [size]="10" />
                    </div>
                </p-popover>

                <button type="button" class="layout-topbar-avatar-button" aria-label="Profil utilisateur" (click)="userMenu.toggle($event)">
                    @if (avatarUrl(); as url) {
                        <img
                            class="layout-topbar-avatar-image"
                            [src]="url"
                            [alt]="userInitial()"
                            (error)="onAvatarImageError()"
                        />
                    } @else {
                        <p-avatar [label]="userInitial()" shape="circle" styleClass="layout-topbar-avatar" />
                    }
                </button>

                <p-menu #userMenu [model]="userMenuItems" [popup]="true" appendTo="body" styleClass="layout-topbar-user-menu" />
            </div>
        </header>
    `
})
export class AppTopbar {
    private readonly coreSettingsStore = inject(CoreSettingsStore);
    readonly layoutService = inject(LayoutService);
    private readonly router = inject(Router);
    private readonly authService = inject(AuthService);

    readonly brand = this.coreSettingsStore.brand;

    readonly currentUser = this.authService.currentUser;
    readonly inbox = inject(NotificationInboxService);
    readonly unreadBadge = computed(() => {
        const count = this.inbox.unreadCount() ?? 0;
        return count > 99 ? '99+' : String(count);
    });
    readonly notificationsLabel = computed(() => {
        const count = this.inbox.unreadCount() ?? 0;
        return count ? `Notifications, ${count} non lue${count > 1 ? 's' : ''}` : 'Notifications';
    });
    readonly avatarLoadFailed = signal(false);

    readonly avatarUrl = computed(() => {
        if (this.avatarLoadFailed()) {
            return '';
        }

        return resolveAvatarUrl(this.currentUser()?.avatar_url);
    });

    readonly userInitial = computed(() => {
        const user = this.currentUser();
        return getUserInitial(user?.username, user?.email);
    });

    constructor() {
        // Compteur des non-lus : à l'ouverture, puis toutes les deux minutes quand l'onglet est visible.
        this.inbox.refreshUnreadCount();
        interval(120_000)
            .pipe(
                filter(() => typeof document === 'undefined' || document.visibilityState === 'visible'),
                takeUntilDestroyed()
            )
            .subscribe(() => this.inbox.refreshUnreadCount());

        effect(() => {
            this.currentUser()?.avatar_url;
            this.avatarLoadFailed.set(false);
        });

        // p-avatar/onImageError can flip permanently after transient remounts during navigation.
        this.router.events
            .pipe(
                filter((event): event is NavigationEnd => event instanceof NavigationEnd),
                takeUntilDestroyed()
            )
            .subscribe(() => {
                if (this.currentUser()?.avatar_url) {
                    this.avatarLoadFailed.set(false);
                }
            });
    }

    onAvatarImageError(): void {
        this.avatarLoadFailed.set(true);
    }

    readonly userMenuItems: MenuItem[] = [
        {
            label: 'Profil',
            icon: 'pi pi-user',
            command: () => {
                void this.router.navigate(['/identity/profile']);
            }
        },
        {
            label: 'Préférences',
            icon: 'pi pi-cog',
            command: () => {
                void this.router.navigate(['/identity/preferences']);
            }
        },
        {
            separator: true
        },
        {
            label: 'Se déconnecter',
            icon: 'pi pi-sign-out',
            command: () => this.logout()
        }
    ];

    toggleDarkMode(): void {
        this.layoutService.layoutConfig.update((state) => ({
            ...state,
            darkTheme: !state.darkTheme
        }));
    }

    logout(): void {
        const payload = this.authService.getLogoutPayload();

        if (!payload) {
            this.authService.clearSession();
            void this.router.navigate(['/auth/login']);
            return;
        }

        this.authService
            .logoutRequest(payload)
            .pipe(
                finalize(() => {
                    this.authService.clearSession();
                    void this.router.navigate(['/auth/login']);
                })
            )
            .subscribe({
                next: () => {},
                error: () => {}
            });
    }
}
