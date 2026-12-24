import { Injectable, computed } from '@angular/core';
import { appBrand } from '@/app/core/config/app-brand';

/** Ancienne clé des réglages e-mails et année courante, retirés de Paramètres › Système. */
const LEGACY_STORAGE_KEY = 'smartcampus.settings.core';

export type AppBrandView = {
    appName: string;
    /** Version de l'application, lue dans la configuration (`environment.appVersion`). */
    version: string;
    userGuideUrl: string;
    university: string;
    university_website: string;
    footerTagline: string;
    logos: {
        main: string;
        large: string;
        compact: string;
        light: string;
        dark: string;
    };
};

/** Identité de l'application (nom, version, université, logos), issue de la configuration. */
@Injectable({ providedIn: 'root' })
export class CoreSettingsStore {
    constructor() {
        try {
            localStorage.removeItem(LEGACY_STORAGE_KEY);
        } catch {
            // Stockage indisponible (navigation privée stricte) : rien à nettoyer.
        }
    }

    readonly brand = computed<AppBrandView>(() => ({
        appName: appBrand.appName,
        version: appBrand.version,
        userGuideUrl: appBrand.userGuideUrl,
        university: appBrand.university,
        university_website: appBrand.university_website,
        footerTagline: appBrand.footerTagline,
        logos: { ...appBrand.logos }
    }));
}
