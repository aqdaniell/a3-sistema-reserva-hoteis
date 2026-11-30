import { api } from '../api.js';
import {
  centavosParaInput,
  centavosParaReais,
  dataHojeIso,
  formatarData,
  formatarMetodoPagamento,
  formatarStatus,
  reaisParaCentavos,
} from '../formatters.js';
import {
  closeModal,
  confirmDialog,
  escapeHtml,
  openModal,
  renderEmptyState,
  renderErrorState,
  renderLoading,
  showToast,
} from '../ui.js';

const METODOS_PAGAMENTO = [
  { value: 'pix', label: 'PIX', badgeVariant: 'success' },
  { value: 'dinheiro', label: 'Dinheiro', badgeVariant: 'warning' },
  { value: 'cartao_credito', label: 'Cartão de Crédito', badgeVariant: 'info' },
  { value: 'cartao_debito', label: 'Cartão de Débito', badgeVariant: 'neutral' },
];

const BADGE_POR_METODO = new Map(METODOS_PAGAMENTO.map((m) => [m.value, m.badgeVariant]));

function renderBadgeMetodo(metodo) {
  const variant = BADGE_POR_METODO.get(metodo) || 'neutral';
  return `<span class="badge badge--${variant}">${escapeHtml(formatarMetodoPagamento(metodo))}</span>`;
}

function calcularResumoPorReserva(reservas, pagamentos) {
  const pagoPorReserva = new Map();
  for (const p of pagamentos) {
    pagoPorReserva.set(p.reserva_id, (pagoPorReserva.get(p.reserva_id) || 0) + p.valor_centavos);
  }

  const resumo = new Map();
  for (const r of reservas) {
    const pago = pagoPorReserva.get(r.id) || 0;
    const saldo = Math.max(0, r.valor_total_centavos - pago);
    resumo.set(r.id, { total: r.valor_total_centavos, pago, saldo });
  }
  return resumo;
}

function filtrarPagamentos(pagamentos, filtros, reservasPorId, clientesPorId) {
  const termo = filtros.busca.trim().toLowerCase();
  const metodo = filtros.metodo;
  const reservaFiltro = filtros.reservaId ? Number(filtros.reservaId) : null;

  return pagamentos.filter((p) => {
    if (metodo && p.metodo !== metodo) return false;
    if (reservaFiltro && p.reserva_id !== reservaFiltro) return false;
    if (!termo) return true;

    const reserva = reservasPorId.get(p.reserva_id);
    const cliente = reserva ? clientesPorId.get(reserva.cliente_id) : null;

    const idMatch = String(p.id).includes(termo);
    const reservaMatch = String(p.reserva_id).includes(termo) || `#${p.reserva_id}`.includes(termo);
    const clienteMatch = cliente && cliente.nome.toLowerCase().includes(termo);

    return idMatch || reservaMatch || clienteMatch;
  });
}

