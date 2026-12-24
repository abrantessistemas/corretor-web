import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { LoginDialogComponent } from './pages/login/login-dialog';
import { MenuItem, PropertyService } from './services/property';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class App implements OnInit, OnDestroy {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  readonly propertyService = inject(PropertyService);

  readonly menuItems = signal<MenuItem[]>([]);
  readonly imageBackgroundUrl = this.propertyService.backgroundImageUrl;
  readonly logoSetting = signal(this.propertyService.settings().logo);
  readonly isBroker = signal(false);
  readonly scrolled = signal(false);

  readonly visibleMenuItems = computed(() => this.menuItems().filter(item => item.enable));
  readonly siteTitleShort = computed(() =>
    (this.propertyService.settings()?.siteTitle || 'APP').substring(0, 18).toUpperCase()
  );

  private clickCount = 0;
  private clickTimer: ReturnType<typeof setTimeout> | null = null;
  private onScroll?: () => void;

  ngOnInit(): void {
    this.restoreTheme();
    this.isBroker.set(localStorage.getItem('isBroker') === 'true');
    this.menuItems.set(this.propertyService.menuItens());

    if (typeof window !== 'undefined') {
      this.onScroll = () => this.scrolled.set(window.scrollY > 16);
      this.onScroll();
      window.addEventListener('scroll', this.onScroll, { passive: true });
    }
  }

  ngOnDestroy(): void {
    if (this.clickTimer) clearTimeout(this.clickTimer);
    if (this.onScroll && typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.onScroll);
    }
  }

  private restoreTheme(): void {
    const dadosSalvos = localStorage.getItem('app_theme_settings');
    if (!dadosSalvos) return;
    try {
      const estado = JSON.parse(dadosSalvos);
      if (estado.primaryColor) {
        document.documentElement.style.setProperty('--primary-color', estado.primaryColor);
      }
      if (estado.isDarkMode) {
        document.body.classList.toggle('dark-theme', true);
      }
    } catch (e) {
      console.error(e);
    }
  }

  handleMenuClick(item: MenuItem | undefined, event: Event): void {
    event.preventDefault();
    this.openLoginDialog();
  }

  openLoginDialog(): void {
    const isCompact = typeof window !== 'undefined' && window.innerWidth <= 540;
    const dialogRef = this.dialog.open(LoginDialogComponent, {
      width: isCompact ? 'calc(100vw - 24px)' : '420px',
      maxWidth: '440px',
      restoreFocus: false
    });

    dialogRef.afterClosed().subscribe({
      next: (isLoggedSuccess) => {
        if (!isLoggedSuccess) return;
        this.menuItems.update(items =>
          items.map(item =>
            item.path === '/home' || item.path === '/oferta' || item.path === '/payment'
              ? { ...item, enable: true }
              : item
          )
        );
        this.router.navigate(['/home']);
      }
    });
  }

  onImageClick(): void {
    this.clickCount++;
    if (this.clickTimer) clearTimeout(this.clickTimer);

    if (this.clickCount >= 3) {
      this.clickCount = 0;
      localStorage.setItem('isBroker', 'true');
      window.location.reload();
      return;
    }

    this.clickTimer = setTimeout(() => {
      this.clickCount = 0;
    }, 500);
  }

  prepareRoute(outlet: RouterOutlet): unknown {
    return outlet && outlet.activatedRouteData && outlet.activatedRouteData['animation'];
  }
}