import { api } from '../api.js';
import {
  calcularNoites,
  centavosParaReais,
  dataHojeIso,
  formatarCpf,
  formatarData,
} from '../formatters.js';
import {
  closeModal,
  confirmDialog,
  escapeHtml,
  openModal,
  renderBadge,
  renderEmptyState,
  renderErrorState,
  renderLoading,
  showToast,
} from '../ui.js';

function somarPagamentosPorReserva(pagamentos) {
  const mapa = new Map();
  for (const p of pagamentos) {
    mapa.set(p.reserva_id, (mapa.get(p.reserva_id) || 0) + p.valor_centavos);
  }
  return mapa;
}

function filtrarReservas(reservas, filtros, clientesPorId, quartosPorId) {
  const termo = filtros.busca.trim().toLowerCase();
  const status = filtros.status;

  return reservas.filter((r) => {
    if (status && r.status !== status) return false;
    if (!termo) return true;

    const cliente = clientesPorId.get(r.cliente_id);
    const quarto = quartosPorId.get(r.quarto_id);

    const idMatch = String(r.id).includes(termo);
    const clienteMatch = cliente && cliente.nome.toLowerCase().includes(termo);
    const quartoMatch =
      quarto &&
      (String(quarto.numero).includes(termo) || quarto.tipo.toLowerCase().includes(termo));

    return idMatch || clienteMatch || quartoMatch;
  });
}

