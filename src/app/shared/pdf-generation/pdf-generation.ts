import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { PropertyService } from '../../services/property';

export interface PdfIntermediariaItem {
  parcela?: number;
  dataPagamento?: string;
  dataFormatada?: string;
  valor?: number;
  valorFormatado?: string;
}

@Component({
  selector: 'pdf-generation',
  templateUrl: './pdf-generation.html',
  styleUrl: './pdf-generation.scss',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PdfGenerationComponent implements OnInit {
  private readonly propertyService = inject(PropertyService);
  private readonly dialogRef = inject(MatDialogRef<PdfGenerationComponent>);
  private readonly defaults = inject<Record<string, any>>(MAT_DIALOG_DATA);

  readonly settings = computed(() => this.propertyService.settings());
  readonly dataCriacao = new Date();
  form: Record<string, any> = {};

  private readonly brl = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });

  private readonly dateTimeFmt = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  ngOnInit(): void {
    this.form = this.defaults || {};
  }

  formatCurrency(val: unknown): string {
    return this.brl.format(Number(val) || 0);
  }

  formatDateTime(date: Date): string {
    return this.dateTimeFmt.format(date);
  }

  formatShortDate(iso?: string): string {
    if (!iso) return 'Sem data';
    const parts = iso.split('-');
    return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : iso;
  }

  get percentualFinanciamento(): string {
    const venda = Number(this.form['valorVenda']) || 0;
    const fin = Number(this.form['valorFinanciamento']) || 0;
    if (venda <= 0) return '0,0%';
    return `${((fin / venda) * 100).toFixed(1).replace('.', ',')}%`;
  }

  get valorMensalCalculado(): number {
    if (this.form['calculo'] && typeof this.form['calculo'].valorMensal === 'number') {
      return this.form['calculo'].valorMensal;
    }
    const prazo = Math.max(1, Number(this.form['prazoMensais']) || 12);
    const venda = Number(this.form['valorVenda']) || 0;
    const fin = Number(this.form['valorFinanciamento']) || 0;
    const ato = Number(this.form['valorAto']) || 0;
    const fgts = this.form['possuiFgts'] === 'sim' ? Number(this.form['valorFgts']) || 0 : 0;
    const anuais = this.form['desejaAnuais']
      ? (Number(this.form['qtdAnuais']) || 0) * (Number(this.form['valorCadaAnual']) || 0)
      : 0;
    const inter = this.intermediarias.reduce((acc, item) => acc + (Number(item.valor) || 0), 0);
    const saldo = Math.max(0, venda - fin - ato - fgts - anuais - inter);
    return saldo / prazo;
  }

  get intermediarias(): PdfIntermediariaItem[] {
    if (Array.isArray(this.form['intermediariasFormatadas']) && this.form['intermediariasFormatadas'].length > 0) {
      return this.form['intermediariasFormatadas'];
    }
    const raw = Array.isArray(this.form['intermediarias'])
      ? this.form['intermediarias']
      : Array.isArray(this.form['calculo']?.intermediarias)
      ? this.form['calculo'].intermediarias
      : [];
    return raw.map((item: PdfIntermediariaItem, idx: number) => ({
      parcela: item.parcela ?? idx + 1,
      dataPagamento: item.dataPagamento || '',
      dataFormatada: item.dataFormatada || this.formatShortDate(item.dataPagamento),
      valor: Number(item.valor) || 0,
      valorFormatado: item.valorFormatado || this.formatCurrency(item.valor)
    }));
  }

  get totalIntermediarias(): number {
    if (typeof this.form['totalIntermediarias'] === 'number') {
      return this.form['totalIntermediarias'];
    }
    return this.intermediarias.reduce((acc, item) => acc + (Number(item.valor) || 0), 0);
  }

  get logoUrl(): string {
    return this.settings()?.logo?.[2]?.imagesUrl || '';
  }

  get logoAlt(): string {
    return this.settings()?.logo?.[2]?.description || 'Logo';
  }

  private escapeHtml(text: string): string {
    return text
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  printer(): void {
    const printContent = document.getElementById('printable-area');
    if (!printContent) return;

    const win = window.open('', '_blank', 'left=0,top=0,width=920,height=920,toolbar=0,scrollbars=0,status=0');
    if (!win) {
      window.print();
      this.dialogRef.close();
      return;
    }

    const clienteSafe = this.escapeHtml(String(this.form['nomeCliente'] || 'Cliente'));
    win.document.open();
    win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Proposta - ${clienteSafe}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', system-ui, sans-serif;
      padding: 28px;
      color: #1d1d1f;
      margin: 0;
    }
    .pdf-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 2px solid #1d1d1f;
      margin-bottom: 18px;
    }
    .pdf-header h2 { margin: 0 0 6px; font-size: 20px; letter-spacing: -0.02em; }
    .pdf-logo { max-width: 110px; max-height: 64px; object-fit: contain; display: block; margin-left: auto; }
    .pdf-meta { font-size: 12px; color: #6e6e73; margin-top: 4px; }
    .pdf-section {
      border: 1px solid #e5e5ea;
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 14px;
      background: #fafafa;
    }
    .pdf-section-title {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #6e6e73;
      margin-bottom: 10px;
      padding-bottom: 6px;
      border-bottom: 1px solid #e5e5ea;
    }
    .pdf-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .pdf-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 10px;
      border-radius: 8px;
      background: #fff;
      border: 1px solid #ececef;
      font-size: 13px;
    }
    .pdf-row.accent { border-left: 4px solid #007aff; font-weight: 700; }
    .pdf-row.inter { border-left: 4px solid #0d9488; background: #f0fdfa; }
    .pdf-label { color: #6e6e73; font-size: 12px; }
    .pdf-value { font-weight: 700; color: #1d1d1f; font-variant-numeric: tabular-nums; }
    .pdf-footer {
      margin-top: 22px;
      font-size: 11px;
      color: #8e8e93;
      text-align: center;
      border-top: 1px solid #e5e5ea;
      padding-top: 10px;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>${printContent.innerHTML}</body>
</html>`);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
      win.close();
    }, 220);
    this.dialogRef.close();
  }

  fechar(): void {
    this.dialogRef.close();
  }
}