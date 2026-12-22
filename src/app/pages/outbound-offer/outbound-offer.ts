import {
  ChangeDetectionStrategy,
  Component,
  computed,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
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
export type FiltroStatus = 'todos' | 'pendentes' | 'contatados';

export interface ArquivoHistorico {
  id: string;
  nome: string;
  quantidadeContatos: number;
  data: string;
  leads?: Lead[];
}

interface MensagemTemplate {
  titulo?: string;
  mensagem: string;
}

interface EstadoPaginacao {
  pageIndex: number;
  pageSize: number;
}

@Component({
  selector: 'app-outbound-offer',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './outbound-offer.html',
  styleUrl: './outbound-offer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OutboundOffer implements OnInit, OnDestroy {
  private readonly propertyService = inject(PropertyService);

  private readonly STORAGE_MENSAGENS_KEY = 'mensagens_outbound_list';
  private readonly STORAGE_ESTADO_KEY = 'oferta_ativa_estado';
  private readonly MENSAGENS_PADRAO = this.propertyService.mensagensPadrao();

  private mediaQuery?: MediaQueryList;
  private onMediaChange?: (e: MediaQueryListEvent) => void;
  private formTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private formSubs: Array<{ unsubscribe(): void }> = [];
  private qrModulePromise: Promise<typeof import('qrcode')> | null = null;
  private readonly qrCache = new Map<string, string>();
  private qrRunId = 0;

  // UI & Layout signals
  readonly isMobile = signal(false);
  readonly settingsOpen = signal(true);
  readonly dragActive = signal(false);
  readonly activeColorMenuId = signal<string | null>(null);
  readonly activeTab = signal<'config' | 'contatos' | 'historico'>('contatos');
  readonly showPreview = signal(true);

  // Core state signals
  readonly leads = signal<Lead[]>([]);
  readonly exibirQrCode = signal(false);
  readonly iniciado = signal(false);
  readonly pausado = signal(false);
  readonly carregandoArquivo = signal(false);
  readonly selectedFile = signal<File | null>(null);
  readonly historicoArquivos = signal<ArquivoHistorico[]>([]);
  readonly mensagemList = signal<Array<string | MensagemTemplate>>([]);
  readonly mensagemIndex = signal(0);

  // Metrics
  readonly tando = signal(0);
  readonly ligacao = signal(0);
  readonly de = signal(0);
  readonly ultimoContato = signal('');

  // Filters & Pagination (zero MatTableDataSource overhead)
  readonly filtroBusca = signal('');
  readonly filtroCor = signal<LeadCor | 'todas'>('todas');
  readonly filtroStatus = signal<FiltroStatus>('todos');
  readonly pageIndex = signal(0);
  readonly pageSize = signal(10);
  readonly pageSizeOptions = [5, 10, 20, 50, 75, 100, 150, 200, 250, 300];

  // Notes & Toast
  readonly editingNoteId = signal<string | null>(null);
  readonly notaDraft = signal('');
  readonly toastMsg = signal('');
  readonly toastAction = signal<{ label: string; fn: () => void } | null>(null);

  // Constants
  readonly tagsRapidas = ['Não atendeu', 'Retornar depois', 'Interessado', 'Sem interesse'];
  readonly colorOptions: LeadCor[] = ['cinza', 'verde', 'azul', 'amarelo', 'vermelho'];
  readonly colorLabels: Record<LeadCor, string> = {
    cinza: 'Sem resposta',
    verde: 'Interessado',
    azul: 'Comprou',
    amarelo: 'Adiou',
    vermelho: 'Sem interesse'
  };

  // Reactive Form Controls (compatible with original API)
  readonly mensagem = new FormControl('', { nonNullable: true });
  readonly intervalo = new FormControl(5, { nonNullable: true });
  readonly mensagens = new FormControl<string | MensagemTemplate | ''>('', { nonNullable: true });
  readonly colunaNome = new FormControl(1, { nonNullable: true });
  readonly colunaContato = new FormControl(2, { nonNullable: true });
  readonly nomeMensagem = new FormControl('', { nonNullable: true });
  readonly nomeEmpresaMensagem = new FormControl('', { nonNullable: true });
  readonly contatosColados = new FormControl('', { nonNullable: true });
  readonly genero = new FormControl<'M' | 'F' | ''>('', { nonNullable: true });

  // Mirror signal for live message preview reactivity
  private readonly mensagemTick = signal(0);

  // Computed signals (auto-memoized, OnPush-native)
  readonly contagemCores = computed<Record<LeadCor, number>>(() => {
    const counts: Record<LeadCor, number> = { cinza: 0, verde: 0, azul: 0, amarelo: 0, vermelho: 0 };
    for (const l of this.leads()) {
      counts[l.cor || 'cinza']++;
    }
    return counts;
  });

  readonly totalPendentes = computed(() => this.leads().filter(l => !l.enviado).length);

  readonly progressoPercent = computed(() => {
    const total = this.de();
    if (total <= 0) return 0;
    return Math.min(100, Math.round((this.tando() / total) * 100));
  });

  readonly filteredLeads = computed(() => {
    const busca = this.filtroBusca().trim().toLowerCase();
    const cor = this.filtroCor();
    const status = this.filtroStatus();

    return this.leads().filter(lead => {
      const mBusca =
        !busca ||
        (lead.nome || '').toLowerCase().includes(busca) ||
        (lead.telefone || '').toLowerCase().includes(busca) ||
        (lead.observacao || '').toLowerCase().includes(busca);
      const mCor = cor === 'todas' || (lead.cor || 'cinza') === cor;
      const mStatus =
        status === 'todos' ||
        (status === 'pendentes' && !lead.enviado) ||
        (status === 'contatados' && !!lead.enviado);
      return mBusca && mCor && mStatus;
    });
  });

  readonly totalPages = computed(() => {
    const size = this.pageSize();
    return Math.max(1, Math.ceil(this.filteredLeads().length / size));
  });

  readonly paginatedLeads = computed(() => {
    const list = this.filteredLeads();
    const safePage = Math.min(this.pageIndex(), Math.max(0, this.totalPages() - 1));
    const start = safePage * this.pageSize();
    return list.slice(start, start + this.pageSize());
  });

  readonly pageRangeLabel = computed(() => {
    const total = this.filteredLeads().length;
    if (total === 0) return '0 de 0';
    const start = this.pageIndex() * this.pageSize() + 1;
    const end = Math.min(total, start + this.pageSize() - 1);
    return `${start}–${end} de ${total}`;
  });

  readonly hasPendingValidLead = computed(() =>
    this.filteredLeads().some(l => !l.enviado && this.limparTelefone(l.telefone).length > 0)
  );

  readonly previewMensagem = computed(() => {
    this.mensagemTick();
    const base = this.mensagem.value || '';
    if (!base.trim()) return '';
    const exemplo = this.filteredLeads().find(l => !l.enviado) || this.leads()[0];
    return this.formatarMensagem(exemplo?.nome || 'Cliente', base);
  });

  readonly statusTexto = computed(() => {
    if (this.iniciado() && !this.pausado()) return 'Enviando';
    if (this.iniciado() && this.pausado()) return 'Pausado';
    return 'Pronto';
  });

  readonly canPasteLoad = computed(() => {
    this.mensagemTick();
    return !!this.contatosColados.value?.trim();
  });

  readonly canPasteClear = computed(() => {
    this.mensagemTick();
    return !!this.contatosColados.value;
  });

  ngOnInit(): void {
    if (typeof window !== 'undefined' && window.matchMedia) {
      this.mediaQuery = window.matchMedia('(max-width: 959px)');
      const applyMobile = (matches: boolean) => {
        this.isMobile.set(matches);
        if (matches) this.exibirQrCode.set(false);
      };
      applyMobile(this.mediaQuery.matches);
      this.onMediaChange = (e: MediaQueryListEvent) => applyMobile(e.matches);
      this.mediaQuery.addEventListener('change', this.onMediaChange);
    }

    this.carregarMensagens();
    this.carregarEstadoLocalStorage();
    this.observarAlteracoesFormulario();
  }

  ngOnDestroy(): void {
    this.stop();
    this.salvarEstadoLocalStorage();
    if (this.mediaQuery && this.onMediaChange) {
      this.mediaQuery.removeEventListener('change', this.onMediaChange);
    }
    if (this.formTimer) clearTimeout(this.formTimer);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.formSubs.forEach(s => s.unsubscribe());
  }

  private observarAlteracoesFormulario(): void {
    const onChange = () => {
      this.mensagemTick.update(v => v + 1);
      if (this.formTimer) clearTimeout(this.formTimer);
      this.formTimer = setTimeout(() => {
        if (this.exibirQrCode()) this.atualizarQrCodesVisiveis();
        this.salvarEstadoLocalStorage();
      }, 280);
    };

    const controls: Array<{ valueChanges: { subscribe(observer: { next: () => void }): { unsubscribe(): void } } }> = [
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
      this.formSubs.push(ctrl.valueChanges.subscribe({ next: onChange }));
    }
  }

  // Global listeners
  @HostListener('document:keydown.alt.n', ['$event'])
  onAtalhoProximo(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
    event.preventDefault();
    this.chamarProximo();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.activeColorMenuId()) this.activeColorMenuId.set(null);
    if (this.editingNoteId()) this.editingNoteId.set(null);
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.activeColorMenuId()) this.activeColorMenuId.set(null);
  }

  // Layout controls
  toggleSettings(): void {
    this.settingsOpen.update(v => !v);
  }

  // Drag & Drop CSV/TXT upload
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragActive.set(true);
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragActive.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.dragActive.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.selectedFile.set(file);
      this.processarArquivo(file);
    }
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

  // Pagination helpers
  setPageSize(size: number | string): void {
    const nextSize = Number(size) || 10;
    this.pageSize.set(nextSize);
    this.pageIndex.set(0);
    if (this.exibirQrCode()) this.atualizarQrCodesVisiveis();
    this.salvarEstadoLocalStorage();
  }

  goToPage(index: number): void {
    const max = Math.max(0, this.totalPages() - 1);
    const clamped = Math.max(0, Math.min(index, max));
    if (clamped === this.pageIndex()) return;
    this.pageIndex.set(clamped);
    if (this.exibirQrCode()) this.atualizarQrCodesVisiveis();
    this.salvarEstadoLocalStorage();
  }

  private clampPageIndex(): void {
    const max = Math.max(0, this.totalPages() - 1);
    if (this.pageIndex() > max) {
      this.pageIndex.set(max);
    }
  }

  // Contacts ingestion
  async carregarContatosColados(): Promise<void> {
    const conteudo = this.contatosColados.value?.trim();
    if (!conteudo) return;
    await this.aplicarTextoLeads(conteudo, 0, 1);
    if (this.isMobile()) this.activeTab.set('contatos');
  }

  limparContatosColados(): void {
    this.contatosColados.setValue('', { emitEvent: false });
    this.mensagemTick.update(v => v + 1);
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
            quantidadeContatos: this.leads().length,
            data: new Date().toISOString(),
            leads: this.leads().map(l => ({ ...l }))
          };
          this.historicoArquivos.update(lista => [novoItem, ...lista].slice(0, 12));
          this.salvarEstadoLocalStorage();
          if (this.isMobile()) this.activeTab.set('contatos');
        }
      } catch (err) {
        console.error('Erro ao processar o arquivo:', err);
        this.mostrarFeedback('Erro ao processar o arquivo.');
      } finally {
        this.carregandoArquivo.set(false);
      }
    };
    reader.onerror = () => {
      this.carregandoArquivo.set(false);
      this.mostrarFeedback('Não foi possível ler o arquivo.');
    };
    reader.readAsText(file, 'UTF-8');
  }

  private async aplicarTextoLeads(
    conteudo: string,
    idxNomeOverride?: number,
    idxContatoOverride?: number
  ): Promise<void> {
    this.tando.set(0);
    this.ligacao.set(0);
    this.ultimoContato.set('');
    this.carregandoArquivo.set(true);
    try {
      const { leads: novosLeads, semTelefone } = await this.converterTextoParaLeads(
        conteudo,
        idxNomeOverride,
        idxContatoOverride
      );
      this.leads.set(novosLeads);
      this.de.set(novosLeads.length);
      this.pageIndex.set(0);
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
    const ehCabecalho = cabecalhoCols.some(c =>
      /^(nome|name|cliente|lead|contato|telefone|fone|celular|whatsapp|tel)$/.test(c.trim())
    );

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

  // Message formatting & rotation
  private obterProximaMensagem(): string {
    const lista = this.mensagemList();
    if (Array.isArray(lista) && lista.length > 0) {
      const idx = this.mensagemIndex() % lista.length;
      const item = lista[idx];
      const textoLista = typeof item === 'string' ? item : item?.mensagem;
      this.mensagemIndex.set((idx + 1) % lista.length);
      if (textoLista) {
        this.mensagem.setValue(textoLista, { emitEvent: false });
        this.mensagemTick.update(v => v + 1);
        return textoLista;
      }
    }
    return this.mensagem.value || '';
  }

  private formatarMensagem(nomeLead: string, base: string): string {
    let msg = base;
    const hora = new Date().getHours();
    const periodo = hora > 4 && hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
    if (this.nomeMensagem.value) msg = msg.replaceAll('Adriano Abrantes', this.nomeMensagem.value);
    if (this.nomeEmpresaMensagem.value) msg = msg.replaceAll('Conx', this.nomeEmpresaMensagem.value);
    if (this.genero.value === 'F') {
      msg = msg.replaceAll('consultor', 'consultora');
      msg = msg.replaceAll('imobiliário', 'imobiliária');
    }
    return `${periodo} ${nomeLead} ${msg}`.trim();
  }

  getTemplateLabel(item: string | MensagemTemplate): string {
    return typeof item === 'string' ? item : item.titulo || item.mensagem;
  }

  getTemplateValue(index: number): string {
    return String(index);
  }

  onMensagemIndexSelected(rawIndex: string): void {
    const idx = Number(rawIndex);
    const item = this.mensagemList()[idx];
    if (item !== undefined) {
      this.mensagens.setValue(item, { emitEvent: false });
      this.onMensagemSelecionada(item);
    }
  }

  onMensagemSelecionada(sel: string | MensagemTemplate | null): void {
    if (sel) {
      this.mensagem.setValue((typeof sel === 'string' ? sel : sel.mensagem) || '');
    }
  }

  adicionarMensagem(): void {
    const texto = this.mensagem.value.trim();
    if (!texto) {
      this.mostrarFeedback('Digite uma mensagem antes de salvar.');
      return;
    }
    this.mensagemList.update(list => [...list, texto]);
    this.salvarMensagens();
    this.salvarEstadoLocalStorage();
    this.mostrarFeedback('Mensagem salva nos modelos pré-definidos.');
  }

  // Contact Actions
  chamarAgora(lead: Lead, auto: boolean): void {
    if (!lead.telefone || lead.enviado) return;

    this.leads.update(list => list.map(l => (l.id === lead.id ? { ...l, enviado: true } : l)));

    const msgBase = this.obterProximaMensagem();
    const texto = this.formatarMensagem(lead.nome, msgBase);
    const novaAba = window.open(`https://wa.me/${lead.telefone}?text=${encodeURIComponent(texto)}`, '_blank');
    if (!novaAba && auto) {
      this.pausado.set(true);
      this.mostrarFeedback('Pop-up bloqueado pelo navegador. Use "Chamar Próximo" ou libere os pop-ups.');
    }

    this.ultimoContato.set(lead.nome);
    this.tando.update(v => v + 1);
    this.clampPageIndex();
    this.salvarEstadoLocalStorage();
  }

  ligarAgora(lead: Lead): void {
    if (!lead.telefone) return;
    this.leads.update(list =>
      list.map(l => (l.id === lead.id ? { ...l, ligacoesCount: (l.ligacoesCount || 0) + 1 } : l))
    );
    this.ligacao.update(v => v + 1);
    this.ultimoContato.set(lead.nome);
    this.salvarEstadoLocalStorage();

    const num = lead.telefone.startsWith('55') ? lead.telefone.substring(2) : lead.telefone;
    window.location.href = `tel:0${num}`;
  }

  chamarProximo(): void {
    const prox = this.filteredLeads().find(l => !l.enviado && this.limparTelefone(l.telefone).length > 0);
    if (!prox) {
      this.mostrarFeedback('Nenhum contato pendente com telefone válido.');
      return;
    }
    this.chamarAgora(prox, false);
  }

  // Player Controls
  async play(): Promise<void> {
    const seg = Number(this.intervalo.value) || 0;
    if (seg < 5) {
      this.mostrarFeedback('O intervalo mínimo é de 5 segundos.');
      return;
    }
    this.pausado.set(false);
    if (this.iniciado()) return;
    this.iniciado.set(true);

    while (this.iniciado()) {
      if (this.pausado()) {
        await this.delay(1000);
        continue;
      }
      const prox = this.leads().find(l => !l.enviado && l.telefone.length > 2);
      if (!prox) {
        this.iniciado.set(false);
        this.mostrarFeedback('Fila concluída! Todos os contatos válidos foram chamados.');
        break;
      }
      this.chamarAgora(prox, true);
      await this.delay(seg * 1000);
    }
  }

  pause(): void {
    this.pausado.set(true);
  }

  stop(): void {
    this.iniciado.set(false);
    this.pausado.set(false);
  }

  voltarUm(): void {
    const list = this.leads();
    let idx = -1;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].enviado) {
        idx = i;
        break;
      }
    }
    if (idx === -1) return;
    const alvo = list[idx];
    this.leads.update(arr => arr.map((l, i) => (i === idx ? { ...l, enviado: false } : l)));
    this.tando.update(v => Math.max(0, v - 1));
    this.clampPageIndex();
    this.salvarEstadoLocalStorage();
    this.mostrarFeedback(`${alvo.nome} voltou para a fila.`);
  }

  voltarTodos(): void {
    this.mostrarConfirmacao('Reiniciar todos os contatos enviados?', () => {
      this.stop();
      this.leads.update(arr => arr.map(l => ({ ...l, enviado: false })));
      this.tando.set(0);
      this.ultimoContato.set('');
      this.pageIndex.set(0);
      this.salvarEstadoLocalStorage();
      this.mostrarFeedback('Envios reiniciados.');
    });
  }

  avancarUm(): void {
    const prox = this.leads().find(l => !l.enviado && l.telefone.length > 2);
    if (prox) this.chamarAgora(prox, true);
  }

  pularContato(): void {
    const prox = this.leads().find(l => !l.enviado && l.telefone.length > 2);
    if (!prox) {
      this.mostrarFeedback('Nenhum contato pendente para pular.');
      return;
    }
    this.leads.update(arr => arr.map(l => (l.id === prox.id ? { ...l, enviado: true } : l)));
    this.tando.update(v => v + 1);
    this.ultimoContato.set(prox.nome);
    this.clampPageIndex();
    this.salvarEstadoLocalStorage();
    this.mostrarFeedback(`${prox.nome} marcado como pulado.`);
  }

  pularTodos(): void {
    if (this.leads().length === 0) return;
    this.mostrarConfirmacao('Marcar todos os contatos como enviados?', () => {
      this.stop();
      this.leads.update(arr => arr.map(l => ({ ...l, enviado: true })));
      this.tando.set(this.leads().length);
      this.clampPageIndex();
      this.salvarEstadoLocalStorage();
      this.mostrarFeedback('Todos os contatos foram marcados como enviados.');
    });
  }

  // Color Tags
  toggleColorMenu(leadId: string, event: Event): void {
    event.stopPropagation();
    this.activeColorMenuId.update(curr => (curr === leadId ? null : leadId));
  }

  selecionarCor(lead: Lead, cor: LeadCor, event?: Event): void {
    event?.stopPropagation();
    this.activeColorMenuId.set(null);
    this.leads.update(arr => arr.map(l => (l.id === lead.id ? { ...l, cor } : l)));
    this.clampPageIndex();
    this.salvarEstadoLocalStorage();
  }

  getCorHex(cor?: LeadCor): string {
    return cor === 'verde'
      ? '#34C759'
      : cor === 'azul'
      ? '#007AFF'
      : cor === 'amarelo'
      ? '#FFCC00'
      : cor === 'vermelho'
      ? '#FF3B30'
      : '#8E8E93';
  }

  // Filters
  onBuscaChange(valor: string): void {
    this.filtroBusca.set(valor);
    this.pageIndex.set(0);
  }

  selecionarFiltroCor(cor: LeadCor | 'todas'): void {
    this.filtroCor.set(cor);
    this.pageIndex.set(0);
  }

  selecionarFiltroStatus(status: FiltroStatus): void {
    this.filtroStatus.set(status);
    this.pageIndex.set(0);
  }

  limparFiltros(): void {
    this.filtroBusca.set('');
    this.filtroCor.set('todas');
    this.filtroStatus.set('todos');
    this.pageIndex.set(0);
  }

  // Inline Notes
  abrirEdicaoNota(lead: Lead): void {
    if (this.editingNoteId() === lead.id) {
      this.editingNoteId.set(null);
      return;
    }
    this.editingNoteId.set(lead.id);
    this.notaDraft.set(lead.observacao || '');
  }

  fecharEdicaoNota(): void {
    this.editingNoteId.set(null);
  }

  aplicarTagNota(tag: string): void {
    this.notaDraft.set(tag);
  }

  salvarNota(lead: Lead): void {
    const texto = this.notaDraft().trim();
    this.leads.update(arr => arr.map(l => (l.id === lead.id ? { ...l, observacao: texto } : l)));
    this.editingNoteId.set(null);
    this.clampPageIndex();
    this.salvarEstadoLocalStorage();
    this.mostrarFeedback('Anotação salva.');
  }

  // File History
  restaurarHistorico(item: ArquivoHistorico): void {
    if (!item.leads?.length) {
      this.mostrarFeedback('Este registro não possui contatos salvos para restaurar.');
      return;
    }
    const restored = item.leads.map(l => ({ ...l, cor: l.cor || 'cinza' }));
    this.leads.set(restored);
    this.de.set(restored.length);
    this.tando.set(restored.filter(l => l.enviado).length);
    this.ligacao.set(restored.reduce((acc, l) => acc + (l.ligacoesCount || 0), 0));
    this.pageIndex.set(0);
    this.salvarEstadoLocalStorage();
    if (this.isMobile()) this.activeTab.set('contatos');
    this.mostrarFeedback(`Lista "${item.nome}" restaurada.`);
  }

  removerHistorico(index: number, event: Event): void {
    event.stopPropagation();
    this.historicoArquivos.update(lista => lista.filter((_, i) => i !== index));
    this.salvarEstadoLocalStorage();
  }

  formatarData(iso: string): string {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  formatarTelefoneVisual(telefone: string): string {
    const digits = (telefone || '').replace(/\D/g, '');
    const semPais = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
    if (semPais.length === 11) {
      return `(${semPais.slice(0, 2)}) ${semPais.slice(2, 7)}-${semPais.slice(7)}`;
    }
    if (semPais.length === 10) {
      return `(${semPais.slice(0, 2)}) ${semPais.slice(2, 6)}-${semPais.slice(6)}`;
    }
    return telefone || 'Sem telefone';
  }

  // QR Code (lazy-loaded once, cached in memory, parallel chunked rendering)
  async toggleQrCode(): Promise<void> {
    this.exibirQrCode.update(v => !v);
    if (this.exibirQrCode()) {
      await this.atualizarQrCodesVisiveis();
    } else {
      this.qrRunId++;
    }
    this.salvarEstadoLocalStorage();
  }

  private carregarModuloQr(): Promise<typeof import('qrcode')> {
    if (!this.qrModulePromise) {
      this.qrModulePromise = import('qrcode');
    }
    return this.qrModulePromise;
  }

  private buildWhatsAppUrl(nome: string, telefone: string): string {
    const texto = this.formatarMensagem(nome, this.mensagem.value || '');
    return `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`;
  }

  private async atualizarQrCodesVisiveis(): Promise<void> {
    if (!this.exibirQrCode()) return;
    const runId = ++this.qrRunId;
    const visiveis = this.paginatedLeads().filter(l => !!l.telefone);
    if (visiveis.length === 0) return;

    // 1. Apply instant cache hits immediately (0ms)
    const cacheHits = new Map<string, string>();
    const pendentes: Array<{ id: string; url: string }> = [];
    for (const lead of visiveis) {
      const url = this.buildWhatsAppUrl(lead.nome, lead.telefone);
      const cached = this.qrCache.get(url);
      if (cached) {
        if (lead.qrCode !== cached) cacheHits.set(lead.id, cached);
      } else {
        pendentes.push({ id: lead.id, url });
      }
    }

    if (cacheHits.size > 0) {
      this.leads.update(arr =>
        arr.map(l => (cacheHits.has(l.id) ? { ...l, qrCode: cacheHits.get(l.id) } : l))
      );
    }
    if (pendentes.length === 0) return;

    // 2. Load qrcode module once
    let QRCodeModule: typeof import('qrcode');
    try {
      QRCodeModule = await this.carregarModuloQr();
    } catch {
      return;
    }
    if (runId !== this.qrRunId || !this.exibirQrCode()) return;

    // 3. Generate in parallel chunks for fast progressive rendering without freezing UI
    const CHUNK_SIZE = 6;
    const qrOptions = { width: 156, margin: 1, errorCorrectionLevel: 'L' as const };

    for (let i = 0; i < pendentes.length; i += CHUNK_SIZE) {
      if (runId !== this.qrRunId || !this.exibirQrCode()) return;
      const chunk = pendentes.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(
        chunk.map(async ({ id, url }) => {
          try {
            const dataUrl = await QRCodeModule.toDataURL(url, qrOptions);
            this.qrCache.set(url, dataUrl);
            return { id, dataUrl };
          } catch {
            return null;
          }
        })
      );

      if (runId !== this.qrRunId || !this.exibirQrCode()) return;
      const batch = new Map<string, string>();
      for (const r of results) {
        if (r) batch.set(r.id, r.dataUrl);
      }
      if (batch.size > 0) {
        this.leads.update(arr =>
          arr.map(l => (batch.has(l.id) ? { ...l, qrCode: batch.get(l.id) } : l))
        );
      }
    }
  }

  // Export & Backup
  exportarCsv(): void {
    const lista = this.leads();
    if (!lista.length) {
      this.mostrarFeedback('Nenhum contato para exportar.');
      return;
    }
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const linhas = [
      'Nome;Telefone;Cor;Enviado;Ligacoes;Observacao',
      ...lista.map(l =>
        [
          esc(l.nome),
          esc(l.telefone),
          esc(l.cor || 'cinza'),
          l.enviado ? 'Sim' : 'Não',
          String(l.ligacoesCount || 0),
          esc(l.observacao || '')
        ].join(';')
      )
    ];
    this.baixarArquivo(
      '\uFEFF' + linhas.join('\n'),
      `oferta_ativa_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8;'
    );
    this.mostrarFeedback('CSV exportado com sucesso.');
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

  private montarEstadoCompleto() {
    const paginacao: EstadoPaginacao = { pageIndex: this.pageIndex(), pageSize: this.pageSize() };
    return {
      versao: 1,
      exportadoEm: new Date().toISOString(),
      leads: this.leads().map(({ id, nome, telefone, enviado, ligacoesCount, cor, observacao }) => ({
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
      paginacao,
      exibirQrCode: this.exibirQrCode(),
      tando: this.tando(),
      ligacao: this.ligacao(),
      de: this.de(),
      ultimoContato: this.ultimoContato(),
      historicoArquivos: this.historicoArquivos(),
      genero: this.genero.value
    };
  }

  private aplicarEstadoRestaurado(estado: Record<string, any>): void {
    const restoredLeads: Lead[] = Array.isArray(estado['leads'])
      ? estado['leads'].map((l: Lead) => ({ ...l, cor: l.cor || 'cinza', observacao: l.observacao || '' }))
      : [];
    this.leads.set(restoredLeads);

    if (estado['mensagem'] !== undefined) this.mensagem.setValue(estado['mensagem'], { emitEvent: false });
    if (estado['intervalo'] !== undefined) this.intervalo.setValue(estado['intervalo'], { emitEvent: false });
    if (estado['colunaNome'] !== undefined) this.colunaNome.setValue(estado['colunaNome'], { emitEvent: false });
    if (estado['nomeMensagem'] !== undefined) this.nomeMensagem.setValue(estado['nomeMensagem'], { emitEvent: false });
    if (estado['nomeEmpresaMensagem'] !== undefined) {
      this.nomeEmpresaMensagem.setValue(estado['nomeEmpresaMensagem'], { emitEvent: false });
    }
    if (estado['colunaContato'] !== undefined) this.colunaContato.setValue(estado['colunaContato'], { emitEvent: false });
    if (estado['contatosColados'] !== undefined) this.contatosColados.setValue(estado['contatosColados'], { emitEvent: false });
    if (estado['genero'] !== undefined) this.genero.setValue(estado['genero'], { emitEvent: false });

    if (Array.isArray(estado['mensagemList'])) {
      this.mensagemList.set(estado['mensagemList']);
      this.salvarMensagens();
    }
    if (estado['paginacao']) {
      this.pageIndex.set(estado['paginacao'].pageIndex || 0);
      this.pageSize.set(estado['paginacao'].pageSize || 10);
    }
    if (estado['exibirQrCode'] !== undefined) this.exibirQrCode.set(estado['exibirQrCode']);
    if (estado['tando'] !== undefined) this.tando.set(estado['tando']);
    if (estado['ligacao'] !== undefined) this.ligacao.set(estado['ligacao']);
    if (estado['de'] !== undefined) this.de.set(estado['de']);
    if (estado['ultimoContato'] !== undefined) this.ultimoContato.set(estado['ultimoContato']);
    if (Array.isArray(estado['historicoArquivos'])) this.historicoArquivos.set(estado['historicoArquivos']);

    this.mensagemTick.update(v => v + 1);
    this.clampPageIndex();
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
      this.stop();
      localStorage.removeItem(this.STORAGE_ESTADO_KEY);
      this.leads.set([]);
      this.contatosColados.setValue('', { emitEvent: false });
      this.tando.set(0);
      this.ligacao.set(0);
      this.de.set(0);
      this.ultimoContato.set('');
      this.historicoArquivos.set([]);
      this.pageIndex.set(0);
      this.mensagemTick.update(v => v + 1);
      this.mostrarFeedback('Dados limpos.');
    });
  }

  private carregarMensagens(): void {
    const raw = localStorage.getItem(this.STORAGE_MENSAGENS_KEY);
    if (raw) {
      try {
        this.mensagemList.set(JSON.parse(raw));
        return;
      } catch {
        // fallback to default list
      }
    }
    this.mensagemList.set([...this.MENSAGENS_PADRAO]);
    this.salvarMensagens();
  }

  private salvarMensagens(): void {
    localStorage.setItem(this.STORAGE_MENSAGENS_KEY, JSON.stringify(this.mensagemList()));
  }

  // Toast helpers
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
  }

  private mostrarConfirmacao(msg: string, fn: () => void): void {
    this.toastMsg.set(msg);
    this.toastAction.set({ label: 'Confirmar', fn });
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.fecharToast(), 5500);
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