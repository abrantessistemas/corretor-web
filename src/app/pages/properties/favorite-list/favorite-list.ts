import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal
} from '@angular/core';
import { Router } from '@angular/router';
import { PropertyService } from '../../../services/property';

@Component({
  selector: 'app-favorite-list',
  standalone: true,
  imports: [],
  templateUrl: './favorite-list.html',
  styleUrl: './favorite-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FavoriteListComponent {
  private readonly router = inject(Router);
  readonly propertyService = inject(PropertyService);

  readonly setting = this.propertyService.settings();
  readonly loadDetails = signal(false);
  readonly favoriteIds = signal<number[]>(this.getInitialFavorites());

  private readonly brlFormatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0
  });

  private getInitialFavorites(): number[] {
    try {
      const saved = localStorage.getItem('favoriteProperties');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  }

  readonly favoriteProperties = computed(() => {
    const rawList = this.propertyService.properties() ?? [];
    const favs = new Set(this.favoriteIds());
    return rawList.filter(item => favs.has(item.id));
  });

  readonly whatsappUrl = computed(() => {
    const config = this.setting?.whatsappConfig;
    const phone = config?.whatsappNumber || '';
    const msg = config?.whatsappMessage || 'Olá! Gostaria de obter mais informações';
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  });

  formatPrice(value: unknown): string {
    return this.brlFormatter.format(Number(value) || 0);
  }

  formatDeliveryDate(rawDate: unknown): string {
    if (!rawDate) return '';
    const d = new Date(String(rawDate));
    if (isNaN(d.getTime())) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${mm}/${d.getFullYear()}`;
  }

  removerFavorito(event: Event, id: number): void {
    event.stopPropagation();
    const updatedFavs = this.favoriteIds().filter(favId => favId !== id);
    this.favoriteIds.set(updatedFavs);
    try {
      localStorage.setItem('favoriteProperties', JSON.stringify(updatedFavs));
    } catch (e) {
      console.error('Erro ao atualizar localStorage:', e);
    }
  }

  verDetalhes(id: number): void {
    this.loadDetails.set(true);
    this.router.navigate(['/imoveis', id]);
  }

  registrarInteresse(title: string): void {
    const config = this.setting?.whatsappConfig;
    const phone = config?.whatsappNumber || '';
    const message = `Olá, gostaria de mais detalhes sobre o projeto favoritado: ${title}`;
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  voltar(): void {
    this.router.navigate(['/imoveis']);
  }
}