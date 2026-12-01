const {
  centavosParaReais,
  centavosParaInput,
  reaisParaCentavos,
  formatarData,
  dataHojeIso,
  calcularNoites,
  normalizarCpf,
  formatarCpf,
  aplicarMascaraCpf,
  validarCpf,
  formatarStatus,
  formatarMetodoPagamento,
} = require('../../public/js/formatters');
const { CPFS_VALIDOS } = require('../helpers/fixtures');

// Intl.NumberFormat('pt-BR') pode usar espaço não quebrável (U+00A0); normaliza para comparação limpa.
const normalizarEspaco = (s) => s.replace(/\u00A0/g, ' ');

describe('public/js/formatters — valores monetários', () => {
  it('centavosParaReais formata valores positivos, zero e fallback para inválidos', () => {
    expect(normalizarEspaco(centavosParaReais(15000))).toBe('R$ 150,00');
    expect(normalizarEspaco(centavosParaReais(1999))).toBe('R$ 19,99');
    expect(normalizarEspaco(centavosParaReais(0))).toBe('R$ 0,00');
    expect(normalizarEspaco(centavosParaReais(NaN))).toBe('R$ 0,00');
    expect(normalizarEspaco(centavosParaReais(Infinity))).toBe('R$ 0,00');
  });

  it('centavosParaInput formata para input brasileiro e retorna vazio para não finitos', () => {
    expect(centavosParaInput(15050)).toBe('150,50');
    expect(centavosParaInput(0)).toBe('0,00');
    expect(centavosParaInput(NaN)).toBe('');
    expect(centavosParaInput(undefined)).toBe('');
  });

  it.each([
    ['150,50', 15050],
    ['1.250,00', 125000],
    ['R$ 19,99', 1999],
    [' 0,29 ', 29],
    ['150.5', 15050],
    ['200', 20000],
    [19.99, 1999],
    [0, 0],
  ])('reaisParaCentavos converte %p para %d centavos', (entrada, esperado) => {
    expect(reaisParaCentavos(entrada)).toBe(esperado);
  });

  it.each(['', '   ', 'abc', '12,345', '12.345', null, undefined, NaN, Infinity, {}])(
    'reaisParaCentavos retorna null para entrada inválida (%p)',
    (entrada) => {
      expect(reaisParaCentavos(entrada)).toBeNull();
    }
  );
});

describe('public/js/formatters — datas e noites', () => {
  it('formatarData converte ISO para DD/MM/YYYY e retorna travessão para inválidos', () => {
    expect(formatarData('2026-12-05')).toBe('05/12/2026');
    expect(formatarData('05/12/2026')).toBe('—');
    expect(formatarData('')).toBe('—');
    expect(formatarData(null)).toBe('—');
  });

  it('dataHojeIso retorna data no formato YYYY-MM-DD', () => {
    expect(dataHojeIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('calcularNoites calcula corretamente (checkout não conta e respeita ano bissexto)', () => {
    expect(calcularNoites('2026-12-01', '2026-12-05')).toBe(4);
    expect(calcularNoites('2026-12-01', '2026-12-02')).toBe(1);
    expect(calcularNoites('2028-02-28', '2028-03-01')).toBe(2); // 2028 é bissexto
    expect(calcularNoites('2027-02-28', '2027-03-01')).toBe(1);
  });

  it.each([
    ['checkout igual ao checkin', '2026-12-05', '2026-12-05'],
    ['checkout anterior ao checkin', '2026-12-10', '2026-12-05'],
    ['data inexistente (30/02)', '2026-02-30', '2026-03-02'],
    ['29/02 em ano não bissexto', '2027-02-29', '2027-03-01'],
    ['formato inválido', '01/12/2026', '05/12/2026'],
    ['tipos não string', null, '2026-12-05'],
  ])('calcularNoites retorna null para %s', (_desc, checkin, checkout) => {
    expect(calcularNoites(checkin, checkout)).toBeNull();
  });
});

describe('public/js/formatters — CPF e rótulos', () => {
  it('normalizarCpf, formatarCpf e aplicarMascaraCpf operam conforme esperado', () => {
    expect(normalizarCpf('529.982.247-25')).toBe('52998224725');
    expect(normalizarCpf(null)).toBe('');
    expect(formatarCpf('52998224725')).toBe('529.982.247-25');
    expect(formatarCpf('123')).toBe('123');
    expect(aplicarMascaraCpf('529')).toBe('529');
    expect(aplicarMascaraCpf('529982')).toBe('529.982');
    expect(aplicarMascaraCpf('529982247')).toBe('529.982.247');
    expect(aplicarMascaraCpf('52998224725999')).toBe('529.982.247-25');
  });

  it('validarCpf aceita CPFs válidos e rejeita inválidos', () => {
    expect(validarCpf(CPFS_VALIDOS.MARIA)).toBe(true);
    expect(validarCpf(formatarCpf(CPFS_VALIDOS.MARIA))).toBe(true);
    expect(validarCpf(CPFS_VALIDOS.JOAO)).toBe(true);

    expect(validarCpf('11111111111')).toBe(false);
    expect(validarCpf('52998224720')).toBe(false); // dígito verificador incorreto
    expect(validarCpf('5299822472a')).toBe(false);
    expect(validarCpf('12345')).toBe(false);
    expect(validarCpf(null)).toBe(false);
  });

  it('formatarStatus e formatarMetodoPagamento mapeiam rótulos conhecidos e fallback', () => {
    expect(formatarStatus('disponivel')).toBe('Disponível');
    expect(formatarStatus('manutencao')).toBe('Manutenção');
    expect(formatarStatus('pendente')).toBe('Pendente');
    expect(formatarStatus('confirmada')).toBe('Confirmada');
    expect(formatarStatus('concluida')).toBe('Concluída');
    expect(formatarStatus('cancelada')).toBe('Cancelada');
    expect(formatarStatus('outro')).toBe('outro');
    expect(formatarStatus('')).toBe('—');

    expect(formatarMetodoPagamento('pix')).toBe('PIX');
    expect(formatarMetodoPagamento('dinheiro')).toBe('Dinheiro');
    expect(formatarMetodoPagamento('cartao_credito')).toBe('Cartão de Crédito');
    expect(formatarMetodoPagamento('cartao_debito')).toBe('Cartão de Débito');
    expect(formatarMetodoPagamento('desconhecido')).toBe('desconhecido');
    expect(formatarMetodoPagamento(null)).toBe('—');
  });
});
