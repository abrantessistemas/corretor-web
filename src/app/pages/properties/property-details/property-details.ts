import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal
} from '@angular/core';
import { Router } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Implantacao, Planta, Property, PropertyService } from '../../../services/property';

@Component({
  selector: 'app-property-details',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  templateUrl: './property-details.html',
  styleUrl: './property-details.scss'
})
export class PropertyDetailsComponent {
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly propertyService = inject(PropertyService);

  readonly id = input<string>();
  readonly setting = this.propertyService.settings();

  readonly property = signal<Property | null>(null);
  readonly selectedPlanta = signal<Planta | null>(null);
  readonly selectedImplantacao = signal<Implantacao | null>(null);
  readonly activeTab = signal<'features' | 'amenities'>('features');

  private readonly brlFormatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });

  constructor() {
    effect(() => {
      const propertyId = Number(this.id());
      if (!propertyId) {
        this.voltar();
        return;
      }

      const found = this.propertyService.getPropertyById(propertyId);
      if (!found) {
        this.voltar();
        return;
      }

      this.property.set(found);
      this.selectedPlanta.set(found.planta?.[0] ?? null);
      this.selectedImplantacao.set(found.imagesUrl?.[0] ?? null);
    });
  }

  readonly currentImageUrl = computed(
    () => this.selectedPlanta()?.imagesUrl ?? this.property()?.imagesUrl?.[0]?.imagesUrl ?? ''
  );

  readonly currentImageUrl2 = computed(
    () => this.selectedImplantacao()?.imagesUrl ?? this.property()?.imagesUrl?.[0]?.imagesUrl ?? ''
  );

  readonly currentImageUrlLogo = computed(() => this.property()?.idealization?.imagesUrl ?? '');

  readonly whatsappUrl = computed(() => {
    const config = this.setting?.whatsappConfig;
    const number = config?.whatsappNumber || '';
    const title = this.property()?.title || '';
    const planta = this.selectedPlanta();
    const areaInfo = planta?.specs?.area ? `, de ${planta.specs.area}m²` : '';
    const plantaDesc = planta?.description ? ` ${planta.description}` : '';

    const message = title
      ? `Olá! Gostaria de mais detalhes sobre o imóvel ${title}${plantaDesc}${areaInfo}`
      : this.setting?.siteTitle || 'Olá! Gostaria de mais detalhes sobre este imóvel';

    return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
  });

  formatCurrency(value: unknown): string {
    return this.brlFormatter.format(Number(value) || 0);
  }

  formatDeliveryDate(rawDate: unknown): string {
    if (!rawDate) return '';
    const d = new Date(String(rawDate));
    if (isNaN(d.getTime())) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${mm}/${d.getFullYear()}`;
  }

  selectPlanta(planta: Planta): void {
    this.selectedPlanta.set(planta);
  }

  selectImplantacao(implantacao: Implantacao): void {
    this.selectedImplantacao.set(implantacao);
  }

  voltar(): void {
    this.router.navigate(['/imoveis']);
  }

  openImage(): void {
    this.openImageModal(this.currentImageUrl());
  }

  openImage2(): void {
    this.openImageModal(this.currentImageUrl2());
  }

  private openImageModal(imageUrl: string): void {
    if (!imageUrl) return;
    this.dialog.open(ImageDialogComponent, {
      data: { url: imageUrl },
      panelClass: 'full-screen-dialog',
      maxHeight: '100vh',
      maxWidth: '100vw',
      width: '100%',
      height: '100%'
    });
  }

  irParaNegociacao(): void {
    this.router.navigate(['/imoveis/select', this.id()]);
  }
}

@Component({
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  template: `
    <div class="dialog-container" (click)="dialogRef.close()" aria-label="Fechar visualização">
      <img [src]="data.url" alt="Imagem expandida em tela cheia" decoding="async" (click)="$event.stopPropagation()" />
      <button type="button" class="close-float-btn" (click)="dialogRef.close()">Fechar</button>
    </div>
  `,
  styles: [`
    .dialog-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: rgba(0, 0, 0, 0.94);
      backdrop-filter: blur(12px);
      width: 100vw;
      height: 100vh;
      cursor: zoom-out;
      padding: 16px;
      box-sizing: border-box;
    }

    img {
      max-width: 94vw;
      max-height: 84vh;
      object-fit: contain;
      border-radius: 14px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65);
      cursor: default;
    }

    .close-float-btn {
      margin-top: 14px;
      height: 40px;
      padding: 0 22px;
      border-radius: 999px;
      border: 0;
      background: #ffffff;
      color: #1d1d1f;
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;
      font-size: 0.88rem;
      font-weight: 700;
      cursor: pointer;
    }
  `]
})
export class ImageDialogComponent {
  readonly dialogRef = inject(MatDialogRef<ImageDialogComponent>);
  readonly data = inject<{ url: string }>(MAT_DIALOG_DATA);
}