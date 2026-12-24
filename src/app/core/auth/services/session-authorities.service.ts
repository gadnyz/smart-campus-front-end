import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map, tap } from 'rxjs';

import { environment } from '@/environments/environment';
import { AuthService } from './auth.service';

/**
 * Met à jour les droits de la session sans reconnexion. Le back relit les droits en base à chaque
 * requête ; seule la session du navigateur garde ceux de la connexion. Cas type : un candidat admis
 * reçoit le profil Étudiant pendant qu'il est connecté.
 */
@Injectable({ providedIn: 'root' })
export class SessionAuthoritiesService {
    private readonly http = inject(HttpClient);
    private readonly auth = inject(AuthService);

    /**
     * Ajoute à la session les droits actuels des profils (`GET /users/me`). Les droits déjà en
     * session sont gardés : `/users/me` ne renvoie pas ceux des mandats (doyen, SAF…).
     */
    refresh(): Observable<void> {
        return this.http.get<{ authorities?: string[]; profiles?: string[] }>(`${environment.apiBaseUrl}/api/v1/users/me`).pipe(
            tap((me) => {
                const session = this.auth.getCurrentUser();
                if (!session) return;
                const authorities = [...new Set([...(session.authorities ?? []), ...(me.authorities ?? [])])];
                this.auth.updateCurrentUser({ ...session, profiles: me.profiles ?? session.profiles, authorities });
            }),
            map(() => undefined)
        );
    }

    /** Met à jour les droits puis recharge l'application sur le tableau de bord, pour reconstruire menus et écrans. */
    refreshAndOpenHome(): Observable<void> {
        return this.refresh().pipe(tap(() => window.location.assign('/')));
    }
}
