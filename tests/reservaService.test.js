jest.mock('../src/models/reservaModel', () => ({
  findAll: jest.fn(),
  findById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  hasPagamentos: jest.fn(),
  sumPagamentosByReservaId: jest.fn(),
  findQuartoById: jest.fn(),
  findClienteById: jest.fn(),
  findConflitoDatas: jest.fn(),
}));

const reservaModel = require('../src/models/reservaModel');
const reservaService = require('../src/services/reservaService');
const AppError = require('../src/utils/AppError');

const dadosValidos = () => ({
  quarto_id: 1,
  cliente_id: 1,
  checkin: '2026-12-05',
  checkout: '2026-12-10',
});

const reservaSalva = (extra = {}) => ({
  id: 1,
  ...dadosValidos(),
  valor_total_centavos: 75000,
  status: 'pendente',
  ...extra,
});

const quartoDisponivel = (extra = {}) => ({
  id: 1,
  numero: 101,
  tipo: 'solteiro',
  status: 'disponivel',
  valor_diaria_centavos: 15000,
  ...extra,
});

const clienteExistente = (extra = {}) => ({
  id: 1,
  nome: 'Maria Silva',
  cpf: '12345678909',
  telefone: null,
  email: null,
  ...extra,
});

function configurarMocksDisponiveis() {
  reservaModel.findQuartoById.mockReturnValue(quartoDisponivel());
  reservaModel.findClienteById.mockReturnValue(clienteExistente());
  reservaModel.findConflitoDatas.mockReturnValue(null);
  reservaModel.sumPagamentosByReservaId.mockReturnValue(0);
}

/** Executa `fn` e devolve o erro lançado (falha o teste se nada for lançado). */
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

/** Simula erro do better-sqlite3 (SqliteError) com código e mensagem internos. */
function erroSqlite(code, message) {
  const err = new Error(message);
  err.name = 'SqliteError';
  err.code = code;
  return err;
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('reservaService.listar', () => {
  it('retorna todas as reservas do model', () => {
    const reservas = [reservaSalva(), reservaSalva({ id: 2, quarto_id: 2 })];
    reservaModel.findAll.mockReturnValue(reservas);

    expect(reservaService.listar()).toBe(reservas);
    expect(reservaModel.findAll).toHaveBeenCalledTimes(1);
  });

  it('retorna lista vazia quando não há reservas', () => {
    reservaModel.findAll.mockReturnValue([]);
    expect(reservaService.listar()).toEqual([]);
  });
});

describe('reservaService.buscarPorId', () => {
  it('retorna a reserva encontrada', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());

    expect(reservaService.buscarPorId(1)).toEqual(reservaSalva());
    expect(reservaModel.findById).toHaveBeenCalledWith(1);
  });

  it('aceita ID numérico em texto (parâmetro de rota)', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());

    reservaService.buscarPorId('1');
    expect(reservaModel.findById).toHaveBeenCalledWith(1);
  });

  it('lança 404 quando a reserva não existe', () => {
    reservaModel.findById.mockReturnValue(null);

    esperarAppError(() => reservaService.buscarPorId(999), 404, /não encontrada/i);
  });

  it.each([0, -1, 1.5, 'abc', '1abc', '', null, undefined, NaN])('lança 400 para ID inválido (%p)', (id) => {
    esperarAppError(() => reservaService.buscarPorId(id), 400, /ID/);
    expect(reservaModel.findById).not.toHaveBeenCalled();
  });
});

