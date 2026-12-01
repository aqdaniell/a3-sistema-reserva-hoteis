const { escapeHtml, renderBadge } = require('../../public/js/ui');

describe('public/js/ui — escapeHtml e renderBadge', () => {
  it('escapeHtml neutraliza todos os caracteres perigosos de XSS', () => {
    const payload = '<script>alert("xss" & \'teste\')</script>';
    expect(escapeHtml(payload)).toBe('&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;teste&#39;)&lt;/script&gt;');
  });

  it('escapeHtml trata null, undefined, números e texto comum com segurança', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml(101)).toBe('101');
    expect(escapeHtml('Suíte Master')).toBe('Suíte Master');
  });

  it.each([
    ['disponivel', 'success', 'Disponível'],
    ['confirmada', 'success', 'Confirmada'],
    ['pendente', 'warning', 'Pendente'],
    ['concluida', 'info', 'Concluída'],
    ['manutencao', 'danger', 'Manutenção'],
    ['cancelada', 'danger', 'Cancelada'],
  ])('renderBadge gera variante "%s" -> badge--%s com rótulo "%s"', (status, variant, label) => {
    expect(renderBadge(status)).toBe(`<span class="badge badge--${variant}">${label}</span>`);
  });

  it('renderBadge usa variante neutral para status desconhecido e escapa XSS no label', () => {
    const html = renderBadge('desconhecido', '<img src=x onerror=alert(1)>');
    expect(html).toBe('<span class="badge badge--neutral">&lt;img src=x onerror=alert(1)&gt;</span>');
    expect(html).not.toContain('<img');
  });
});
