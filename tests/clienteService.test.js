jest.mock('../src/models/clienteModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  findByCpf: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  hasReservas: jest.fn(),
}));

const clienteModel = require('../src/models/clienteModel');
const clienteService = require('../src/services/clienteService');
const AppError = require('../src/utils/AppError');

const dadosValidos = () => ({
  nome: 'Maria Silva',
  cpf: '123.456.789-09',
  telefone: '11999999999',
  email: 'maria@example.com',
});

const clienteSalvo = (extra = {}) => ({
  id: 1,
  nome: 'Maria Silva',
  cpf: '12345678909',
  telefone: '11999999999',
  email: 'maria@example.com',
  ...extra,
});

function capturarErro(fn) {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error('Era esperado que a função lançasse um erro');
}

function esperarAppError(fn, statusCode, mensagem) {
  const err = capturarErro(fn);
  expect(err).toBeInstanceOf(AppError);
  expect(err.statusCode).toBe(statusCode);
  if (mensagem !== undefined) {
    expect(err.message).toMatch(mensagem);
  }
  return err;
}

function erroSqlite(code, message) {
  const err = new Error(message);
  err.name = 'SqliteError';
  err.code = code;
  return err;
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('clienteService.listar e buscarPorId', () => {
  it('retorna os clientes do model', () => {
    const clientes = [clienteSalvo()];
    clienteModel.findAll.mockReturnValue(clientes);

    expect(clienteService.listar()).toBe(clientes);
    expect(clienteModel.findAll).toHaveBeenCalledTimes(1);
  });

  it('busca por ID e aceita ID numérico em texto', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());

    expect(clienteService.buscarPorId('1')).toEqual(clienteSalvo());
    expect(clienteModel.findById).toHaveBeenCalledWith(1);
  });

  it('lança 404 se o cliente não existir', () => {
    clienteModel.findById.mockReturnValue(null);

    esperarAppError(() => clienteService.buscarPorId(999), 404, /Cliente não encontrado/);
  });

  it.each([0, -1, 1.5, 'abc', '', null, undefined, NaN])('rejeita ID inválido (%p)', (id) => {
    esperarAppError(() => clienteService.buscarPorId(id), 400, /ID do cliente/);
    expect(clienteModel.findById).not.toHaveBeenCalled();
  });
});

describe('clienteService.criar — validações', () => {
  it.each([null, undefined, 'texto', 42, []])('rejeita corpo inválido (%p)', (dados) => {
    esperarAppError(() => clienteService.criar(dados), 400, /Corpo da requisição/);
    expect(clienteModel.create).not.toHaveBeenCalled();
  });

  it.each([undefined, null, '', '   ', 123, [], {}])('rejeita nome inválido (%p)', (nome) => {
    esperarAppError(() => clienteService.criar({ ...dadosValidos(), nome }), 400, /nome/);
    expect(clienteModel.create).not.toHaveBeenCalled();
  });

  it('exige o nome', () => {
    const { nome, ...semNome } = dadosValidos();
    esperarAppError(() => clienteService.criar(semNome), 400, /nome/);
  });

  it.each([undefined, null, '', '   ', 123, [], {}])('rejeita CPF inválido (%p)', (cpf) => {
    esperarAppError(() => clienteService.criar({ ...dadosValidos(), cpf }), 400, /cpf/);
    expect(clienteModel.create).not.toHaveBeenCalled();
  });

  it.each(['1234567890', '123456789012'])('rejeita CPF com tamanho incorreto (%s)', (cpf) => {
    esperarAppError(() => clienteService.criar({ ...dadosValidos(), cpf }), 400, /cpf/);
    expect(clienteModel.create).not.toHaveBeenCalled();
  });

  it.each(['111.111.111-11', '00000000000'])('rejeita CPF com dígitos repetidos (%s)', (cpf) => {
    esperarAppError(() => clienteService.criar({ ...dadosValidos(), cpf }), 400, /cpf/);
    expect(clienteModel.create).not.toHaveBeenCalled();
  });

  it.each(['12345678901', '123.456.789-01', '52998224726', '52998224715'])(
    'rejeita CPF com dígitos verificadores inválidos (%s)',
    (cpf) => {
      esperarAppError(() => clienteService.criar({ ...dadosValidos(), cpf }), 400, /cpf/);
      expect(clienteModel.create).not.toHaveBeenCalled();
    }
  );

  it.each(['123.456.789-09a', '529a982b247c25', '529/982/247-25', '52998224725!', 'abcdefghijk'])(
    'rejeita CPF com caracteres inválidos (%s)',
    (cpf) => {
      esperarAppError(() => clienteService.criar({ ...dadosValidos(), cpf }), 400, /cpf/);
      expect(clienteModel.create).not.toHaveBeenCalled();
    }
  );

  it.each(['', '   ', 123, [], {}])('rejeita telefone informado inválido (%p)', (telefone) => {
    esperarAppError(() => clienteService.criar({ ...dadosValidos(), telefone }), 400, /telefone/);
    expect(clienteModel.create).not.toHaveBeenCalled();
  });

  it.each(['invalid', 'maria@', '@example.com', 'maria @example.com', 123, []])(
    'rejeita e-mail informado inválido (%p)',
    (email) => {
      esperarAppError(() => clienteService.criar({ ...dadosValidos(), email }), 400, /email/);
      expect(clienteModel.create).not.toHaveBeenCalled();
    }
  );
});