describe('reservaService.criar — validação de campos', () => {
  describe('quarto_id e cliente_id', () => {
    it.each([0, -5, 1.5, '1', null, undefined, NaN, Infinity, true])('rejeita quarto_id inválido (%p)', (quartoId) => {
      esperarAppError(() => reservaService.criar({ ...dadosValidos(), quarto_id: quartoId }), 400, /quarto_id/);
      expect(reservaModel.create).not.toHaveBeenCalled();
    });

    it.each([0, -5, 1.5, '1', null, undefined, NaN, Infinity, true])(
      'rejeita cliente_id inválido (%p)',
      (clienteId) => {
        esperarAppError(() => reservaService.criar({ ...dadosValidos(), cliente_id: clienteId }), 400, /cliente_id/);
        expect(reservaModel.create).not.toHaveBeenCalled();
      }
    );
  });

  describe('checkin e checkout', () => {
    it.each([
      '05/12/2026',
      '2026-12-5',
      '2026-12-05 10:00:00',
      '2026-02-30',
      '2027-02-29',
      '2026-13-01',
      '2026-04-31',
      '2026-00-10',
      '2026-01-00',
      '',
      'ontem',
      123,
      null,
      undefined,
    ])('rejeita checkin inválido (%p)', (checkin) => {
      esperarAppError(() => reservaService.criar({ ...dadosValidos(), checkin }), 400, /checkin/);
      expect(reservaModel.create).not.toHaveBeenCalled();
    });

    it.each([
      '10/12/2026',
      '2026-12-1',
      '2026-12-10T12:00:00Z',
      '2026-02-30',
      '2027-02-29',
      '2026-13-01',
      '',
      null,
      undefined,
    ])('rejeita checkout inválido (%p)', (checkout) => {
      esperarAppError(() => reservaService.criar({ ...dadosValidos(), checkout }), 400, /checkout/);
      expect(reservaModel.create).not.toHaveBeenCalled();
    });

    it('rejeita checkout igual ou anterior ao checkin', () => {
      esperarAppError(
        () => reservaService.criar({ ...dadosValidos(), checkin: '2026-12-10', checkout: '2026-12-10' }),
        400,
        /checkout/i
      );
      esperarAppError(
        () => reservaService.criar({ ...dadosValidos(), checkin: '2026-12-10', checkout: '2026-12-05' }),
        400,
        /checkout/i
      );
      expect(reservaModel.create).not.toHaveBeenCalled();
    });

    it('aceita data real em ano bissexto (2028-02-29)', () => {
      configurarMocksDisponiveis();
      reservaModel.create.mockImplementation((d) => ({ id: 1, ...d }));

      const criada = reservaService.criar({
        ...dadosValidos(),
        checkin: '2028-02-28',
        checkout: '2028-02-29',
      });

      expect(criada.checkout).toBe('2028-02-29');
    });
  });

  describe('campos controlados pelo sistema (valor_total_centavos e status)', () => {
    it.each([0, 75000, -1, null, '75000'])(
      'rejeita valor_total_centavos enviado pelo cliente no POST (%p)',
      (valor) => {
        esperarAppError(
          () => reservaService.criar({ ...dadosValidos(), valor_total_centavos: valor }),
          400,
          /valor_total_centavos/
        );
        expect(reservaModel.create).not.toHaveBeenCalled();
      }
    );

    it.each(['pendente', 'confirmada', 'cancelada', 'concluida', 'invalido', null, ''])(
      'rejeita status enviado pelo cliente no POST (%p)',
      (status) => {
        esperarAppError(() => reservaService.criar({ ...dadosValidos(), status }), 400, /status/);
        expect(reservaModel.create).not.toHaveBeenCalled();
      }
    );
  });

  describe('corpo da requisição', () => {
    it.each([null, undefined, 'texto', 42, []])('rejeita corpo inválido (%p)', (corpo) => {
      esperarAppError(() => reservaService.criar(corpo), 400, /Corpo da requisição/);
      expect(reservaModel.create).not.toHaveBeenCalled();
    });
  });
});

