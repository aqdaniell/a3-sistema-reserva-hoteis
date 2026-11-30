// Proteção: os testes ponta a ponta executam migrations em memória (NODE_ENV=test).
if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    `tests/clienteRoutes.test.js só pode ser executado com NODE_ENV=test (atual: ${process.env.NODE_ENV}).`
  );
}

const request = require('supertest');
const realApp = require('../src/app');
const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const AppError = require('../src/utils/AppError');

function criarAppComControllerMockado() {
  const controllerMock = {
    listar: jest.fn((req, res) => res.status(200).json([])),
    buscarPorId: jest.fn((req, res) => res.status(200).json({ id: Number(req.params.id) })),
    criar: jest.fn((req, res) => res.status(201).json({ id: 1, ...req.body })),
    atualizar: jest.fn((req, res) => res.status(200).json({ id: Number(req.params.id), ...req.body })),
    excluir: jest.fn((req, res) => res.status(204).send()),
  };

  let appIsolado;
  let isolatedConnection;

  jest.isolateModules(() => {
    jest.doMock('../src/controllers/clienteController', () => controllerMock);
    try {
      appIsolado = require('../src/app');
      isolatedConnection = require('../src/database/connection');
    } finally {
      jest.dontMock('../src/controllers/clienteController');
    }
  });

  return {
    app: appIsolado,
    controllerMock,
    closeIsolatedDatabase: () => isolatedConnection.closeDatabase(),
  };
}

describe('clienteRoutes — roteamento HTTP e integração com clienteController', () => {
  const { app, controllerMock, closeIsolatedDatabase } = criarAppComControllerMockado();
  let consoleErrorSpy;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  afterAll(() => {
    closeIsolatedDatabase();
  });

  it('GET /clientes aciona clienteController.listar e retorna 200', async () => {
    const clientes = [{ id: 1, nome: 'Maria Silva' }];
    controllerMock.listar.mockImplementationOnce((req, res) => res.status(200).json(clientes));

    const response = await request(app).get('/clientes');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(clientes);
    expect(controllerMock.listar).toHaveBeenCalledTimes(1);
    expect(controllerMock.buscarPorId).not.toHaveBeenCalled();
  });

  it('GET /clientes/:id aciona clienteController.buscarPorId com req.params.id e retorna 200', async () => {
    const cliente = { id: 15, nome: 'Maria Silva' };
    controllerMock.buscarPorId.mockImplementationOnce((req, res) => {
      expect(req.params.id).toBe('15');
      return res.status(200).json(cliente);
    });

    const response = await request(app).get('/clientes/15');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(cliente);
    expect(controllerMock.buscarPorId).toHaveBeenCalledTimes(1);
  });

  it('POST /clientes aciona clienteController.criar com req.body e retorna 201', async () => {
    const payload = {
      nome: 'Maria Silva',
      cpf: '12345678909',
      telefone: '11999999999',
      email: 'maria@example.com',
    };
    controllerMock.criar.mockImplementationOnce((req, res) => {
      expect(req.body).toEqual(payload);
      return res.status(201).json({ id: 1, ...req.body });
    });

    const response = await request(app).post('/clientes').send(payload);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: 1, ...payload });
    expect(controllerMock.criar).toHaveBeenCalledTimes(1);
  });

  it('PUT /clientes/:id aciona clienteController.atualizar com id e body e retorna 200', async () => {
    const payload = {
      nome: 'Maria Souza',
      cpf: '12345678909',
      telefone: '11888888888',
      email: 'maria.souza@example.com',
    };
    controllerMock.atualizar.mockImplementationOnce((req, res) => {
      expect(req.params.id).toBe('7');
      expect(req.body).toEqual(payload);
      return res.status(200).json({ id: 7, ...req.body });
    });

    const response = await request(app).put('/clientes/7').send(payload);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: 7, ...payload });
    expect(controllerMock.atualizar).toHaveBeenCalledTimes(1);
  });

  it('DELETE /clientes/:id aciona clienteController.excluir com req.params.id e retorna 204 sem corpo', async () => {
    controllerMock.excluir.mockImplementationOnce((req, res) => {
      expect(req.params.id).toBe('9');
      return res.status(204).send();
    });

    const response = await request(app).delete('/clientes/9');

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(response.headers['content-type']).toBeUndefined();
    expect(controllerMock.excluir).toHaveBeenCalledTimes(1);
  });

  it('não expõe PATCH /clientes/:id (retorna 404)', async () => {
    const response = await request(app).patch('/clientes/1').send({ nome: 'Maria Souza' });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      status: 'error',
      message: 'Rota não encontrada',
    });
    expect(controllerMock.atualizar).not.toHaveBeenCalled();
  });

  it('preserva a rota GET /health funcionando', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('status', 'ok');
  });

  it.each([
    ['GET /clientes (500 inesperado)', 'get', '/clientes', 'listar', new Error('SQLITE_ERROR: detalhe secreto'), 500, 'Erro interno do servidor'],
    ['GET /clientes/:id (404)', 'get', '/clientes/99', 'buscarPorId', new AppError('Cliente não encontrado', 404), 404, 'Cliente não encontrado'],
    ['POST /clientes (400)', 'post', '/clientes', 'criar', new AppError('Dados inválidos', 400), 400, 'Dados inválidos'],
    ['PUT /clientes/:id (409)', 'put', '/clientes/1', 'atualizar', new AppError('CPF duplicado', 409), 409, 'CPF duplicado'],
    ['DELETE /clientes/:id (409)', 'delete', '/clientes/1', 'excluir', new AppError('Cliente possui reservas vinculadas', 409), 409, 'Cliente possui reservas vinculadas'],
  ])('encaminha erros de %s ao middleware global de src/app.js', async (_desc, method, path, handler, erro, status, message) => {
    controllerMock[handler].mockImplementationOnce((req, res, next) => next(erro));

    const response = await request(app)[method](path);

    expect(response.status).toBe(status);
    expect(response.body).toEqual({ status: 'error', message });
  });
});

