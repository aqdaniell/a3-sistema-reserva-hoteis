import { api } from '../api.js';
import { centavosParaInput, centavosParaReais, reaisParaCentavos } from '../formatters.js';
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

function filtrarQuartos(quartos, filtros) {
  const busca = filtros.buscaNumero.trim();
  const tipo = filtros.tipo;
  const status = filtros.status;

  return quartos.filter((q) => {
    if (busca && !String(q.numero).includes(busca)) return false;
    if (tipo && q.tipo !== tipo) return false;
    if (status && q.status !== status) return false;
    return true;
  });
}

function abrirModalQuarto(quartoExistente, onSaved) {
  const editando = Boolean(quartoExistente);
  const titulo = editando ? `Editar quarto ${quartoExistente.numero}` : 'Novo quarto';

  const form = document.createElement('form');
  form.id = 'quarto-form';
  form.noValidate = true;
  form.innerHTML = `
    <div id="quarto-form-alert" class="alert alert--error" hidden style="margin-bottom: 1rem;"></div>
    <div class="form-grid">
      <div class="form-field">
        <label class="form-label" for="quarto-numero">Número *</label>
        <input
          id="quarto-numero"
          name="numero"
          type="number"
          min="1"
          step="1"
          required
          class="form-input tabular-nums"
          placeholder="Ex.: 101"
          value="${editando ? escapeHtml(quartoExistente.numero) : ''}"
        />
      </div>

      <div class="form-field">
        <label class="form-label" for="quarto-status">Status *</label>
        <select id="quarto-status" name="status" class="form-select" required>
          <option value="disponivel" ${!editando || quartoExistente.status === 'disponivel' ? 'selected' : ''}>Disponível</option>
          <option value="manutencao" ${editando && quartoExistente.status === 'manutencao' ? 'selected' : ''}>Manutenção</option>
        </select>
      </div>

      <div class="form-field">
        <label class="form-label" for="quarto-tipo">Tipo *</label>
        <input
          id="quarto-tipo"
          name="tipo"
          type="text"
          list="quartos-tipos-sugestoes"
          required
          class="form-input"
          placeholder="Ex.: solteiro, casal, suite"
          value="${editando ? escapeHtml(quartoExistente.tipo) : ''}"
        />
        <datalist id="quartos-tipos-sugestoes">
          <option value="solteiro"></option>
          <option value="casal"></option>
          <option value="duplo"></option>
          <option value="suite"></option>
          <option value="luxo"></option>
        </datalist>
      </div>

      <div class="form-field">
        <label class="form-label" for="quarto-diaria">Valor da diária (R$) *</label>
        <input
          id="quarto-diaria"
          name="valor_diaria"
          type="text"
          inputmode="decimal"
          required
          class="form-input tabular-nums"
          placeholder="Ex.: 180,00"
          value="${editando ? escapeHtml(centavosParaInput(quartoExistente.valor_diaria_centavos)) : ''}"
        />
        <span class="form-hint">Enviado à API em centavos inteiros.</span>
      </div>
    </div>
  `;

  const footer = document.createElement('div');
  footer.style.display = 'flex';
  footer.style.gap = '0.5rem';
  footer.innerHTML = `
    <button type="button" class="btn btn--secondary" data-modal-close>Cancelar</button>
    <button type="submit" form="quarto-form" class="btn btn--primary" id="quarto-submit-btn">
      ${editando ? 'Salvar alterações' : 'Cadastrar quarto'}
    </button>
  `;

  openModal({ title: titulo, content: form, footer });

  const alertEl = form.querySelector('#quarto-form-alert');
  const submitBtn = footer.querySelector('#quarto-submit-btn');

  const mostrarErro = (msg) => {
    alertEl.textContent = msg;
    alertEl.hidden = false;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertEl.hidden = true;

    const numeroRaw = form.numero.value.trim();
    const numero = Number(numeroRaw);
    const tipo = form.tipo.value.trim();
    const status = form.status.value;
    const valorDiariaCentavos = reaisParaCentavos(form.valor_diaria.value);

    if (!numeroRaw || !Number.isSafeInteger(numero) || numero <= 0) {
      mostrarErro('Informe um número de quarto válido (inteiro positivo).');
      form.numero.focus();
      return;
    }
    if (!tipo) {
      mostrarErro('Informe o tipo do quarto.');
      form.tipo.focus();
      return;
    }
    if (valorDiariaCentavos === null || valorDiariaCentavos <= 0) {
      mostrarErro('Informe um valor de diária válido maior que zero (ex.: 150,00).');
      form.valor_diaria.focus();
      return;
    }

    const payload = {
      numero,
      tipo,
      status,
      valor_diaria_centavos: valorDiariaCentavos,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Salvando...';

    try {
      if (editando) {
        await api.put(`/quartos/${quartoExistente.id}`, payload);
        showToast(`Quarto ${numero} atualizado com sucesso.`, 'success');
      } else {
        await api.post('/quartos', payload);
        showToast(`Quarto ${numero} cadastrado com sucesso.`, 'success');
      }
      closeModal();
      await onSaved();
    } catch (err) {
      mostrarErro(err.message);
      showToast(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = editando ? 'Salvar alterações' : 'Cadastrar quarto';
    }
  });

  form.numero.focus();
}

export async function renderQuartosPage({ container, actionsContainer }) {
  const state = {
    quartos: [],
    filtros: {
      buscaNumero: '',
      tipo: '',
      status: '',
    },
  };

  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <button type="button" class="btn btn--primary" id="btn-novo-quarto">
        + Novo quarto
      </button>
    `;
    actionsContainer.querySelector('#btn-novo-quarto')?.addEventListener('click', () => {
      abrirModalQuarto(null, carregarDados);
    });
  }

  function renderTabela() {
    const filtrados = filtrarQuartos(state.quartos, state.filtros);
    const tiposUnicos = [...new Set(state.quartos.map((q) => q.tipo))].sort((a, b) => a.localeCompare(b));
    const temFiltros = Boolean(state.filtros.buscaNumero.trim() || state.filtros.tipo || state.filtros.status);

    container.innerHTML = `
      <section class="panel">
        <div class="toolbar">
          <div class="toolbar-group">
            <input
              id="filtro-quarto-numero"
              type="search"
              class="form-input tabular-nums"
              style="width: 190px;"
              placeholder="Buscar por número..."
              value="${escapeHtml(state.filtros.buscaNumero)}"
              aria-label="Buscar quarto por número"
            />
            <select id="filtro-quarto-tipo" class="form-select" style="width: 170px;" aria-label="Filtrar por tipo">
              <option value="">Todos os tipos</option>
              ${tiposUnicos
                .map(
                  (t) =>
                    `<option value="${escapeHtml(t)}" ${state.filtros.tipo === t ? 'selected' : ''}>${escapeHtml(t)}</option>`
                )
                .join('')}
            </select>
            <select id="filtro-quarto-status" class="form-select" style="width: 170px;" aria-label="Filtrar por status">
              <option value="">Todos os status</option>
              <option value="disponivel" ${state.filtros.status === 'disponivel' ? 'selected' : ''}>Disponível</option>
              <option value="manutencao" ${state.filtros.status === 'manutencao' ? 'selected' : ''}>Manutenção</option>
            </select>
            ${
              temFiltros
                ? '<button type="button" class="btn btn--ghost btn--sm" id="btn-limpar-filtros-quartos">Limpar</button>'
                : ''
            }
          </div>
          <span class="form-hint tabular-nums">
            ${filtrados.length} de ${state.quartos.length} quarto(s)
          </span>
        </div>

        <div id="quartos-lista-wrap" class="table-wrap"></div>
      </section>
    `;

    const listaWrap = container.querySelector('#quartos-lista-wrap');

    if (state.quartos.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhum quarto cadastrado',
        description: 'Cadastre o primeiro quarto para começar a gerenciar a ocupação e as reservas do hotel.',
        actionLabel: '+ Novo quarto',
        onAction: () => abrirModalQuarto(null, carregarDados),
      });
    } else if (filtrados.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhum quarto encontrado',
        description: 'Nenhum quarto corresponde aos filtros aplicados.',
        actionLabel: 'Limpar filtros',
        onAction: () => {
          state.filtros = { buscaNumero: '', tipo: '', status: '' };
          renderTabela();
        },
      });
    } else {
      listaWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Número</th>
              <th>Tipo</th>
              <th>Status</th>
              <th class="text-right">Diária</th>
              <th class="text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${filtrados
              .map(
                (q) => `
              <tr>
                <td class="tabular-nums"><strong>#${escapeHtml(q.numero)}</strong></td>
                <td>${escapeHtml(q.tipo)}</td>
                <td>${renderBadge(q.status)}</td>
                <td class="text-right tabular-nums">${escapeHtml(centavosParaReais(q.valor_diaria_centavos))}</td>
                <td class="text-right">
                  <div class="table-actions">
                    <button type="button" class="btn btn--secondary btn--sm" data-editar-quarto="${q.id}">Editar</button>
                    <button type="button" class="btn btn--ghost btn--sm" style="color: var(--color-danger);" data-excluir-quarto="${q.id}">Excluir</button>
                  </div>
                </td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    const inputNumero = container.querySelector('#filtro-quarto-numero');
    inputNumero?.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      state.filtros.buscaNumero = e.target.value;
      renderTabela();
      const next = container.querySelector('#filtro-quarto-numero');
      next?.focus();
      next?.setSelectionRange(pos, pos);
    });

    container.querySelector('#filtro-quarto-tipo')?.addEventListener('change', (e) => {
      state.filtros.tipo = e.target.value;
      renderTabela();
    });

    container.querySelector('#filtro-quarto-status')?.addEventListener('change', (e) => {
      state.filtros.status = e.target.value;
      renderTabela();
    });

    container.querySelector('#btn-limpar-filtros-quartos')?.addEventListener('click', () => {
      state.filtros = { buscaNumero: '', tipo: '', status: '' };
      renderTabela();
    });

    container.querySelectorAll('[data-editar-quarto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.editarQuarto);
        const quarto = state.quartos.find((q) => q.id === id);
        if (quarto) abrirModalQuarto(quarto, carregarDados);
      });
    });

    container.querySelectorAll('[data-excluir-quarto]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.excluirQuarto);
        const quarto = state.quartos.find((q) => q.id === id);
        if (!quarto) return;

        const confirmado = await confirmDialog({
          title: 'Excluir quarto',
          message: `Deseja realmente excluir o quarto #${quarto.numero} (${quarto.tipo})? Quartos com reservas vinculadas não podem ser excluídos.`,
          confirmLabel: 'Excluir',
          danger: true,
        });
        if (!confirmado) return;

        try {
          await api.delete(`/quartos/${quarto.id}`);
          showToast(`Quarto #${quarto.numero} excluído com sucesso.`, 'success');
          await carregarDados();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function carregarDados() {
    renderLoading(container, 'Carregando quartos...');
    try {
      state.quartos = await api.get('/quartos');
      renderTabela();
    } catch (err) {
      renderErrorState(container, {
        message: err.message,
        onRetry: carregarDados,
      });
    }
  }

  await carregarDados();
}
