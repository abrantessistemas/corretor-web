import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnDestroy,
  OnInit,
  signal
} from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { PdfGenerationComponent } from '../../../shared/pdf-generation/pdf-generation';

export interface IntermediariaParcela {
  dataPagamento: string;
  valor: number;
}

export interface AssociativeCalculation {
  entradaTotalCaixa: number;
  fgts: number;
  entradaAdic: number;
  valorTotalReforcos: number;
  totalIntermediarias: number;
  intermediarias: IntermediariaParcela[];
  saldoParaMensais: number;
  saldoBrutoMensais: number;
  valorMensal: number;
  anosReforcos: number[];
  valorCadaAnual: number;
  limiteReforco: number;
  reforcoExcedido: boolean;
  parcelaAcimaSalario: boolean;
  percentualFinanciamento: number;
  percentualComprometimentoRenda: number;
  aprovado: boolean;
}

@Component({
  selector: 'app-associative',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './associative.html',
  styleUrl: './associative.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AssociativeComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly dialog = inject(MatDialog);
  private readonly http = inject(HttpClient);

  associativeForm!: FormGroup;
  readonly today = new Date();
  readonly ticks = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  readonly progress = signal<number>(10);
  readonly isMobile = signal<boolean>(false);
  readonly mobileSection = signal<'form' | 'resumo'>('form');
  readonly enviandoPdf = signal<boolean>(false);
  readonly toastMsg = signal<string>('');
  readonly formTick = signal<number>(0);

  readonly calculation = signal<AssociativeCalculation>({
    entradaTotalCaixa: 0,
    fgts: 0,
    entradaAdic: 0,
    valorTotalReforcos: 0,
    totalIntermediarias: 0,
    intermediarias: [],
    saldoParaMensais: 0,
    saldoBrutoMensais: 0,
    valorMensal: 0,
    anosReforcos: [],
    valorCadaAnual: 0,
    limiteReforco: 0,
    reforcoExcedido: false,
    parcelaAcimaSalario: false,
    percentualFinanciamento: 0,
    percentualComprometimentoRenda: 0,
    aprovado: false
  });

  private mediaQuery?: MediaQueryList;
  private onMediaChange?: (e: MediaQueryListEvent) => void;
  private valueSub?: { unsubscribe(): void };
  private arraySub?: { unsubscribe(): void };
  private calcFrameId: number | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly valorProgressao = computed(() => {
    this.formTick();
    const valorMorando = Number(this.associativeForm?.get('valorMorando')?.value) || 0;
    return valorMorando * (this.progress() / 100);
  });

  readonly valorProporcional = computed(() => {
    return this.valorProgressao() + (this.calculation().valorMensal || 0);
  });

  readonly showApprovalBadge = computed(() => {
    this.formTick();
    const venda = Number(this.associativeForm?.get('valorVenda')?.value) || 0;
    return venda > 0 && this.calculation().saldoBrutoMensais <= 0;
  });

  readonly isFormInvalid = computed(() => {
    this.formTick();
    return this.associativeForm ? this.associativeForm.invalid : true;
  });

  private readonly brlFormatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });

  private readonly dateFormatter = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });

  ngOnInit(): void {
    this.initMediaListener();
    this.initForm();

    const scheduleRecalc = () => {
      if (this.calcFrameId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(this.calcFrameId);
      }
      if (typeof requestAnimationFrame === 'function') {
        this.calcFrameId = requestAnimationFrame(() => {
          this.calcFrameId = null;
          this.syncDerivedFormFields();
          this.runCalculations();
          this.formTick.update(v => v + 1);
        });
      } else {
        this.syncDerivedFormFields();
        this.runCalculations();
        this.formTick.update(v => v + 1);
      }
    };

    this.valueSub = this.associativeForm.valueChanges.subscribe({ next: scheduleRecalc });
    this.arraySub = this.intermediariasArray.valueChanges.subscribe({ next: scheduleRecalc });

    this.syncDerivedFormFields();
    this.runCalculations();
    this.formTick.update(v => v + 1);
  }

  ngOnDestroy(): void {
    this.valueSub?.unsubscribe();
    this.arraySub?.unsubscribe();
    if (this.calcFrameId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.calcFrameId);
    }
    if (this.mediaQuery && this.onMediaChange) {
      this.mediaQuery.removeEventListener('change', this.onMediaChange);
    }
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  private initMediaListener(): void {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    this.mediaQuery = window.matchMedia('(max-width: 959px)');
    const apply = (matches: boolean) => this.isMobile.set(matches);
    apply(this.mediaQuery.matches);
    this.onMediaChange = (e: MediaQueryListEvent) => apply(e.matches);
    this.mediaQuery.addEventListener('change', this.onMediaChange);
  }

  private initForm(): void {
    this.associativeForm = this.fb.group({
      nomeTabelaCalculo: ['Associativo'],
      nomeCliente: ['', [Validators.required]],
      nomeCorretor: ['', [Validators.required]],
      salario: [0, [Validators.required, Validators.min(1)]],
      valorVenda: [0, [Validators.required, Validators.min(1)]],
      valorAvaliacao: [0],
      valorMorando: [0, [Validators.required, Validators.min(1)]],
      prazoMensaisMorando: [0, [Validators.required, Validators.min(1)]],
      valorAto: [0, [Validators.required, Validators.min(100)]],
      valorFinanciamento: [0, [Validators.required, Validators.min(1)]],
      possuiFgts: ['nao'],
      valorFgts: [0],
      possuiEntrada: ['nao'],
      valorEntradaAdicional: [0],
      desejaIntermediarias: [false],
      desejaAnuais: [false],
      qtdAnuais: [0],
      valorCadaAnual: [0],
      progressoObra: [10],
      valorObra: [0],
      valorObraMaisParcela: [0],
      prazoMensais: [12, [Validators.min(1), Validators.max(84)]],
      intermediarias: this.fb.array([])
    });
  }

  get intermediariasArray(): FormArray<FormGroup> {
    return this.associativeForm.get('intermediarias') as FormArray<FormGroup>;
  }

  toggleDesejaIntermediarias(checked: boolean): void {
    this.associativeForm.get('desejaIntermediarias')?.setValue(checked, { emitEvent: false });
    if (checked && this.intermediariasArray.length === 0) {
      this.adicionarIntermediaria();
      return;
    }
    this.syncDerivedFormFields();
    this.runCalculations();
    this.formTick.update(v => v + 1);
  }

  adicionarIntermediaria(dataPagamento = '', valor = 0): void {
    const group = this.fb.group({
      dataPagamento: [dataPagamento],
      valor: [valor, [Validators.min(0)]]
    });
    this.intermediariasArray.push(group);
    this.syncDerivedFormFields();
    this.runCalculations();
    this.formTick.update(v => v + 1);
  }

  removerIntermediaria(index: number): void {
    if (index < 0 || index >= this.intermediariasArray.length) return;
    this.intermediariasArray.removeAt(index);
    this.syncDerivedFormFields();
    this.runCalculations();
    this.formTick.update(v => v + 1);
  }

  formatShortDate(isoDate: string): string {
    if (!isoDate) return 'Sem data';
    const parts = isoDate.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoDate;
  }

  private computeTotals(raw: Record<string, any>) {
    const salario = Math.max(0, Number(raw['salario']) || 0);
    const valorVenda = Math.max(0, Number(raw['valorVenda']) || 0);
    const valorFinanciamento = Math.max(0, Number(raw['valorFinanciamento']) || 0);
    const valorMorando = Math.max(0, Number(raw['valorMorando']) || 0);
    const valorAto = Math.max(0, Number(raw['valorAto']) || 0);
    const prazoMensais = Math.max(1, Number(raw['prazoMensais']) || 12);
    const qtdAnuais = Math.max(0, Math.min(9, Number(raw['qtdAnuais']) || 0));
    const valorCadaAnual = Math.max(0, Number(raw['valorCadaAnual']) || 0);

    const entradaTotalCaixa = valorVenda - valorFinanciamento;
    const fgts = raw['possuiFgts'] === 'sim' ? Math.max(0, Number(raw['valorFgts']) || 0) : 0;
    const entradaAdic = raw['possuiEntrada'] === 'sim' ? Math.max(0, Number(raw['valorEntradaAdicional']) || 0) : 0;
    const valorTotalReforcos = raw['desejaAnuais'] ? qtdAnuais * valorCadaAnual : 0;

    const rawIntermediarias: Array<{ dataPagamento?: string; valor?: number }> = Array.isArray(raw['intermediarias'])
      ? raw['intermediarias']
      : [];
    const intermediarias: IntermediariaParcela[] = raw['desejaIntermediarias'] !== false
      ? rawIntermediarias.map(item => ({
          dataPagamento: item.dataPagamento || '',
          valor: Math.max(0, Number(item.valor) || 0)
        }))
      : [];

    const totalIntermediarias = intermediarias.reduce((acc, item) => acc + item.valor, 0);
    const saldoBrutoMensais =
      entradaTotalCaixa - valorAto - fgts - entradaAdic - valorTotalReforcos - totalIntermediarias;
    const saldoParaMensais = saldoBrutoMensais > 0 ? saldoBrutoMensais : 0;
    const valorMensal = saldoParaMensais > 0 ? saldoParaMensais / prazoMensais : 0;
    const valorObra = valorMorando * (this.progress() / 100);

    return {
      salario,
      valorVenda,
      valorFinanciamento,
      valorMorando,
      valorAto,
      prazoMensais,
      qtdAnuais,
      valorCadaAnual,
      entradaTotalCaixa,
      fgts,
      entradaAdic,
      valorTotalReforcos,
      intermediarias,
      totalIntermediarias,
      saldoBrutoMensais,
      saldoParaMensais,
      valorMensal,
      valorObra
    };
  }

  private syncDerivedFormFields(): void {
    if (!this.associativeForm) return;
    const t = this.computeTotals(this.associativeForm.getRawValue());
    this.associativeForm.patchValue(
      {
        progressoObra: this.progress(),
        valorObra: t.valorObra,
        valorObraMaisParcela: t.valorObra + t.valorMensal
      },
      { emitEvent: false }
    );
  }

  updateProgress(value: number | Event): void {
    const raw =
      typeof value === 'number'
        ? value
        : Number((value.target as HTMLInputElement).value);
    const clamped = Math.max(10, Math.min(100, Math.round(raw / 10) * 10 || 10));
    this.progress.set(clamped);
    this.syncDerivedFormFields();
    this.runCalculations();
    this.formTick.update(v => v + 1);
  }

  selectAll(event: FocusEvent): void {
    (event.target as HTMLInputElement | null)?.select();
  }

  runCalculations(): void {
    const f = this.associativeForm.getRawValue();
    const t = this.computeTotals(f);

    const anosReforcos: number[] = [];
    const anoInicio = this.today.getFullYear();
    for (let i = 0; i < t.qtdAnuais; i++) {
      anosReforcos.push(anoInicio + i);
    }

    const limiteReforco = t.salario * 0.5;
    const reforcoExcedido = !!f.desejaAnuais && t.valorCadaAnual > limiteReforco && t.salario > 0;
    const parcelaAcimaSalario = t.salario > 0 && t.valorMensal > t.salario * 0.3;
    const percentualFinanciamento = t.valorVenda > 0 ? (t.valorFinanciamento / t.valorVenda) * 100 : 0;
    const percentualComprometimentoRenda = t.salario > 0 ? (t.valorMensal / t.salario) * 100 : 0;

    this.calculation.set({
      entradaTotalCaixa: t.entradaTotalCaixa,
      fgts: t.fgts,
      entradaAdic: t.entradaAdic,
      valorTotalReforcos: t.valorTotalReforcos,
      totalIntermediarias: t.totalIntermediarias,
      intermediarias: t.intermediarias,
      saldoParaMensais: t.saldoParaMensais,
      saldoBrutoMensais: t.saldoBrutoMensais,
      valorMensal: t.valorMensal,
      anosReforcos,
      valorCadaAnual: t.valorCadaAnual,
      limiteReforco,
      reforcoExcedido,
      parcelaAcimaSalario,
      percentualFinanciamento,
      percentualComprometimentoRenda,
      aprovado: !parcelaAcimaSalario && !reforcoExcedido
    });
  }

  formatCurrency(value: unknown): string {
    return this.brlFormatter.format(Number(value) || 0);
  }

  formatDate(date: Date): string {
    return this.dateFormatter.format(date);
  }

  formatPercent(value: unknown): string {
    const n = Number(value) || 0;
    return `${n.toFixed(1).replace('.', ',')}%`;
  }

  getFieldValue(name: string): unknown {
    this.formTick();
    return this.associativeForm?.get(name)?.value;
  }

  imprimirResumo(): void {
    if (this.associativeForm.invalid) {
      this.associativeForm.markAllAsTouched();
      this.showToast('Preencha os campos obrigatórios antes de gerar o PDF.');
      return;
    }
    const calc = this.calculation();
    const intermediariasFormatadas = calc.intermediarias.map((item, idx) => ({
      parcela: idx + 1,
      dataPagamento: item.dataPagamento,
      dataFormatada: this.formatShortDate(item.dataPagamento),
      valor: item.valor,
      valorFormatado: this.formatCurrency(item.valor)
    }));
    const relatorio = {
      ...this.associativeForm.getRawValue(),
      intermediarias: calc.intermediarias,
      intermediariasFormatadas,
      totalIntermediarias: calc.totalIntermediarias,
      totalIntermediariasFormatado: this.formatCurrency(calc.totalIntermediarias),
      calculo: calc
    };
    this.dialog.open(PdfGenerationComponent, { data: relatorio }).afterClosed().subscribe();
    this.enviarFormulario(relatorio);
  }

  enviarFormulario(dados: unknown): void {
    this.enviandoPdf.set(true);
    this.http.post('/api/contato', dados).subscribe({
      next: () => {
        this.enviandoPdf.set(false);
        this.showToast('Simulação registrada e PDF preparado.');
      },
      error: () => {
        this.enviandoPdf.set(false);
        this.showToast('PDF aberto. Não foi possível sincronizar com o servidor.');
      }
    });
  }

  private showToast(msg: string): void {
    this.toastMsg.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMsg.set(''), 3400);
  }
}