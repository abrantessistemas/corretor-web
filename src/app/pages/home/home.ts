import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal
} from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MenuItem, PropertyService } from '../../services/property';
import { WelcomeDialogComponent } from '../../shared/welcome-dialog/welcome-dialog';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, RouterOutlet],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Home implements OnInit {
  private readonly propertyService = inject(PropertyService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);

  readonly menuItems = signal<MenuItem[]>([]);
  readonly totalProperties = computed(() => this.propertyService.properties().length);
  readonly activeModulesCount = computed(() =>
    this.menuItems().filter(item => item.path !== '/home' && item.enable).length
  );

  ngOnInit(): void {
    const items = this.propertyService.menuItens().map(item => ({ ...item, enable: true }));
    this.menuItems.set(items);
  }

  getIconKey(
    item: MenuItem
  ): 'home' | 'heart' | 'thumb' | 'worker' | 'gear' | 'user' | 'send' | 'calc' | 'card' | 'grid' {
    const key = `${item.path || ''} ${item.label || ''} ${item.icon || ''}`.toLowerCase();
    if (key.includes('favorit') || key.includes('heart') || key.includes('curtid')) return 'heart';
    if (key.includes('indic') || key.includes('ganh') || key.includes('thumb') || key.includes('refer')) return 'thumb';
    if (key.includes('carreir') || key.includes('corretor') || key.includes('operar') || key.includes('work')) return 'worker';
    if (key.includes('ajust') || key.includes('config') || key.includes('setting') || key.includes('gear')) return 'gear';
    if (key.includes('perfil') || key.includes('conta') || key.includes('user') || key.includes('person')) return 'user';
    if (key.includes('imovel') || key.includes('imóvel') || key.includes('home') || key.includes('house')) return 'home';
    if (key.includes('oferta') || key.includes('message') || key.includes('send')) return 'send';
    if (key.includes('associative') || key.includes('calculat') || key.includes('simulador')) return 'calc';
    if (key.includes('payment') || key.includes('card') || key.includes('credit')) return 'card';
    return 'grid';
  }

  openWelcomeDialog(): void {
    const dialogRef = this.dialog.open(WelcomeDialogComponent, {
      width: '550px',
      maxWidth: '90vw',
      disableClose: true,
      hasBackdrop: true,
      backdropClass: 'backdrop-escura-total',
      enterAnimationDuration: '300ms',
      exitAnimationDuration: '180ms'
    });

    dialogRef.afterClosed().subscribe({
      next: (isBroker: boolean | undefined) => {
        if (isBroker === true) {
          localStorage.setItem('isBroker', 'true');
          this.router.navigate(['/planos']);
        } else {
          localStorage.setItem('visited', 'true');
          this.router.navigate(['/home']);
        }
      }
    });
  }
}