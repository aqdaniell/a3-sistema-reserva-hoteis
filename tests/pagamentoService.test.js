jest.mock('../src/models/pagamentoModel', () => ({
  findAll: jest.fn(), findById: jest.fn(), findByReservaId: jest.fn(),
  findReservaById: jest.fn(), create: jest.fn(), update: jest.fn(), remove: jest.fn(),
}));

const pagamentoModel = require('../src/models/pagamentoModel');
const pagamentoService = require('../src/services/pagamentoService');
const AppError = require('../src/utils/AppError');

const dados = { reserva_id: 1, valor_centavos: 15000, data_pagamento: '2026-12-01', metodo: 'pix' };
const pagamento = { id: 1, ...dados };

function esperarErro(fn, statusCode, message) {
  let erro;
  try { fn(); } catch (err) { erro = err; }
  expect(erro).toBeInstanceOf(AppError);
  expect(erro.statusCode).toBe(statusCode);
  if (message) expect(erro.message).toBe(message);
  return erro;
}

beforeEach(() => {
  jest.resetAllMocks();
  pagamentoModel.findById.mockReturnValue(pagamento);
  pagamentoModel.findReservaById.mockReturnValue({ id: 1, status: 'confirmada', valor_total_centavos: 60000 });
  pagamentoModel.findByReservaId.mockReturnValue([]);
  pagamentoModel.findAll.mockReturnValue([pagamento]);
  pagamentoModel.create.mockReturnValue(pagamento);
  pagamentoModel.update.mockReturnValue(pagamento);
  pagamentoModel.remove.mockReturnValue(true);
});

describe('pagamentoService — consultas e exclusão', () => {
  it('lista pagamentos', () => {
    expect(pagamentoService.listar()).toEqual([pagamento]);
    expect(pagamentoModel.findAll).toHaveBeenCalledWith();
  });
  it('retorna lista vazia', () => {
    pagamentoModel.findAll.mockReturnValue([]);
    expect(pagamentoService.listar()).toEqual([]);
  });
  it.each([1, '1', '001'])('busca por ID %s', (id) => {
    expect(pagamentoService.buscarPorId(id)).toEqual(pagamento);
    expect(pagamentoModel.findById).toHaveBeenCalledWith(1);
  });
  it.each([0, -1, 1.5, '', 'abc', '1.5', ' 1', '1e2', null, undefined, true, {}, Number.MAX_SAFE_INTEGER + 1])('rejeita ID inválido %p em todas as operações', (id) => {
    esperarErro(() => pagamentoService.buscarPorId(id), 400);
    esperarErro(() => pagamentoService.atualizar(id, dados), 400);
    esperarErro(() => pagamentoService.excluir(id), 400);
    expect(pagamentoModel.findById).not.toHaveBeenCalled();
  });
  it('retorna 404 para pagamento inexistente', () => {
    pagamentoModel.findById.mockReturnValue(null);
    esperarErro(() => pagamentoService.buscarPorId(1), 404, 'Pagamento não encontrado');
    esperarErro(() => pagamentoService.atualizar(1, dados), 404, 'Pagamento não encontrado');
    esperarErro(() => pagamentoService.excluir(1), 404, 'Pagamento não encontrado');
    expect(pagamentoModel.update).not.toHaveBeenCalled();
    expect(pagamentoModel.remove).not.toHaveBeenCalled();
  });
  it('exclui e não retorna conteúdo', () => {
    expect(pagamentoService.excluir('1')).toBeUndefined();
    expect(pagamentoModel.remove).toHaveBeenCalledWith(1);
  });
  it('retorna 404 se o registro sumir antes da exclusão ou atualização', () => {
    pagamentoModel.remove.mockReturnValue(false);
    pagamentoModel.update.mockReturnValue(null);
    esperarErro(() => pagamentoService.excluir(1), 404);
    esperarErro(() => pagamentoService.atualizar(1, dados), 404);
  });
});

