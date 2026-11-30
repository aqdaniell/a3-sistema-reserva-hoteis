import { formatarStatus } from './formatters.js';

const BADGE_VARIANT_BY_STATUS = {
  disponivel: 'success',
  confirmada: 'success',
  pendente: 'warning',
  concluida: 'info',
  manutencao: 'danger',
  cancelada: 'danger',
};

let activeModalCleanup = null;

/**
 * Escapa caracteres especiais para inserção segura em HTML.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Gera markup HTML de badge semântico para status do sistema.
 */
export function renderBadge(status, label = formatarStatus(status)) {
  const variant = BADGE_VARIANT_BY_STATUS[status] || 'neutral';
  return `<span class="badge badge--${variant}">${escapeHtml(label)}</span>`;
}

/**
 * Exibe notificação flutuante (toast).
 * @param {string} message
 * @param {'info'|'success'|'warning'|'error'} [type='info']
 * @param {number} [durationMs=4500]
 */
export function showToast(message, type = 'info', durationMs = 4500) {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button type="button" class="toast-close" aria-label="Fechar aviso">&times;</button>
  `;

  const remove = () => {
    if (toast.isConnected) toast.remove();
  };

  toast.querySelector('.toast-close')?.addEventListener('click', remove);
  root.appendChild(toast);

  if (durationMs > 0) {
    setTimeout(remove, durationMs);
  }
}

/**
 * Fecha o modal ativo, se houver.
 */
export function closeModal() {
  if (activeModalCleanup) {
    activeModalCleanup();
    activeModalCleanup = null;
  }
}

/**
 * Abre um modal acessível com fechamento via botão, clique no fundo ou tecla Escape.
 *
 * @param {object} config
 * @param {string} config.title
 * @param {string|HTMLElement} config.content
 * @param {string|HTMLElement} [config.footer]
 * @param {'md'|'sm'} [config.size='md']
 * @param {Function} [config.onClose]
 * @returns {HTMLElement} Elemento `.modal-dialog` criado.
 */
export function openModal({ title, content, footer = '', size = 'md', onClose } = {}) {
  closeModal();

  const root = document.getElementById('modal-root');
  if (!root) throw new Error('Container #modal-root não encontrado.');

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title || 'Diálogo');

  const dialog = document.createElement('div');
  dialog.className = `modal-dialog${size === 'sm' ? ' modal-dialog--sm' : ''}`;

  const header = document.createElement('div');
  header.className = 'modal-header';
  header.innerHTML = `
    <h2 class="modal-title">${escapeHtml(title)}</h2>
    <button type="button" class="icon-btn" data-modal-close aria-label="Fechar">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M18 6 6 18M6 6l12 12" stroke-linecap="round" />
      </svg>
    </button>
  `;

  const body = document.createElement('div');
  body.className = 'modal-body';
  if (typeof content === 'string') {
    body.innerHTML = content;
  } else if (content instanceof HTMLElement) {
    body.appendChild(content);
  }

  dialog.appendChild(header);
  dialog.appendChild(body);

  if (footer) {
    const footerEl = document.createElement('div');
    footerEl.className = 'modal-footer';
    if (typeof footer === 'string') {
      footerEl.innerHTML = footer;
    } else if (footer instanceof HTMLElement) {
      footerEl.appendChild(footer);
    }
    dialog.appendChild(footerEl);
  }

  overlay.appendChild(dialog);
  root.appendChild(overlay);

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      closeModal();
    }
  };

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay || event.target.closest('[data-modal-close]')) {
      closeModal();
    }
  });

  document.addEventListener('keydown', handleKeyDown);
  activeModalCleanup = () => {
    document.removeEventListener('keydown', handleKeyDown);
    if (overlay.isConnected) overlay.remove();
    if (typeof onClose === 'function') onClose();
  };

  return dialog;
}

/**
 * Abre um diálogo de confirmação padronizado e resolve `true` (confirmado) ou `false` (cancelado).
 */
export function confirmDialog({
  title = 'Confirmar ação',
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
}) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (value) => {
      if (resolved) return;
      resolved = true;
      closeModal();
      resolve(value);
    };

    const footer = document.createElement('div');
    footer.style.display = 'flex';
    footer.style.gap = '0.5rem';
    footer.innerHTML = `
      <button type="button" class="btn btn--secondary" data-confirm-cancel>${escapeHtml(cancelLabel)}</button>
      <button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-confirm-ok>${escapeHtml(confirmLabel)}</button>
    `;

    openModal({
      title,
      size: 'sm',
      content: `<p style="margin: 0; color: var(--color-text-secondary); font-size: var(--text-sm);">${escapeHtml(message)}</p>`,
      footer,
      onClose: () => {
        if (!resolved) {
          resolved = true;
          resolve(false);
        }
      },
    });

    footer.querySelector('[data-confirm-cancel]')?.addEventListener('click', () => finish(false));
    footer.querySelector('[data-confirm-ok]')?.addEventListener('click', () => finish(true));
  });
}

/**
 * Renderiza estado de carregamento dentro de um container.
 */
export function renderLoading(container, label = 'Carregando dados...') {
  container.innerHTML = `
    <div class="panel">
      <div class="state-box">
        <div class="spinner" aria-hidden="true"></div>
        <p class="state-desc">${escapeHtml(label)}</p>
      </div>
    </div>
  `;
}

/**
 * Renderiza estado vazio padronizado com ação opcional.
 */
export function renderEmptyState(container, { title, description, actionLabel, onAction }) {
  container.innerHTML = `
    <div class="state-box">
      <h3 class="state-title">${escapeHtml(title)}</h3>
      <p class="state-desc">${escapeHtml(description)}</p>
      ${actionLabel ? `<button type="button" class="btn btn--primary" data-empty-action style="margin-top: 0.5rem;">${escapeHtml(actionLabel)}</button>` : ''}
    </div>
  `;

  if (actionLabel && typeof onAction === 'function') {
    container.querySelector('[data-empty-action]')?.addEventListener('click', onAction);
  }
}

/**
 * Renderiza estado de erro com botão opcional de nova tentativa.
 */
export function renderErrorState(container, { message, onRetry }) {
  container.innerHTML = `
    <div class="panel">
      <div class="state-box">
        <h3 class="state-title">Não foi possível carregar esta seção</h3>
        <p class="state-desc">${escapeHtml(message)}</p>
        ${onRetry ? '<button type="button" class="btn btn--secondary" data-retry style="margin-top: 0.5rem;">Tentar novamente</button>' : ''}
      </div>
    </div>
  `;

  if (typeof onRetry === 'function') {
    container.querySelector('[data-retry]')?.addEventListener('click', onRetry);
  }
}