describe('reservaService.criar — regras de negócio', () => {
  it('calcula valor_total_centavos automaticamente (diária × noites), nasce pendente e descarta campos extras', () => {
    configurarMocksDisponiveis();
    reservaModel.create.mockReturnValue(reservaSalva());

    const criada = reservaService.criar({ ...dadosValidos(), id: 99, admin: true });

    expect(criada).toEqual(reservaSalva());
    expect(reservaModel.create).toHaveBeenCalledWith({
      ...dadosValidos(),
      valor_total_centavos: 75000,
      status: 'pendente',
    });
  });

  it('calcula corretamente 1 noite e virada de mês/ano sem contar checkout como diária', () => {
    configurarMocksDisponiveis();
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel({ valor_diaria_centavos: 20000 }));
    reservaModel.create.mockImplementation((d) => ({ id: 1, ...d }));

    const umaNoite = reservaService.criar({
      ...dadosValidos(),
      checkin: '2026-12-31',
      checkout: '2027-01-01',
    });
    expect(umaNoite.valor_total_centavos).toBe(20000);
    expect(umaNoite.status).toBe('pendente');
  });

  it('lança 404 quando o quarto não existe', () => {
    reservaModel.findQuartoById.mockReturnValue(null);

    esperarAppError(() => reservaService.criar(dadosValidos()), 404, /Quarto não encontrado/);
    expect(reservaModel.create).not.toHaveBeenCalled();
  });

  it('lança 404 quando o cliente não existe', () => {
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel());
    reservaModel.findClienteById.mockReturnValue(null);

    esperarAppError(() => reservaService.criar(dadosValidos()), 404, /Cliente não encontrado/);
    expect(reservaModel.create).not.toHaveBeenCalled();
  });

  it('lança 409 quando o quarto está em manutenção', () => {
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel({ status: 'manutencao' }));
    reservaModel.findClienteById.mockReturnValue(clienteExistente());

    esperarAppError(() => reservaService.criar(dadosValidos()), 409, /manutenção/);
    expect(reservaModel.create).not.toHaveBeenCalled();
  });

  it('lança 409 quando há conflito de datas no quarto', () => {
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel());
    reservaModel.findClienteById.mockReturnValue(clienteExistente());
    reservaModel.findConflitoDatas.mockReturnValue(reservaSalva({ id: 2 }));

    esperarAppError(() => reservaService.criar(dadosValidos()), 409, /reserva ativa/i);
    expect(reservaModel.findConflitoDatas).toHaveBeenCalledWith(1, '2026-12-05', '2026-12-10', null);
    expect(reservaModel.create).not.toHaveBeenCalled();
  });

  it('converte violação FOREIGN KEY do banco (corrida) em 409 sem expor detalhes do SQLite', () => {
    configurarMocksDisponiveis();
    reservaModel.create.mockImplementation(() => {
      throw erroSqlite('SQLITE_CONSTRAINT_FOREIGNKEY', 'FOREIGN KEY constraint failed');
    });

    const err = esperarAppError(() => reservaService.criar(dadosValidos()), 409);
    expect(err.message).not.toMatch(/FOREIGN KEY constraint|SQLITE/);
  });
});

