import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ButtonModule } from 'primeng/button';

import { InboxNotification, NotificationInboxService } from '@/app/core/notifications/notification-inbox.service';
import { NotificationList } from './notification-list';

/**
 * Les dernières notifications de l'utilisateur, chargées à l'affichage : ouvrir un message le
 * marque comme lu, « Tout marquer comme lu » vide le compteur.
 */
@Component({
    selector: 'app-notification-feed',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ButtonModule, NotificationList],
    template: `
        <div class="notification-feed__header">
            <span class="notification-feed__title">{{ title() }}</span>
            @if (inbox.hasUnread()) {
                <button pButton type="button" label="Tout marquer comme lu" [text]="true" size="small" (click)="markAllRead()"></button>
            }
        </div>
        <app-notification-list [items]="items()" [loading]="loading()" [error]="error()" (opened)="open($event)" />
    `,
    styles: `
        :host {
            display: block;
        }

        .notification-feed__header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            min-height: 2.25rem;
            margin-bottom: 0.25rem;
        }

        .notification-feed__title {
            font-weight: 600;
            font-size: var(--notification-feed-title-size, 1rem);
        }
    `
})
export class NotificationFeed implements OnInit {
    readonly inbox = inject(NotificationInboxService);
    private readonly destroyRef = inject(DestroyRef);

    readonly title = input('Notifications');
    readonly size = input(5);

    readonly items = signal<InboxNotification[]>([]);
    readonly loading = signal(true);
    readonly error = signal(false);

    ngOnInit(): void {
        this.inbox.refreshUnreadCount();
        this.inbox
            .list(this.size())
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
                next: (items) => {
                    this.items.set(items);
                    this.loading.set(false);
                },
                error: () => {
                    this.error.set(true);
                    this.loading.set(false);
                }
            });
    }

    open(notification: InboxNotification): void {
        if (notification.read_at) return;
        this.inbox.markRead(notification).subscribe({
            next: () => this.setRead((item) => item.id === notification.id),
            error: () => undefined
        });
    }

    markAllRead(): void {
        this.inbox.markAllRead().subscribe({
            next: () => this.setRead(() => true),
            error: () => undefined
        });
    }

    private setRead(matches: (item: InboxNotification) => boolean): void {
        const now = new Date().toISOString();
        this.items.update((items) => items.map((item) => (matches(item) && !item.read_at ? { ...item, read_at: now } : item)));
    }
}
