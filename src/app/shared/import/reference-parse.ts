import { ImportParse } from '../data-table/column.model';

const fold = (text: string): string =>
    text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();

/**
 * Lecture d'une cellule d'import qui désigne une référence (faculté, grade…) par son code ou son
 * nom, sans tenir compte des accents ni de la casse. La valeur lue est l'identifiant.
 */
export function referenceParse(label: string, references: readonly { id: string; code: string; name: string }[]): ImportParse {
    return (text) => {
        const wanted = fold(text);
        const found = references.find((item) => fold(item.code) === wanted || fold(item.name) === wanted);
        return found ? { value: found.id } : { error: `${label} inconnu(e) : « ${text} ».` };
    };
}

/** Texte limité en longueur, comme l'API : au-delà, la ligne est refusée avant l'envoi. */
export function maxLengthParse(label: string, max: number): ImportParse {
    return (text) => (text.length <= max ? { value: text } : { error: `${label} : ${max} caractères au plus (« ${text.slice(0, 30)}… »).` });
}
