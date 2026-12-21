import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
  ViewChild
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginator, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { PropertyService } from '../../services/property';

export interface Lead {
  id: string;
  nome: string;
  telefone: string;
  qrCode?: string;
  enviado?: boolean;
  ligacoesCount?: number;
  cor?: LeadCor;
  observacao?: string;
}

export type LeadCor = 'cinza' | 'verde' | 'azul' | 'amarelo' | 'vermelho';

export interface ArquivoHistorico {
  id: string;
  nome: string;
  quantidadeContatos: number;
  data: string;
  leads?: Lead[];
}

export interface ColumnConfig {
  key: keyof Lead | 'acoes';
  label: string;
}

interface EstadoPaginacao {
  pageIndex: number;
  pageSize: number;
}

@Component({
  selector: 'app-outbound-offer',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatTableModule,
    MatPaginatorModule,
    MatIconModule,
    MatButtonModule,
    MatExpansionModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule
  ],
  templateUrl: './outbound-offer.html',
  styleUrl: './outbound-offer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OutboundOffer implements OnInit, OnDestroy, AfterViewInit {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly propertyService = inject(PropertyService);

  private readonly STORAGE_MENSAGENS_KEY = 'mensagens_outbound_list';
  private readonly STORAGE_ESTADO_KEY = 'oferta_ativa_estado';
  private readonly MENSAGENS_PADRAO = this.propertyService.mensagensPadrao();

  private mediaQuery?: MediaQueryList;
  private onMediaChange?: (e: MediaQueryListEvent) => void;
  private formTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private formSubs: Array<{ unsubscribe(): void }> = [];

  readonly isMobile = signal(false);
  readonly exibirQrCode = signal(false);
  readonly iniciado = signal(false);
  readonly pausado = signal(false);
  readonly carregandoArquivo = signal(false);
  readonly selectedFile = signal<File | null>(null);
  readonly historicoArquivos = signal<ArquivoHistorico[]>([]);
  readonly mensagemList = signal<any[]>([]);
  readonly mensagemIndex = signal(0);

  readonly tando = signal(0);
  readonly ligacao = signal(0);
  readonly de = signal(0);
  readonly ultimoContato = signal('');

  readonly filtroBusca = signal('');
  readonly filtroCor = signal<LeadCor | 'todas'>('todas');
  readonly filtroStatus = signal<'todos' | 'pendentes' | 'contatados'>('todos');
  readonly editingNoteId = signal<string | null>(null);
  readonly notaDraft = signal('');
  readonly toastMsg = signal('');
  readonly toastAction = signal<{ label: string; fn: () => void } | null>(null);

  readonly tagsRapidas = ['Não atendeu', 'Retornar depois', 'Interessado', 'Sem interesse'];
  readonly colorOptions: LeadCor[] = ['cinza', 'verde', 'azul', 'amarelo', 'vermelho'];
  readonly contagemCores = signal<Record<LeadCor, number>>({ cinza: 0, verde: 0, azul: 0, amarelo: 0, vermelho: 0 });

  readonly columns: ColumnConfig[] = [
    { key: 'nome', label: 'Nome' },
    { key: 'acoes', label: 'Ações' }
  ];
  readonly displayedColumns = this.columns.map(c => c.key);
  readonly dataSource = new MatTableDataSource<Lead>([]);

  readonly mensagem = new FormControl('', { nonNullable: true });
  readonly intervalo = new FormControl(5, { nonNullable: true });
  readonly mensagens = new FormControl<any>('', { nonNullable: true });
  readonly colunaNome = new FormControl(1, { nonNullable: true });
  readonly colunaContato = new FormControl(2, { nonNullable: true });
  readonly nomeMensagem = new FormControl('', { nonNullable: true });
  readonly nomeEmpresaMensagem = new FormControl('', { nonNullable: true });
  readonly contatosColados = new FormControl('', { nonNullable: true });
  readonly genero = new FormControl<any>('', { nonNullable: true });

  private paginacaoSalva: EstadoPaginacao = { pageIndex: 0, pageSize: 5 };
  @ViewChild(MatPaginator) paginator!: MatPaginator;

  ngOnInit(): void {
    if (typeof window !== 'undefined' && window.matchMedia) {
      this.mediaQuery = window.matchMedia('(max-width: 959px)');
      const applyMobile = (matches: boolean) => {
        this.isMobile.set(matches);
        if (matches) this.exibirQrCode.set(false);
        this.cdr.markForCheck();
      };
      applyMobile(this.mediaQuery.matches);
      this.onMediaChange = (e: MediaQueryListEvent) => applyMobile(e.matches);
      this.mediaQuery.addEventListener('change', this.onMediaChange);
    }

    this.configurarFiltroTabela();
    this.carregarMensagens();
    this.carregarEstadoLocalStorage();
    this.atualizarContagemCores();
    this.observarAlteracoesFormulario();
  }

  ngOnDestroy(): void {
    this.salvarEstadoLocalStorage();
    if (this.mediaQuery && this.onMediaChange) {
      this.mediaQuery.removeEventListener('change', this.onMediaChange);
    }
    if (this.formTimer) clearTimeout(this.formTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.formSubs.forEach(s => s.unsubscribe());
  }

  ngAfterViewInit(): void {
    if (this.paginator) {
      this.paginator.pageIndex = this.paginacaoSalva.pageIndex;
      this.paginator.pageSize = this.paginacaoSalva.pageSize;
      this.dataSource.paginator = this.paginator;
    }
  }

  private observarAlteracoesFormulario(): void {
    const onChange = () => {
      if (this.formTimer) clearTimeout(this.formTimer);
      this.formTimer = setTimeout(() => {
        if (this.exibirQrCode()) this.atualizarQrCodesVisiveis();
        this.salvarEstadoLocalStorage();
      }, 300);
    };

    const controls: Array<{ valueChanges: { subscribe(next: () => void): { unsubscribe(): void } } }> = [
      this.mensagem,
      this.intervalo,
      this.colunaNome,
      this.colunaContato,
      this.nomeMensagem,
      this.nomeEmpresaMensagem,
      this.contatosColados,
      this.genero
    ];

    for (const ctrl of controls) {
      this.formSubs.push(ctrl.valueChanges.subscribe(onChange));
    }
  }

  onPageChange(event: PageEvent): void {
    this.paginacaoSalva = { pageIndex: event.pageIndex, pageSize: event.pageSize };
    if (this.exibirQrCode()) this.atualizarQrCodesVisiveis();
    this.salvarEstadoLocalStorage();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      this.selectedFile.set(file);
      this.processarArquivo(file);
      input.value = '';
    }
  }

  async carregarContatosColados(): Promise<void> {
    const conteudo = this.contatosColados.value?.trim();
    if (!conteudo) return;
    await this.aplicarTextoLeads(conteudo, 0, 1);
  }

  limparContatosColados(): void {
    this.contatosColados.setValue('', { emitEvent: false });
    this.salvarEstadoLocalStorage();
  }

  private processarArquivo(file: File): void {
    this.carregandoArquivo.set(true);
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const conteudo = e.target?.result as string;
        if (conteudo) {
          await this.aplicarTextoLeads(conteudo);
          const novoItem: ArquivoHistorico = {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            nome: file.name,
            quantidadeContatos: this.dataSource.data.length,
            data: new Date().toISOString(),
            leads: this.dataSource.data.map(l => ({ ...l }))
          };
          this.historicoArquivos.update(lista => [novoItem, ...lista].slice(0, 12));
          this.salvarEstadoLocalStorage();
          this.cdr.markForCheck();
        }
      } catch (err) {
        console.error('Erro ao processar o arquivo:', err);
      } finally {
        this.carregandoArquivo.set(false);
      }
    };
    reader.onerror = () => this.carregandoArquivo.set(false);
    reader.readAsText(file, 'UTF-8');
  }

  private async aplicarTextoLeads(conteudo: string, idxNomeOverride?: number, idxContatoOverride?: number): Promise<void> {
    this.tando.set(0);
    this.ligacao.set(0);
    this.ultimoContato.set('');
    this.carregandoArquivo.set(true);
    try {
      const { leads: novosLeads, semTelefone } = await this.converterTextoParaLeads(conteudo, idxNomeOverride, idxContatoOverride);
      this.dataSource.data = novosLeads;
      this.de.set(novosLeads.length);
      this.atualizarContagemCores();
      this.aplicarFiltros();
      if (this.paginator) {
        this.paginator.firstPage();
        this.paginacaoSalva.pageIndex = 0;
      }
      if (this.exibirQrCode()) await this.atualizarQrCodesVisiveis();
      this.salvarEstadoLocalStorage();
      const aviso = semTelefone > 0 ? ` (${semTelefone} sem telefone válido)` : '';
      this.mostrarFeedback(`${novosLeads.length} contatos carregados${aviso}.`);
    } catch (error) {
      console.error('Erro ao processar os contatos:', error);
      this.mostrarFeedback('Erro ao processar os contatos.');
    } finally {
      this.carregandoArquivo.set(false);
    }
  }

  private async converterTextoParaLeads(
    texto: string,
    idxNomeOverride?: number,
    idxContatoOverride?: number
  ): Promise<{ leads: Lead[]; semTelefone: number }> {
    const linhasBrutas = texto.split(/\r\n|\n|\r/);
    const primeiraLinhaIdx = linhasBrutas.findIndex(l => l.trim().length > 0);
    if (primeiraLinhaIdx === -1) return { leads: [], semTelefone: 0 };

    const primeiraLinhaValida = linhasBrutas[primeiraLinhaIdx];
    const separador = primeiraLinhaValida.includes(';') ? ';' : ',';
    const cabecalhoCols = this.parseCSVLine(primeiraLinhaValida, separador).map(c => c.toLowerCase());
    const ehCabecalho = cabecalhoCols.some(c => /^(nome|name|cliente|lead|contato|telefone|fone|celular|whatsapp|tel)$/.test(c.trim()));

    let idxNome = idxNomeOverride ?? (this.colunaNome.value ?? 1) - 1;
    let idxContato = idxContatoOverride ?? (this.colunaContato.value ?? 2) - 1;

    if (ehCabecalho) {
      const dNome = cabecalhoCols.findIndex(c => /nome|name|cliente|lead/.test(c));
      const dTel = cabecalhoCols.findIndex(c => /telefone|fone|celular|whatsapp|contato|tel/.test(c));
      if (dNome !== -1) idxNome = dNome;
      if (dTel !== -1 && dTel !== idxNome) idxContato = dTel;
    }

    const leads: Lead[] = [];
    let semTelefone = 0;
    let leadId = 1;
    const inicio = ehCabecalho ? primeiraLinhaIdx + 1 : 0;

    for (let i = inicio; i < linhasBrutas.length; i++) {
      const linha = linhasBrutas[i].trim();
      if (!linha) continue;
      const colunas = this.parseCSVLine(linha, separador);
      const nome = colunas[idxNome] ? colunas[idxNome].trim() : 'Sem Nome';
      const telefone = this.limparTelefone(colunas[idxContato] || '');
      if (nome !== 'Sem Nome' || telefone.length > 2) {
        if (telefone.length <= 2) semTelefone++;
        leads.push({
          id: (leadId++).toString(),
          nome,
          telefone,
          enviado: false,
          ligacoesCount: 0,
          cor: 'cinza',
          observacao: ''
        });
      }
    }
    return { leads, semTelefone };
  }

  private parseCSVLine(line: string, separator: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') inQuotes = !inQuotes;
      else if (char === separator && !inQuotes) {
        result.push(current.trim().replace(/^"|"$/g, ''));
        current = '';
      } else current += char;
    }
    result.push(current.trim().replace(/^"|"$/g, ''));
    return result;
  }

  private obterProximaMensagem(): string {
    const lista = this.mensagemList();
    if (Array.isArray(lista) && lista.length > 0) {
      const idx = this.mensagemIndex() % lista.length;
      const item = lista[idx];
      const textoLista = typeof item === 'string' ? item : item?.mensagem;
      this.mensagemIndex.set((idx + 1) % lista.length);
      if (textoLista) {
        this.mensagem.setValue(textoLista, { emitEvent: false });
        return textoLista;
      }
    }
    return this.mensagem.value || '';
  }

  chamarAgora(lead: Lead, auto: boolean): void {
    if (!lead.telefone || lead.enviado) return;
    lead.enviado = true;
    this.dataSource.data = [...this.dataSource.data];

    let msg = this.obterProximaMensagem();
    const hora = new Date().getHours();
    const periodo = hora > 4 && hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
    if (this.nomeMensagem.value) msg = msg.replace('Adriano Abrantes', this.nomeMensagem.value);
    if (this.nomeEmpresaMensagem.value) msg = msg.replace('Conx', this.nomeEmpresaMensagem.value);
    if (this.genero.value === 'F') msg = msg.replace('consultor', 'consultora');
    if (this.genero.value === 'F') msg = msg.replace('imobiliário', 'imobiliária');

    const texto = `${periodo} ${lead.nome} ${msg}`.trim();
    const novaAba = window.open(`https://wa.me/${lead.telefone}?text=${encodeURIComponent(texto)}`, '_blank');
    if (!novaAba && auto) {
      this.pausado.set(true);
      this.mostrarFeedback('Pop-up bloqueado pelo navegador. Use "Chamar Próximo" ou libere os pop-ups.');
    }

    this.ultimoContato.set(lead.nome);
    this.tando.update(v => v + 1);
    this.aplicarFiltros();
    this.salvarEstadoLocalStorage();
  }

  ligarAgora(lead: Lead): void {
    if (!lead.telefone) return;
    lead.ligacoesCount = (lead.ligacoesCount || 0) + 1;
    this.ligacao.update(v => v + 1);
    this.ultimoContato.set(lead.nome);
    this.dataSource.data = [...this.dataSource.data];
    this.cdr.markForCheck();
    this.salvarEstadoLocalStorage();

    const num = lead.telefone.startsWith('55') ? lead.telefone.substring(2) : lead.telefone;
    window.location.href = `tel:0${num}`;
  }

  async play(): Promise<void> {
    const seg = Number(this.intervalo.value) || 0;
    if (seg < 5) return;
    this.pausado.set(false);
    if (this.iniciado()) return;
    this.iniciado.set(true);

    while (this.iniciado()) {
      if (this.pausado()) {
        await this.delay(1000);
        continue;
      }
      const prox = this.dataSource.data.find(l => !l.enviado && l.telefone.length > 2);
      if (!prox) {
        this.iniciado.set(false);
        break;
      }
      this.chamarAgora(prox, true);
      await this.delay(seg * 1000);
    }
  }

  pause(): void { this.pausado.set(true); }

  stop(): void {
    this.iniciado.set(false);
    this.pausado.set(false);
  }

  voltarUm(): void {
    const ultimo = [...this.dataSource.data].reverse().find(l => l.enviado);
    if (ultimo) {
      ultimo.enviado = false;
      this.dataSource.data = [...this.dataSource.data];
      this.tando.update(v => Math.max(0, v - 1));
      this.aplicarFiltros();
      this.salvarEstadoLocalStorage();
    }
  }

  voltarTodos(): void {
    this.mostrarConfirmacao('Reiniciar todos os contatos enviados?', () => {
      this.stop();
      this.dataSource.data.forEach(l => (l.enviado = false));
      this.dataSource.data = [...this.dataSource.data];
      this.tando.set(0);
      this.ultimoContato.set('');
      this.aplicarFiltros();
      this.salvarEstadoLocalStorage();
      this.cdr.markForCheck();
      this.mostrarFeedback('Envios reiniciados.');
    });
  }

  avancarUm(): void {
    const prox = this.dataSource.data.find(l => !l.enviado && l.telefone.length > 2);
    if (prox) this.chamarAgora(prox, true);
  }

  selecionarCor(lead: Lead, cor: LeadCor): void {
    lead.cor = cor;
    this.dataSource.data = [...this.dataSource.data];
    this.atualizarContagemCores();
    this.aplicarFiltros(false);
    this.cdr.markForCheck();
    this.salvarEstadoLocalStorage();
  }

  private atualizarContagemCores(): void {
    const counts: Record<LeadCor, number> = { cinza: 0, verde: 0, azul: 0, amarelo: 0, vermelho: 0 };
    for (const l of this.dataSource.data) counts[l.cor || 'cinza']++;
    this.contagemCores.set(counts);
  }

  private configurarFiltroTabela(): void {
    this.dataSource.filterPredicate = (lead: Lead, json: string) => {
      if (!json) return true;
      try {
        const { busca, cor, status } = JSON.parse(json);
        const t = (busca || '').trim().toLowerCase();
        const mBusca = !t || (lead.nome || '').toLowerCase().includes(t) || (lead.telefone || '').toLowerCase().includes(t) || (lead.observacao || '').toLowerCase().includes(t);
        const mCor = cor === 'todas' || (lead.cor || 'cinza') === cor;
        const mStatus = status === 'todos' || (status === 'pendentes' && !lead.enviado) || (status === 'contatados' && !!lead.enviado);
        return mBusca && mCor && mStatus;
      } catch {
        return true;
      }
    };
  }

  aplicarFiltros(resetarPagina = true): void {
    this.dataSource.filter = JSON.stringify({ busca: this.filtroBusca(), cor: this.filtroCor(), status: this.filtroStatus() });
    const paginator = this.dataSource.paginator;
    if (!paginator) return;

    if (resetarPagina) {
      paginator.firstPage();
    } else {
      const total = this.dataSource.filteredData.length;
      const maxPage = Math.max(0, Math.ceil(total / paginator.pageSize) - 1);
      if (paginator.pageIndex > maxPage) {
        paginator.pageIndex = maxPage;
      }
    }
  }

  onBuscaChange(valor: string): void {
    this.filtroBusca.set(valor);
    this.aplicarFiltros();
  }

  selecionarFiltroCor(cor: LeadCor | 'todas'): void {
    this.filtroCor.set(cor);
    this.aplicarFiltros();
  }

  selecionarFiltroStatus(status: 'todos' | 'pendentes' | 'contatados'): void {
    this.filtroStatus.set(status);
    this.aplicarFiltros();
  }

  chamarProximo(): void {
    const prox = this.dataSource.filteredData.find(l => !l.enviado && this.limparTelefone(l.telefone).length > 0);
    if (!prox) {
      this.mostrarFeedback('Nenhum contato pendente com telefone válido.');
      return;
    }
    this.chamarAgora(prox, false);
  }

  @HostListener('document:keydown.alt.n', ['$event'])
  onAtalhoProximo(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
    event.preventDefault();
    this.chamarProximo();
  }

  abrirEdicaoNota(lead: Lead): void {
    if (this.editingNoteId() === lead.id) {
      this.editingNoteId.set(null);
      return;
    }
    this.editingNoteId.set(lead.id);
    this.notaDraft.set(lead.observacao || '');
  }

  aplicarTagNota(tag: string): void { this.notaDraft.set(tag); }

  salvarNota(lead: Lead): void {
    lead.observacao = this.notaDraft().trim();
    this.editingNoteId.set(null);
    this.dataSource.data = [...this.dataSource.data];
    this.aplicarFiltros();
    this.salvarEstadoLocalStorage();
    this.cdr.markForCheck();
    this.mostrarFeedback('Anotação salva.');
  }

  restaurarHistorico(item: ArquivoHistorico): void {
    if (!item.leads?.length) {
      this.mostrarFeedback('Este registro não possui contatos salvos para restaurar.');
      return;
    }
    this.dataSource.data = item.leads.map(l => ({ ...l, cor: l.cor || 'cinza' }));
    this.de.set(this.dataSource.data.length);
    this.tando.set(this.dataSource.data.filter(l => l.enviado).length);
    this.ligacao.set(this.dataSource.data.reduce((acc, l) => acc + (l.ligacoesCount || 0), 0));
    this.atualizarContagemCores();
    this.aplicarFiltros();
    this.salvarEstadoLocalStorage();
    this.cdr.markForCheck();
    this.mostrarFeedback(`Lista "${item.nome}" restaurada.`);
  }

  removerHistorico(index: number, event: Event): void {
    event.stopPropagation();
    this.historicoArquivos.update(lista => lista.filter((_, i) => i !== index));
    this.salvarEstadoLocalStorage();
    this.cdr.markForCheck();
  }

  formatarData(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  exportarCsv(): void {
    const lista = this.dataSource.data;
    if (!lista.length) {
      this.mostrarFeedback('Nenhum contato para exportar.');
      return;
    }
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const linhas = [
      'Nome;Telefone;Cor;Enviado;Ligacoes;Observacao',
      ...lista.map(l => [esc(l.nome), esc(l.telefone), esc(l.cor || 'cinza'), l.enviado ? 'Sim' : 'Não', String(l.ligacoesCount || 0), esc(l.observacao || '')].join(';'))
    ];
    this.baixarArquivo('\uFEFF' + linhas.join('\n'), `oferta_ativa_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8;');
    this.mostrarFeedback('CSV exportado com sucesso.');
  }

  private baixarArquivo(conteudo: string, nome: string, tipo: string): void {
    const blob = new Blob([conteudo], { type: tipo });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  private mostrarFeedback(msg: string): void {
    this.toastAction.set(null);
    this.toastMsg.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.fecharToast(), 3200);
    this.cdr.markForCheck();
  }

  private mostrarConfirmacao(msg: string, fn: () => void): void {
    this.toastMsg.set(msg);
    this.toastAction.set({ label: 'Confirmar', fn });
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.fecharToast(), 5000);
    this.cdr.markForCheck();
  }

  executarToastAction(): void {
    const act = this.toastAction();
    this.fecharToast();
    act?.fn();
  }

  fecharToast(): void {
    this.toastMsg.set('');
    this.toastAction.set(null);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.cdr.markForCheck();
  }

  getCorHex(cor?: LeadCor): string {
    return cor === 'verde' ? '#22C55E' : cor === 'azul' ? '#1b3bf3' : cor === 'amarelo' ? '#eae608' : cor === 'vermelho' ? '#EF4444' : '#94A3B8';
  }

  pularContato(): void {
    const prox = this.dataSource.data.find(l => !l.enviado && l.telefone.length > 2);
    if (prox) {
      prox.enviado = true;
      this.dataSource.data = [...this.dataSource.data];
      this.tando.update(v => v + 1);
      this.aplicarFiltros();
      this.salvarEstadoLocalStorage();
    }
  }

  pularTodos(): void {
    this.stop();
    this.dataSource.data.forEach(l => (l.enviado = true));
    this.dataSource.data = [...this.dataSource.data];
    this.tando.set(this.dataSource.data.length);
    this.aplicarFiltros();
    this.salvarEstadoLocalStorage();
  }

  async toggleQrCode() {
    this.exibirQrCode.update(v => !v);
    if (this.exibirQrCode()) await this.atualizarQrCodesVisiveis();
    this.salvarEstadoLocalStorage();
  }

  private async atualizarQrCodesVisiveis(): Promise<void> {
    if (!this.paginator) return;
    const start = this.paginator.pageIndex * this.paginator.pageSize;
    const pagina = this.dataSource.data.slice(start, start + this.paginator.pageSize);
    for (const lead of pagina) {
      if (!lead.qrCode && lead.telefone) {
        lead.qrCode = await this.gerarQrCodeWhatsApp(lead.nome, lead.telefone);
      }
    }
    this.dataSource.data = [...this.dataSource.data];
  }

  private async gerarQrCodeWhatsApp(nome: string, telefone: string): Promise<string> {
    if (!telefone) return '';
    const hora = new Date().getHours(); const saudacao = hora > 4 && hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite'; const texto = `${saudacao} ${nome} ${this.mensagem.value || ''}`.trim();
    const url = `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`;
    try {
      const QRCodeModule = await import('qrcode');
      return await QRCodeModule.toDataURL(url, { width: 220, margin: 1 });
    } catch {
      return '';
    }
  }

  private montarEstadoCompleto() {
    return {
      versao: 1,
      exportadoEm: new Date().toISOString(),
      leads: this.dataSource.data.map(({ id, nome, telefone, enviado, ligacoesCount, cor, observacao }) => ({
        id,
        nome,
        telefone,
        enviado,
        ligacoesCount: ligacoesCount || 0,
        cor: cor || 'cinza',
        observacao: observacao || ''
      })),
      mensagem: this.mensagem.value,
      intervalo: this.intervalo.value,
      colunaNome: this.colunaNome.value,
      nomeMensagem: this.nomeMensagem.value,
      nomeEmpresaMensagem: this.nomeEmpresaMensagem.value,
      colunaContato: this.colunaContato.value,
      contatosColados: this.contatosColados.value,
      mensagemList: this.mensagemList(),
      paginacao: this.paginacaoSalva,
      exibirQrCode: this.exibirQrCode(),
      tando: this.tando(),
      ligacao: this.ligacao(),
      de: this.de(),
      ultimoContato: this.ultimoContato(),
      historicoArquivos: this.historicoArquivos(),
      genero: this.genero.value
    };
  }

  private aplicarEstadoRestaurado(estado: any): void {
    this.dataSource.data = Array.isArray(estado.leads)
      ? estado.leads.map((l: Lead) => ({ ...l, cor: l.cor || 'cinza', observacao: l.observacao || '' }))
      : [];

    if (estado.mensagem !== undefined) this.mensagem.setValue(estado.mensagem, { emitEvent: false });
    if (estado.intervalo !== undefined) this.intervalo.setValue(estado.intervalo, { emitEvent: false });
    if (estado.colunaNome !== undefined) this.colunaNome.setValue(estado.colunaNome, { emitEvent: false });
    if (estado.nomeMensagem !== undefined) this.nomeMensagem.setValue(estado.nomeMensagem, { emitEvent: false });
    if (estado.nomeEmpresaMensagem !== undefined) this.nomeEmpresaMensagem.setValue(estado.nomeEmpresaMensagem, { emitEvent: false });
    if (estado.colunaContato !== undefined) this.colunaContato.setValue(estado.colunaContato, { emitEvent: false });
    if (estado.contatosColados !== undefined) this.contatosColados.setValue(estado.contatosColados, { emitEvent: false });
    if (estado.genero !== undefined) this.genero.setValue(estado.genero, { emitEvent: false });
    if (Array.isArray(estado.mensagemList)) {
      this.mensagemList.set(estado.mensagemList);
      this.salvarMensagens();
    }
    if (estado.paginacao) {
      this.paginacaoSalva = estado.paginacao;
      if (this.paginator) {
        this.paginator.pageIndex = estado.paginacao.pageIndex || 0;
        this.paginator.pageSize = estado.paginacao.pageSize || 5;
      }
    }
    if (estado.exibirQrCode !== undefined) this.exibirQrCode.set(estado.exibirQrCode);
    if (estado.tando !== undefined) this.tando.set(estado.tando);
    if (estado.ligacao !== undefined) this.ligacao.set(estado.ligacao);
    if (estado.de !== undefined) this.de.set(estado.de);
    if (estado.ultimoContato !== undefined) this.ultimoContato.set(estado.ultimoContato);
    if (Array.isArray(estado.historicoArquivos)) this.historicoArquivos.set(estado.historicoArquivos);

    this.atualizarContagemCores();
    this.aplicarFiltros(false);
    this.cdr.markForCheck();
  }

  exportarBackup(): void {
    this.baixarArquivo(
      JSON.stringify(this.montarEstadoCompleto()),
      `oferta_ativa_backup_${new Date().toISOString().slice(0, 10)}.json`,
      'application/json;charset=utf-8;'
    );
    this.mostrarFeedback('Backup completo exportado com sucesso.');
  }

  importarBackup(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const estado = JSON.parse(e.target?.result as string);
        if (!estado || typeof estado !== 'object' || !('leads' in estado)) {
          this.mostrarFeedback('Arquivo de backup inválido.');
          return;
        }
        this.aplicarEstadoRestaurado(estado);
        this.salvarEstadoLocalStorage();
        this.mostrarFeedback('Backup restaurado com sucesso!');
      } catch {
        this.mostrarFeedback('Não foi possível ler o arquivo de backup.');
      } finally {
        input.value = '';
      }
    };
    reader.readAsText(file, 'UTF-8');
  }

  private salvarEstadoLocalStorage(): void {
    try {
      localStorage.setItem(this.STORAGE_ESTADO_KEY, JSON.stringify(this.montarEstadoCompleto()));
    } catch (e) {
      console.warn('Não foi possível gravar no LocalStorage:', e);
    }
  }

  private carregarEstadoLocalStorage(): void {
    const raw = localStorage.getItem(this.STORAGE_ESTADO_KEY);
    if (!raw) return;
    try {
      this.aplicarEstadoRestaurado(JSON.parse(raw));
    } catch (e) {
      console.error('Erro ao restaurar estado:', e);
    }
  }

  limparEstado(): void {
    this.mostrarConfirmacao('Limpar todos os contatos e histórico?', () => {
      localStorage.removeItem(this.STORAGE_ESTADO_KEY);
      this.dataSource.data = [];
      this.contatosColados.setValue('', { emitEvent: false });
      this.tando.set(0);
      this.ligacao.set(0);
      this.de.set(0);
      this.ultimoContato.set('');
      this.historicoArquivos.set([]);
      this.atualizarContagemCores();
      this.aplicarFiltros();
      this.cdr.markForCheck();
      this.mostrarFeedback('Dados limpos.');
    });
  }

  private carregarMensagens(): void {
    const raw = localStorage.getItem(this.STORAGE_MENSAGENS_KEY);
    if (raw) {
      try {
        this.mensagemList.set(JSON.parse(raw));
        return;
      } catch { }
    }
    this.mensagemList.set([...this.MENSAGENS_PADRAO]);
    this.salvarMensagens();
  }

  private salvarMensagens(): void {
    localStorage.setItem(this.STORAGE_MENSAGENS_KEY, JSON.stringify(this.mensagemList()));
  }

  adicionarMensagem(): void {
    const texto = this.mensagem.value;
    if (!texto) return;
    this.mensagemList.update(list => [...list, texto]);
    this.salvarMensagens();
    this.salvarEstadoLocalStorage();
  }

  onMensagemSelecionada(sel: any): void {
    if (sel) this.mensagem.setValue((typeof sel === 'string' ? sel : sel.mensagem) || '');
  }

  private limparTelefone(telefone: string): string {
    if (!telefone) return '';
    const num = telefone.replace(/\D/g, '');
    return !num ? '' : num.startsWith('55') ? num : '55' + num;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

}