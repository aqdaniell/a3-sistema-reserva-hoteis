if (process.env.NODE_ENV !== 'test') {
  throw new Error('Este arquivo só pode ser executado em ambiente de teste.');
}

const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const clienteModel = require('../src/models/clienteModel');

const clienteBase = (overrides = {}) => ({
  nome: 'Maria Silva',
  cpf: '12345678909',
  telefone: '11999999999',
  email: 'maria@example.com',
  ...overrides,
});

function criarReserva(clienteId, status, numeroQuarto) {
  const db = getDatabase();
  const quartoId = db
    .prepare(
      `INSERT INTO quartos (numero, tipo, status, valor_diaria_centavos)
       VALUES (?, 'casal', 'disponivel', 15000)`
    )
    .run(numeroQuarto).lastInsertRowid;

  return db
    .prepare(
      `INSERT INTO reservas (quarto_id, cliente_id, checkin, checkout, valor_total_centavos, status)
       VALUES (?, ?, '2026-12-01', '2026-12-05', 60000, ?)`
    )
    .run(quartoId, clienteId, status);
}

beforeEach(() => {
  closeDatabase();
  runMigrations(getDatabase());
});

afterAll(() => {
  closeDatabase();
});

describe('clienteModel.findAll', () => {
  it('retorna lista vazia quando não há clientes', () => {
    expect(clienteModel.findAll()).toEqual([]);
  });

  it('lista todos os clientes ordenados por ID', () => {
    clienteModel.create(clienteBase({ cpf: '12345678909' }));
    clienteModel.create(clienteBase({ nome: 'João Souza', cpf: '98765432100' }));

    expect(clienteModel.findAll().map((cliente) => cliente.id)).toEqual([1, 2]);
  });
});

describe('clienteModel.findById', () => {
  it('retorna o cliente com todas as colunas', () => {
    const criado = clienteModel.create(clienteBase());

    expect(clienteModel.findById(criado.id)).toEqual({
      id: criado.id,
      ...clienteBase(),
    });
  });

  it('retorna null quando o cliente não existe', () => {
    expect(clienteModel.findById(9999)).toBeNull();
  });
});

describe('clienteModel.findByCpf', () => {
  it('retorna o cliente com o CPF informado', () => {
    clienteModel.create(clienteBase());

    expect(clienteModel.findByCpf('12345678909')).toMatchObject({
      nome: 'Maria Silva',
      cpf: '12345678909',
    });
  });

  it('retorna null quando o CPF não existe', () => {
    expect(clienteModel.findByCpf('52998224725')).toBeNull();
  });
});

describe('clienteModel.create', () => {
  it('insere e retorna o cliente criado', () => {
    const criado = clienteModel.create(clienteBase());

    expect(criado.id).toBeGreaterThan(0);
    expect(criado).toEqual({ id: criado.id, ...clienteBase() });
    expect(clienteModel.findAll()).toHaveLength(1);
  });

  it('usa null para telefone e email opcionais não informados', () => {
    const criado = clienteModel.create({
      nome: 'Ana Costa',
      cpf: '98765432100',
    });

    expect(criado).toMatchObject({
      nome: 'Ana Costa',
      cpf: '98765432100',
      telefone: null,
      email: null,
    });
  });

  it('propaga erro de CPF duplicado (UNIQUE)', () => {
    clienteModel.create(clienteBase());

    expect(() => clienteModel.create(clienteBase({ nome: 'Outra pessoa' }))).toThrow(/UNIQUE/);
    expect(clienteModel.findAll()).toHaveLength(1);
  });
});

