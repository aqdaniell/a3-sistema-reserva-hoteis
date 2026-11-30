// Proteção: estes testes executam migrations e apagam/inserem dados.
// Fora de NODE_ENV=test a conexão apontaria para o database.sqlite real.
if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    `tests/reservaModel.test.js só pode ser executado com NODE_ENV=test (atual: ${process.env.NODE_ENV}). ` +
      'Execução interrompida para proteger o banco real.'
  );
}

const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const reservaModel = require('../src/models/reservaModel');

const criarQuarto = (numero = 101, valorDiariaCentavos = 15000) => {
  return getDatabase()
    .prepare(
      `INSERT INTO quartos (numero, tipo, status, valor_diaria_centavos)
       VALUES (?, 'solteiro', 'disponivel', ?)`
    )
    .run(numero, valorDiariaCentavos).lastInsertRowid;
};

const criarCliente = (cpf = '12345678909', nome = 'Maria Silva') => {
  return getDatabase()
    .prepare('INSERT INTO clientes (nome, cpf) VALUES (?, ?)')
    .run(nome, cpf).lastInsertRowid;
};

const criarPagamento = (reservaId, valorCentavos = 15000) => {
  return getDatabase()
    .prepare(
      `INSERT INTO pagamentos (reserva_id, valor_centavos, data_pagamento, metodo)
       VALUES (?, ?, '2026-12-01', 'pix')`
    )
    .run(reservaId, valorCentavos).lastInsertRowid;
};

const reservaBase = (quartoId, clienteId, overrides = {}) => ({
  quarto_id: quartoId,
  cliente_id: clienteId,
  checkin: '2026-12-05',
  checkout: '2026-12-10',
  valor_total_centavos: 75000,
  status: 'pendente',
  ...overrides,
});

beforeEach(() => {
  // Em NODE_ENV=test a conexão é ':memory:'; fechar garante um banco novo por teste.
  closeDatabase();
  runMigrations(getDatabase());
});

afterAll(() => {
  closeDatabase();
});

describe('reservaModel.findAll', () => {
  it('retorna lista vazia quando não há reservas', () => {
    expect(reservaModel.findAll()).toEqual([]);
  });

  it('lista todas as reservas ordenadas por ID', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    const primeira = reservaModel.create(reservaBase(quartoId, clienteId));
    const segunda = reservaModel.create(
      reservaBase(quartoId, clienteId, {
        checkin: '2026-12-15',
        checkout: '2026-12-18',
        valor_total_centavos: 45000,
        status: 'confirmada',
      })
    );

    const reservas = reservaModel.findAll();

    expect(reservas).toEqual([primeira, segunda]);
    expect(reservas.map((r) => r.id)).toEqual([1, 2]);
  });
});

describe('reservaModel.findById', () => {
  it('retorna a reserva com todas as colunas', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const criada = reservaModel.create(reservaBase(quartoId, clienteId));

    expect(reservaModel.findById(criada.id)).toEqual({
      id: criada.id,
      quarto_id: quartoId,
      cliente_id: clienteId,
      checkin: '2026-12-05',
      checkout: '2026-12-10',
      valor_total_centavos: 75000,
      status: 'pendente',
    });
  });

  it('retorna null quando a reserva não existe', () => {
    expect(reservaModel.findById(9999)).toBeNull();
  });
});