describe('reservaService.atualizar', () => {
  it('recalcula valor_total_centavos quando quarto_id, checkin ou checkout mudam e não altera status', () => {
    const novos = {
      quarto_id: 2,
      cliente_id: 3,
      checkin: '2026-12-20',
      checkout: '2026-12-25',
    };
    reservaModel.findById.mockReturnValue(reservaSalva());
    configurarMocksDisponiveis();
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel({ id: 2, valor_diaria_centavos: 20000 }));
    reservaModel.update.mockReturnValue({ id: 1, ...novos, valor_total_centavos: 100000, status: 'pendente' });

    expect(reservaService.atualizar(1, novos)).toEqual({
      id: 1,
      ...novos,
      valor_total_centavos: 100000,
      status: 'pendente',
    });
    expect(reservaModel.findConflitoDatas).toHaveBeenCalledWith(2, '2026-12-20', '2026-12-25', 1);
    expect(reservaModel.update).toHaveBeenCalledWith(1, { ...novos, valor_total_centavos: 100000 });
  });

  it('preserva o valor_total_centavos original quando quarto_id, checkin e checkout não mudam (mesmo se a diária do quarto mudou)', () => {
    reservaModel.findById.mockReturnValue(reservaSalva({ valor_total_centavos: 75000 }));
    configurarMocksDisponiveis();
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel({ valor_diaria_centavos: 25000 }));
    reservaModel.update.mockImplementation((id, d) => ({ id, ...d, status: 'pendente' }));

    const atualizada = reservaService.atualizar(1, { ...dadosValidos(), cliente_id: 2 });

    expect(atualizada.valor_total_centavos).toBe(75000);
    expect(reservaModel.sumPagamentosByReservaId).not.toHaveBeenCalled();
    expect(reservaModel.findConflitoDatas).toHaveBeenCalledWith(1, '2026-12-05', '2026-12-10', 1);
    expect(reservaModel.update).toHaveBeenCalledWith(1, {
      ...dadosValidos(),
      cliente_id: 2,
      valor_total_centavos: 75000,
    });
  });

  it('lança 409 quando o recálculo no PUT resulta em valor inferior ao total já pago', () => {
    reservaModel.findById.mockReturnValue(reservaSalva({ valor_total_centavos: 75000 }));
    configurarMocksDisponiveis();
    reservaModel.sumPagamentosByReservaId.mockReturnValue(50000);

    // Reduz para 2 noites × 15000 = 30000 < 50000 já pagos
    esperarAppError(
      () => reservaService.atualizar(1, { ...dadosValidos(), checkout: '2026-12-07' }),
      409,
      /inferior ao total já pago/
    );
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it('permite recálculo no PUT quando o novo valor é igual ou superior ao total já pago', () => {
    reservaModel.findById.mockReturnValue(reservaSalva({ valor_total_centavos: 75000 }));
    configurarMocksDisponiveis();
    reservaModel.sumPagamentosByReservaId.mockReturnValue(30000);
    reservaModel.update.mockImplementation((id, d) => ({ id, ...d, status: 'pendente' }));

    const atualizada = reservaService.atualizar(1, { ...dadosValidos(), checkout: '2026-12-07' });
    expect(atualizada.valor_total_centavos).toBe(30000);
  });

  it.each(['cancelada', 'concluida'])('lança 409 ao tentar editar reserva com status "%s"', (status) => {
    reservaModel.findById.mockReturnValue(reservaSalva({ status }));

    esperarAppError(() => reservaService.atualizar(1, dadosValidos()), 409, /cancelada ou concluída/);
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it('rejeita valor_total_centavos e status enviados no PUT com 400', () => {
    esperarAppError(
      () => reservaService.atualizar(1, { ...dadosValidos(), valor_total_centavos: 50000 }),
      400,
      /valor_total_centavos/
    );
    esperarAppError(
      () => reservaService.atualizar(1, { ...dadosValidos(), status: 'confirmada' }),
      400,
      /status/
    );
    expect(reservaModel.findById).not.toHaveBeenCalled();
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it.each(['quarto_id', 'cliente_id', 'checkin', 'checkout'])(
    'exige o campo obrigatório "%s"',
    (campo) => {
      const dados = dadosValidos();
      delete dados[campo];

      esperarAppError(() => reservaService.atualizar(1, dados), 400, new RegExp(campo));
      expect(reservaModel.update).not.toHaveBeenCalled();
    }
  );

  it('rejeita corpo vazio (não é PATCH)', () => {
    esperarAppError(() => reservaService.atualizar(1, {}), 400);
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it('lança 400 para ID inválido', () => {
    esperarAppError(() => reservaService.atualizar('abc', dadosValidos()), 400, /ID/);
    expect(reservaModel.findById).not.toHaveBeenCalled();
  });

  it('lança 404 quando a reserva não existe', () => {
    reservaModel.findById.mockReturnValue(null);

    esperarAppError(() => reservaService.atualizar(999, dadosValidos()), 404, /Reserva não encontrada/);
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it('lança 404 quando quarto ou cliente informado não existe', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    reservaModel.findQuartoById.mockReturnValue(null);

    esperarAppError(() => reservaService.atualizar(1, dadosValidos()), 404, /Quarto não encontrado/);

    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel());
    reservaModel.findClienteById.mockReturnValue(null);

    esperarAppError(() => reservaService.atualizar(1, dadosValidos()), 404, /Cliente não encontrado/);
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it('lança 409 quando o quarto está em manutenção para reserva ativa', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel({ status: 'manutencao' }));
    reservaModel.findClienteById.mockReturnValue(clienteExistente());

    esperarAppError(() => reservaService.atualizar(1, dadosValidos()), 409, /manutenção/);
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it('lança 409 quando há conflito de datas com outra reserva', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    reservaModel.findQuartoById.mockReturnValue(quartoDisponivel());
    reservaModel.findClienteById.mockReturnValue(clienteExistente());
    reservaModel.findConflitoDatas.mockReturnValue(reservaSalva({ id: 2 }));

    esperarAppError(() => reservaService.atualizar(1, dadosValidos()), 409, /reserva ativa/i);
    expect(reservaModel.update).not.toHaveBeenCalled();
  });

  it('lança 404 se a reserva sumir entre a verificação e a atualização', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    configurarMocksDisponiveis();
    reservaModel.update.mockReturnValue(null);

    esperarAppError(() => reservaService.atualizar(1, dadosValidos()), 404, /Reserva não encontrada/);
  });
});

describe('reservaService — ciclo de vida (check-in, check-out, cancelamento)', () => {
  describe('realizarCheckin', () => {
    it('atualiza o status para "confirmada"', () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'pendente' }));
      configurarMocksDisponiveis();
      reservaModel.update.mockReturnValue(reservaSalva({ status: 'confirmada' }));

      const resultado = reservaService.realizarCheckin(1);

      expect(resultado.status).toBe('confirmada');
      expect(reservaModel.findConflitoDatas).toHaveBeenCalledWith(1, '2026-12-05', '2026-12-10', 1);
      expect(reservaModel.update).toHaveBeenCalledWith(1, { status: 'confirmada' });
    });

    it('lança 400 para ID inválido e 404 quando a reserva não existe', () => {
      esperarAppError(() => reservaService.realizarCheckin('abc'), 400, /ID/);
      reservaModel.findById.mockReturnValue(null);
      esperarAppError(() => reservaService.realizarCheckin(999), 404, /Reserva não encontrada/);
    });

    it('lança 409 se a reserva estiver confirmada (repetição), cancelada ou concluída', () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'confirmada' }));
      esperarAppError(() => reservaService.realizarCheckin(1), 409, /já foi realizado/);

      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'cancelada' }));
      esperarAppError(() => reservaService.realizarCheckin(1), 409, /cancelada/);

      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'concluida' }));
      esperarAppError(() => reservaService.realizarCheckin(1), 409, /concluída/);
      expect(reservaModel.update).not.toHaveBeenCalled();
    });

    it('lança 409 se o quarto estiver em manutenção ou houver conflito de datas', () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'pendente' }));
      reservaModel.findQuartoById.mockReturnValue(quartoDisponivel({ status: 'manutencao' }));
      esperarAppError(() => reservaService.realizarCheckin(1), 409, /manutenção/);

      reservaModel.findQuartoById.mockReturnValue(quartoDisponivel());
      reservaModel.findConflitoDatas.mockReturnValue(reservaSalva({ id: 2 }));
      esperarAppError(() => reservaService.realizarCheckin(1), 409, /reserva ativa/i);
      expect(reservaModel.update).not.toHaveBeenCalled();
    });
  });

  describe('realizarCheckout', () => {
    it('atualiza o status para "concluida"', () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'confirmada' }));
      reservaModel.update.mockReturnValue(reservaSalva({ status: 'concluida' }));

      const resultado = reservaService.realizarCheckout(1);

      expect(resultado.status).toBe('concluida');
      expect(reservaModel.update).toHaveBeenCalledWith(1, { status: 'concluida' });
    });

    it('lança 409 ao tentar check-out de reserva pendente, cancelada ou já concluída', () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'pendente' }));
      esperarAppError(() => reservaService.realizarCheckout(1), 409, /check-in/);

      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'cancelada' }));
      esperarAppError(() => reservaService.realizarCheckout(1), 409, /cancelada/);

      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'concluida' }));
      esperarAppError(() => reservaService.realizarCheckout(1), 409, /já foi realizado/);

      expect(reservaModel.update).not.toHaveBeenCalled();
    });

    it('lança 400 para ID inválido e 404 quando a reserva não existe', () => {
      esperarAppError(() => reservaService.realizarCheckout(0), 400, /ID/);
      reservaModel.findById.mockReturnValue(null);
      esperarAppError(() => reservaService.realizarCheckout(999), 404, /Reserva não encontrada/);
    });
  });

  describe('cancelar', () => {
    it.each(['pendente', 'confirmada'])('atualiza o status de "%s" para "cancelada" quando não há pagamentos', (status) => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status }));
      reservaModel.hasPagamentos.mockReturnValue(false);
      reservaModel.update.mockReturnValue(reservaSalva({ status: 'cancelada' }));

      const resultado = reservaService.cancelar(1);

      expect(resultado.status).toBe('cancelada');
      expect(reservaModel.hasPagamentos).toHaveBeenCalledWith(1);
      expect(reservaModel.update).toHaveBeenCalledWith(1, { status: 'cancelada' });
    });

    it('lança 409 se a reserva já estiver cancelada (repetição) ou concluída', () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'cancelada' }));
      esperarAppError(() => reservaService.cancelar(1), 409, /já está cancelada/);

      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'concluida' }));
      esperarAppError(() => reservaService.cancelar(1), 409, /concluída/);
      expect(reservaModel.update).not.toHaveBeenCalled();
    });

    it('lança 409 se a reserva possuir pagamentos registrados', () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'confirmada' }));
      reservaModel.hasPagamentos.mockReturnValue(true);

      esperarAppError(() => reservaService.cancelar(1), 409, /pagamentos vinculados/);
      expect(reservaModel.update).not.toHaveBeenCalled();
    });

    it('lança 400 para ID inválido e 404 quando a reserva não existe', () => {
      esperarAppError(() => reservaService.cancelar(-1), 400, /ID/);
      reservaModel.findById.mockReturnValue(null);
      esperarAppError(() => reservaService.cancelar(999), 404, /Reserva não encontrada/);
    });
  });
});

