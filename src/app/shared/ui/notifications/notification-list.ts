import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

import { InboxNotification } from '@/app/core/notifications/notification-inbox.service';

/**
 * Liste de notifications (cloche et tableau de bord) : titre, début du message, date et
 * pastille « non lu ». Un clic déplie le message complet et le signale au parent.
 */
@Component({
    selector: 'app-notification-list',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [DatePipe],
    template: `
        @if (loading()) {
            <p class="notification-empty">Chargement…</p>
        } @else if (error()) {
            <p class="notification-empty">Impossible de charger les notifications.</p>
        } @else if (!items().length) {
            <p class="notification-empty"><i class="pi pi-inbox"></i> Aucune notification pour l’instant.</p>
        } @else {
            <ul class="notification-list">
                @for (item of items(); track item.id) {
                    <li>
                        <button
                            type="button"
                            class="notification-item"
                            [class.notification-item--unread]="!item.read_at"
                            [attr.aria-expanded]="expanded() === item.id"
                            (click)="toggle(item)"
                        >
                            <span class="notification-item__dot" [attr.aria-label]="item.read_at ? null : 'Non lue'"></span>
                            <span class="notification-item__text">
                                <strong>{{ item.title }}</strong>
                                <span class="notification-item__body" [class.notification-item__body--full]="expanded() === item.id">{{ item.body }}</span>
                                <small>{{ item.created_at | date: 'dd/MM/yyyy HH:mm' }}</small>
                            </span>
                        </button>
                    </li>
                }
            </ul>
        }
    `,
    styles: `
        :host {
            display: block;
        }

        .notification-empty {
            margin: 0;
            padding: 1rem 0;
            color: var(--text-color-secondary);
            text-align: center;
        }

        .notification-list {
            margin: 0;
            padding: 0;
            list-style: none;
        }

        .notification-list li + li {
            border-top: 1px solid var(--surface-border);
        }

        .notification-item {
            display: flex;
            gap: 0.625rem;
            width: 100%;
            padding: 0.625rem 0.25rem;
            border: 0;
            background: none;
            color: inherit;
            font: inherit;
            text-align: left;
            cursor: pointer;
            border-radius: var(--content-border-radius);
        }

        .notification-item:hover {
            background: var(--surface-hover);
        }

        .notification-item:focus-visible {
            outline: 2px solid var(--primary-color);
            outline-offset: -2px;
        }

        .notification-item__dot {
            flex: none;
            width: 0.5rem;
            height: 0.5rem;
            margin-top: 0.4rem;
            border-radius: 50%;
        }

        .notification-item--unread .notification-item__dot {
            background: var(--primary-color);
        }

        .notification-item__text {
            display: flex;
            flex-direction: column;
            gap: 0.125rem;
            min-width: 0;
        }

        .notification-item strong {
            font-weight: 500;
        }

        .notification-item--unread strong {
            font-weight: 600;
        }

        .notification-item__body {
            display: -webkit-box;
            overflow: hidden;
            color: var(--text-color-secondary);
            font-size: 0.875rem;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 2;
            white-space: pre-line;
        }

        .notification-item__body--full {
            display: block;
        }

        .notification-item small {
            color: var(--text-color-secondary);
            font-size: 0.75rem;
        }
    `
})
export class NotificationList {
    readonly items = input<readonly InboxNotification[]>([]);
    readonly loading = input(false);
    readonly error = input(false);
    /** Notification ouverte : le parent la marque comme lue. */
    readonly opened = output<InboxNotification>();

    readonly expanded = signal<string | null>(null);

    toggle(item: InboxNotification): void {
        this.expanded.update((current) => (current === item.id ? null : item.id));
        this.opened.emit(item);
    }
}
