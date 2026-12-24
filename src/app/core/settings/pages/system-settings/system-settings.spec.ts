import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '@/environments/environment';
import { SystemSettingsPage } from './system-settings';

describe('SystemSettingsPage (Paramètres › Système)', () => {
    async function render(): Promise<HTMLElement> {
        await TestBed.configureTestingModule({
            imports: [SystemSettingsPage],
            providers: [provideRouter([])]
        }).compileComponents();
        const fixture = TestBed.createComponent(SystemSettingsPage);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it('should show only the « À propos » section', async () => {
        const element = await render();
        const titles = Array.from(element.querySelectorAll('.system-panel h2')).map((title) => title.textContent?.trim());

        expect(titles).toEqual(['À propos']);
        expect(element.querySelector('input, p-select, form')).toBeNull();
    });

    it('should show the application name and the version from the configuration', async () => {
        const element = await render();

        expect(element.querySelector('.about__product')?.textContent?.trim()).toBe(`${environment.appName} ${environment.appVersion}`);
    });

    it('should link to the online user guide given by the configuration, in a new tab', async () => {
        const element = await render();
        const link = element.querySelector<HTMLAnchorElement>('.about__guide a');

        expect(link?.getAttribute('href')).toBe(environment.userGuideUrl);
        expect(link?.target).toBe('_blank');
    });

    it('should show the copyright for the current year', async () => {
        const element = await render();

        expect(element.querySelector('.about__copyright')?.textContent).toContain(`Copyright © ${new Date().getFullYear()}`);
    });
});
