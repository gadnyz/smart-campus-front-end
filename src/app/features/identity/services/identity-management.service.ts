import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { environment } from '@/environments/environment';
import { PageableQuery, PagedResponse, PrivilegeResponse, RoleResponse } from '../models/identity-management.model';

/**
 * Catalogues des rôles et des privilèges, lus par la fiche utilisateur pour les droits d'accès
 * par module. Leur gestion (création, suppression) n'est plus proposée dans l'application.
 */
@Injectable({ providedIn: 'root' })
export class IdentityManagementService {
    private readonly http = inject(HttpClient);
    private readonly baseUrl = `${environment.apiBaseUrl}/api/v1`;

    getRoles(query: PageableQuery = { page: 0, size: 100, sort: ['name,asc'] }): Observable<PagedResponse<RoleResponse>> {
        return this.http.get<PagedResponse<RoleResponse>>(`${this.baseUrl}/roles`, { params: this.buildPageableParams(query) });
    }

    /** Tous les rôles, page après page. */
    getAllRoles(pageSize = 100): Observable<RoleResponse[]> {
        return this.fetchAll((page) => this.getRoles({ page, size: pageSize, sort: ['name,asc'] }));
    }

    getPrivileges(query: PageableQuery = { page: 0, size: 100, sort: ['name,asc'] }): Observable<PagedResponse<PrivilegeResponse>> {
        return this.http.get<PagedResponse<PrivilegeResponse>>(`${this.baseUrl}/privileges`, { params: this.buildPageableParams(query) });
    }

    /** Tous les privilèges, page après page (le backend limite la taille d'une page). */
    getAllPrivileges(pageSize = 100): Observable<PrivilegeResponse[]> {
        return this.fetchAll((page) => this.getPrivileges({ page, size: pageSize, sort: ['name,asc'] }));
    }

    private fetchAll<T>(fetchPage: (page: number) => Observable<PagedResponse<T>>): Observable<T[]> {
        const next = (page: number, acc: T[]): Observable<T[]> =>
            fetchPage(page).pipe(
                switchMap((response) => {
                    const all = [...acc, ...(response.content ?? [])];
                    return page + 1 >= Math.max(response.total_pages ?? 1, 1) ? of(all) : next(page + 1, all);
                })
            );
        return next(0, []);
    }

    private buildPageableParams(query: PageableQuery): HttpParams {
        let params = new HttpParams();

        if (query.page !== undefined) {
            params = params.set('page', query.page);
        }

        if (query.size !== undefined) {
            params = params.set('size', query.size);
        }

        query.sort?.forEach((value) => {
            params = params.append('sort', value);
        });

        return params;
    }
}
