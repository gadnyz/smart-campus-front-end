import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { InboxNotification, NotificationInboxService } from './notification-inbox.service';

const unread: InboxNotification = { id: 'n1', campaign_id: 'c1', title: 'Rentrée', body: 'Lundi 8h', read_at: null, created_at: '2026-12-15T08:00:00Z' };

describe('NotificationInboxService', () => {
    let service: NotificationInboxService;
    let http: HttpTestingController;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(NotificationInboxService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('liste les plus récentes d’abord', () => {
        let items: InboxNotification[] = [];
        service.list(5).subscribe((value) => (items = value));
        const request = http.expectOne((r) => r.url.endsWith('/api/v1/notifications/me'));
        expect(request.request.params.get('size')).toBe('5');
        expect(request.request.params.get('sort')).toBe('created_at,desc');
        request.flush({ content: [unread], page: 0, size: 5, total_elements: 1, total_pages: 1 });
        expect(items).toEqual([unread]);
    });

    it('tient le compteur de non-lus : lecture, une notification lue, puis toutes', () => {
        expect(service.unreadCount()).toBeNull();
        service.refreshUnreadCount();
        http.expectOne((r) => r.url.endsWith('/notifications/me/unread-count')).flush({ count: 3 });
        expect(service.unreadCount()).toBe(3);
        expect(service.hasUnread()).toBeTrue();

        service.markRead(unread).subscribe();
        const read = http.expectOne((r) => r.url.endsWith('/notifications/me/n1/read'));
        expect(read.request.method).toBe('POST');
        read.flush(null);
        expect(service.unreadCount()).toBe(2);

        service.markAllRead().subscribe();
        http.expectOne((r) => r.url.endsWith('/notifications/me/read-all')).flush(null);
        expect(service.unreadCount()).toBe(0);
        expect(service.hasUnread()).toBeFalse();
    });

    it('n’appelle pas l’API pour une notification déjà lue, et garde le compteur si l’API échoue', () => {
        service.markRead({ ...unread, read_at: '2026-12-15T09:00:00Z' }).subscribe();
        http.expectNone((r) => r.url.endsWith('/read'));

        service.refreshUnreadCount();
        http.expectOne((r) => r.url.endsWith('/unread-count')).flush('', { status: 503, statusText: 'Unavailable' });
        expect(service.unreadCount()).toBeNull();
    });
});