describe('pagamentoService — criação e atualização', () => {
  function rejeitarDados(payload) {
    esperarErro(() => pagamentoService.criar(payload), 400);
    esperarErro(() => pagamentoService.atualizar(1, payload), 400);
    expect(pagamentoModel.findReservaById).not.toHaveBeenCalled();
    expect(pagamentoModel.create).not.toHaveBeenCalled();
    expect(pagamentoModel.update).not.toHaveBeenCalled();
  }
  it.each([null, undefined, [], 'texto', 1, true].map((valor) => [valor]))('rejeita corpo inválido %p', rejeitarDados);
  it.each(Object.keys(dados))('exige o campo %s', (campo) => {
    const payload = { ...dados };
    delete payload[campo];
    rejeitarDados(payload);
    rejeitarDados({ ...dados, [campo]: null });
  });
  it.each([0, -1, 1.5, '1', '', true, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejeita campos numéricos inválidos %p', (valor) => {
    rejeitarDados({ ...dados, reserva_id: valor });
    rejeitarDados({ ...dados, valor_centavos: valor });
  });
  it.each(['2026-02-30', '2025-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-01-00', '2026-1-01', '01/12/2026', '2026-12-01T00:00:00Z', '2026-12-01\n', ' 2026-12-01', 20261201, ''])('rejeita data inválida %p', (data_pagamento) => {
    rejeitarDados({ ...dados, data_pagamento });
  });
  it.each(['boleto', 'PIX', ' pix', '', 1, ['pix']].map((valor) => [valor]))('rejeita método inválido %p', (metodo) => {
    rejeitarDados({ ...dados, metodo });
  });
  it.each(['pix', 'dinheiro', 'cartao_credito', 'cartao_debito'])('aceita método %s e descarta campos extras', (metodo) => {
    const limpo = { ...dados, metodo, data_pagamento: '2028-02-29' };
    const payload = { ...limpo, id: 99, status: 'pago' };
    expect(pagamentoService.criar(payload)).toEqual(pagamento);
    expect(pagamentoService.atualizar('1', payload)).toEqual(pagamento);
    expect(pagamentoModel.findReservaById).toHaveBeenCalledWith(1);
    expect(pagamentoModel.create).toHaveBeenCalledWith(limpo);
    expect(pagamentoModel.update).toHaveBeenCalledWith(1, limpo);
  });
  it.each(['pendente', 'confirmada', 'concluida'])('aceita reserva %s com saldo pendente', (status) => {
    pagamentoModel.findReservaById.mockReturnValue({ id: 1, status, valor_total_centavos: 60000 });
    expect(pagamentoService.criar(dados)).toEqual(pagamento);
    expect(pagamentoService.atualizar(1, dados)).toEqual(pagamento);
  });
  it('permite pagamentos parciais até atingir exatamente o valor total da reserva', () => {
    pagamentoModel.findReservaById.mockReturnValue({ id: 1, status: 'confirmada', valor_total_centavos: 60000 });
    pagamentoModel.findByReservaId.mockReturnValue([{ id: 10, reserva_id: 1, valor_centavos: 45000 }]);
    expect(pagamentoService.criar({ ...dados, valor_centavos: 15000 })).toEqual(pagamento);
  });
  it('bloqueia com 409 quando a soma dos pagamentos ultrapassa o valor total (incluindo reserva concluída já quitada)', () => {
    const msg = 'A soma dos pagamentos não pode ultrapassar o valor total da reserva';
    pagamentoModel.findReservaById.mockReturnValue({ id: 1, status: 'confirmada', valor_total_centavos: 60000 });
    pagamentoModel.findByReservaId.mockReturnValue([{ id: 10, reserva_id: 1, valor_centavos: 50000 }]);
    esperarErro(() => pagamentoService.criar({ ...dados, valor_centavos: 10001 }), 409, msg);

    pagamentoModel.findReservaById.mockReturnValue({ id: 1, status: 'concluida', valor_total_centavos: 60000 });
    pagamentoModel.findByReservaId.mockReturnValue([{ id: 10, reserva_id: 1, valor_centavos: 60000 }]);
    esperarErro(() => pagamentoService.criar({ ...dados, valor_centavos: 1 }), 409, msg);
    expect(pagamentoModel.create).not.toHaveBeenCalled();
  });
  it('desconsidera o próprio pagamento ao validar o limite no PUT e bloqueia se exceder', () => {
    pagamentoModel.findReservaById.mockReturnValue({ id: 1, status: 'confirmada', valor_total_centavos: 60000 });
    pagamentoModel.findByReservaId.mockReturnValue([
      { id: 1, reserva_id: 1, valor_centavos: 40000 },
      { id: 2, reserva_id: 1, valor_centavos: 20000 },
    ]);

    // Ajustar pagamento 1 de 40000 para 40000 (outros = 20000, total = 60000) -> OK
    expect(pagamentoService.atualizar(1, { ...dados, valor_centavos: 40000 })).toEqual(pagamento);

    // Ajustar pagamento 1 para 40001 (outros = 20000, total = 60001 > 60000) -> 409
    esperarErro(
      () => pagamentoService.atualizar(1, { ...dados, valor_centavos: 40001 }),
      409,
      'A soma dos pagamentos não pode ultrapassar o valor total da reserva'
    );
  });
  it('retorna 404 para reserva inexistente', () => {
    pagamentoModel.findReservaById.mockReturnValue(null);
    esperarErro(() => pagamentoService.criar(dados), 404, 'Reserva não encontrada');
    esperarErro(() => pagamentoService.atualizar(1, dados), 404, 'Reserva não encontrada');
    expect(pagamentoModel.create).not.toHaveBeenCalled();
    expect(pagamentoModel.update).not.toHaveBeenCalled();
  });
  it('bloqueia reserva cancelada com 409', () => {
    pagamentoModel.findReservaById.mockReturnValue({ id: 1, status: 'cancelada' });
    const msg = 'Não é possível registrar pagamento para uma reserva cancelada';
    esperarErro(() => pagamentoService.criar(dados), 409, msg);
    esperarErro(() => pagamentoService.atualizar(1, dados), 409, msg);
    expect(pagamentoModel.create).not.toHaveBeenCalled();
    expect(pagamentoModel.update).not.toHaveBeenCalled();
  });
  it('consulta a nova reserva ao atualizar o vínculo', () => {
    const novo = { ...dados, reserva_id: 2 };
    pagamentoService.atualizar(1, novo);
    expect(pagamentoModel.findReservaById).toHaveBeenCalledWith(2);
    expect(pagamentoModel.update).toHaveBeenCalledWith(1, novo);
  });
});

