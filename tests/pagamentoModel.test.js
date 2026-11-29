if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    `tests/pagamentoModel.test.js só pode ser executado com NODE_ENV=test (atual: ${process.env.NODE_ENV}). ` +
      'Execução interrompida para proteger o banco real.'
  );
}

const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const pagamentoModel = require('../src/models/pagamentoModel');

const pagamentoBase = (overrides = {}) => ({
  reserva_id: 1,
  valor_centavos: 15000,
  data_pagamento: '2026-12-01',
  metodo: 'pix',
  ...overrides,
});

const criarReserva = (status = 'confirmada') => {
  const db = getDatabase();
  return db
    .prepare(
      `INSERT INTO reservas (quarto_id, cliente_id, checkin, checkout, valor_total_centavos, status)
       VALUES (1, 1, '2026-12-01', '2026-12-05', 60000, ?)`
    )
    .run(status).lastInsertRowid;
};

beforeEach(() => {
  // Cada teste utiliza um banco novo em memória, com as migrations reais.
  closeDatabase();
  const db = getDatabase();
  runMigrations(db);
  db.prepare('INSERT INTO clientes (id, nome, cpf) VALUES (?, ?, ?)').run(1, 'Maria', '12345678901');
  db.prepare(
    'INSERT INTO quartos (id, numero, tipo, status, valor_diaria_centavos) VALUES (?, ?, ?, ?, ?)'
  ).run(1, 101, 'solteiro', 'disponivel', 15000);
  criarReserva();
});

afterAll(() => {
  closeDatabase();
});

describe('pagamentoModel.findAll', () => {
  it('retorna lista vazia quando não há pagamentos', () => {
    expect(pagamentoModel.findAll()).toEqual([]);
  });

  it('lista todos os pagamentos ordenados por ID', () => {
    const primeiro = pagamentoModel.create(pagamentoBase());
    const segundo = pagamentoModel.create(pagamentoBase({ metodo: 'dinheiro' }));

    expect(pagamentoModel.findAll()).toEqual([primeiro, segundo]);
  });
});

describe('pagamentoModel.findById', () => {
  it('retorna o pagamento com todas as colunas', () => {
    const criado = pagamentoModel.create(pagamentoBase());

    expect(pagamentoModel.findById(criado.id)).toEqual({ id: criado.id, ...pagamentoBase() });
  });

  it('retorna null quando o pagamento não existe', () => {
    expect(pagamentoModel.findById(9999)).toBeNull();
  });
});

describe('pagamentoModel.findByReservaId', () => {
  it('lista apenas os pagamentos da reserva informada, ordenados por ID', () => {
    const outraReservaId = criarReserva();
    const primeiro = pagamentoModel.create(pagamentoBase());
    const outro = pagamentoModel.create(pagamentoBase({ reserva_id: outraReservaId }));
    const segundo = pagamentoModel.create(pagamentoBase({ metodo: 'dinheiro' }));

    expect(pagamentoModel.findByReservaId(1)).toEqual([primeiro, segundo]);
    expect(pagamentoModel.findByReservaId(outraReservaId)).toEqual([outro]);
  });

  it('retorna lista vazia para reserva sem pagamentos ou inexistente', () => {
    expect(pagamentoModel.findByReservaId(1)).toEqual([]);
    expect(pagamentoModel.findByReservaId(9999)).toEqual([]);
  });
});

describe('pagamentoModel.findReservaById', () => {
  it.each(['pendente', 'confirmada', 'cancelada', 'concluida'])(
    'retorna a reserva com status %s',
    (status) => {
      const id = criarReserva(status);

      expect(pagamentoModel.findReservaById(id)).toEqual({
        id,
        quarto_id: 1,
        cliente_id: 1,
        checkin: '2026-12-01',
        checkout: '2026-12-05',
        valor_total_centavos: 60000,
        status,
      });
    }
  );

  it('retorna null quando a reserva não existe', () => {
    expect(pagamentoModel.findReservaById(9999)).toBeNull();
  });
});

