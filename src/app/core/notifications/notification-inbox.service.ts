import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';

import { PagedResponse } from '@/app/shared/models/paged-response.model';
import { environment } from '@/environments/environment';

/** `InboxNotificationResponse` : un message reçu par l'utilisateur connecté. */
export interface InboxNotification {
    id: string;
    campaign_id: string;
    title: string;
    body: string;
    /** Vide tant que la notification n'est pas lue. */
    read_at: string | null;
    created_at: string;
}

/**
 * Boîte de réception de l'utilisateur connecté (`/notifications/me`), partagée par la cloche
 * de la barre du haut et le widget du tableau de bord : le compteur de non-lus est un seul
 * signal, mis à jour par l'un comme par l'autre.
 */
@Injectable({ providedIn: 'root' })
export class NotificationInboxService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = `${environment.apiBaseUrl}/api/v1/notifications/me`;

    private readonly unread = signal<number | null>(null);
    /** Nombre de non-lus ; `null` tant qu'il n'est pas connu (ou si l'API ne répond pas). */
    readonly unreadCount = this.unread.asReadonly();
    readonly hasUnread = computed(() => (this.unread() ?? 0) > 0);

    /** Les plus récentes d'abord. */
    list(size = 10): Observable<InboxNotification[]> {
        return this.http
            .get<PagedResponse<InboxNotification>>(this.baseUrl, { params: { page: 0, size, sort: 'created_at,desc' } })
            .pipe(map((page) => page?.content ?? []));
    }

    /** Relit le compteur ; une erreur le laisse inchangé, sans bruit. */
    refreshUnreadCount(): void {
        this.http
            .get<{ count: number }>(`${this.baseUrl}/unread-count`)
            .pipe(
                map((response) => response?.count ?? 0),
                catchError(() => of(null))
            )
            .subscribe((count) => {
                if (count !== null) this.unread.set(count);
            });
    }

    /** Marque une notification lue ; le compteur baisse aussitôt. */
    markRead(notification: InboxNotification): Observable<void> {
        if (notification.read_at) return of(undefined);
        return this.http.post<void>(`${this.baseUrl}/${notification.id}/read`, null).pipe(
            tap(() => this.unread.update((count) => (count ? count - 1 : count)))
        );
    }

    markAllRead(): Observable<void> {
        return this.http.post<void>(`${this.baseUrl}/read-all`, null).pipe(tap(() => this.unread.set(0)));
    }
}
