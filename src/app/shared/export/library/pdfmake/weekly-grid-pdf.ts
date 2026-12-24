import type { Content, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import { PrintGrid, PrintSession, WeeklyGridPage } from '../../export-document.model';
import { PRINT_COLORS } from '../export-style';

export interface PdfBranding {
    /** Logo de l'université en data URL (PNG), ou `null` s'il n'a pas pu être chargé. */
    logo: string | null;
    appName: string;
    printedAt: Date;
}

/** Tailles en points (1 px CSS = 0,75 pt). */
const LOGO_WIDTH = 72; // ~96 px
const SIZES = {
    title: 18, // ~24 px (30 px − 20 %)
    heading: 16.5, // ~22 px
    period: 11.25, // ~15 px
    course: 12, // ~16 px
    professor: 11.25, // ~15 px
    room: 11.25, // ~15 px
    slot: 11,
    columnHeader: 11
} as const;

function sessionCell(sessions: readonly PrintSession[]): TableCell {
    if (sessions.length === 0) {
        return { text: '' };
    }
    return {
        stack: sessions.map((session, index) => ({
            text: [
                { text: session.course, bold: true, color: PRINT_COLORS.course, fontSize: SIZES.course },
                ...(session.promotion ? ['\n', { text: session.promotion, color: PRINT_COLORS.muted }] : []),
                '\n',
                { text: session.professor, italics: true, color: PRINT_COLORS.professor, fontSize: SIZES.professor },
                '\n',
                { text: session.room ? `Salle ${session.room}` : '', color: PRINT_COLORS.room, fontSize: SIZES.room }
            ],
            alignment: 'center',
            lineHeight: 1.15,
            margin: [0, index === 0 ? 0 : 6, 0, 0]
        }))
    } as TableCell;
}

function gridTable(grid: PrintGrid): Content {
    const columns = grid.days.length + 1;
    const headerCell = (text: string): TableCell => ({
        text,
        bold: true,
        fontSize: SIZES.columnHeader,
        color: PRINT_COLORS.headerText,
        fillColor: PRINT_COLORS.header,
        alignment: 'center'
    } as TableCell);

    // Une seule ligne d'en-tête : « Créneau », puis « Lun 14 », « Mar 15 »…
    const body: TableCell[][] = [[headerCell('Créneau'), ...grid.days.map((day) => headerCell(day.columnLabel))]];

    for (const row of grid.rows) {
        if (row.kind === 'break') {
            body.push([{ text: ' ', colSpan: columns, fillColor: PRINT_COLORS.pause, fontSize: 4 }, ...Array.from({ length: columns - 1 }, (): TableCell => ({ text: '' }))]);
            continue;
        }
        body.push([
            { text: row.label, bold: true, fontSize: SIZES.slot, color: PRINT_COLORS.slot, alignment: 'center', margin: [0, 8, 0, 8] } as TableCell,
            ...row.cells.map(sessionCell)
        ]);
    }

    if (grid.rows.length === 0) {
        body.push([{ text: 'Aucune séance cette semaine.', colSpan: columns, alignment: 'center', italics: true, color: PRINT_COLORS.muted, margin: [0, 12, 0, 12] }, ...Array.from({ length: columns - 1 }, (): TableCell => ({ text: '' }))]);
    }

    return {
        table: { headerRows: 1, dontBreakRows: true, widths: [88, ...grid.days.map(() => '*')], body },
        layout: {
            hLineColor: () => PRINT_COLORS.border,
            vLineColor: () => PRINT_COLORS.border,
            hLineWidth: () => 0.5,
            vLineWidth: () => 0.5,
            paddingTop: () => 4,
            paddingBottom: () => 4,
            paddingLeft: () => 6,
            paddingRight: () => 6
        }
    } as Content;
}

function weekPage(page: WeeklyGridPage, branding: PdfBranding, first: boolean): Content[] {
    const { grid } = page;
    return [
        {
            // En-tête : logo, puis la faculté, la promotion et la semaine.
            columns: [
                branding.logo ? { image: branding.logo, width: LOGO_WIDTH } : { text: '', width: LOGO_WIDTH },
                {
                    width: '*',
                    alignment: 'left',
                    stack: [
                        { text: page.title.toLocaleUpperCase('fr-FR'), fontSize: SIZES.title, bold: true, color: PRINT_COLORS.header },
                        { text: page.heading, fontSize: SIZES.heading, margin: [0, 2, 0, 0] },
                        { text: `${grid.weekLabel} · ${grid.period}`, fontSize: SIZES.period, color: PRINT_COLORS.muted, margin: [0, 3, 0, 0] }
                    ]
                }
            ],
            columnGap: 18,
            margin: [0, 0, 0, 18],
            pageBreak: first ? undefined : 'before'
        },
        gridTable(grid)
    ];
}

/** Document pdfmake : une page A4 paysage par semaine, au format « Horaire Faculté ». */
export function buildWeeklyGridPdf(pages: readonly WeeklyGridPage[], documentTitle: string, branding: PdfBranding): TDocumentDefinitions {
    const printedAt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(branding.printedAt);
    return {
        pageSize: 'A4',
        pageOrientation: 'landscape',
        pageMargins: [28, 24, 28, 32],
        info: { title: documentTitle, creator: branding.appName },
        defaultStyle: { fontSize: 9 },
        content: pages.flatMap((page, index) => weekPage(page, branding, index === 0)),
        footer: (currentPage, pageCount) => ({
            text: `${branding.appName} · imprimé le ${printedAt} · page ${currentPage} / ${pageCount}`,
            alignment: 'right',
            fontSize: 7,
            color: PRINT_COLORS.muted,
            margin: [28, 8, 28, 0]
        })
    };
}