describe('pagamentoService — blindagem de erros', () => {
  const operacoes = [
    ['findAll', () => pagamentoService.listar()],
    ['findById', () => pagamentoService.buscarPorId(1)],
    ['findReservaById', () => pagamentoService.criar(dados)],
    ['create', () => pagamentoService.criar(dados)],
    ['update', () => pagamentoService.atualizar(1, dados)],
    ['remove', () => pagamentoService.excluir(1)],
  ];
  it.each(operacoes)('oculta erro inesperado de %s e guarda a causa', (metodo, executar) => {
    const original = Object.assign(new Error('detalhe interno SQLite'), { code: 'SQLITE_CONSTRAINT_PRIMARYKEY' });
    pagamentoModel[metodo].mockImplementationOnce(() => { throw original; });
    const erro = esperarErro(executar, 500, 'Erro interno do servidor');
    expect(erro.cause).toBe(original);
  });
  it.each(['create', 'update'])('converte FOREIGN KEY em 409 na operação %s', (metodo) => {
    pagamentoModel[metodo].mockImplementationOnce(() => { throw Object.assign(new Error('SQL interno'), { code: 'SQLITE_CONSTRAINT_FOREIGNKEY' }); });
    esperarErro(() => metodo === 'create' ? pagamentoService.criar(dados) : pagamentoService.atualizar(1, dados), 409);
  });
  it('preserva AppError original', () => {
    const original = new AppError('Falha operacional', 404);
    pagamentoModel.findAll.mockImplementationOnce(() => { throw original; });
    expect(esperarErro(() => pagamentoService.listar(), 404)).toBe(original);
  });
  it('converte erro sem código em 500', () => {
    const original = new Error('falha');
    pagamentoModel.findAll.mockImplementationOnce(() => { throw original; });
    expect(esperarErro(() => pagamentoService.listar(), 500).cause).toBe(original);
  });
});
