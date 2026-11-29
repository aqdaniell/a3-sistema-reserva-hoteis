const { normalizarCpf, validarCpf } = require('../src/utils/cpf');

describe('normalizarCpf', () => {
  it.each([
    ['123.456.789-09', '12345678909'],
    ['123 456 789 09', '12345678909'],
    ['  123.456.789-09  ', '12345678909'],
    ['12345678909', '12345678909'],
    [12345678909, '12345678909'],
  ])('normaliza %p para %p', (entrada, esperado) => {
    expect(normalizarCpf(entrada)).toBe(esperado);
  });

  it('retorna string vazia para null ou undefined', () => {
    expect(normalizarCpf(null)).toBe('');
    expect(normalizarCpf(undefined)).toBe('');
  });

  it.each(['123.456.789-09a', '529a982b247c25', '529/982/247-25', '52998224725!', 'abc'])(
    'retorna string vazia para entrada com caracteres inválidos (%p)',
    (entrada) => {
      expect(normalizarCpf(entrada)).toBe('');
    }
  );
});

describe('validarCpf', () => {
  it.each([
    '12345678909',
    '123.456.789-09',
    '123 456 789 09',
    '  123.456.789-09  ',
    '52998224725',
    '529.982.247-25',
    '98765432100',
    '11144477735',
    '01234567890',
  ])('aceita CPF válido (%p)', (cpf) => {
    expect(validarCpf(cpf)).toBe(true);
  });

  it.each(['12345678901', '123.456.789-01', '52998224726', '52998224715', '98765432101'])(
    'rejeita CPF com dígitos verificadores inválidos (%p)',
    (cpf) => {
      expect(validarCpf(cpf)).toBe(false);
    }
  );

  it.each(['00000000000', '111.111.111-11', '99999999999'])(
    'rejeita CPF com todos os dígitos repetidos (%p)',
    (cpf) => {
      expect(validarCpf(cpf)).toBe(false);
    }
  );

  it.each(['', '   ', '1234567890', '123456789012'])(
    'rejeita CPF com tamanho incorreto (%p)',
    (cpf) => {
      expect(validarCpf(cpf)).toBe(false);
    }
  );

  it.each(['123.456.789-09a', '529a982b247c25', '529/982/247-25', '529_982_247_25', '52998224725!', 'abcdefghijk', '52998224725\n'])(
    'rejeita CPF com caracteres inválidos (%p)',
    (cpf) => {
      expect(validarCpf(cpf)).toBe(false);
    }
  );

  it.each([null, undefined, 12345678909, {}, [], true])(
    'rejeita entrada não textual (%p)',
    (cpf) => {
      expect(validarCpf(cpf)).toBe(false);
    }
  );
});
