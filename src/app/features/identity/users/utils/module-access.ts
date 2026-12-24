/**
 * Droits d'accès par module, à la manière d'Odoo : pour chaque module, l'utilisateur a un seul
 * rôle (« Aucun », « Étudiant », « Administrateur »…).
 *
 * Le backend n'attribue pas de rôle directement à un utilisateur : un rôle n'existe que dans les
 * profils métier. Choisir un rôle pour un module revient donc à **accorder directement** à
 * l'utilisateur les privilèges de ce rôle et à **retirer** ceux des autres rôles du module. Les
 * droits apportés par ses profils métier restent acquis : ils ne se retirent qu'en retirant le
 * profil.
 */

/** Un rôle du catalogue : son nom (`ROLE_ADMIN_ACADEMIC`) et les noms de ses privilèges. */
export interface RoleDefinition {
    name: string;
    privileges: readonly string[];
}

export interface ModuleRole {
    name: string;
    label: string;
    privileges: readonly string[];
}

export interface ModuleAccess {
    /** Code du module côté backend (`ACADEMIC`). */
    key: string;
    label: string;
    /** Du rôle le plus restreint au plus large (nombre de privilèges). */
    roles: ModuleRole[];
}

export interface AccessChange {
    grant: string[];
    revoke: string[];
}

const MODULE_LABELS: Readonly<Record<string, string>> = {
    ACADEMIC: 'Académique',
    ADMISSION: 'Admission',
    SCHEDULING: 'Planification',
    IDENTITY: 'Identité',
    NOTIFICATION: 'Notifications'
};

const MODULE_ORDER = Object.keys(MODULE_LABELS);

const LEVEL_LABELS: Readonly<Record<string, string>> = {
    STUDENT: 'Étudiant',
    CANDIDATE: 'Candidat',
    RECIPIENT: 'Destinataire',
    BASIC: 'Utilisateur',
    PROFESSOR: 'Professeur',
    EVALUATOR: 'Évaluateur',
    SECRETARY: 'Secrétaire',
    MANAGER: 'Gestionnaire',
    ADMIN: 'Administrateur'
};

/** `ROLE_<NIVEAU>_<MODULE>` : `ROLE_ADMIN_ACADEMIC` → niveau `ADMIN`, module `ACADEMIC`. */
const ROLE_PATTERN = /^ROLE_([A-Z_]+)_([A-Z]+)$/;

/** Rend lisible un code inconnu : `READ_ONLY` → « Read only ». */
function readable(code: string): string {
    const words = code.replace(/_+/g, ' ').toLocaleLowerCase('fr-FR');
    return words.charAt(0).toLocaleUpperCase('fr-FR') + words.slice(1);
}

export function parseRoleName(name: string): { level: string; module: string } | null {
    const match = ROLE_PATTERN.exec(name);
    return match ? { level: match[1], module: match[2] } : null;
}

/**
 * Regroupe les rôles par module. Les rôles qui ne suivent pas `ROLE_<NIVEAU>_<MODULE>` sont
 * ignorés : ils ne correspondent à aucun module.
 */
export function buildModuleAccess(roles: readonly RoleDefinition[]): ModuleAccess[] {
    const byModule = new Map<string, ModuleRole[]>();

    for (const role of roles) {
        const parsed = parseRoleName(role.name);
        if (!parsed) {
            continue;
        }
        const list = byModule.get(parsed.module) ?? [];
        list.push({ name: role.name, label: LEVEL_LABELS[parsed.level] ?? readable(parsed.level), privileges: [...role.privileges] });
        byModule.set(parsed.module, list);
    }

    const rank = (key: string) => {
        const index = MODULE_ORDER.indexOf(key);
        return index < 0 ? MODULE_ORDER.length : index;
    };

    return [...byModule.entries()]
        .map(([key, moduleRoles]) => ({
            key,
            label: MODULE_LABELS[key] ?? readable(key),
            roles: moduleRoles.sort((a, b) => a.privileges.length - b.privileges.length || a.label.localeCompare(b.label, 'fr'))
        }))
        .sort((a, b) => rank(a.key) - rank(b.key) || a.label.localeCompare(b.label, 'fr'));
}

/**
 * Le rôle de l'utilisateur dans le module : le plus large dont il a **tous** les privilèges
 * (qu'ils viennent de ses profils ou lui soient accordés directement). `null` : aucun.
 */
export function currentModuleRole(module: ModuleAccess, authorities: readonly string[]): ModuleRole | null {
    const held = new Set(authorities);
    let best: ModuleRole | null = null;
    for (const role of module.roles) {
        if (role.privileges.length && role.privileges.every((privilege) => held.has(privilege)) && (!best || role.privileges.length > best.privileges.length)) {
            best = role;
        }
    }
    return best;
}

/**
 * Ce qu'il faut accorder et retirer pour donner `target` (ou aucun rôle, `null`) dans le module :
 * on accorde les privilèges du rôle choisi, on retire ceux des autres rôles du module qu'il ne
 * contient pas. Le retrait est sans effet sur un privilège qui vient d'un profil.
 */
export function moduleAccessChange(module: ModuleAccess, target: string | null): AccessChange {
    const kept = new Set(module.roles.find((role) => role.name === target)?.privileges ?? []);
    const all = new Set(module.roles.flatMap((role) => role.privileges));
    return {
        grant: [...kept].sort(),
        revoke: [...all].filter((privilege) => !kept.has(privilege)).sort()
    };
}
