import { api } from './api.js';
import { escapeHtml, showToast } from './ui.js';
import { renderDashboardPage } from './pages/dashboardPage.js';
import { renderQuartosPage } from './pages/quartosPage.js';
import { renderClientesPage } from './pages/clientesPage.js';
import { renderReservasPage } from './pages/reservasPage.js';
import { renderPagamentosPage } from './pages/pagamentosPage.js';

const ROUTES = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Visão geral da operação do hotel',
    phaseLabel: 'Fase 5 — Dashboard administrativo',
  },
  quartos: {
    title: 'Quartos',
    subtitle: 'Cadastro, diárias e disponibilidade de quartos',
    phaseLabel: 'Fase 2 — Gestão de quartos',
  },
  clientes: {
    title: 'Clientes',
    subtitle: 'Base de hóspedes com validação de CPF',
    phaseLabel: 'Fase 2 — Gestão de clientes',
  },
  reservas: {
    title: 'Reservas',
    subtitle: 'Períodos, cálculo automático de diárias e fluxo de status',
    phaseLabel: 'Fase 3 — Gestão de reservas',
  },
  pagamentos: {
    title: 'Pagamentos',
    subtitle: 'Recebimentos parciais, quitação e saldo pendente por reserva',
    phaseLabel: 'Fase 4 — Gestão de pagamentos',
  },
};

const registeredPages = new Map();
let lastHealth = null;

/**
 * Permite registrar módulos de página (Fases 2 a 5) para cada rota.
 */
export function registerPage(routeKey, renderFn) {
  registeredPages.set(routeKey, renderFn);
}

function getCurrentRouteKey() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  return ROUTES[raw] ? raw : 'dashboard';
}

function updateNavigationUI(routeKey) {
  const meta = ROUTES[routeKey];
  const titleEl = document.getElementById('page-title');
  const subtitleEl = document.getElementById('page-subtitle');
  const actionsEl = document.getElementById('topbar-actions');

  if (titleEl) titleEl.textContent = meta.title;
  if (subtitleEl) subtitleEl.textContent = meta.subtitle;
  if (actionsEl) actionsEl.innerHTML = '';

  document.querySelectorAll('.nav-link[data-route]').forEach((link) => {
    const isActive = link.dataset.route === routeKey;
    link.classList.toggle('is-active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

function renderBaseReadyView(container, routeKey) {
  const meta = ROUTES[routeKey];
  const apiStatusText = lastHealth
    ? `Conectada (SQLite: ${lastHealth.database})`
    : 'Aguardando verificação de /health';

  container.innerHTML = `
    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">${escapeHtml(meta.title)}</h2>
        <span class="badge badge--info">Base pronta</span>
      </div>
      <div class="panel-body">
        <p style="margin: 0; color: var(--color-text-secondary); font-size: var(--text-sm);">
          Estrutura base do frontend carregada e integrada ao servidor Express. Esta tela será implementada na
          <strong>${escapeHtml(meta.phaseLabel)}</strong>, conectando-se diretamente aos endpoints REST reais.
        </p>
        <ul class="phase-meta-list">
          <li class="phase-meta-item">
            <span class="phase-meta-key">Rota atual</span>
            <span class="phase-meta-val">#/${escapeHtml(routeKey)}</span>
          </li>
          <li class="phase-meta-item">
            <span class="phase-meta-key">Status da API (/health)</span>
            <span class="phase-meta-val" data-health-inline>${escapeHtml(apiStatusText)}</span>
          </li>
          <li class="phase-meta-item">
            <span class="phase-meta-key">Origem</span>
            <span class="phase-meta-val tabular-nums">${escapeHtml(window.location.origin)}</span>
          </li>
        </ul>
      </div>
    </section>
  `;
}

async function renderCurrentRoute() {
  const routeKey = getCurrentRouteKey();
  if (window.location.hash !== `#/${routeKey}`) {
    window.history.replaceState(null, '', `#/${routeKey}`);
  }

  updateNavigationUI(routeKey);
  closeMobileSidebar();

  const container = document.getElementById('app-content');
  const actionsContainer = document.getElementById('topbar-actions');
  if (!container) return;

  const pageRenderer = registeredPages.get(routeKey);
  if (typeof pageRenderer === 'function') {
    await pageRenderer({ container, actionsContainer, routeKey });
  } else {
    renderBaseReadyView(container, routeKey);
  }
}

async function checkApiHealth({ notifyOnManual = false } = {}) {
  const pill = document.getElementById('health-indicator');
  const label = document.getElementById('health-label');
  if (!pill || !label) return;

  pill.className = 'health-pill health-pill--checking';
  label.textContent = 'Verificando API...';

  try {
    const health = await api.health();
    lastHealth = health;
    const isOk = health && health.status === 'ok' && health.database === 'connected';

    pill.className = `health-pill ${isOk ? 'health-pill--ok' : 'health-pill--error'}`;
    label.textContent = isOk ? 'API Online · SQLite' : 'API com alerta';
    pill.title = `Status: ${health?.status ?? 'desconhecido'} | Banco: ${health?.database ?? 'desconhecido'} | Uptime: ${Math.floor(health?.uptime ?? 0)}s`;

    const inlineEl = document.querySelector('[data-health-inline]');
    if (inlineEl) {
      inlineEl.textContent = isOk ? `Conectada (SQLite: ${health.database})` : 'Indisponível';
    }

    if (notifyOnManual) {
      showToast('API e banco SQLite respondendo normalmente.', 'success', 2500);
    }
  } catch (err) {
    lastHealth = null;
    pill.className = 'health-pill health-pill--error';
    label.textContent = 'API Offline';
    pill.title = err.message;

    const inlineEl = document.querySelector('[data-health-inline]');
    if (inlineEl) {
      inlineEl.textContent = `Offline (${err.message})`;
    }

    if (notifyOnManual) {
      showToast(err.message, 'error');
    }
  }
}

function openMobileSidebar() {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggle = document.getElementById('sidebar-toggle');
  if (!sidebar || !backdrop) return;

  sidebar.classList.add('is-open');
  backdrop.hidden = false;
  toggle?.setAttribute('aria-expanded', 'true');
}

function closeMobileSidebar() {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggle = document.getElementById('sidebar-toggle');
  if (!sidebar || !backdrop) return;

  sidebar.classList.remove('is-open');
  backdrop.hidden = true;
  toggle?.setAttribute('aria-expanded', 'false');
}

function bindGlobalEvents() {
  window.addEventListener('hashchange', renderCurrentRoute);

  document.getElementById('sidebar-toggle')?.addEventListener('click', openMobileSidebar);
  document.getElementById('sidebar-close')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('sidebar-backdrop')?.addEventListener('click', closeMobileSidebar);
  document.getElementById('health-indicator')?.addEventListener('click', () => {
    checkApiHealth({ notifyOnManual: true });
  });
}

function bootstrap() {
  registerPage('dashboard', renderDashboardPage);
  registerPage('quartos', renderQuartosPage);
  registerPage('clientes', renderClientesPage);
  registerPage('reservas', renderReservasPage);
  registerPage('pagamentos', renderPagamentosPage);
  bindGlobalEvents();
  renderCurrentRoute();
  checkApiHealth();
  setInterval(() => checkApiHealth(), 30000);
}

bootstrap();