describe('reservaModel.create', () => {
  it('insere e retorna a reserva criada mantendo valor_total_centavos inteiro', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    const criada = reservaModel.create(reservaBase(quartoId, clienteId, { valor_total_centavos: 0 }));

    expect(criada.id).toBeGreaterThan(0);
    expect(criada).toMatchObject({
      quarto_id: quartoId,
      cliente_id: clienteId,
      valor_total_centavos: 0,
      status: 'pendente',
    });
    expect(Number.isInteger(criada.valor_total_centavos)).toBe(true);
    expect(reservaModel.findAll()).toHaveLength(1);
  });

  it('propaga erro de chave estrangeira para quarto_id ou cliente_id inexistente (FOREIGN KEY)', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    expect(() => reservaModel.create(reservaBase(9999, clienteId))).toThrow(/FOREIGN KEY/);
    expect(() => reservaModel.create(reservaBase(quartoId, 9999))).toThrow(/FOREIGN KEY/);
  });

  it('propaga erro de status inválido (CHECK)', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    expect(() => reservaModel.create(reservaBase(quartoId, clienteId, { status: 'expirada' }))).toThrow(/CHECK/);
  });

  it('propaga erro quando checkout <= checkin ou datas inválidas (CHECK)', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    expect(() =>
      reservaModel.create(reservaBase(quartoId, clienteId, { checkin: '2026-12-10', checkout: '2026-12-10' }))
    ).toThrow(/CHECK/);
    expect(() =>
      reservaModel.create(reservaBase(quartoId, clienteId, { checkin: '2026-12-10', checkout: '2026-12-05' }))
    ).toThrow(/CHECK/);
    expect(() =>
      reservaModel.create(reservaBase(quartoId, clienteId, { checkin: '2026-02-30', checkout: '2026-03-02' }))
    ).toThrow(/CHECK/);
  });

  it('propaga erro de valor_total_centavos negativo ou fracionado (CHECK)', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    expect(() => reservaModel.create(reservaBase(quartoId, clienteId, { valor_total_centavos: -100 }))).toThrow(
      /CHECK/
    );
    expect(() => reservaModel.create(reservaBase(quartoId, clienteId, { valor_total_centavos: 150.5 }))).toThrow(
      /CHECK/
    );
  });

  it('propaga erro de campo obrigatório ausente (NOT NULL)', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    expect(() =>
      reservaModel.create({
        quarto_id: quartoId,
        cliente_id: clienteId,
        checkin: '2026-12-05',
        checkout: '2026-12-10',
        status: 'pendente',
      })
    ).toThrow();
  });
});

describe('reservaModel.update', () => {
  it('atualiza todos os campos e retorna a reserva atualizada', () => {
    const quarto1 = criarQuarto(101);
    const quarto2 = criarQuarto(102);
    const cliente1 = criarCliente('12345678909', 'Maria');
    const cliente2 = criarCliente('98765432100', 'João');
    const { id } = reservaModel.create(reservaBase(quarto1, cliente1));

    const atualizado = reservaModel.update(id, {
      quarto_id: quarto2,
      cliente_id: cliente2,
      checkin: '2026-12-20',
      checkout: '2026-12-25',
      valor_total_centavos: 90000,
      status: 'confirmada',
    });

    expect(atualizado).toEqual({
      id,
      quarto_id: quarto2,
      cliente_id: cliente2,
      checkin: '2026-12-20',
      checkout: '2026-12-25',
      valor_total_centavos: 90000,
      status: 'confirmada',
    });
    expect(reservaModel.findById(id)).toEqual(atualizado);
  });

  it('atualiza apenas os campos informados', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId));

    const atualizado = reservaModel.update(id, { status: 'confirmada' });

    expect(atualizado).toEqual({
      id,
      quarto_id: quartoId,
      cliente_id: clienteId,
      checkin: '2026-12-05',
      checkout: '2026-12-10',
      valor_total_centavos: 75000,
      status: 'confirmada',
    });
  });

  it('ignora campos desconhecidos (incluindo id) e não altera o registro', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const criada = reservaModel.create(reservaBase(quartoId, clienteId));

    const resultado = reservaModel.update(criada.id, { id: 999, coluna_inexistente: 'x' });

    expect(resultado).toEqual(criada);
  });

  it('retorna null quando a reserva não existe', () => {
    expect(reservaModel.update(9999, { status: 'confirmada' })).toBeNull();
    expect(reservaModel.update(9999, {})).toBeNull();
  });

  it('não altera nenhum campo quando os dados de atualização estão vazios', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId, { status: 'confirmada' }));
    const original = reservaModel.findById(id);

    const resultado = reservaModel.update(id, {});

    expect(resultado).toEqual(original);
    expect(reservaModel.findById(id)).toEqual(original);
    expect(reservaModel.findAll()).toEqual([original]);
  });

  it('propaga erro ao violar CHECK ou FOREIGN KEY e mantém o registro original', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId));

    expect(() => reservaModel.update(id, { status: 'invalido' })).toThrow(/CHECK/);
    expect(() => reservaModel.update(id, { checkout: '2026-12-01' })).toThrow(/CHECK/);
    expect(() => reservaModel.update(id, { quarto_id: 9999 })).toThrow(/FOREIGN KEY/);
    expect(reservaModel.findById(id).status).toBe('pendente');
  });
});

