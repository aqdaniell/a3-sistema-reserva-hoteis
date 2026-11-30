jest.mock('../src/services/reservaService', () => ({
  listar: jest.fn(),
  buscarPorId: jest.fn(),
  criar: jest.fn(),
  atualizar: jest.fn(),
  realizarCheckin: jest.fn(),
  realizarCheckout: jest.fn(),
  cancelar: jest.fn(),
  excluir: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const reservaService = require('../src/services/reservaService');
const reservaController = require('../src/controllers/reservaController');
const AppError = require('../src/utils/AppError');

const reservaExemplo = () => ({
  id: 1,
  quarto_id: 1,
  cliente_id: 1,
  checkin: '2026-12-05',
  checkout: '2026-12-10',
  valor_total_centavos: 75000,
  status: 'pendente',
});

function criarResMock() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
    send: jest.fn(),
  };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  res.send.mockReturnValue(res);
  return res;
}

/**
 * Monta o `src/app.js` real com rotas temporárias apontando para o controller
 * em teste, permitindo validar HTTP status, corpo real da resposta (incluindo 204)
 * e integração com o middleware global de erros via Supertest.
 */
function criarAppIntegradoComController() {
  let appIntegrado;

  jest.isolateModules(() => {
    jest.doMock('../src/services/reservaService', () => reservaService);
    const controller = require('../src/controllers/reservaController');

    const router = express.Router();
    router.get('/reservas', controller.listar);
    router.get('/reservas/:id', controller.buscarPorId);
    router.post('/reservas', controller.criar);
    router.put('/reservas/:id', controller.atualizar);
    router.patch('/reservas/:id/checkin', controller.realizarCheckin);
    router.patch('/reservas/:id/checkout', controller.realizarCheckout);
    router.patch('/reservas/:id/cancelar', controller.cancelar);
    router.delete('/reservas/:id', controller.excluir);

    jest.doMock('../src/routes', () => router);
    try {
      appIntegrado = require('../src/app');
    } finally {
      jest.dontMock('../src/routes');
      jest.dontMock('../src/services/reservaService');
    }
  });

  return appIntegrado;
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('reservaController — testes unitários', () => {
  describe('listar', () => {
    it('chama reservaService.listar e responde 200 com a lista', () => {
      const lista = [reservaExemplo(), { ...reservaExemplo(), id: 2, quarto_id: 2 }];
      reservaService.listar.mockReturnValue(lista);
      const res = criarResMock();
      const next = jest.fn();

      reservaController.listar({}, res, next);

      expect(reservaService.listar).toHaveBeenCalledTimes(1);
      expect(reservaService.listar).toHaveBeenCalledWith();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(lista);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de reservaService.listar para next(error)', () => {
      const erro = new AppError('Erro interno do servidor', 500);
      reservaService.listar.mockImplementation(() => {
        throw erro;
      });
      const res = criarResMock();
      const next = jest.fn();

      reservaController.listar({}, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });
  });

  describe('buscarPorId', () => {
    it('envia req.params.id ao serviço e responde 200 com a reserva', () => {
      const reserva = reservaExemplo();
      reservaService.buscarPorId.mockReturnValue(reserva);
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.buscarPorId(req, res, next);

      expect(reservaService.buscarPorId).toHaveBeenCalledTimes(1);
      expect(reservaService.buscarPorId).toHaveBeenCalledWith('1');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(reserva);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de reservaService.buscarPorId para next(error)', () => {
      const erro = new AppError('Reserva não encontrada', 404);
      reservaService.buscarPorId.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '999' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.buscarPorId(req, res, next);

      expect(reservaService.buscarPorId).toHaveBeenCalledWith('999');
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('criar', () => {
    it('envia req.body ao serviço e responde 201 com a reserva criada', () => {
      const payload = {
        quarto_id: 1,
        cliente_id: 1,
        checkin: '2026-12-05',
        checkout: '2026-12-10',
        valor_total_centavos: 75000,
        status: 'pendente',
      };
      const criada = reservaExemplo();
      reservaService.criar.mockReturnValue(criada);
      const req = { body: payload };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.criar(req, res, next);

      expect(reservaService.criar).toHaveBeenCalledTimes(1);
      expect(reservaService.criar).toHaveBeenCalledWith(payload);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(criada);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de validação ou conflito de reservaService.criar para next(error)', () => {
      const erro = new AppError('Já existe uma reserva ativa para este quarto no período informado', 409);
      reservaService.criar.mockImplementation(() => {
        throw erro;
      });
      const req = { body: { quarto_id: 1 } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.criar(req, res, next);

      expect(reservaService.criar).toHaveBeenCalledWith(req.body);
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('atualizar', () => {
    it('envia req.params.id e req.body ao serviço e responde 200 com a reserva atualizada', () => {
      const payload = {
        quarto_id: 2,
        cliente_id: 1,
        checkin: '2026-12-12',
        checkout: '2026-12-15',
        valor_total_centavos: 45000,
        status: 'confirmada',
      };
      const atualizada = { id: 1, ...payload };
      reservaService.atualizar.mockReturnValue(atualizada);
      const req = { params: { id: '1' }, body: payload };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.atualizar(req, res, next);

      expect(reservaService.atualizar).toHaveBeenCalledTimes(1);
      expect(reservaService.atualizar).toHaveBeenCalledWith('1', payload);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(atualizada);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de reservaService.atualizar para next(error)', () => {
      const erro = new AppError('Reserva não encontrada', 404);
      reservaService.atualizar.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '999' }, body: {} };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.atualizar(req, res, next);

      expect(reservaService.atualizar).toHaveBeenCalledWith('999', {});
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('realizarCheckin', () => {
    it('envia req.params.id ao serviço e responde 200 com a reserva confirmada', () => {
      const confirmada = { ...reservaExemplo(), status: 'confirmada' };
      reservaService.realizarCheckin.mockReturnValue(confirmada);
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.realizarCheckin(req, res, next);

      expect(reservaService.realizarCheckin).toHaveBeenCalledTimes(1);
      expect(reservaService.realizarCheckin).toHaveBeenCalledWith('1');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(confirmada);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de reservaService.realizarCheckin para next(error)', () => {
      const erro = new AppError('O quarto está em manutenção e não pode receber ou confirmar reservas', 409);
      reservaService.realizarCheckin.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.realizarCheckin(req, res, next);

      expect(reservaService.realizarCheckin).toHaveBeenCalledWith('1');
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('realizarCheckout', () => {
    it('envia req.params.id ao serviço e responde 200 com a reserva concluída', () => {
      const concluida = { ...reservaExemplo(), status: 'concluida' };
      reservaService.realizarCheckout.mockReturnValue(concluida);
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.realizarCheckout(req, res, next);

      expect(reservaService.realizarCheckout).toHaveBeenCalledTimes(1);
      expect(reservaService.realizarCheckout).toHaveBeenCalledWith('1');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(concluida);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de reservaService.realizarCheckout para next(error)', () => {
      const erro = new AppError('Não é possível realizar check-out de uma reserva cancelada', 409);
      reservaService.realizarCheckout.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.realizarCheckout(req, res, next);

      expect(reservaService.realizarCheckout).toHaveBeenCalledWith('1');
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('cancelar', () => {
    it('envia req.params.id ao serviço e responde 200 com a reserva cancelada', () => {
      const cancelada = { ...reservaExemplo(), status: 'cancelada' };
      reservaService.cancelar.mockReturnValue(cancelada);
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.cancelar(req, res, next);

      expect(reservaService.cancelar).toHaveBeenCalledTimes(1);
      expect(reservaService.cancelar).toHaveBeenCalledWith('1');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(cancelada);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de reservaService.cancelar para next(error)', () => {
      const erro = new AppError('Reserva não encontrada', 404);
      reservaService.cancelar.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '999' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.cancelar(req, res, next);

      expect(reservaService.cancelar).toHaveBeenCalledWith('999');
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('excluir', () => {
    it('envia req.params.id ao serviço e responde 204 sem corpo', () => {
      reservaService.excluir.mockReturnValue(undefined);
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.excluir(req, res, next);

      expect(reservaService.excluir).toHaveBeenCalledTimes(1);
      expect(reservaService.excluir).toHaveBeenCalledWith('1');
      expect(res.status).toHaveBeenCalledWith(204);
      expect(res.send).toHaveBeenCalledTimes(1);
      expect(res.send).toHaveBeenCalledWith();
      expect(res.json).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro 409 de reservaService.excluir para next(error)', () => {
      const erro = new AppError('Não é possível excluir a reserva pois existem pagamentos vinculados a ela', 409);
      reservaService.excluir.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      reservaController.excluir(req, res, next);

      expect(reservaService.excluir).toHaveBeenCalledWith('1');
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.send).not.toHaveBeenCalled();
    });
  });
});

describe('reservaController — integração HTTP com o middleware global de src/app.js', () => {
  const app = criarAppIntegradoComController();
  let consoleErrorSpy;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('GET /reservas retorna 200 e JSON da lista', async () => {
    const lista = [reservaExemplo()];
    reservaService.listar.mockReturnValue(lista);

    const response = await request(app).get('/reservas');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(lista);
  });

  it('GET /reservas/:id retorna 200 e a reserva encontrada', async () => {
    const reserva = reservaExemplo();
    reservaService.buscarPorId.mockReturnValue(reserva);

    const response = await request(app).get('/reservas/1');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(reserva);
    expect(reservaService.buscarPorId).toHaveBeenCalledWith('1');
  });

  it('POST /reservas retorna 201 e a reserva criada', async () => {
    const payload = {
      quarto_id: 1,
      cliente_id: 1,
      checkin: '2026-12-05',
      checkout: '2026-12-10',
      valor_total_centavos: 75000,
      status: 'pendente',
    };
    reservaService.criar.mockReturnValue({ id: 1, ...payload });

    const response = await request(app).post('/reservas').send(payload);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: 1, ...payload });
    expect(reservaService.criar).toHaveBeenCalledWith(payload);
  });

  it('PUT /reservas/:id retorna 200 e a reserva atualizada', async () => {
    const payload = {
      quarto_id: 2,
      cliente_id: 1,
      checkin: '2026-12-12',
      checkout: '2026-12-15',
      valor_total_centavos: 45000,
      status: 'confirmada',
    };
    reservaService.atualizar.mockReturnValue({ id: 7, ...payload });

    const response = await request(app).put('/reservas/7').send(payload);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: 7, ...payload });
    expect(reservaService.atualizar).toHaveBeenCalledWith('7', payload);
  });

  it('PATCH /reservas/:id/checkin retorna 200 e a reserva confirmada', async () => {
    const confirmada = { ...reservaExemplo(), status: 'confirmada' };
    reservaService.realizarCheckin.mockReturnValue(confirmada);

    const response = await request(app).patch('/reservas/1/checkin');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(confirmada);
    expect(reservaService.realizarCheckin).toHaveBeenCalledWith('1');
  });

  it('PATCH /reservas/:id/checkout retorna 200 e a reserva concluída', async () => {
    const concluida = { ...reservaExemplo(), status: 'concluida' };
    reservaService.realizarCheckout.mockReturnValue(concluida);

    const response = await request(app).patch('/reservas/1/checkout');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(concluida);
    expect(reservaService.realizarCheckout).toHaveBeenCalledWith('1');
  });

  it('PATCH /reservas/:id/cancelar retorna 200 e a reserva cancelada', async () => {
    const cancelada = { ...reservaExemplo(), status: 'cancelada' };
    reservaService.cancelar.mockReturnValue(cancelada);

    const response = await request(app).patch('/reservas/1/cancelar');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(cancelada);
    expect(reservaService.cancelar).toHaveBeenCalledWith('1');
  });

  it('DELETE /reservas/:id retorna 204 sem corpo nem Content-Type', async () => {
    reservaService.excluir.mockReturnValue(undefined);

    const response = await request(app).delete('/reservas/1');

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(response.headers['content-type']).toBeUndefined();
    expect(reservaService.excluir).toHaveBeenCalledWith('1');
  });

  it.each([
    ['400', new AppError('O campo "checkin" é obrigatório', 400), 400, 'O campo "checkin" é obrigatório'],
    ['404', new AppError('Reserva não encontrada', 404), 404, 'Reserva não encontrada'],
    ['409', new AppError('Reserva possui pagamentos vinculados', 409), 409, 'Reserva possui pagamentos vinculados'],
  ])('encaminha AppError %s ao middleware global mantendo o formato JSON padrão', async (_label, erro, status, msg) => {
    reservaService.buscarPorId.mockImplementation(() => {
      throw erro;
    });

    const response = await request(app).get('/reservas/1');

    expect(response.status).toBe(status);
    expect(response.body).toEqual({
      status: 'error',
      message: msg,
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('encaminha erro inesperado ao middleware global retornando 500 sem expor mensagem interna', async () => {
    reservaService.listar.mockImplementation(() => {
      throw new Error('DETALHE_INTERNO_SENSIVEL_SQLITE');
    });

    const response = await request(app).get('/reservas');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Erro interno do servidor',
    });
    expect(JSON.stringify(response.body)).not.toContain('DETALHE_INTERNO_SENSIVEL_SQLITE');
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });
});
