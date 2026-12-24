import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  computed,
  inject,
  signal
} from '@angular/core';
import { Router } from '@angular/router';
import { register } from 'swiper/element/bundle';
import { PropertyService } from '../../../services/property';

register();

@Component({
  selector: 'app-property-list',
  standalone: true,
  imports: [],
  templateUrl: './property-list.html',
  styleUrl: './property-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class PropertyListComponent {
  private readonly router = inject(Router);
  readonly propertyService = inject(PropertyService);

  readonly setting = this.propertyService.settings();

  readonly sortOrder = signal<'asc' | 'desc' | null>(null);
  readonly selectedZone = signal<string | null>(null);
  readonly selectedBairro = signal<string | null>(null);
  readonly selectedTipo = signal<string | null>(null);
  readonly selectedMetragem = signal<number | null>(null);
  readonly selectedDormitorio = signal<number | null>(null);
  readonly loadDetails = signal(false);

  readonly zonas = ['Zona Sul', 'Zona Norte', 'Zona Leste', 'Zona Oeste', 'Centro'];
  readonly favoriteSet = signal<Set<number>>(this.loadInitialFavorites());

  private readonly brlFormatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0
  });

  private loadInitialFavorites(): Set<number> {
    try {
      const saved = localStorage.getItem('favoriteProperties');
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  }

  readonly bairros = computed(() => {
    const list = this.propertyService.properties() ?? [];
    const set = new Set<string>();
    for (const item of list) {
      if (item.location?.bairro) set.add(item.location.bairro);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  readonly tipos = computed(() => {
    const list = this.propertyService.properties() ?? [];
    const set = new Set<string>();
    for (const item of list) {
      const tipo = item.type;
      if (Array.isArray(tipo)) {
        tipo.forEach(a => a && set.add(a));
      } else if (tipo) {
        set.add(tipo);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  });

  readonly metragens = computed(() => {
    const list = this.propertyService.properties() ?? [];
    const set = new Set<number>();
    for (const item of list) {
      const area = item.specs?.area;
      if (Array.isArray(area)) {
        area.forEach(a => a && set.add(a));
      } else if (area) {
        set.add(area);
      }
    }
    return Array.from(set).sort((a, b) => a - b);
  });

  readonly dormitorios = computed(() => {
    const list = this.propertyService.properties() ?? [];
    const set = new Set<number>();
    for (const item of list) {
      if (item.specs?.bedrooms) set.add(item.specs.bedrooms);
    }
    return Array.from(set).sort((a, b) => a - b);
  });

  readonly hasActiveFilters = computed(() =>
    Boolean(
      this.selectedZone() ||
      this.selectedBairro() ||
      this.selectedTipo() ||
      this.selectedMetragem() ||
      this.selectedDormitorio() ||
      this.sortOrder()
    )
  );

  readonly filteredAndSortedProperties = computed(() => {
    const rawList = this.propertyService.properties() ?? [];
    const zone = this.selectedZone();
    const order = this.sortOrder();
    const bairro = this.selectedBairro();
    const area = this.selectedMetragem();
    const dormitorios = this.selectedDormitorio();
    const tipo = this.selectedTipo();

    let list = rawList.filter(item => {
      if (zone && item.location?.regiao !== zone) return false;
      if (bairro && item.location?.bairro !== bairro) return false;
      if (dormitorios && item.specs?.bedrooms !== dormitorios) return false;
      if (tipo && item.type !== tipo) return false;
      if (area) {
        const itemArea = item.specs?.area;
        if (Array.isArray(itemArea)) {
          if (!itemArea.includes(area)) return false;
        } else if (itemArea !== area) {
          return false;
        }
      }
      return true;
    });

    if (order) {
      list = [...list].sort((a, b) => (order === 'asc' ? a.price - b.price : b.price - a.price));
    }

    return list;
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

  onToggleFavorite(event: Event, propertyId: number): void {
    event.stopPropagation();
    this.favoriteSet.update(set => {
      const updated = new Set(set);
      if (updated.has(propertyId)) {
        updated.delete(propertyId);
      } else {
        updated.add(propertyId);
      }
      try {
        localStorage.setItem('favoriteProperties', JSON.stringify(Array.from(updated)));
      } catch (e) {
        console.error('Erro ao guardar favoritos:', e);
      }
      return updated;
    });
  }

  toggleSort(): void {
    this.sortOrder.update(current => (current === 'asc' ? 'desc' : 'asc'));
  }

  filterByZone(zone: string): void {
    this.selectedZone.update(current => (current === zone ? null : zone));
  }

  limparFiltros(): void {
    this.selectedZone.set(null);
    this.selectedBairro.set(null);
    this.selectedTipo.set(null);
    this.selectedMetragem.set(null);
    this.selectedDormitorio.set(null);
    this.sortOrder.set(null);
  }

  verDetalhes(id: number): void {
    this.loadDetails.set(true);
    this.router.navigate(['/imoveis', id]);
  }

  registrarInteresse(title: string): void {
    const config = this.setting?.whatsappConfig;
    const phone = config?.whatsappNumber || '';
    const message = `Olá, gostaria de mais detalhes sobre o projeto: ${title}`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }
}