describe('reservaModel.remove', () => {
  it('exclui a reserva e retorna true', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId));

    expect(reservaModel.remove(id)).toBe(true);
    expect(reservaModel.findById(id)).toBeNull();
  });

  it('retorna false quando a reserva não existe', () => {
    expect(reservaModel.remove(9999)).toBe(false);
  });

  it('propaga erro de chave estrangeira ao excluir reserva com pagamentos', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId));
    criarPagamento(id);

    expect(() => reservaModel.remove(id)).toThrow(/FOREIGN KEY/);
    expect(reservaModel.findById(id)).not.toBeNull();
  });
});

describe('reservaModel.hasPagamentos', () => {
  it('retorna false quando a reserva não possui pagamentos', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId));

    expect(reservaModel.hasPagamentos(id)).toBe(false);
  });

  it('retorna true quando existe pagamento vinculado à reserva', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId));
    criarPagamento(id);

    expect(reservaModel.hasPagamentos(id)).toBe(true);
  });

  it('considera apenas os pagamentos da própria reserva', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const comPagamento = reservaModel.create(reservaBase(quartoId, clienteId));
    const semPagamento = reservaModel.create(
      reservaBase(quartoId, clienteId, { checkin: '2026-12-15', checkout: '2026-12-20' })
    );
    criarPagamento(comPagamento.id);

    expect(reservaModel.hasPagamentos(comPagamento.id)).toBe(true);
    expect(reservaModel.hasPagamentos(semPagamento.id)).toBe(false);
  });

  it('retorna false para reserva inexistente', () => {
    expect(reservaModel.hasPagamentos(9999)).toBe(false);
  });
});

describe('reservaModel.sumPagamentosByReservaId', () => {
  it('retorna 0 quando a reserva não possui pagamentos ou não existe', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const { id } = reservaModel.create(reservaBase(quartoId, clienteId));

    expect(reservaModel.sumPagamentosByReservaId(id)).toBe(0);
    expect(reservaModel.sumPagamentosByReservaId(9999)).toBe(0);
  });

  it('soma apenas os pagamentos da reserva informada', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const r1 = reservaModel.create(reservaBase(quartoId, clienteId));
    const r2 = reservaModel.create(
      reservaBase(quartoId, clienteId, { checkin: '2026-12-15', checkout: '2026-12-20' })
    );

    criarPagamento(r1.id, 20000);
    criarPagamento(r1.id, 15000);
    criarPagamento(r2.id, 40000);

    expect(reservaModel.sumPagamentosByReservaId(r1.id)).toBe(35000);
    expect(reservaModel.sumPagamentosByReservaId(r2.id)).toBe(40000);
  });
});

