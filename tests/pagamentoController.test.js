jest.mock('../src/services/pagamentoService', () => ({
  listar: jest.fn(), buscarPorId: jest.fn(), criar: jest.fn(),
  atualizar: jest.fn(), excluir: jest.fn(),
}));

const pagamentoService = require('../src/services/pagamentoService');
const pagamentoController = require('../src/controllers/pagamentoController');
const AppError = require('../src/utils/AppError');

const dados = { reserva_id: 1, valor_centavos: 15000, data_pagamento: '2026-12-01', metodo: 'pix' };
const pagamento = { id: 1, ...dados };

function criarResMock() {
  const res = { status: jest.fn(), json: jest.fn(), send: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  res.send.mockReturnValue(res);
  return res;
}

beforeEach(() => jest.resetAllMocks());

describe('pagamentoController — respostas e chamadas ao Service', () => {
  const casos = [
    ['listar', {}, [], 200, [pagamento]],
    ['buscarPorId', { params: { id: '1' } }, ['1'], 200, pagamento],
    ['criar', { body: dados }, [dados], 201, pagamento],
    ['atualizar', { params: { id: '1' }, body: dados }, ['1', dados], 200, pagamento],
    ['excluir', { params: { id: '1' } }, ['1'], 204, undefined],
  ];
  it.each(casos)('%s encaminha os argumentos e retorna o status esperado', (metodo, req, args, status, retorno) => {
    const res = criarResMock();
    const next = jest.fn();
    pagamentoService[metodo].mockReturnValue(retorno);
    expect(pagamentoController[metodo](req, res, next)).toBe(res);
    expect(pagamentoService[metodo]).toHaveBeenCalledTimes(1);
    expect(pagamentoService[metodo]).toHaveBeenCalledWith(...args);
    expect(res.status).toHaveBeenCalledWith(status);
    if (status === 204) {
      expect(res.send).toHaveBeenCalledWith();
      expect(res.json).not.toHaveBeenCalled();
    } else {
      expect(res.json).toHaveBeenCalledWith(retorno);
      expect(res.send).not.toHaveBeenCalled();
    }
    expect(next).not.toHaveBeenCalled();
  });
  it.each(casos)('%s delega erros ao middleware sem responder diretamente', (metodo, req) => {
    const res = criarResMock();
    const next = jest.fn();
    const erro = new AppError('Falha', 409);
    pagamentoService[metodo].mockImplementationOnce(() => { throw erro; });
    pagamentoController[metodo](req, res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(erro);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(res.send).not.toHaveBeenCalled();
  });
  it.each(['buscarPorId', 'atualizar', 'excluir'])('%s tolera params ausente e delega a validação ao Service', (metodo) => {
    const res = criarResMock();
    const next = jest.fn();
    const erro = new AppError('ID inválido', 400);
    pagamentoService[metodo].mockImplementationOnce(() => { throw erro; });
    pagamentoController[metodo]({ body: dados }, res, next);
    expect(pagamentoService[metodo]).toHaveBeenCalledWith(...(metodo === 'atualizar' ? [undefined, dados] : [undefined]));
    expect(next).toHaveBeenCalledWith(erro);
  });
});
