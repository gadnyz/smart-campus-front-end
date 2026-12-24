const COPY_SUFFIX = '-COPIE';

/**
 * Code d'une copie : le code d'origine suivi de « -COPIE » (puis « -COPIE2 », « -COPIE3 »… s'il est
 * déjà pris, sans tenir compte de la casse), raccourci au besoin pour tenir dans `max` caractères.
 */
export function copyCode(code: string, taken: readonly string[], max = Number.POSITIVE_INFINITY): string {
    const used = new Set(taken.map((item) => item.toUpperCase()));
    for (let index = 1; ; index++) {
        const suffix = index === 1 ? COPY_SUFFIX : `${COPY_SUFFIX}${index}`;
        const candidate = `${code.slice(0, Math.max(0, max - suffix.length))}${suffix}`;
        if (!used.has(candidate.toUpperCase())) {
            return candidate;
        }
    }
}