describe('reservaModel.findQuartoById e findClienteById', () => {
  it('retorna o quarto quando existe e null quando não existe', () => {
    const quartoId = criarQuarto(202, 22000);

    expect(reservaModel.findQuartoById(quartoId)).toMatchObject({
      id: quartoId,
      numero: 202,
      valor_diaria_centavos: 22000,
    });
    expect(reservaModel.findQuartoById(9999)).toBeNull();
  });

  it('retorna o cliente quando existe e null quando não existe', () => {
    const clienteId = criarCliente('12345678909', 'Ana Costa');

    expect(reservaModel.findClienteById(clienteId)).toMatchObject({
      id: clienteId,
      nome: 'Ana Costa',
      cpf: '12345678909',
    });
    expect(reservaModel.findClienteById(9999)).toBeNull();
  });
});

describe('reservaModel.findConflitoDatas', () => {
  it('retorna null quando não há reservas para o quarto', () => {
    const quartoId = criarQuarto(101);

    expect(reservaModel.findConflitoDatas(quartoId, '2026-12-05', '2026-12-10')).toBeNull();
  });

  it.each([
    ['mesmas datas', '2026-12-05', '2026-12-10'],
    ['sobreposição no início', '2026-12-01', '2026-12-06'],
    ['sobreposição no fim', '2026-12-09', '2026-12-15'],
    ['período contido na reserva existente', '2026-12-06', '2026-12-08'],
    ['período que engloba a reserva existente', '2026-12-01', '2026-12-15'],
  ])('detecta conflito quando há %s', (_caso, checkin, checkout) => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const existente = reservaModel.create(reservaBase(quartoId, clienteId, { status: 'confirmada' }));

    expect(reservaModel.findConflitoDatas(quartoId, checkin, checkout)).toEqual(existente);
  });

  it('não detecta conflito para datas adjacentes (checkout igual ao checkin)', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    reservaModel.create(reservaBase(quartoId, clienteId, { status: 'confirmada' }));

    expect(reservaModel.findConflitoDatas(quartoId, '2026-12-01', '2026-12-05')).toBeNull();
    expect(reservaModel.findConflitoDatas(quartoId, '2026-12-10', '2026-12-15')).toBeNull();
  });

  it('não detecta conflito quando a reserva existente está em outro quarto', () => {
    const quarto1 = criarQuarto(101);
    const quarto2 = criarQuarto(102);
    const clienteId = criarCliente('12345678909');
    reservaModel.create(reservaBase(quarto1, clienteId, { status: 'confirmada' }));

    expect(reservaModel.findConflitoDatas(quarto2, '2026-12-05', '2026-12-10')).toBeNull();
  });

  it('ignora reservas com status "cancelada" e considera pendente, confirmada e concluida', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');

    reservaModel.create(reservaBase(quartoId, clienteId, { status: 'cancelada' }));
    expect(reservaModel.findConflitoDatas(quartoId, '2026-12-05', '2026-12-10')).toBeNull();

    const concluida = reservaModel.create(
      reservaBase(quartoId, clienteId, {
        checkin: '2026-12-20',
        checkout: '2026-12-25',
        status: 'concluida',
      })
    );
    expect(reservaModel.findConflitoDatas(quartoId, '2026-12-21', '2026-12-23')).toEqual(concluida);
  });

  it('ignora a própria reserva quando ignorarReservaId é informado', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const reserva = reservaModel.create(reservaBase(quartoId, clienteId, { status: 'confirmada' }));

    expect(reservaModel.findConflitoDatas(quartoId, '2026-12-05', '2026-12-10', reserva.id)).toBeNull();
  });

  it('detecta conflito com outra reserva mesmo quando ignorarReservaId é informado', () => {
    const quartoId = criarQuarto(101);
    const clienteId = criarCliente('12345678909');
    const reserva1 = reservaModel.create(reservaBase(quartoId, clienteId, { status: 'confirmada' }));
    const reserva2 = reservaModel.create(
      reservaBase(quartoId, clienteId, {
        checkin: '2026-12-12',
        checkout: '2026-12-16',
        status: 'pendente',
      })
    );

    expect(reservaModel.findConflitoDatas(quartoId, '2026-12-08', '2026-12-14', reserva1.id)).toEqual(reserva2);
  });
});