describe('clienteService.criar — regras de negócio', () => {
  it('cria cliente com CPF e valores textuais normalizados', () => {
    const salvo = clienteSalvo();
    clienteModel.findByCpf.mockReturnValue(null);
    clienteModel.create.mockReturnValue(salvo);

    expect(clienteService.criar({ ...dadosValidos(), nome: ' Maria Silva ', email: ' maria@example.com ' })).toBe(
      salvo
    );
    expect(clienteModel.create).toHaveBeenCalledWith({
      nome: 'Maria Silva',
      cpf: '12345678909',
      telefone: '11999999999',
      email: 'maria@example.com',
    });
  });

  it.each(['52998224725', '01234567890'])('aceita CPF válido (%s)', (cpfValido) => {
    const salvo = clienteSalvo({ cpf: cpfValido });
    clienteModel.findByCpf.mockReturnValue(null);
    clienteModel.create.mockReturnValue(salvo);

    expect(clienteService.criar({ ...dadosValidos(), cpf: cpfValido })).toBe(salvo);
    expect(clienteModel.create).toHaveBeenCalledWith({
      nome: 'Maria Silva',
      cpf: cpfValido,
      telefone: '11999999999',
      email: 'maria@example.com',
    });
  });

  it('usa null para telefone e e-mail omitidos e descarta propriedades desconhecidas', () => {
    clienteModel.findByCpf.mockReturnValue(null);
    clienteModel.create.mockReturnValue(clienteSalvo({ telefone: null, email: null }));

    clienteService.criar({ nome: 'Maria Silva', cpf: '12345678909', admin: true, id: 99 });

    expect(clienteModel.create).toHaveBeenCalledWith({
      nome: 'Maria Silva',
      cpf: '12345678909',
      telefone: null,
      email: null,
    });
  });

  it('lança 409 com a mensagem definida para CPF duplicado', () => {
    clienteModel.findByCpf.mockReturnValue(clienteSalvo());

    esperarAppError(
      () => clienteService.criar(dadosValidos()),
      409,
      /^Já existe um cliente cadastrado com este CPF$/
    );
    expect(clienteModel.create).not.toHaveBeenCalled();
  });

  it('converte violação UNIQUE do banco em 409 sem expor detalhes internos', () => {
    clienteModel.findByCpf.mockReturnValue(null);
    clienteModel.create.mockImplementation(() => {
      throw erroSqlite('SQLITE_CONSTRAINT_UNIQUE', 'UNIQUE constraint failed: clientes.cpf');
    });

    const err = esperarAppError(() => clienteService.criar(dadosValidos()), 409);
    expect(err.message).toBe('Já existe um cliente cadastrado com este CPF');
    expect(err.message).not.toMatch(/UNIQUE|clientes\.cpf|SQLITE/);
  });
});

