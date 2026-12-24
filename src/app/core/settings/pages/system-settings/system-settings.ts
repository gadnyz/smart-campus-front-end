import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ContentSubtopbar } from '@/app/shared/ui/content-subtopbar/content-subtopbar';
import { CoreSettingsStore } from '../../services/core-settings.store';

/** Paramètres › Système : la section « À propos » (nom et version de l'application, copyright). */
@Component({
    selector: 'app-system-settings',
    standalone: true,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [ContentSubtopbar],
    templateUrl: './system-settings.html',
    styleUrl: './system-settings.scss'
})
export class SystemSettingsPage {
    readonly brand = inject(CoreSettingsStore).brand;
    readonly year = new Date().getFullYear();
}
