import { api } from '../api.js';
import { aplicarMascaraCpf, formatarCpf, normalizarCpf, validarCpf } from '../formatters.js';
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

const PADRAO_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function filtrarClientes(clientes, buscaRaw) {
  const termo = buscaRaw.trim().toLowerCase();
  if (!termo) return clientes;

  const termoDigitos = normalizarCpf(termo);

  return clientes.filter((c) => {
    const nomeMatch = c.nome.toLowerCase().includes(termo);
    const emailMatch = (c.email || '').toLowerCase().includes(termo);
    const cpfMatch =
      formatarCpf(c.cpf).includes(termo) ||
      (termoDigitos.length > 0 && normalizarCpf(c.cpf).includes(termoDigitos));
    return nomeMatch || emailMatch || cpfMatch;
  });
}

function abrirModalCliente(clienteExistente, onSaved) {
  const editando = Boolean(clienteExistente);
  const titulo = editando ? `Editar cliente` : 'Novo cliente';

  const form = document.createElement('form');
  form.id = 'cliente-form';
  form.noValidate = true;
  form.innerHTML = `
    <div id="cliente-form-alert" class="alert alert--error" hidden style="margin-bottom: 1rem;"></div>
    <div class="form-grid">
      <div class="form-field form-field--full">
        <label class="form-label" for="cliente-nome">Nome completo *</label>
        <input
          id="cliente-nome"
          name="nome"
          type="text"
          required
          class="form-input"
          placeholder="Ex.: Maria Silva"
          value="${editando ? escapeHtml(clienteExistente.nome) : ''}"
        />
      </div>

      <div class="form-field">
        <label class="form-label" for="cliente-cpf">CPF *</label>
        <input
          id="cliente-cpf"
          name="cpf"
          type="text"
          inputmode="numeric"
          maxlength="14"
          required
          class="form-input tabular-nums"
          placeholder="000.000.000-00"
          value="${editando ? escapeHtml(formatarCpf(clienteExistente.cpf)) : ''}"
        />
        <span class="form-hint">11 dígitos válidos (dígitos verificadores conferidos).</span>
      </div>

      <div class="form-field">
        <label class="form-label" for="cliente-telefone">Telefone</label>
        <input
          id="cliente-telefone"
          name="telefone"
          type="text"
          class="form-input tabular-nums"
          placeholder="Ex.: (48) 99999-0000"
          value="${editando && clienteExistente.telefone ? escapeHtml(clienteExistente.telefone) : ''}"
        />
      </div>

      <div class="form-field form-field--full">
        <label class="form-label" for="cliente-email">E-mail</label>
        <input
          id="cliente-email"
          name="email"
          type="email"
          class="form-input"
          placeholder="Ex.: maria@exemplo.com"
          value="${editando && clienteExistente.email ? escapeHtml(clienteExistente.email) : ''}"
        />
      </div>
    </div>
  `;

  const footer = document.createElement('div');
  footer.style.display = 'flex';
  footer.style.gap = '0.5rem';
  footer.innerHTML = `
    <button type="button" class="btn btn--secondary" data-modal-close>Cancelar</button>
    <button type="submit" form="cliente-form" class="btn btn--primary" id="cliente-submit-btn">
      ${editando ? 'Salvar alterações' : 'Cadastrar cliente'}
    </button>
  `;

  openModal({ title: titulo, content: form, footer });

  const alertEl = form.querySelector('#cliente-form-alert');
  const submitBtn = footer.querySelector('#cliente-submit-btn');
  const cpfInput = form.querySelector('#cliente-cpf');

  cpfInput?.addEventListener('input', (e) => {
    e.target.value = aplicarMascaraCpf(e.target.value);
  });

  const mostrarErro = (msg) => {
    alertEl.textContent = msg;
    alertEl.hidden = false;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    alertEl.hidden = true;

    const nome = form.nome.value.trim();
    const cpf = form.cpf.value.trim();
    const telefone = form.telefone.value.trim();
    const email = form.email.value.trim();

    if (!nome) {
      mostrarErro('Informe o nome completo do cliente.');
      form.nome.focus();
      return;
    }
    if (!validarCpf(cpf)) {
      mostrarErro('Informe um CPF válido (11 dígitos com dígitos verificadores corretos).');
      form.cpf.focus();
      return;
    }
    if (email && !PADRAO_EMAIL.test(email)) {
      mostrarErro('Informe um endereço de e-mail válido.');
      form.email.focus();
      return;
    }

    const payload = {
      nome,
      cpf,
      telefone: telefone || null,
      email: email || null,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'Salvando...';

    try {
      if (editando) {
        await api.put(`/clientes/${clienteExistente.id}`, payload);
        showToast(`Cliente "${nome}" atualizado com sucesso.`, 'success');
      } else {
        await api.post('/clientes', payload);
        showToast(`Cliente "${nome}" cadastrado com sucesso.`, 'success');
      }
      closeModal();
      await onSaved();
    } catch (err) {
      mostrarErro(err.message);
      showToast(err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = editando ? 'Salvar alterações' : 'Cadastrar cliente';
    }
  });

  form.nome.focus();
}

export async function renderClientesPage({ container, actionsContainer }) {
  const state = {
    clientes: [],
    busca: '',
  };

  if (actionsContainer) {
    actionsContainer.innerHTML = `
      <button type="button" class="btn btn--primary" id="btn-novo-cliente">
        + Novo cliente
      </button>
    `;
    actionsContainer.querySelector('#btn-novo-cliente')?.addEventListener('click', () => {
      abrirModalCliente(null, carregarDados);
    });
  }

  function renderTabela() {
    const filtrados = filtrarClientes(state.clientes, state.busca);
    const temBusca = Boolean(state.busca.trim());

    container.innerHTML = `
      <section class="panel">
        <div class="toolbar">
          <div class="toolbar-group">
            <input
              id="filtro-cliente-busca"
              type="search"
              class="form-input"
              style="width: 300px; max-width: 100%;"
              placeholder="Buscar por nome, CPF ou e-mail..."
              value="${escapeHtml(state.busca)}"
              aria-label="Buscar cliente por nome, CPF ou e-mail"
            />
            ${
              temBusca
                ? '<button type="button" class="btn btn--ghost btn--sm" id="btn-limpar-busca-clientes">Limpar</button>'
                : ''
            }
          </div>
          <span class="form-hint tabular-nums">
            ${filtrados.length} de ${state.clientes.length} cliente(s)
          </span>
        </div>

        <div id="clientes-lista-wrap" class="table-wrap"></div>
      </section>
    `;

    const listaWrap = container.querySelector('#clientes-lista-wrap');

    if (state.clientes.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhum cliente cadastrado',
        description: 'Cadastre os hóspedes do hotel para vinculá-los às reservas.',
        actionLabel: '+ Novo cliente',
        onAction: () => abrirModalCliente(null, carregarDados),
      });
    } else if (filtrados.length === 0) {
      renderEmptyState(listaWrap, {
        title: 'Nenhum cliente encontrado',
        description: 'Nenhum cliente corresponde ao termo pesquisado.',
        actionLabel: 'Limpar busca',
        onAction: () => {
          state.busca = '';
          renderTabela();
        },
      });
    } else {
      listaWrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>CPF</th>
              <th>Telefone</th>
              <th>E-mail</th>
              <th class="text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            ${filtrados
              .map(
                (c) => `
              <tr>
                <td><strong>${escapeHtml(c.nome)}</strong></td>
                <td class="tabular-nums">${escapeHtml(formatarCpf(c.cpf))}</td>
                <td class="tabular-nums">${c.telefone ? escapeHtml(c.telefone) : '<span style="color: var(--color-text-muted);">—</span>'}</td>
                <td>${c.email ? escapeHtml(c.email) : '<span style="color: var(--color-text-muted);">—</span>'}</td>
                <td class="text-right">
                  <div class="table-actions">
                    <button type="button" class="btn btn--secondary btn--sm" data-editar-cliente="${c.id}">Editar</button>
                    <button type="button" class="btn btn--ghost btn--sm" style="color: var(--color-danger);" data-excluir-cliente="${c.id}">Excluir</button>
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

    const inputBusca = container.querySelector('#filtro-cliente-busca');
    inputBusca?.addEventListener('input', (e) => {
      const pos = e.target.selectionStart;
      state.busca = e.target.value;
      renderTabela();
      const next = container.querySelector('#filtro-cliente-busca');
      next?.focus();
      next?.setSelectionRange(pos, pos);
    });

    container.querySelector('#btn-limpar-busca-clientes')?.addEventListener('click', () => {
      state.busca = '';
      renderTabela();
    });

    container.querySelectorAll('[data-editar-cliente]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.editarCliente);
        const cliente = state.clientes.find((c) => c.id === id);
        if (cliente) abrirModalCliente(cliente, carregarDados);
      });
    });

    container.querySelectorAll('[data-excluir-cliente]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.excluirCliente);
        const cliente = state.clientes.find((c) => c.id === id);
        if (!cliente) return;

        const confirmado = await confirmDialog({
          title: 'Excluir cliente',
          message: `Deseja realmente excluir "${cliente.nome}" (CPF ${formatarCpf(cliente.cpf)})? Clientes com reservas vinculadas não podem ser excluídos.`,
          confirmLabel: 'Excluir',
          danger: true,
        });
        if (!confirmado) return;

        try {
          await api.delete(`/clientes/${cliente.id}`);
          showToast(`Cliente "${cliente.nome}" excluído com sucesso.`, 'success');
          await carregarDados();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function carregarDados() {
    renderLoading(container, 'Carregando clientes...');
    try {
      state.clientes = await api.get('/clientes');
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