describe('Clientes API — integração ponta a ponta com banco em memória', () => {
  const payloadBase = (overrides = {}) => ({
    nome: 'Maria Silva',
    cpf: '12345678909',
    telefone: '11999999999',
    email: 'maria@example.com',
    ...overrides,
  });

  beforeEach(() => {
    closeDatabase();
    runMigrations(getDatabase());
  });

  afterAll(() => {
    closeDatabase();
  });

  it('GET /clientes retorna clientes cadastrados', async () => {
    await request(realApp).post('/clientes').send(payloadBase());
    await request(realApp).post('/clientes').send(payloadBase({ nome: 'João Souza', cpf: '98765432100' }));

    const resposta = await request(realApp).get('/clientes');

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual([
      { id: 1, ...payloadBase() },
      { id: 2, ...payloadBase({ nome: 'João Souza', cpf: '98765432100' }) },
    ]);
  });

  it('GET /clientes/:id retorna o cliente encontrado', async () => {
    const criado = await request(realApp).post('/clientes').send(payloadBase());

    const resposta = await request(realApp).get(`/clientes/${criado.body.id}`);

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual(criado.body);
  });

  it('POST /clientes cadastra um cliente e retorna 201', async () => {
    const resposta = await request(realApp).post('/clientes').send(payloadBase({ nome: '  Maria Silva  ' }));

    expect(resposta.status).toBe(201);
    expect(resposta.body).toEqual({ id: 1, ...payloadBase() });
  });

  it('POST /clientes com dados inválidos retorna 400', async () => {
    const resposta = await request(realApp).post('/clientes').send(payloadBase({ nome: '   ' }));

    expect(resposta.status).toBe(400);
    expect(resposta.body).toEqual({
      status: 'error',
      message: 'O campo "nome" deve ser um texto não vazio',
    });
  });

  it.each([
    ['dígitos verificadores inválidos', '12345678901'],
    ['dígitos repetidos', '111.111.111-11'],
    ['tamanho incorreto', '1234567890'],
    ['caracteres inválidos', '123.456.789-09a'],
  ])('POST /clientes com CPF inválido (%s) retorna 400', async (_caso, cpfInvalido) => {
    const resposta = await request(realApp).post('/clientes').send(payloadBase({ cpf: cpfInvalido }));

    expect(resposta.status).toBe(400);
    expect(resposta.body.status).toBe('error');
    expect(resposta.body.message).toMatch(/cpf/i);

    const lista = await request(realApp).get('/clientes');
    expect(lista.body).toEqual([]);
  });

  it('POST /clientes com CPF duplicado retorna 409', async () => {
    await request(realApp).post('/clientes').send(payloadBase());

    const resposta = await request(realApp).post('/clientes').send(payloadBase({ nome: 'Outra pessoa' }));

    expect(resposta.status).toBe(409);
    expect(resposta.body).toEqual({
      status: 'error',
      message: 'Já existe um cliente cadastrado com este CPF',
    });

    const lista = await request(realApp).get('/clientes');
    expect(lista.body).toHaveLength(1);
  });

  it('PUT /clientes/:id atualiza o cliente e retorna 200', async () => {
    const criado = await request(realApp).post('/clientes').send(payloadBase());
    const payload = payloadBase({
      nome: 'Maria Souza',
      telefone: '11888888888',
      email: 'maria.souza@example.com',
    });

    const resposta = await request(realApp).put(`/clientes/${criado.body.id}`).send(payload);

    expect(resposta.status).toBe(200);
    expect(resposta.body).toEqual({ id: criado.body.id, ...payload });
  });

  it('PUT /clientes/:id de cliente inexistente retorna 404', async () => {
    const resposta = await request(realApp).put('/clientes/999').send(payloadBase());

    expect(resposta.status).toBe(404);
    expect(resposta.body).toEqual({
      status: 'error',
      message: 'Cliente não encontrado',
    });
  });

  it('PUT /clientes/:id com CPF de outro cliente retorna 409', async () => {
    await request(realApp).post('/clientes').send(payloadBase());
    const segundo = await request(realApp)
      .post('/clientes')
      .send(payloadBase({ nome: 'João Souza', cpf: '98765432100' }));

    const resposta = await request(realApp)
      .put(`/clientes/${segundo.body.id}`)
      .send(payloadBase({ nome: 'João Souza' }));

    expect(resposta.status).toBe(409);
    expect(resposta.body).toEqual({
      status: 'error',
      message: 'Já existe um cliente cadastrado com este CPF',
    });

    const conferencia = await request(realApp).get(`/clientes/${segundo.body.id}`);
    expect(conferencia.status).toBe(200);
    expect(conferencia.body.cpf).toBe('98765432100');
  });

  it('DELETE /clientes/:id exclui o cliente e retorna 204 sem corpo', async () => {
    const criado = await request(realApp).post('/clientes').send(payloadBase());

    const resposta = await request(realApp).delete(`/clientes/${criado.body.id}`);

    expect(resposta.status).toBe(204);
    expect(resposta.text).toBe('');
    expect(resposta.headers['content-type']).toBeUndefined();

    const lista = await request(realApp).get('/clientes');
    expect(lista.status).toBe(200);
    expect(lista.body).toEqual([]);
  });

  it('DELETE /clientes/:id de cliente inexistente retorna 404', async () => {
    const resposta = await request(realApp).delete('/clientes/999');

    expect(resposta.status).toBe(404);
    expect(resposta.body).toEqual({
      status: 'error',
      message: 'Cliente não encontrado',
    });
  });

  it('DELETE /clientes/:id de cliente com reservas retorna 409', async () => {
    const criado = await request(realApp).post('/clientes').send(payloadBase());
    const db = getDatabase();
    const quartoId = db
      .prepare(
        `INSERT INTO quartos (numero, tipo, status, valor_diaria_centavos)
         VALUES (?, 'casal', 'disponivel', 15000)`
      )
      .run(901).lastInsertRowid;
    db.prepare(
      `INSERT INTO reservas (quarto_id, cliente_id, checkin, checkout, valor_total_centavos, status)
       VALUES (?, ?, '2026-12-01', '2026-12-03', 80000, 'cancelada')`
    ).run(quartoId, criado.body.id);

    const resposta = await request(realApp).delete(`/clientes/${criado.body.id}`);

    expect(resposta.status).toBe(409);
    expect(resposta.body).toEqual({
      status: 'error',
      message: 'Não é possível excluir o cliente pois existem reservas vinculadas a ele',
    });
  });
});