function abrirModalReserva({ reservaExistente, clientes, quartos, onSaved }) {
  const editando = Boolean(reservaExistente);
  const titulo = editando ? `Editar reserva #${reservaExistente.id}` : 'Nova reserva';

  const quartosDisponiveis = quartos.filter(
    (q) => q.status === 'disponivel' || (editando && q.id === reservaExistente.quarto_id)
  );

  const hoje = dataHojeIso();

  const form = document.createElement('form');
  form.id = 'reserva-form';
  form.noValidate = true;
  form.innerHTML = `
    <div id="reserva-form-alert" class="alert alert--error" hidden style="margin-bottom: 1rem;"></div>
    <div class="form-grid">
      <div class="form-field form-field--full">
        <label class="form-label" for="reserva-cliente">Cliente *</label>
        <select id="reserva-cliente" name="cliente_id" class="form-select" required>
          <option value="">Selecione um cliente...</option>
          ${clientes
            .map(
              (c) => `
            <option value="${c.id}" ${editando && reservaExistente.cliente_id === c.id ? 'selected' : ''}>
              ${escapeHtml(c.nome)} — ${escapeHtml(formatarCpf(c.cpf))}
            </option>
          `
            )
            .join('')}
        </select>
      </div>

      <div class="form-field form-field--full">
        <label class="form-label" for="reserva-quarto">Quarto *</label>
        <select id="reserva-quarto" name="quarto_id" class="form-select" required>
          <option value="">Selecione um quarto...</option>
          ${quartosDisponiveis
            .map(
              (q) => `
            <option value="${q.id}" ${editando && reservaExistente.quarto_id === q.id ? 'selected' : ''}>
              Quarto #${escapeHtml(q.numero)} · ${escapeHtml(q.tipo)} (${escapeHtml(centavosParaReais(q.valor_diaria_centavos))}/noite)${q.status === 'manutencao' ? ' [Manutenção]' : ''}
            </option>
          `
            )
            .join('')}
        </select>
        ${
          quartosDisponiveis.length === 0
            ? '<span class="form-error">Não há quartos disponíveis cadastrados no momento.</span>'
            : ''
        }
      </div>

      <div class="form-field">
        <label class="form-label" for="reserva-checkin">Check-in *</label>
        <input
          id="reserva-checkin"
          name="checkin"
          type="date"
          required
          class="form-input tabular-nums"
          value="${editando ? escapeHtml(reservaExistente.checkin) : hoje}"
        />
      </div>

      <div class="form-field">
        <label class="form-label" for="reserva-checkout">Checkout *</label>
        <input
          id="reserva-checkout"
          name="checkout"
          type="date"
          required
          class="form-input tabular-nums"
          value="${editando ? escapeHtml(reservaExistente.checkout) : ''}"
        />
      </div>

      <div class="form-field form-field--full">
        <div id="reserva-previa" class="alert alert--info tabular-nums">
          Selecione o quarto e as datas para visualizar a prévia do valor (checkout não conta como diária).
        </div>
      </div>
    </div>
  `;

  const footer = document.createElement('div');
  footer.style.display = 'flex';
  footer.style.gap = '0.5rem';
  footer.innerHTML = `
    <button type="button" class="btn btn--secondary" data-modal-close>Cancelar</button>
    <button type="submit" form="reserva-form" class="btn btn--primary" id="reserva-submit-btn">
      ${editando ? 'Salvar alterações' : 'Criar reserva'}
    </button>
  `;

  openModal({ title: titulo, content: form, footer });

  const alertEl = form.querySelector('#reserva-form-alert');
  const previaEl = form.querySelector('#reserva-previa');
  const submitBtn = footer.querySelector('#reserva-submit-btn');
  const quartosPorId = new Map(quartos.map((q) => [q.id, q]));

  const mostrarErro = (msg) => {
    alertEl.textContent = msg;
    alertEl.hidden = false;
  };

  function atualizarPrevia() {
    const quartoId = Number(form.quarto_id.value);
    const checkin = form.checkin.value;
    const checkout = form.checkout.value;
    const quarto = quartosPorId.get(quartoId);

    if (!quarto || !checkin || !checkout) {
      previaEl.textContent =
        'Selecione o quarto e as datas para visualizar a prévia do valor (checkout não conta como diária).';
      return;
    }

    const noites = calcularNoites(checkin, checkout);
    if (!noites) {
      previaEl.textContent = 'A data de checkout deve ser posterior à data de check-in.';
      return;
    }

    if (
      editando &&
      quartoId === reservaExistente.quarto_id &&
      checkin === reservaExistente.checkin &&
      checkout === reservaExistente.checkout
    ) {
      previaEl.textContent = `Valor preservado: ${centavosParaReais(reservaExistente.valor_total_centavos)} (${noites} noite${noites > 1 ? 's' : ''}) — sem alteração de quarto ou datas.`;
      return;
    }

    const estimado = quarto.valor_diaria_centavos * noites;
    previaEl.textContent = `Prévia calculada: ${noites} noite${noites > 1 ? 's' : ''} × ${centavosParaReais(quarto.valor_diaria_centavos)} = ${centavosParaReais(estimado)} (calculado oficialmente pelo servidor).`;
  }

  form.quarto_id.addEventListener('change', atualizarPrevia);
  form.checkin.addEventListener('change', atualizarPrevia);
  form.checkout.addEventListener('change', atualizarPrevia);
  atualizarPrevia();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertEl.hidden = true;

    const clienteId = Number(form.cliente_id.value);
    const quartoId = Number(form.quarto_id.value);
    const checkin = form.checkin.value;
    const checkout = form.checkout.value;

    if (!Number.isSafeInteger(clienteId) || clienteId <= 0) {
      mostrarErro('Selecione um cliente válido.');
      form.cliente_id.focus();
      return;
    }
    if (!Number.isSafeInteger(quartoId) || quartoId <= 0) {
      mostrarErro('Selecione um quarto válido.');
      form.quarto_id.focus();
      return;
    }
    if (!checkin || !checkout) {
      mostrarErro('Informe as datas de check-in e checkout.');
      return;
    }
    if (!calcularNoites(checkin, checkout)) {
      mostrarErro('A data de checkout deve ser posterior à data de check-in.');
      form.checkout.focus();
      return;
    }

    // Nunca enviar valor_total_centavos nem status — ambos são controlados pelo backend.
    const payload = {
      quarto_id: quartoId,
      cliente_id: clienteId,
      checkin,
      checkout,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Salvando...';

    try {
      if (editando) {
        const atualizada = await api.put(`/reservas/${reservaExistente.id}`, payload);
        showToast(
          `Reserva #${atualizada.id} atualizada (${centavosParaReais(atualizada.valor_total_centavos)}).`,
          'success'
        );
      } else {
        const criada = await api.post('/reservas', payload);
        showToast(
          `Reserva #${criada.id} criada como pendente (${centavosParaReais(criada.valor_total_centavos)}).`,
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
      submitBtn.textContent = editando ? 'Salvar alterações' : 'Criar reserva';
    }
  });
}

export async function renderReservasPage({ container, actionsContainer }) {
  const state = {
    reservas: [],
    clientes: [],
    quartos: [],
    pagamentos: [],
    filtros: {
      busca: '',
      status: '',
    },
  };

  function abrirCadastro() {
    if (state.clientes.length === 0 || state.quartos.length === 0) {
      showToast('Cadastre ao menos um cliente e um quarto antes de criar uma reserva.', 'warning');
      return;
    }
    abrirModalReserva({
      reservaExistente: null,
      clientes: state.clientes,
      quartos: state.quartos,
      onSaved: carregarDados,
    });
  }

  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <button type="button" class="btn btn--primary" id="btn-nova-reserva">
        + Nova reserva
      </button>
    `;
    actionsContainer.querySelector('#btn-nova-reserva')?.addEventListener('click', abrirCadastro);
  }

  function renderTabela() {
    const clientesPorId = new Map(state.clientes.map((c) => [c.id, c]));
    const quartosPorId = new Map(state.quartos.map((q) => [q.id, q]));
    const pagoPorReserva = somarPagamentosPorReserva(state.pagamentos);
    const filtradas = filtrarReservas(state.reservas, state.filtros, clientesPorId, quartosPorId);
    const temFiltros = Boolean(state.filtros.busca.trim() || state.filtros.status);

    container.innerHTML = `
      <section class="panel">
        <div class="toolbar">
          <div class="toolbar-group">
            <input
              id="filtro-reserva-busca"
              type="search"
              class="form-input"
              style="width: 260px; max-width: 100%;"
              placeholder="Buscar por #ID, cliente ou quarto..."
              value="${escapeHtml(state.filtros.busca)}"
              aria-label="Buscar reserva por identificador, cliente ou quarto"
            />
            <select id="filtro-reserva-status" class="form-select" style="width: 175px;" aria-label="Filtrar por status">
              <option value="">Todos os status</option>
              <option value="pendente" ${state.filtros.status === 'pendente' ? 'selected' : ''}>Pendente</option>
              <option value="confirmada" ${state.filtros.status === 'confirmada' ? 'selected' : ''}>Confirmada</option>
              <option value="concluida" ${state.filtros.status === 'concluida' ? 'selected' : ''}>Concluída</option>
              <option value="cancelada" ${state.filtros.status === 'cancelada' ? 'selected' : ''}>Cancelada</option>
            </select>
            ${
              temFiltros
                ? '<button type="button" class="btn btn--ghost btn--sm" id="btn-limpar-filtros-reservas">Limpar</button>'
                : ''
            }
          </div>
          <span class="form-hint tabular-nums">
            ${filtradas.length} de ${state.reservas.length} reserva(s)
          </span>
        </div>

        <div id="reservas-lista-wrap" class="table-wrap"></div>
      </section>
    `;

    const listaWrap = container.querySelector('#reservas-lista-wrap');

    if (state.reservas.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhuma reserva registrada',
        description: 'Crie uma reserva vinculando um cliente e um quarto disponível.',
        actionLabel: '+ Nova reserva',
        onAction: abrirCadastro,
      });
    } else if (filtradas.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhuma reserva encontrada',
        description: 'Nenhuma reserva corresponde aos filtros aplicados.',
        actionLabel: 'Limpar filtros',
        onAction: () => {
          state.filtros = { busca: '', status: '' };
          renderTabela();
        },
      });
    } else {
      listaWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Cliente</th>
              <th>Quarto</th>
              <th>Período</th>
              <th class="text-right">Noites</th>
              <th class="text-right">Total</th>
              <th class="text-right">Pago</th>
              <th class="text-right">Saldo</th>
              <th>Status</th>
              <th class="text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${filtradas
              .map((r) => {
                const cliente = clientesPorId.get(r.cliente_id);
                const quarto = quartosPorId.get(r.quarto_id);
                const noites = calcularNoites(r.checkin, r.checkout);
                const valorPago = pagoPorReserva.get(r.id) || 0;
                const saldo = Math.max(0, r.valor_total_centavos - valorPago);
                const editavel = r.status === 'pendente' || r.status === 'confirmada';

                return `
                  <tr>
                    <td class="tabular-nums"><strong>#${r.id}</strong></td>
                    <td>${cliente ? escapeHtml(cliente.nome) : `Cliente #${r.cliente_id}`}</td>
                    <td class="tabular-nums">
                      ${quarto ? `#${escapeHtml(quarto.numero)} · ${escapeHtml(quarto.tipo)}` : `Quarto #${r.quarto_id}`}
                    </td>
                    <td class="tabular-nums" style="white-space: nowrap;">
                      ${escapeHtml(formatarData(r.checkin))} → ${escapeHtml(formatarData(r.checkout))}
                    </td>
                    <td class="text-right tabular-nums">${noites ?? '—'}</td>
                    <td class="text-right tabular-nums"><strong>${escapeHtml(centavosParaReais(r.valor_total_centavos))}</strong></td>
                    <td class="text-right tabular-nums">${escapeHtml(centavosParaReais(valorPago))}</td>
                    <td class="text-right tabular-nums" style="color: ${saldo > 0 ? 'var(--color-warning)' : 'var(--color-success)'}; font-weight: 600;">
                      ${escapeHtml(centavosParaReais(saldo))}
                    </td>
                    <td>${renderBadge(r.status)}</td>
                    <td class="text-right">
                      <div class="table-actions">
                        ${
                          r.status === 'pendente'
                            ? `<button type="button" class="btn btn--primary btn--sm" data-checkin-reserva="${r.id}">Check-in</button>`
                            : ''
                        }
                        ${
                          r.status === 'confirmada'
                            ? `<button type="button" class="btn btn--primary btn--sm" data-checkout-reserva="${r.id}">Check-out</button>`
                            : ''
                        }
                        ${
                          editavel
                            ? `<button type="button" class="btn btn--secondary btn--sm" data-editar-reserva="${r.id}">Editar</button>`
                            : ''
                        }
                        ${
                          editavel
                            ? `<button type="button" class="btn btn--ghost btn--sm" style="color: var(--color-warning);" data-cancelar-reserva="${r.id}">Cancelar</button>`
                            : ''
                        }
                        <button type="button" class="btn btn--ghost btn--sm" style="color: var(--color-danger);" data-excluir-reserva="${r.id}">Excluir</button>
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

    const inputBusca = container.querySelector('#filtro-reserva-busca');
    inputBusca?.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      state.filtros.busca = e.target.value;
      renderTabela();
      const next = container.querySelector('#filtro-reserva-busca');
      next?.focus();
      next?.setSelectionRange(pos, pos);
    });

    container.querySelector('#filtro-reserva-status')?.addEventListener('change', (e) => {
      state.filtros.status = e.target.value;
      renderTabela();
    });

    container.querySelector('#btn-limpar-filtros-reservas')?.addEventListener('click', () => {
      state.filtros = { busca: '', status: '' };
      renderTabela();
    });

    container.querySelectorAll('[data-editar-reserva]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.editarReserva);
        const reserva = state.reservas.find((r) => r.id === id);
        if (reserva) {
          abrirModalReserva({
            reservaExistente: reserva,
            clientes: state.clientes,
            quartos: state.quartos,
            onSaved: carregarDados,
          });
        }
      });
    });

    container.querySelectorAll('[data-checkin-reserva]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.checkinReserva);
        try {
          await api.patch(`/reservas/${id}/checkin`);
          showToast(`Check-in da reserva #${id} realizado (status: Confirmada).`, 'success');
          await carregarDados();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-checkout-reserva]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.checkoutReserva);
        try {
          await api.patch(`/reservas/${id}/checkout`);
          showToast(`Check-out da reserva #${id} realizado (status: Concluída).`, 'success');
          await carregarDados();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-cancelar-reserva]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.cancelarReserva);
        const confirmado = await confirmDialog({
          title: 'Cancelar reserva',
          message: `Deseja realmente cancelar a reserva #${id}? Reservas com pagamentos registrados não podem ser canceladas.`,
          confirmLabel: 'Cancelar reserva',
          danger: true,
        });
        if (!confirmado) return;

        try {
          await api.patch(`/reservas/${id}/cancelar`);
          showToast(`Reserva #${id} cancelada com sucesso.`, 'success');
          await carregarDados();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-excluir-reserva]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.excluirReserva);
        const confirmado = await confirmDialog({
          title: 'Excluir reserva',
          message: `Deseja realmente excluir a reserva #${id}? Reservas com pagamentos vinculados não podem ser excluídas.`,
          confirmLabel: 'Excluir',
          danger: true,
        });
        if (!confirmado) return;

        try {
          await api.delete(`/reservas/${id}`);
          showToast(`Reserva #${id} excluída com sucesso.`, 'success');
          await carregarDados();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function carregarDados() {
    const btnNova = actionsContainer?.querySelector('#btn-nova-reserva');
    if (btnNova) btnNova.disabled = true;
    renderLoading(container, 'Carregando reservas...');
    try {
      const [reservas, clientes, quartos, pagamentos] = await Promise.all([
        api.get('/reservas'),
        api.get('/clientes'),
        api.get('/quartos'),
        api.get('/pagamentos'),
      ]);
      state.reservas = reservas;
      state.clientes = clientes;
      state.quartos = quartos;
      state.pagamentos = pagamentos;
      renderTabela();
    } catch (err) {
      renderErrorState(container, {
        message: err.message,
        onRetry: carregarDados,
      });
    } finally {
      if (btnNova) btnNova.disabled = false;
    }
  }

  await carregarDados();
}