describe('reservaService.excluir', () => {
  it('lança 404 quando a reserva não existe', () => {
    reservaModel.findById.mockReturnValue(null);

    esperarAppError(() => reservaService.excluir(999), 404, /Reserva não encontrada/);
    expect(reservaModel.hasPagamentos).not.toHaveBeenCalled();
    expect(reservaModel.remove).not.toHaveBeenCalled();
  });

  it('lança 400 para ID inválido', () => {
    esperarAppError(() => reservaService.excluir(-1), 400, /ID/);
    expect(reservaModel.findById).not.toHaveBeenCalled();
  });

  it('lança 409 e não exclui quando há pagamento vinculado', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    reservaModel.hasPagamentos.mockReturnValue(true);

    esperarAppError(() => reservaService.excluir(1), 409, /pagamentos vinculados/);
    expect(reservaModel.hasPagamentos).toHaveBeenCalledWith(1);
    expect(reservaModel.remove).not.toHaveBeenCalled();
  });

  it('exclui a reserva quando não há pagamentos vinculados', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    reservaModel.hasPagamentos.mockReturnValue(false);
    reservaModel.remove.mockReturnValue(true);

    expect(reservaService.excluir(1)).toBeUndefined();
    expect(reservaModel.remove).toHaveBeenCalledWith(1);
  });

  it('converte violação de chave estrangeira (corrida) em 409 sem expor detalhes do SQLite', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    reservaModel.hasPagamentos.mockReturnValue(false);
    reservaModel.remove.mockImplementation(() => {
      throw erroSqlite('SQLITE_CONSTRAINT_FOREIGNKEY', 'FOREIGN KEY constraint failed');
    });

    const err = esperarAppError(() => reservaService.excluir(1), 409, /pagamentos vinculados/);
    expect(err.message).not.toMatch(/FOREIGN KEY constraint|SQLITE/);
  });

  it('lança 404 se a reserva sumir entre a verificação e a exclusão', () => {
    reservaModel.findById.mockReturnValue(reservaSalva());
    reservaModel.hasPagamentos.mockReturnValue(false);
    reservaModel.remove.mockReturnValue(false);

    esperarAppError(() => reservaService.excluir(1), 404);
  });
});

