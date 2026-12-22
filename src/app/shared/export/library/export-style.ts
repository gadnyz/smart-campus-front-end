/**
 * Couleurs du modèle « Horaire Faculté », partagées par le PDF et le classeur Excel. Le contraste
 * reste lisible imprimé en noir et blanc : le cours est en gras, l'enseignant en italique et la
 * salle précédée de « Salle », sans dépendre de la seule couleur.
 */
/** Le bleu du logo UNH : seule teinte de bleu des exports. */
const UNH_BLUE = '#3A8FAE';
/** Heure, cours et enseignant : en noir, pour rester nets à l'impression. */
const TEXT_BLACK = '#000000';

export const PRINT_COLORS = {
    header: UNH_BLUE,
    headerText: '#FFFFFF',
    slot: TEXT_BLACK,
    course: TEXT_BLACK,
    professor: TEXT_BLACK,
    room: '#C62828',
    pause: '#CFCFCF',
    border: '#D5DCE6',
    muted: '#5B6575'
} as const;

/** `#1A5FD0` → `FF1A5FD0`, le format ARGB d'ExcelJS. */
export function argb(hex: string): string {
    return `FF${hex.replace('#', '').toUpperCase()}`;
}