describe('clienteService.atualizar', () => {
  it('atualiza todos os campos e descarta propriedades desconhecidas', () => {
    const atualizados = { ...clienteSalvo(), nome: 'Maria Souza' };
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.findByCpf.mockReturnValue(clienteSalvo());
    clienteModel.update.mockReturnValue(atualizados);

    expect(clienteService.atualizar(1, { ...dadosValidos(), nome: 'Maria Souza', extra: true })).toBe(atualizados);
    expect(clienteModel.update).toHaveBeenCalledWith(1, {
      nome: 'Maria Souza',
      cpf: '12345678909',
      telefone: '11999999999',
      email: 'maria@example.com',
    });
  });

  it.each(['12345678901', '111.111.111-11', '1234567890', '123.456.789-09a'])(
    'rejeita CPF inválido na atualização (%s)',
    (cpfInvalido) => {
      esperarAppError(() => clienteService.atualizar(1, { ...dadosValidos(), cpf: cpfInvalido }), 400, /cpf/);
      expect(clienteModel.update).not.toHaveBeenCalled();
    }
  );

  it.each(['nome', 'cpf'])('exige campo obrigatório "%s"', (campo) => {
    const dados = dadosValidos();
    delete dados[campo];
    esperarAppError(() => clienteService.atualizar(1, dados), 400, new RegExp(campo));
    expect(clienteModel.update).not.toHaveBeenCalled();
  });

  it('lança 404 se o cliente não existir', () => {
    clienteModel.findById.mockReturnValue(null);

    esperarAppError(() => clienteService.atualizar(999, dadosValidos()), 404, /Cliente não encontrado/);
    expect(clienteModel.update).not.toHaveBeenCalled();
  });

  it('permite manter o próprio CPF', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.findByCpf.mockReturnValue(clienteSalvo());
    clienteModel.update.mockReturnValue(clienteSalvo({ nome: 'Maria Souza' }));

    expect(clienteService.atualizar(1, { ...dadosValidos(), nome: 'Maria Souza' }).nome).toBe('Maria Souza');
    expect(clienteModel.update).toHaveBeenCalledTimes(1);
  });

  it('lança 409 se o CPF pertencer a outro cliente', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.findByCpf.mockReturnValue(clienteSalvo({ id: 2 }));

    esperarAppError(
      () => clienteService.atualizar(1, dadosValidos()),
      409,
      /^Já existe um cliente cadastrado com este CPF$/
    );
    expect(clienteModel.update).not.toHaveBeenCalled();
  });

  it('lança 404 se o cliente desaparecer antes da atualização', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.findByCpf.mockReturnValue(null);
    clienteModel.update.mockReturnValue(null);

    esperarAppError(() => clienteService.atualizar(1, dadosValidos()), 404, /Cliente não encontrado/);
  });
});

describe('clienteService.excluir', () => {
  it('exclui cliente sem reservas', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.hasReservas.mockReturnValue(false);
    clienteModel.remove.mockReturnValue(true);

    expect(clienteService.excluir(1)).toBeUndefined();
    expect(clienteModel.hasReservas).toHaveBeenCalledWith(1);
    expect(clienteModel.remove).toHaveBeenCalledWith(1);
  });

  it('lança 404 se o cliente não existir', () => {
    clienteModel.findById.mockReturnValue(null);

    esperarAppError(() => clienteService.excluir(999), 404, /Cliente não encontrado/);
    expect(clienteModel.hasReservas).not.toHaveBeenCalled();
    expect(clienteModel.remove).not.toHaveBeenCalled();
  });

  it('lança 409 e impede a exclusão se houver qualquer reserva', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.hasReservas.mockReturnValue(true);

    esperarAppError(() => clienteService.excluir(1), 409, /reservas vinculadas/);
    expect(clienteModel.remove).not.toHaveBeenCalled();
  });

  it('converte violação FOREIGN KEY em 409 seguro', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.hasReservas.mockReturnValue(false);
    clienteModel.remove.mockImplementation(() => {
      throw erroSqlite('SQLITE_CONSTRAINT_FOREIGNKEY', 'FOREIGN KEY constraint failed');
    });

    const err = esperarAppError(() => clienteService.excluir(1), 409, /reservas vinculadas/);
    expect(err.message).not.toMatch(/FOREIGN KEY|SQLITE/);
  });

  it('lança 404 se o cliente desaparecer antes da exclusão', () => {
    clienteModel.findById.mockReturnValue(clienteSalvo());
    clienteModel.hasReservas.mockReturnValue(false);
    clienteModel.remove.mockReturnValue(false);

    esperarAppError(() => clienteService.excluir(1), 404, /Cliente não encontrado/);
  });
});

describe('clienteService — erros inesperados do model', () => {
  it('converte erros de banco inesperados em 500 sem expor detalhes', () => {
    const erroInterno = erroSqlite('SQLITE_ERROR', 'no such table: clientes em C:\\segredo\\database.sqlite');
    clienteModel.findAll.mockImplementation(() => {
      throw erroInterno;
    });

    const err = esperarAppError(() => clienteService.listar(), 500, /^Erro interno do servidor$/);
    expect(err.message).not.toMatch(/SQLITE|segredo|database\.sqlite/);
    expect(err.cause).toBe(erroInterno);
  });
});
