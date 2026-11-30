jest.mock('../src/services/clienteService', () => ({
  listar: jest.fn(),
  buscarPorId: jest.fn(),
  criar: jest.fn(),
  atualizar: jest.fn(),
  excluir: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const clienteService = require('../src/services/clienteService');
const clienteController = require('../src/controllers/clienteController');
const AppError = require('../src/utils/AppError');

const clienteExemplo = () => ({
  id: 1,
  nome: 'Maria Silva',
  cpf: '12345678909',
  telefone: '11999999999',
  email: 'maria@example.com',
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

function criarAppIntegradoComController() {
  let appIntegrado;

  jest.isolateModules(() => {
    jest.doMock('../src/services/clienteService', () => clienteService);
    const controller = require('../src/controllers/clienteController');

    const router = express.Router();
    router.get('/clientes', controller.listar);
    router.get('/clientes/:id', controller.buscarPorId);
    router.post('/clientes', controller.criar);
    router.put('/clientes/:id', controller.atualizar);
    router.delete('/clientes/:id', controller.excluir);

    jest.doMock('../src/routes', () => router);
    try {
      appIntegrado = require('../src/app');
    } finally {
      jest.dontMock('../src/routes');
      jest.dontMock('../src/services/clienteService');
    }
  });

  return appIntegrado;
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe('clienteController — testes unitários', () => {
  describe('listar', () => {
    it('chama clienteService.listar e responde 200 com a lista', () => {
      const lista = [clienteExemplo(), { ...clienteExemplo(), id: 2, cpf: '98765432100' }];
      clienteService.listar.mockReturnValue(lista);
      const res = criarResMock();
      const next = jest.fn();

      clienteController.listar({}, res, next);

      expect(clienteService.listar).toHaveBeenCalledTimes(1);
      expect(clienteService.listar).toHaveBeenCalledWith();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(lista);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de clienteService.listar para next(error)', () => {
      const erro = new AppError('Erro interno do servidor', 500);
      clienteService.listar.mockImplementation(() => {
        throw erro;
      });
      const res = criarResMock();
      const next = jest.fn();

      clienteController.listar({}, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });
  });

  describe('buscarPorId', () => {
    it('envia req.params.id ao serviço e responde 200 com o cliente', () => {
      const cliente = clienteExemplo();
      clienteService.buscarPorId.mockReturnValue(cliente);
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.buscarPorId(req, res, next);

      expect(clienteService.buscarPorId).toHaveBeenCalledTimes(1);
      expect(clienteService.buscarPorId).toHaveBeenCalledWith('1');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(cliente);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de clienteService.buscarPorId para next(error)', () => {
      const erro = new AppError('Cliente não encontrado', 404);
      clienteService.buscarPorId.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '999' } };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.buscarPorId(req, res, next);

      expect(clienteService.buscarPorId).toHaveBeenCalledWith('999');
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('criar', () => {
    it('envia req.body ao serviço e responde 201 com o cliente criado', () => {
      const payload = {
        nome: 'Maria Silva',
        cpf: '12345678909',
        telefone: '11999999999',
        email: 'maria@example.com',
      };
      const criado = clienteExemplo();
      clienteService.criar.mockReturnValue(criado);
      const req = { body: payload };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.criar(req, res, next);

      expect(clienteService.criar).toHaveBeenCalledTimes(1);
      expect(clienteService.criar).toHaveBeenCalledWith(payload);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(criado);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de validação ou conflito de clienteService.criar para next(error)', () => {
      const erro = new AppError('Já existe um cliente cadastrado com este CPF', 409);
      clienteService.criar.mockImplementation(() => {
        throw erro;
      });
      const req = { body: { nome: 'Maria Silva' } };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.criar(req, res, next);

      expect(clienteService.criar).toHaveBeenCalledWith(req.body);
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('atualizar', () => {
    it('envia req.params.id e req.body ao serviço e responde 200 com o cliente atualizado', () => {
      const payload = {
        nome: 'Maria Souza',
        cpf: '12345678909',
        telefone: '11888888888',
        email: 'maria.souza@example.com',
      };
      const atualizado = { id: 1, ...payload };
      clienteService.atualizar.mockReturnValue(atualizado);
      const req = { params: { id: '1' }, body: payload };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.atualizar(req, res, next);

      expect(clienteService.atualizar).toHaveBeenCalledTimes(1);
      expect(clienteService.atualizar).toHaveBeenCalledWith('1', payload);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(atualizado);
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro de clienteService.atualizar para next(error)', () => {
      const erro = new AppError('Cliente não encontrado', 404);
      clienteService.atualizar.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '999' }, body: {} };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.atualizar(req, res, next);

      expect(clienteService.atualizar).toHaveBeenCalledWith('999', {});
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('excluir', () => {
    it('envia req.params.id ao serviço e responde 204 sem corpo', () => {
      clienteService.excluir.mockReturnValue(undefined);
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.excluir(req, res, next);

      expect(clienteService.excluir).toHaveBeenCalledTimes(1);
      expect(clienteService.excluir).toHaveBeenCalledWith('1');
      expect(res.status).toHaveBeenCalledWith(204);
      expect(res.send).toHaveBeenCalledTimes(1);
      expect(res.send).toHaveBeenCalledWith();
      expect(res.json).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    });

    it('encaminha erro 409 de clienteService.excluir para next(error)', () => {
      const erro = new AppError('Não é possível excluir o cliente pois existem reservas vinculadas', 409);
      clienteService.excluir.mockImplementation(() => {
        throw erro;
      });
      const req = { params: { id: '1' } };
      const res = criarResMock();
      const next = jest.fn();

      clienteController.excluir(req, res, next);

      expect(clienteService.excluir).toHaveBeenCalledWith('1');
      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith(erro);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.send).not.toHaveBeenCalled();
    });
  });
});

describe('clienteController — integração HTTP com o middleware global de src/app.js', () => {
  const app = criarAppIntegradoComController();
  let consoleErrorSpy;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('GET /clientes retorna 200 e JSON da lista', async () => {
    const lista = [clienteExemplo()];
    clienteService.listar.mockReturnValue(lista);

    const response = await request(app).get('/clientes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(lista);
  });

  it('GET /clientes/:id retorna 200 e o cliente encontrado', async () => {
    const cliente = clienteExemplo();
    clienteService.buscarPorId.mockReturnValue(cliente);

    const response = await request(app).get('/clientes/1');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(cliente);
    expect(clienteService.buscarPorId).toHaveBeenCalledWith('1');
  });

  it('POST /clientes retorna 201 e o cliente criado', async () => {
    const payload = {
      nome: 'Maria Silva',
      cpf: '12345678909',
      telefone: '11999999999',
      email: 'maria@example.com',
    };
    clienteService.criar.mockReturnValue({ id: 1, ...payload });

    const response = await request(app).post('/clientes').send(payload);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: 1, ...payload });
    expect(clienteService.criar).toHaveBeenCalledWith(payload);
  });

  it('PUT /clientes/:id retorna 200 e o cliente atualizado', async () => {
    const payload = {
      nome: 'Maria Souza',
      cpf: '12345678909',
      telefone: '11888888888',
      email: 'maria.souza@example.com',
    };
    clienteService.atualizar.mockReturnValue({ id: 7, ...payload });

    const response = await request(app).put('/clientes/7').send(payload);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: 7, ...payload });
    expect(clienteService.atualizar).toHaveBeenCalledWith('7', payload);
  });

  it('DELETE /clientes/:id retorna 204 sem corpo nem Content-Type', async () => {
    clienteService.excluir.mockReturnValue(undefined);

    const response = await request(app).delete('/clientes/1');

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(response.headers['content-type']).toBeUndefined();
    expect(clienteService.excluir).toHaveBeenCalledWith('1');
  });

  it.each([
    ['400', new AppError('O campo "nome" é obrigatório', 400), 400, 'O campo "nome" é obrigatório'],
    ['404', new AppError('Cliente não encontrado', 404), 404, 'Cliente não encontrado'],
    ['409', new AppError('Cliente possui reservas vinculadas', 409), 409, 'Cliente possui reservas vinculadas'],
  ])('encaminha AppError %s ao middleware global mantendo o formato JSON padrão', async (_label, erro, status, msg) => {
    clienteService.buscarPorId.mockImplementation(() => {
      throw erro;
    });

    const response = await request(app).get('/clientes/1');

    expect(response.status).toBe(status);
    expect(response.body).toEqual({
      status: 'error',
      message: msg,
    });
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });

  it('encaminha erro inesperado ao middleware global retornando 500 sem expor mensagem interna', async () => {
    clienteService.listar.mockImplementation(() => {
      throw new Error('DETALHE_INTERNO_SENSIVEL_SQLITE');
    });

    const response = await request(app).get('/clientes');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Erro interno do servidor',
    });
    expect(JSON.stringify(response.body)).not.toContain('DETALHE_INTERNO_SENSIVEL_SQLITE');
    expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
  });
});
