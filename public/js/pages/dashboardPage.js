import { api } from '../api.js';
import {
  centavosParaReais,
  formatarData,
  formatarMetodoPagamento,
  formatarStatus,
} from '../formatters.js';
import {
  escapeHtml,
  renderBadge,
  renderEmptyState,
  renderErrorState,
  renderLoading,
} from '../ui.js';

const STATUS_ORDEM = [
  { key: 'pendente', label: 'Pendente', variant: 'warning' },
  { key: 'confirmada', label: 'Confirmada', variant: 'success' },
  { key: 'concluida', label: 'Concluída', variant: 'info' },
  { key: 'cancelada', label: 'Cancelada', variant: 'danger' },
];

const METODOS_ORDEM = [
  { key: 'pix', label: 'PIX', variant: 'success' },
  { key: 'dinheiro', label: 'Dinheiro', variant: 'warning' },
  { key: 'cartao_credito', label: 'Cartão de Crédito', variant: 'info' },
  { key: 'cartao_debito', label: 'Cartão de Débito', variant: 'primary' },
];

function renderDistribuicaoReservas(container, reservas) {
  if (reservas.length === 0) {
    renderEmptyState(container, {
      title: 'Sem reservas cadastradas',
      description: 'A distribuição por status aparecerá assim que houver reservas registradas.',
    });
    return;
  }

  const contagens = new Map();
  for (const r of reservas) {
    contagens.set(r.status, (contagens.get(r.status) || 0) + 1);
  }

  container.innerHTML = `
    <div class="bar-list">
      ${STATUS_ORDEM.map((item) => {
        const qtd = contagens.get(item.key) || 0;
        const pct = Math.round((qtd / reservas.length) * 100);
        return `
          <div class="bar-row">
            <div class="bar-row-head">
              <span>${escapeHtml(item.label)}</span>
              <span class="tabular-nums" style="color: var(--color-text-secondary);">
                <strong>${qtd}</strong> (${pct}%)
              </span>
            </div>
            <div class="bar-track">
              <div class="bar-fill bar-fill--${item.variant}" style="width: ${pct}%;"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderDistribuicaoPagamentos(container, pagamentos) {
  if (pagamentos.length === 0) {
    renderEmptyState(container, {
      title: 'Sem pagamentos registrados',
      description: 'A distribuição por forma de pagamento aparecerá após o primeiro recebimento.',
    });
    return;
  }

  const totalGeral = pagamentos.reduce((acc, p) => acc + p.valor_centavos, 0);
  const porMetodo = new Map();
  for (const p of pagamentos) {
    const atual = porMetodo.get(p.metodo) || { valor: 0, qtd: 0 };
    atual.valor += p.valor_centavos;
    atual.qtd += 1;
    porMetodo.set(p.metodo, atual);
  }

  container.innerHTML = `
    <div class="bar-list">
      ${METODOS_ORDEM.map((item) => {
        const dados = porMetodo.get(item.key) || { valor: 0, qtd: 0 };
        const pct = totalGeral > 0 ? Math.round((dados.valor / totalGeral) * 100) : 0;
        const fillClass = item.variant === 'primary' ? 'bar-fill' : `bar-fill bar-fill--${item.variant}`;
        return `
          <div class="bar-row">
            <div class="bar-row-head">
              <span>${escapeHtml(item.label)}</span>
              <span class="tabular-nums" style="color: var(--color-text-secondary);">
                <strong>${escapeHtml(centavosParaReais(dados.valor))}</strong> · ${dados.qtd} (${pct}%)
              </span>
            </div>
            <div class="bar-track">
              <div class="${fillClass}" style="width: ${pct}%;"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderEvolucaoRecebimentos(container, pagamentos) {
  if (pagamentos.length === 0) {
    renderEmptyState(container, {
      title: 'Sem recebimentos para exibir evolução',
      description: 'Os recebimentos agrupados por data aparecerão conforme os pagamentos forem registrados.',
    });
    return;
  }

  const porData = new Map();
  for (const p of pagamentos) {
    porData.set(p.data_pagamento, (porData.get(p.data_pagamento) || 0) + p.valor_centavos);
  }

  const datasOrdenadas = [...porData.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-10);
  const maiorValor = Math.max(...datasOrdenadas.map(([, v]) => v), 1);

  container.innerHTML = `
    <div class="timeline-chart" aria-label="Evolução de recebimentos por data">
      ${datasOrdenadas
        .map(([dataIso, valor]) => {
          const alturaPct = Math.max(6, Math.round((valor / maiorValor) * 100));
          const dataCurta = formatarData(dataIso).slice(0, 5);
          return `
            <div class="timeline-col" title="${escapeHtml(formatarData(dataIso))}: ${escapeHtml(centavosParaReais(valor))}">
              <span class="timeline-value tabular-nums">${escapeHtml(centavosParaReais(valor))}</span>
              <div class="timeline-bar" style="height: ${alturaPct}%;"></div>
              <span class="timeline-label tabular-nums">${escapeHtml(dataCurta)}</span>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

export function calcularIndicadoresDashboard({ quartos = [], clientes = [], reservas = [], pagamentos = [] } = {}) {
  const pagoPorReserva = new Map();
  let totalRecebido = 0;
  for (const p of pagamentos) {
    totalRecebido += p.valor_centavos;
    pagoPorReserva.set(p.reserva_id, (pagoPorReserva.get(p.reserva_id) || 0) + p.valor_centavos);
  }

  const quartosDisponiveis = quartos.filter((q) => q.status === 'disponivel').length;
  const quartosManutencao = quartos.filter((q) => q.status === 'manutencao').length;

  let reservasPendentes = 0;
  let reservasConfirmadas = 0;
  let reservasConcluidas = 0;
  let reservasCanceladas = 0;
  let saldoPendente = 0;

  for (const r of reservas) {
    if (r.status === 'pendente') reservasPendentes += 1;
    else if (r.status === 'confirmada') reservasConfirmadas += 1;
    else if (r.status === 'concluida') reservasConcluidas += 1;
    else if (r.status === 'cancelada') reservasCanceladas += 1;

    if (r.status !== 'cancelada') {
      const pago = pagoPorReserva.get(r.id) || 0;
      saldoPendente += Math.max(0, r.valor_total_centavos - pago);
    }
  }

  const reservasAtivas = reservasPendentes + reservasConfirmadas;
  const reservasRecentes = [...reservas].sort((a, b) => b.id - a.id).slice(0, 5);
  const pagamentosRecentes = [...pagamentos]
    .sort((a, b) => b.data_pagamento.localeCompare(a.data_pagamento) || b.id - a.id)
    .slice(0, 5);

  return {
    totalClientes: clientes.length,
    totalQuartos: quartos.length,
    quartosDisponiveis,
    quartosManutencao,
    reservasPendentes,
    reservasConfirmadas,
    reservasConcluidas,
    reservasCanceladas,
    reservasAtivas,
    totalRecebido,
    saldoPendente,
    reservasRecentes,
    pagamentosRecentes,
  };
}

export async function renderDashboardPage({ container, actionsContainer }) {
  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <button type="button" class="btn btn--secondary" id="btn-atualizar-dashboard">
        Atualizar dados
      </button>
    `;
    actionsContainer.querySelector('#btn-atualizar-dashboard')?.addEventListener('click', carregarDados);
  }

  async function carregarDados() {
    const btnAtualizar = actionsContainer?.querySelector('#btn-atualizar-dashboard');
    if (btnAtualizar) btnAtualizar.disabled = true;
    renderLoading(container, 'Carregando indicadores do hotel...');

    try {
      const [quartos, clientes, reservas, pagamentos] = await Promise.all([
        api.get('/quartos'),
        api.get('/clientes'),
        api.get('/reservas'),
        api.get('/pagamentos'),
      ]);

      const clientesPorId = new Map(clientes.map((c) => [c.id, c]));
      const quartosPorId = new Map(quartos.map((q) => [q.id, q]));
      const reservasPorId = new Map(reservas.map((r) => [r.id, r]));

      const {
        quartosDisponiveis,
        quartosManutencao,
        reservasPendentes,
        reservasConfirmadas,
        reservasConcluidas,
        reservasCanceladas,
        reservasAtivas,
        totalRecebido,
        saldoPendente,
        reservasRecentes,
        pagamentosRecentes,
      } = calcularIndicadoresDashboard({ quartos, clientes, reservas, pagamentos });

      container.innerHTML = `
        <nav class="quick-links" aria-label="Atalhos rápidos">
          <a href="#/quartos" class="quick-link" data-shortcut="quartos">Gerenciar quartos →</a>
          <a href="#/clientes" class="quick-link" data-shortcut="clientes">Gerenciar clientes →</a>
          <a href="#/reservas" class="quick-link" data-shortcut="reservas">Gerenciar reservas →</a>
          <a href="#/pagamentos" class="quick-link" data-shortcut="pagamentos">Gerenciar pagamentos →</a>
        </nav>

        <section class="kpi-strip" aria-label="Indicadores operacionais">
          <div class="kpi-item">
            <span class="kpi-label">Total de clientes</span>
            <span class="kpi-value" data-dash-clientes>${clientes.length}</span>
            <span class="kpi-meta">Hóspedes cadastrados</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">Total de quartos</span>
            <span class="kpi-value" data-dash-quartos>${quartos.length}</span>
            <span class="kpi-meta tabular-nums">${quartosManutencao} em manutenção</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">Quartos disponíveis</span>
            <span class="kpi-value" style="color: var(--color-success);" data-dash-disponiveis>${quartosDisponiveis}</span>
            <span class="kpi-meta">Status cadastral "disponível" (não considera datas)</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">Reservas ativas</span>
            <span class="kpi-value" data-dash-ativas>${reservasAtivas}</span>
            <span class="kpi-meta tabular-nums">${reservasPendentes} pendente(s) · ${reservasConfirmadas} confirmada(s)</span>
          </div>
        </section>

        <section class="kpi-strip" aria-label="Indicadores de ciclo e financeiros">
          <div class="kpi-item">
            <span class="kpi-label">Reservas concluídas</span>
            <span class="kpi-value" data-dash-concluidas>${reservasConcluidas}</span>
            <span class="kpi-meta">Estadas finalizadas</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">Reservas canceladas</span>
            <span class="kpi-value" data-dash-canceladas>${reservasCanceladas}</span>
            <span class="kpi-meta">Excluídas do saldo pendente</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">Total recebido</span>
            <span class="kpi-value" style="color: var(--color-success);" data-dash-recebido>${escapeHtml(centavosParaReais(totalRecebido))}</span>
            <span class="kpi-meta tabular-nums">${pagamentos.length} pagamento(s) registrado(s)</span>
          </div>
          <div class="kpi-item">
            <span class="kpi-label">Saldo pendente</span>
            <span class="kpi-value" style="color: ${saldoPendente > 0 ? 'var(--color-warning)' : 'var(--color-text)'};" data-dash-pendente>${escapeHtml(centavosParaReais(saldoPendente))}</span>
            <span class="kpi-meta">Soma das reservas não canceladas</span>
          </div>
        </section>

        <section class="section-grid" style="margin-bottom: var(--space-5);">
          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">Reservas por status</h2>
              <span class="form-hint tabular-nums">${reservas.length} no total</span>
            </div>
            <div class="panel-body" id="dash-dist-reservas"></div>
          </div>

          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">Pagamentos por forma</h2>
              <span class="form-hint tabular-nums">${escapeHtml(centavosParaReais(totalRecebido))}</span>
            </div>
            <div class="panel-body" id="dash-dist-pagamentos"></div>
          </div>
        </section>

        <section class="panel" style="margin-bottom: var(--space-5);">
          <div class="panel-header">
            <h2 class="panel-title">Evolução dos recebimentos por data</h2>
            <span class="form-hint">Agrupado por data_pagamento (até 10 datas mais recentes)</span>
          </div>
          <div class="panel-body" id="dash-evolucao-pagamentos"></div>
        </section>

        <section class="section-grid">
          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">Reservas recentes</h2>
              <a href="#/reservas" class="btn btn--ghost btn--sm">Ver todas →</a>
            </div>
            <div class="table-wrap" id="dash-reservas-recentes"></div>
          </div>

          <div class="panel">
            <div class="panel-header">
              <h2 class="panel-title">Últimos pagamentos</h2>
              <a href="#/pagamentos" class="btn btn--ghost btn--sm">Ver todos →</a>
            </div>
            <div class="table-wrap" id="dash-pagamentos-recentes"></div>
          </div>
        </section>
      `;

      renderDistribuicaoReservas(container.querySelector('#dash-dist-reservas'), reservas);
      renderDistribuicaoPagamentos(container.querySelector('#dash-dist-pagamentos'), pagamentos);
      renderEvolucaoRecebimentos(container.querySelector('#dash-evolucao-pagamentos'), pagamentos);

      const reservasWrap = container.querySelector('#dash-reservas-recentes');
      if (reservasRecentes.length === 0) {
        renderEmptyState(reservasWrap, {
          title: 'Nenhuma reserva recente',
          description: 'As últimas reservas criadas serão listadas aqui.',
        });
      } else {
        reservasWrap.innerHTML = `
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Cliente</th>
                <th>Quarto</th>
                <th>Período</th>
                <th class="text-right">Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${reservasRecentes
                .map((r) => {
                  const cliente = clientesPorId.get(r.cliente_id);
                  const quarto = quartosPorId.get(r.quarto_id);
                  return `
                    <tr>
                      <td class="tabular-nums"><strong>#${r.id}</strong></td>
                      <td>${cliente ? escapeHtml(cliente.nome) : `#${r.cliente_id}`}</td>
                      <td class="tabular-nums">${quarto ? `#${escapeHtml(quarto.numero)}` : `#${r.quarto_id}`}</td>
                      <td class="tabular-nums" style="white-space: nowrap;">${escapeHtml(formatarData(r.checkin))} → ${escapeHtml(formatarData(r.checkout))}</td>
                      <td class="text-right tabular-nums">${escapeHtml(centavosParaReais(r.valor_total_centavos))}</td>
                      <td>${renderBadge(r.status)}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        `;
      }

      const pagamentosWrap = container.querySelector('#dash-pagamentos-recentes');
      if (pagamentosRecentes.length === 0) {
        renderEmptyState(pagamentosWrap, {
          title: 'Nenhum pagamento recente',
          description: 'Os últimos pagamentos registrados serão listados aqui.',
        });
      } else {
        pagamentosWrap.innerHTML = `
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Reserva</th>
                <th>Cliente</th>
                <th>Data</th>
                <th>Forma</th>
                <th class="text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              ${pagamentosRecentes
                .map((p) => {
                  const reserva = reservasPorId.get(p.reserva_id);
                  const cliente = reserva ? clientesPorId.get(reserva.cliente_id) : null;
                  return `
                    <tr>
                      <td class="tabular-nums"><strong>#${p.id}</strong></td>
                      <td class="tabular-nums">#${p.reserva_id} (${reserva ? escapeHtml(formatarStatus(reserva.status)) : '—'})</td>
                      <td>${cliente ? escapeHtml(cliente.nome) : '—'}</td>
                      <td class="tabular-nums">${escapeHtml(formatarData(p.data_pagamento))}</td>
                      <td>${escapeHtml(formatarMetodoPagamento(p.metodo))}</td>
                      <td class="text-right tabular-nums"><strong>${escapeHtml(centavosParaReais(p.valor_centavos))}</strong></td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        `;
      }
    } catch (err) {
      renderErrorState(container, {
        message: err.message,
        onRetry: carregarDados,
      });
    } finally {
      if (btnAtualizar) btnAtualizar.disabled = false;
    }
  }

  await carregarDados();
}