describe('pagamentoModel.create', () => {
  it('insere e retorna o pagamento criado, mantendo o valor em centavos (inteiro)', () => {
    const criado = pagamentoModel.create(pagamentoBase({ valor_centavos: 19990, id: 999, status: 'pago' }));

    expect(criado.id).toBeGreaterThan(0);
    expect(criado.id).not.toBe(999);
    expect(criado).toEqual({ id: criado.id, ...pagamentoBase({ valor_centavos: 19990 }) });
    expect(Number.isInteger(criado.valor_centavos)).toBe(true);
    expect(pagamentoModel.findAll()).toEqual([criado]);
  });

  it.each(['pix', 'dinheiro', 'cartao_credito', 'cartao_debito'])('aceita o método %s', (metodo) => {
    expect(pagamentoModel.create(pagamentoBase({ metodo })).metodo).toBe(metodo);
  });

  it('propaga erro de chave estrangeira para reserva inexistente', () => {
    expect(() => pagamentoModel.create(pagamentoBase({ reserva_id: 9999 }))).toThrow(/FOREIGN KEY/);
    expect(pagamentoModel.findAll()).toEqual([]);
  });

  it.each([150.5, 0, -1])('propaga erro de valor inválido %s (CHECK)', (valor_centavos) => {
    expect(() => pagamentoModel.create(pagamentoBase({ valor_centavos }))).toThrow(/CHECK/);
  });

  it.each(['2026-13-01', '2026-02-30', '2026-12-01T10:00:00', '01/12/2026'])(
    'propaga erro de data inválida %s (CHECK)',
    (data_pagamento) => {
      expect(() => pagamentoModel.create(pagamentoBase({ data_pagamento }))).toThrow(/CHECK/);
    }
  );

  it('propaga erro de método inválido (CHECK)', () => {
    expect(() => pagamentoModel.create(pagamentoBase({ metodo: 'boleto' }))).toThrow(/CHECK/);
  });

  it.each(['reserva_id', 'valor_centavos', 'data_pagamento', 'metodo'])(
    'propaga erro de campo obrigatório nulo: %s (NOT NULL)',
    (campo) => {
      expect(() => pagamentoModel.create(pagamentoBase({ [campo]: null }))).toThrow(/NOT NULL/);
    }
  );
});

describe('pagamentoModel.update', () => {
  it('atualiza todos os campos e retorna o pagamento atualizado', () => {
    const { id } = pagamentoModel.create(pagamentoBase());
    const dados = pagamentoBase({
      reserva_id: criarReserva(),
      valor_centavos: 25000,
      data_pagamento: '2026-12-02',
      metodo: 'cartao_credito',
    });

    const atualizado = pagamentoModel.update(id, dados);

    expect(atualizado).toEqual({ id, ...dados });
    expect(pagamentoModel.findById(id)).toEqual(atualizado);
  });

  it('atualiza apenas os campos informados', () => {
    const { id } = pagamentoModel.create(pagamentoBase());

    expect(pagamentoModel.update(id, { metodo: 'dinheiro' })).toEqual({
      id,
      ...pagamentoBase({ metodo: 'dinheiro' }),
    });
  });

  it('ignora campos desconhecidos (incluindo id e status)', () => {
    const original = pagamentoModel.create(pagamentoBase());

    expect(pagamentoModel.update(original.id, { id: 999, status: 'pago', coluna_inexistente: 'x' })).toEqual(original);
    expect(pagamentoModel.findAll()).toEqual([original]);
  });

  it('não altera o registro quando os dados de atualização estão vazios', () => {
    const original = pagamentoModel.create(pagamentoBase());

    expect(pagamentoModel.update(original.id, {})).toEqual(original);
    expect(pagamentoModel.findById(original.id)).toEqual(original);
  });

  it('retorna null quando o pagamento não existe', () => {
    expect(pagamentoModel.update(9999, { metodo: 'dinheiro' })).toBeNull();
    expect(pagamentoModel.update(9999, {})).toBeNull();
  });

  it('propaga erro de chave estrangeira e mantém o registro original', () => {
    const original = pagamentoModel.create(pagamentoBase());

    expect(() => pagamentoModel.update(original.id, { reserva_id: 9999 })).toThrow(/FOREIGN KEY/);
    expect(pagamentoModel.findById(original.id)).toEqual(original);
  });

  it.each([{ valor_centavos: -1 }, { valor_centavos: 1.5 }, { data_pagamento: '2026-13-01' }, { metodo: 'boleto' }])(
    'propaga erro ao violar CHECK (%j) e mantém o registro original',
    (dados) => {
      const original = pagamentoModel.create(pagamentoBase());

      expect(() => pagamentoModel.update(original.id, dados)).toThrow(/CHECK/);
      expect(pagamentoModel.findById(original.id)).toEqual(original);
    }
  );

  it('propaga erro ao violar NOT NULL e mantém o registro original', () => {
    const original = pagamentoModel.create(pagamentoBase());

    expect(() => pagamentoModel.update(original.id, { metodo: null })).toThrow(/NOT NULL/);
    expect(pagamentoModel.findById(original.id)).toEqual(original);
  });
});

describe('pagamentoModel.remove', () => {
  it('exclui apenas o pagamento informado e retorna true', () => {
    const { id } = pagamentoModel.create(pagamentoBase());
    const outro = pagamentoModel.create(pagamentoBase());

    expect(pagamentoModel.remove(id)).toBe(true);
    expect(pagamentoModel.findById(id)).toBeNull();
    expect(pagamentoModel.findAll()).toEqual([outro]);
    expect(pagamentoModel.findReservaById(1)).not.toBeNull();
  });

  it('retorna false quando o pagamento não existe', () => {
    expect(pagamentoModel.remove(9999)).toBe(false);
  });
});