function abrirModalPagamento({ pagamentoExistente, reservas, pagamentos, clientesPorId, quartosPorId, onSaved }) {
  const editando = Boolean(pagamentoExistente);
  const titulo = editando ? `Editar pagamento #${pagamentoExistente.id}` : 'Registrar pagamento';

  // Calcula quanto já foi pago em cada reserva desconsiderando o próprio pagamento em edição
  const pagoOutrosPorReserva = new Map();
  for (const p of pagamentos) {
    if (editando && p.id === pagamentoExistente.id) continue;
    pagoOutrosPorReserva.set(p.reserva_id, (pagoOutrosPorReserva.get(p.reserva_id) || 0) + p.valor_centavos);
  }

  // Reservas elegíveis: não canceladas e com saldo > 0 (ou a própria reserva atual em edição)
  const reservasElegiveis = reservas.filter((r) => {
    if (r.status === 'cancelada') return false;
    const pagoOutros = pagoOutrosPorReserva.get(r.id) || 0;
    const saldoDisponivel = r.valor_total_centavos - pagoOutros;
    return saldoDisponivel > 0 || (editando && r.id === pagamentoExistente.reserva_id);
  });

  const form = document.createElement('form');
  form.id = 'pagamento-form';
  form.noValidate = true;
  form.innerHTML = `
    <div id="pagamento-form-alert" class="alert alert--error" hidden style="margin-bottom: 1rem;"></div>
    <div class="form-grid">
      <div class="form-field form-field--full">
        <label class="form-label" for="pagamento-reserva">Reserva *</label>
        <select id="pagamento-reserva" name="reserva_id" class="form-select" required>
          <option value="">Selecione uma reserva com saldo pendente...</option>
          ${reservasElegiveis
            .map((r) => {
              const cliente = clientesPorId.get(r.cliente_id);
              const quarto = quartosPorId.get(r.quarto_id);
              const pagoOutros = pagoOutrosPorReserva.get(r.id) || 0;
              const saldo = Math.max(0, r.valor_total_centavos - pagoOutros);
              return `
                <option value="${r.id}" ${editando && pagamentoExistente.reserva_id === r.id ? 'selected' : ''}>
                  #${r.id} · ${cliente ? escapeHtml(cliente.nome) : `Cliente #${r.cliente_id}`} · Quarto #${quarto ? escapeHtml(quarto.numero) : r.quarto_id} [${escapeHtml(formatarStatus(r.status))}] — Saldo: ${escapeHtml(centavosParaReais(saldo))}
                </option>
              `;
            })
            .join('')}
        </select>
        ${
          reservasElegiveis.length === 0
            ? '<span class="form-hint">Não há reservas não canceladas com saldo pendente no momento.</span>'
            : ''
        }
      </div>

      <div class="form-field form-field--full">
        <div id="pagamento-resumo-reserva" class="alert alert--info tabular-nums">
          Selecione uma reserva para visualizar o valor total, total já pago e saldo restante.
        </div>
      </div>

      <div class="form-field">
        <label class="form-label" for="pagamento-valor">Valor do pagamento (R$) *</label>
        <input
          id="pagamento-valor"
          name="valor"
          type="text"
          inputmode="decimal"
          required
          class="form-input tabular-nums"
          placeholder="Ex.: 150,00"
          value="${editando ? escapeHtml(centavosParaInput(pagamentoExistente.valor_centavos)) : ''}"
        />
        <span class="form-hint">Aceita pagamentos parciais até o saldo restante.</span>
      </div>

      <div class="form-field">
        <label class="form-label" for="pagamento-metodo">Forma de pagamento *</label>
        <select id="pagamento-metodo" name="metodo" class="form-select" required>
          ${METODOS_PAGAMENTO.map(
            (m) => `
              <option value="${m.value}" ${editando && pagamentoExistente.metodo === m.value ? 'selected' : ''}>
                ${escapeHtml(m.label)}
              </option>
            `
          ).join('')}
        </select>
      </div>

      <div class="form-field form-field--full">
        <label class="form-label" for="pagamento-data">Data do pagamento *</label>
        <input
          id="pagamento-data"
          name="data_pagamento"
          type="date"
          required
          class="form-input tabular-nums"
          value="${editando ? escapeHtml(pagamentoExistente.data_pagamento) : dataHojeIso()}"
        />
      </div>
    </div>
  `;

  const footer = document.createElement('div');
  footer.style.display = 'flex';
  footer.style.gap = '0.5rem';
  footer.innerHTML = `
    <button type="button" class="btn btn--secondary" data-modal-close>Cancelar</button>
    <button type="submit" form="pagamento-form" class="btn btn--primary" id="pagamento-submit-btn">
      ${editando ? 'Salvar alterações' : 'Registrar pagamento'}
    </button>
  `;

  openModal({ title: titulo, content: form, footer });

  const alertEl = form.querySelector('#pagamento-form-alert');
  const resumoEl = form.querySelector('#pagamento-resumo-reserva');
  const submitBtn = footer.querySelector('#pagamento-submit-btn');
  const reservasPorId = new Map(reservas.map((r) => [r.id, r]));

  const mostrarErro = (msg) => {
    alertEl.textContent = msg;
    alertEl.hidden = false;
  };

  function atualizarResumoReserva() {
    const reservaId = Number(form.reserva_id.value);
    const reserva = reservasPorId.get(reservaId);
    if (!reserva) {
      resumoEl.innerHTML =
        'Selecione uma reserva para visualizar o valor total, total já pago e saldo restante.';
      return;
    }

    const pagoOutros = pagoOutrosPorReserva.get(reserva.id) || 0;
    const saldo = Math.max(0, reserva.valor_total_centavos - pagoOutros);

    resumoEl.innerHTML = `
      <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem;">
        <div>
          <strong>Reserva #${reserva.id}</strong> (${escapeHtml(formatarStatus(reserva.status))}) ·
          Total: <strong>${escapeHtml(centavosParaReais(reserva.valor_total_centavos))}</strong> ·
          Já pago${editando ? ' (outros)' : ''}: <strong>${escapeHtml(centavosParaReais(pagoOutros))}</strong> ·
          Saldo restante: <strong>${escapeHtml(centavosParaReais(saldo))}</strong>
        </div>
        ${
          saldo > 0
            ? `<button type="button" class="btn btn--secondary btn--sm" id="btn-preencher-saldo">Usar saldo (${escapeHtml(centavosParaReais(saldo))})</button>`
            : ''
        }
      </div>
    `;

    resumoEl.querySelector('#btn-preencher-saldo')?.addEventListener('click', () => {
      form.valor.value = centavosParaInput(saldo);
      form.valor.focus();
    });
  }

  form.reserva_id.addEventListener('change', atualizarResumoReserva);
  atualizarResumoReserva();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertEl.hidden = true;

    const reservaId = Number(form.reserva_id.value);
    const valorCentavos = reaisParaCentavos(form.valor.value);
    const metodo = form.metodo.value;
    const dataPagamento = form.data_pagamento.value;

    if (!Number.isSafeInteger(reservaId) || reservaId <= 0) {
      mostrarErro('Selecione uma reserva válida.');
      form.reserva_id.focus();
      return;
    }
    if (valorCentavos === null || valorCentavos <= 0) {
      mostrarErro('Informe um valor de pagamento válido maior que zero (ex.: 150,00).');
      form.valor.focus();
      return;
    }
    if (!dataPagamento) {
      mostrarErro('Informe a data do pagamento.');
      form.data_pagamento.focus();
      return;
    }

    const reserva = reservasPorId.get(reservaId);
    if (reserva) {
      const pagoOutros = pagoOutrosPorReserva.get(reserva.id) || 0;
      const saldo = Math.max(0, reserva.valor_total_centavos - pagoOutros);
      if (valorCentavos > saldo) {
        mostrarErro(
          `O valor informado (${centavosParaReais(valorCentavos)}) ultrapassa o saldo restante da reserva (${centavosParaReais(saldo)}).`
        );
        form.valor.focus();
        return;
      }
    }

    const payload = {
      reserva_id: reservaId,
      valor_centavos: valorCentavos,
      data_pagamento: dataPagamento,
      metodo,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Salvando...';

    try {
      if (editando) {
        await api.put(`/pagamentos/${pagamentoExistente.id}`, payload);
        showToast(`Pagamento #${pagamentoExistente.id} atualizado com sucesso.`, 'success');
      } else {
        const criado = await api.post('/pagamentos', payload);
        showToast(
          `Pagamento #${criado.id} registrado (${centavosParaReais(criado.valor_centavos)} via ${formatarMetodoPagamento(criado.metodo)}).`,
          'success'
        );
      }
      closeModal();
      await onSaved();
    } catch (err) {
      mostrarErro(err.message);
      showToast(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = editando ? 'Salvar alterações' : 'Registrar pagamento';
    }
  });
}