describe('clienteModel.update', () => {
  it('atualiza os campos informados e retorna o cliente atualizado', () => {
    const { id } = clienteModel.create(clienteBase());

    const atualizado = clienteModel.update(id, {
      nome: 'Maria Souza',
      cpf: '98765432100',
      telefone: '11888888888',
      email: 'maria.souza@example.com',
    });

    expect(atualizado).toEqual({
      id,
      nome: 'Maria Souza',
      cpf: '98765432100',
      telefone: '11888888888',
      email: 'maria.souza@example.com',
    });
    expect(clienteModel.findById(id)).toEqual(atualizado);
  });

  it('atualiza apenas os campos informados', () => {
    const { id } = clienteModel.create(clienteBase());

    expect(clienteModel.update(id, { telefone: '11888888888' })).toEqual({
      id,
      ...clienteBase({ telefone: '11888888888' }),
    });
  });

  it('ignora campos desconhecidos, incluindo id', () => {
    const { id } = clienteModel.create(clienteBase());

    const resultado = clienteModel.update(id, { id: 999, coluna_inexistente: 'x' });

    expect(resultado).toEqual({ id, ...clienteBase() });
  });

  it('retorna null quando o cliente não existe', () => {
    expect(clienteModel.update(9999, { nome: 'Ana Costa' })).toBeNull();
    expect(clienteModel.update(9999, {})).toBeNull();
  });

  it('não altera o cliente quando os dados de atualização estão vazios', () => {
    const { id } = clienteModel.create(clienteBase());
    const original = clienteModel.findById(id);

    expect(clienteModel.update(id, {})).toEqual(original);
    expect(clienteModel.findById(id)).toEqual(original);
    expect(clienteModel.findAll()).toEqual([original]);
  });

  it('propaga erro ao violar UNIQUE e mantém o registro original', () => {
    clienteModel.create(clienteBase({ cpf: '12345678909' }));
    const segundo = clienteModel.create(clienteBase({ nome: 'João Souza', cpf: '98765432100' }));

    expect(() => clienteModel.update(segundo.id, { cpf: '12345678909' })).toThrow(/UNIQUE/);
    expect(clienteModel.findById(segundo.id).cpf).toBe('98765432100');
  });
});

describe('clienteModel.remove', () => {
  it('exclui o cliente e retorna true', () => {
    const { id } = clienteModel.create(clienteBase());

    expect(clienteModel.remove(id)).toBe(true);
    expect(clienteModel.findById(id)).toBeNull();
  });

  it('retorna false quando o cliente não existe', () => {
    expect(clienteModel.remove(9999)).toBe(false);
  });

  it('propaga erro de chave estrangeira ao excluir cliente com reservas', () => {
    const { id } = clienteModel.create(clienteBase());
    criarReserva(id, 'pendente', 101);

    expect(() => clienteModel.remove(id)).toThrow(/FOREIGN KEY/);
    expect(clienteModel.findById(id)).not.toBeNull();
  });
});

describe('clienteModel.hasReservas', () => {
  it('retorna false quando o cliente não possui reservas', () => {
    const { id } = clienteModel.create(clienteBase());

    expect(clienteModel.hasReservas(id)).toBe(false);
  });

  it.each([
    ['pendente', 201],
    ['confirmada', 202],
    ['cancelada', 203],
    ['concluida', 204],
  ])(
    'retorna true para reserva com status "%s"',
    (status, numeroQuarto) => {
      const { id } = clienteModel.create(clienteBase());
      criarReserva(id, status, numeroQuarto);

      expect(clienteModel.hasReservas(id)).toBe(true);
    }
  );

  it('considera apenas as reservas do próprio cliente', () => {
    const comReserva = clienteModel.create(clienteBase({ cpf: '12345678909' }));
    const semReserva = clienteModel.create(clienteBase({ nome: 'João Souza', cpf: '98765432100' }));
    criarReserva(comReserva.id, 'confirmada', 301);

    expect(clienteModel.hasReservas(comReserva.id)).toBe(true);
    expect(clienteModel.hasReservas(semReserva.id)).toBe(false);
  });

  it('retorna false para cliente inexistente', () => {
    expect(clienteModel.hasReservas(9999)).toBe(false);
  });
});