describe('reservaService — conversão de erros inesperados', () => {
  const erroInterno = () =>
    erroSqlite('SQLITE_ERROR', 'no such table: reservas (caminho C:\\segredo\\database.sqlite)');

  const operacoes = {
    listar: () => {
      reservaModel.findAll.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.listar();
    },
    buscarPorId: () => {
      reservaModel.findById.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.buscarPorId(1);
    },
    criar: () => {
      configurarMocksDisponiveis();
      reservaModel.create.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.criar(dadosValidos());
    },
    atualizar: () => {
      reservaModel.findById.mockReturnValue(reservaSalva());
      configurarMocksDisponiveis();
      reservaModel.update.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.atualizar(1, dadosValidos());
    },
    realizarCheckin: () => {
      reservaModel.findById.mockReturnValue(reservaSalva());
      configurarMocksDisponiveis();
      reservaModel.update.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.realizarCheckin(1);
    },
    realizarCheckout: () => {
      reservaModel.findById.mockReturnValue(reservaSalva({ status: 'confirmada' }));
      reservaModel.update.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.realizarCheckout(1);
    },
    cancelar: () => {
      reservaModel.findById.mockReturnValue(reservaSalva());
      reservaModel.update.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.cancelar(1);
    },
    excluir: () => {
      reservaModel.findById.mockReturnValue(reservaSalva());
      reservaModel.hasPagamentos.mockImplementation(() => {
        throw erroInterno();
      });
      return () => reservaService.excluir(1);
    },
  };

  it.each(Object.keys(operacoes))('%s: erro inesperado vira AppError 500 genérico, sem detalhes internos', (nome) => {
    const err = esperarAppError(operacoes[nome](), 500, /^Erro interno do servidor$/);

    expect(err.message).not.toMatch(/SQLITE|no such table|segredo|database\.sqlite/);
    expect(err.cause).toBeInstanceOf(Error);
    expect(err.cause.message).toMatch(/no such table/);
  });

  it('converte violação CHECK do banco em 500 genérico', () => {
    configurarMocksDisponiveis();
    reservaModel.create.mockImplementation(() => {
      throw erroSqlite('SQLITE_CONSTRAINT_CHECK', 'CHECK constraint failed: checkout > checkin');
    });

    const err = esperarAppError(() => reservaService.criar(dadosValidos()), 500, /^Erro interno do servidor$/);
    expect(err.message).not.toMatch(/CHECK constraint|SQLITE/);
  });

  it('preserva erros AppError já lançados, sem reembrulhar', () => {
    const original = new AppError('Erro de regra de negócio', 422);
    reservaModel.findAll.mockImplementation(() => {
      throw original;
    });

    expect(capturarErro(() => reservaService.listar())).toBe(original);
  });

  it('converte também erros que não são instâncias de Error', () => {
    reservaModel.findAll.mockImplementation(() => {
      throw 'falha estranha com detalhes internos';
    });

    const err = esperarAppError(() => reservaService.listar(), 500, /^Erro interno do servidor$/);
    expect(err.message).not.toMatch(/detalhes internos/);
  });
});