export async function renderPagamentosPage({ container, actionsContainer }) {
  const state = {
    pagamentos: [],
    reservas: [],
    clientes: [],
    quartos: [],
    filtros: {
      busca: '',
      metodo: '',
      reservaId: '',
    },
  };

  function abrirCadastro() {
    const clientesPorId = new Map(state.clientes.map((c) => [c.id, c]));
    const quartosPorId = new Map(state.quartos.map((q) => [q.id, q]));
    abrirModalPagamento({
      pagamentoExistente: null,
      reservas: state.reservas,
      pagamentos: state.pagamentos,
      clientesPorId,
      quartosPorId,
      onSaved: carregarDados,
    });
  }

  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <button type="button" class="btn btn--primary" id="btn-novo-pagamento">
        + Registrar pagamento
      </button>
    `;
    actionsContainer.querySelector('#btn-novo-pagamento')?.addEventListener('click', abrirCadastro);
  }

  function renderConteudo() {
    const reservasPorId = new Map(state.reservas.map((r) => [r.id, r]));
    const clientesPorId = new Map(state.clientes.map((c) => [c.id, c]));
    const quartosPorId = new Map(state.quartos.map((q) => [q.id, q]));
    const resumoPorReserva = calcularResumoPorReserva(state.reservas, state.pagamentos);

    const totalRecebido = state.pagamentos.reduce((acc, p) => acc + p.valor_centavos, 0);
    let saldoPendenteTotal = 0;
    let reservasComSaldo = 0;
    for (const r of state.reservas) {
      if (r.status === 'cancelada') continue;
      const fin = resumoPorReserva.get(r.id);
      if (fin && fin.saldo > 0) {
        saldoPendenteTotal += fin.saldo;
        reservasComSaldo += 1;
      }
    }

    const filtrados = filtrarPagamentos(state.pagamentos, state.filtros, reservasPorId, clientesPorId);
    const temFiltros = Boolean(state.filtros.busca.trim() || state.filtros.metodo || state.filtros.reservaId);

    container.innerHTML = `
      <section class="kpi-strip" aria-label="Resumo financeiro">
        <div class="kpi-item">
          <span class="kpi-label">Valor recebido</span>
          <span class="kpi-value" style="color: var(--color-success);" data-kpi-recebido>${escapeHtml(centavosParaReais(totalRecebido))}</span>
          <span class="kpi-meta tabular-nums">${state.pagamentos.length} lançamento(s)</span>
        </div>
        <div class="kpi-item">
          <span class="kpi-label">Saldo pendente</span>
          <span class="kpi-value" style="color: ${saldoPendenteTotal > 0 ? 'var(--color-warning)' : 'var(--color-text)'};" data-kpi-pendente>${escapeHtml(centavosParaReais(saldoPendenteTotal))}</span>
          <span class="kpi-meta tabular-nums">${reservasComSaldo} reserva(s) com saldo</span>
        </div>
        <div class="kpi-item">
          <span class="kpi-label">Reservas elegíveis</span>
          <span class="kpi-value" data-kpi-elegiveis>${reservasComSaldo}</span>
          <span class="kpi-meta">Não canceladas e não quitadas</span>
        </div>
        <div class="kpi-item">
          <span class="kpi-label">Lançamentos exibidos</span>
          <span class="kpi-value">${filtrados.length}</span>
          <span class="kpi-meta tabular-nums">de ${state.pagamentos.length} no total</span>
        </div>
      </section>

      <section class="panel">
        <div class="toolbar">
          <div class="toolbar-group">
            <input
              id="filtro-pagamento-busca"
              type="search"
              class="form-input"
              style="width: 260px; max-width: 100%;"
              placeholder="Buscar por ID, reserva ou cliente..."
              value="${escapeHtml(state.filtros.busca)}"
              aria-label="Buscar pagamento por ID, reserva ou cliente"
            />
            <select id="filtro-pagamento-metodo" class="form-select" style="width: 185px;" aria-label="Filtrar por forma de pagamento">
              <option value="">Todas as formas</option>
              ${METODOS_PAGAMENTO.map(
                (m) => `
                  <option value="${m.value}" ${state.filtros.metodo === m.value ? 'selected' : ''}>
                    ${escapeHtml(m.label)}
                  </option>
                `
              ).join('')}
            </select>
            <select id="filtro-pagamento-reserva" class="form-select" style="width: 185px;" aria-label="Filtrar por reserva">
              <option value="">Todas as reservas</option>
              ${state.reservas
                .map((r) => {
                  const cliente = clientesPorId.get(r.cliente_id);
                  return `<option value="${r.id}" ${String(state.filtros.reservaId) === String(r.id) ? 'selected' : ''}>Reserva #${r.id}${cliente ? ` · ${escapeHtml(cliente.nome)}` : ''}</option>`;
                })
                .join('')}
            </select>
            ${
              temFiltros
                ? '<button type="button" class="btn btn--ghost btn--sm" id="btn-limpar-filtros-pagamentos">Limpar</button>'
                : ''
            }
          </div>
          <span class="form-hint tabular-nums">
            ${filtrados.length} de ${state.pagamentos.length} pagamento(s)
          </span>
        </div>

        <div id="pagamentos-lista-wrap" class="table-wrap"></div>
      </section>
    `;

    const listaWrap = container.querySelector('#pagamentos-lista-wrap');

    if (state.pagamentos.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhum pagamento registrado',
        description: 'Registre pagamentos parciais ou totais vinculados às reservas ativas ou concluídas com saldo pendente.',
        actionLabel: '+ Registrar pagamento',
        onAction: abrirCadastro,
      });
    } else if (filtrados.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhum pagamento encontrado',
        description: 'Nenhum pagamento corresponde aos filtros aplicados.',
        actionLabel: 'Limpar filtros',
        onAction: () => {
          state.filtros = { busca: '', metodo: '', reservaId: '' };
          renderConteudo();
        },
      });
    } else {
      listaWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Reserva</th>
              <th>Cliente</th>
              <th>Quarto</th>
              <th>Data</th>
              <th>Forma</th>
              <th class="text-right">Valor pago</th>
              <th class="text-right">Situação da reserva</th>
              <th class="text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${filtrados
              .map((p) => {
                const reserva = reservasPorId.get(p.reserva_id);
                const cliente = reserva ? clientesPorId.get(reserva.cliente_id) : null;
                const quarto = reserva ? quartosPorId.get(reserva.quarto_id) : null;
                const fin = resumoPorReserva.get(p.reserva_id);

                return `
                  <tr>
                    <td class="tabular-nums"><strong>#${p.id}</strong></td>
                    <td class="tabular-nums">
                      <strong>Reserva #${p.reserva_id}</strong>
                      ${reserva ? `<div class="form-hint">${escapeHtml(formatarStatus(reserva.status))}</div>` : ''}
                    </td>
                    <td>${cliente ? escapeHtml(cliente.nome) : '—'}</td>
                    <td class="tabular-nums">
                      ${quarto ? `#${escapeHtml(quarto.numero)} · ${escapeHtml(quarto.tipo)}` : '—'}
                    </td>
                    <td class="tabular-nums">${escapeHtml(formatarData(p.data_pagamento))}</td>
                    <td>${renderBadgeMetodo(p.metodo)}</td>
                    <td class="text-right tabular-nums"><strong>${escapeHtml(centavosParaReais(p.valor_centavos))}</strong></td>
                    <td class="text-right tabular-nums">
                      ${
                        fin
                          ? `
                            <div>Total: ${escapeHtml(centavosParaReais(fin.total))} · Pago: ${escapeHtml(centavosParaReais(fin.pago))}</div>
                            <div style="font-size: var(--text-xs); font-weight: 600; color: ${fin.saldo > 0 ? 'var(--color-warning)' : 'var(--color-success)'};">
                              ${fin.saldo > 0 ? `Saldo: ${escapeHtml(centavosParaReais(fin.saldo))}` : 'Quitada'}
                            </div>
                          `
                          : '—'
                      }
                    </td>
                    <td class="text-right">
                      <div class="table-actions">
                        <button type="button" class="btn btn--secondary btn--sm" data-editar-pagamento="${p.id}">Editar</button>
                        <button type="button" class="btn btn--ghost btn--sm" style="color: var(--color-danger);" data-excluir-pagamento="${p.id}">Excluir</button>
                      </div>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      `;
    }

    const inputBusca = container.querySelector('#filtro-pagamento-busca');
    inputBusca?.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      state.filtros.busca = e.target.value;
      renderConteudo();
      const next = container.querySelector('#filtro-pagamento-busca');
      next?.focus();
      next?.setSelectionRange(pos, pos);
    });

    container.querySelector('#filtro-pagamento-metodo')?.addEventListener('change', (e) => {
      state.filtros.metodo = e.target.value;
      renderConteudo();
    });

    container.querySelector('#filtro-pagamento-reserva')?.addEventListener('change', (e) => {
      state.filtros.reservaId = e.target.value;
      renderConteudo();
    });

    container.querySelector('#btn-limpar-filtros-pagamentos')?.addEventListener('click', () => {
      state.filtros = { busca: '', metodo: '', reservaId: '' };
      renderConteudo();
    });

    container.querySelectorAll('[data-editar-pagamento]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.editarPagamento);
        const pag = state.pagamentos.find((p) => p.id === id);
        if (pag) {
          abrirModalPagamento({
            pagamentoExistente: pag,
            reservas: state.reservas,
            pagamentos: state.pagamentos,
            clientesPorId,
            quartosPorId,
            onSaved: carregarDados,
          });
        }
      });
    });

    container.querySelectorAll('[data-excluir-pagamento]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.excluirPagamento);
        const pag = state.pagamentos.find((p) => p.id === id);
        if (!pag) return;

        const confirmado = await confirmDialog({
          title: 'Excluir pagamento',
          message: `Deseja realmente excluir o pagamento #${pag.id} (${centavosParaReais(pag.valor_centavos)}) da reserva #${pag.reserva_id}?`,
          confirmLabel: 'Excluir',
          danger: true,
        });
        if (!confirmado) return;

        try {
          await api.delete(`/pagamentos/${pag.id}`);
          showToast(`Pagamento #${pag.id} excluído com sucesso.`, 'success');
          await carregarDados();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function carregarDados() {
    const btnNovo = actionsContainer?.querySelector('#btn-novo-pagamento');
    if (btnNovo) btnNovo.disabled = true;
    renderLoading(container, 'Carregando pagamentos...');
    try {
      const [pagamentos, reservas, clientes, quartos] = await Promise.all([
        api.get('/pagamentos'),
        api.get('/reservas'),
        api.get('/clientes'),
        api.get('/quartos'),
      ]);
      state.pagamentos = pagamentos;
      state.reservas = reservas;
      state.clientes = clientes;
      state.quartos = quartos;
      renderConteudo();
    } catch (err) {
      renderErrorState(container, {
        message: err.message,
        onRetry: carregarDados,
      });
    } finally {
      if (btnNovo) btnNovo.disabled = false;
    }
  }

  await carregarDados();
}
