import { parseApiDate } from '../../timetable/utils/timetable-time';

const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

/** « Lundi 21/12 » pour une date `AAAA-MM-JJ`. */
export function dayLabel(date: string): string {
    const value = parseApiDate(date);
    return `${DAYS[value.getDay()]} ${String(value.getDate()).padStart(2, '0')}/${String(value.getMonth() + 1).padStart(2, '0')}`;
}

/** « Lun. » : en-tête de colonne compact. */
export function shortDayLabel(date: string): string {
    return `${DAYS[parseApiDate(date).getDay()].slice(0, 3)}.`;
}

/** « 08h00 » pour une heure `HH:mm` ou `HH:mm:ss`. */
export function hourLabel(time: string): string {
    return time.slice(0, 5).replace(':', 'h');
}
