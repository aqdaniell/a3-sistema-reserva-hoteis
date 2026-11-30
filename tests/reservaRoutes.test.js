// Proteção: os testes ponta a ponta executam migrations em memória (NODE_ENV=test).
if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    `tests/reservaRoutes.test.js só pode ser executado com NODE_ENV=test (atual: ${process.env.NODE_ENV}).`
  );
}

const request = require('supertest');
const realApp = require('../src/app');
const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const AppError = require('../src/utils/AppError');

/**
 * Carrega `src/app.js` -> `src/routes` -> `src/routes/reservaRoutes.js` em isolamento
 * com `reservaController` mockado, validando o roteamento HTTP e o contrato com o Controller.
 */
function criarAppComControllerMockado() {
  const controllerMock = {
    listar: jest.fn((req, res) => res.status(200).json([])),
    buscarPorId: jest.fn((req, res) => res.status(200).json({ id: Number(req.params.id) })),
    criar: jest.fn((req, res) => res.status(201).json({ id: 1, ...req.body })),
    atualizar: jest.fn((req, res) => res.status(200).json({ id: Number(req.params.id), ...req.body })),
    realizarCheckin: jest.fn((req, res) => res.status(200).json({ id: Number(req.params.id), status: 'confirmada' })),
    realizarCheckout: jest.fn((req, res) => res.status(200).json({ id: Number(req.params.id), status: 'concluida' })),
    cancelar: jest.fn((req, res) => res.status(200).json({ id: Number(req.params.id), status: 'cancelada' })),
    excluir: jest.fn((req, res) => res.status(204).send()),
  };

  let appIsolado;
  let isolatedConnection;

  jest.isolateModules(() => {
    jest.doMock('../src/controllers/reservaController', () => controllerMock);
    try {
      appIsolado = require('../src/app');
      isolatedConnection = require('../src/database/connection');
    } finally {
      jest.dontMock('../src/controllers/reservaController');
    }
  });

  return {
    app: appIsolado,
    controllerMock,
    closeIsolatedDatabase: () => isolatedConnection.closeDatabase(),
  };
}

describe('reservaRoutes — roteamento HTTP e integração com reservaController', () => {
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

  it('GET /reservas aciona reservaController.listar e retorna 200', async () => {
    const reservas = [{ id: 1, quarto_id: 1, status: 'pendente' }];
    controllerMock.listar.mockImplementationOnce((req, res) => res.status(200).json(reservas));

    const response = await request(app).get('/reservas');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(reservas);
    expect(controllerMock.listar).toHaveBeenCalledTimes(1);
    expect(controllerMock.buscarPorId).not.toHaveBeenCalled();
  });

  it('GET /reservas/:id aciona reservaController.buscarPorId com req.params.id e retorna 200', async () => {
    const reserva = { id: 15, quarto_id: 2, status: 'confirmada' };
    controllerMock.buscarPorId.mockImplementationOnce((req, res) => {
      expect(req.params.id).toBe('15');
      return res.status(200).json(reserva);
    });

    const response = await request(app).get('/reservas/15');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(reserva);
    expect(controllerMock.buscarPorId).toHaveBeenCalledTimes(1);
  });

  it('POST /reservas aciona reservaController.criar com req.body e retorna 201', async () => {
    const payload = {
      quarto_id: 1,
      cliente_id: 1,
      checkin: '2026-12-05',
      checkout: '2026-12-10',
      valor_total_centavos: 75000,
      status: 'pendente',
    };
    controllerMock.criar.mockImplementationOnce((req, res) => {
      expect(req.body).toEqual(payload);
      return res.status(201).json({ id: 1, ...req.body });
    });

    const response = await request(app).post('/reservas').send(payload);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: 1, ...payload });
    expect(controllerMock.criar).toHaveBeenCalledTimes(1);
  });

  it('PUT /reservas/:id aciona reservaController.atualizar com id e body e retorna 200', async () => {
    const payload = {
      quarto_id: 2,
      cliente_id: 1,
      checkin: '2026-12-12',
      checkout: '2026-12-15',
      valor_total_centavos: 45000,
      status: 'confirmada',
    };
    controllerMock.atualizar.mockImplementationOnce((req, res) => {
      expect(req.params.id).toBe('7');
      expect(req.body).toEqual(payload);
      return res.status(200).json({ id: 7, ...req.body });
    });

    const response = await request(app).put('/reservas/7').send(payload);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: 7, ...payload });
    expect(controllerMock.atualizar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['checkin', '/reservas/3/checkin', 'realizarCheckin', 'confirmada'],
    ['checkout', '/reservas/3/checkout', 'realizarCheckout', 'concluida'],
    ['cancelar', '/reservas/3/cancelar', 'cancelar', 'cancelada'],
  ])('PATCH /reservas/:id/%s aciona reservaController.%s e retorna 200', async (_rota, path, handler, statusFinal) => {
    controllerMock[handler].mockImplementationOnce((req, res) => {
      expect(req.params.id).toBe('3');
      return res.status(200).json({ id: 3, status: statusFinal });
    });

    const response = await request(app).patch(path);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: 3, status: statusFinal });
    expect(controllerMock[handler]).toHaveBeenCalledTimes(1);
  });

  it('DELETE /reservas/:id aciona reservaController.excluir com req.params.id e retorna 204 sem corpo', async () => {
    controllerMock.excluir.mockImplementationOnce((req, res) => {
      expect(req.params.id).toBe('9');
      return res.status(204).send();
    });

    const response = await request(app).delete('/reservas/9');

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
    expect(response.headers['content-type']).toBeUndefined();
    expect(controllerMock.excluir).toHaveBeenCalledTimes(1);
  });

  it('não expõe PATCH /reservas/:id genérico (retorna 404)', async () => {
    const response = await request(app).patch('/reservas/1').send({ status: 'confirmada' });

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
    ['GET /reservas (500 inesperado)', 'get', '/reservas', 'listar', new Error('SQLITE_ERROR: detalhe secreto'), 500, 'Erro interno do servidor'],
    ['GET /reservas/:id (404)', 'get', '/reservas/99', 'buscarPorId', new AppError('Reserva não encontrada', 404), 404, 'Reserva não encontrada'],
    ['POST /reservas (400)', 'post', '/reservas', 'criar', new AppError('Dados inválidos', 400), 400, 'Dados inválidos'],
    ['PUT /reservas/:id (409)', 'put', '/reservas/1', 'atualizar', new AppError('Conflito de datas', 409), 409, 'Conflito de datas'],
    ['PATCH /reservas/:id/checkin (409)', 'patch', '/reservas/1/checkin', 'realizarCheckin', new AppError('Quarto em manutenção', 409), 409, 'Quarto em manutenção'],
    ['PATCH /reservas/:id/checkout (409)', 'patch', '/reservas/1/checkout', 'realizarCheckout', new AppError('Reserva cancelada', 409), 409, 'Reserva cancelada'],
    ['PATCH /reservas/:id/cancelar (409)', 'patch', '/reservas/1/cancelar', 'cancelar', new AppError('Reserva concluída', 409), 409, 'Reserva concluída'],
    ['DELETE /reservas/:id (409)', 'delete', '/reservas/1', 'excluir', new AppError('Reserva possui pagamentos vinculados', 409), 409, 'Reserva possui pagamentos vinculados'],
  ])('encaminha erros de %s ao middleware global de src/app.js', async (_desc, method, path, handler, erro, status, message) => {
    controllerMock[handler].mockImplementationOnce((req, res, next) => next(erro));

    const response = await request(app)[method](path);

    expect(response.status).toBe(status);
    expect(response.body).toEqual({ status: 'error', message });
  });
});

describe('Reservas API — integração ponta a ponta com banco em memória', () => {
  const criarQuartoNoBanco = (numero = 101, status = 'disponivel') =>
    getDatabase()
      .prepare(
        `INSERT INTO quartos (numero, tipo, status, valor_diaria_centavos)
         VALUES (?, 'solteiro', ?, 15000)`
      )
      .run(numero, status).lastInsertRowid;

  const criarClienteNoBanco = (cpf = '12345678909', nome = 'Maria Silva') =>
    getDatabase().prepare('INSERT INTO clientes (nome, cpf) VALUES (?, ?)').run(nome, cpf).lastInsertRowid;

  const payloadBase = (quartoId, clienteId, overrides = {}) => ({
    quarto_id: quartoId,
    cliente_id: clienteId,
    checkin: '2026-12-05',
    checkout: '2026-12-10',
    ...overrides,
  });

  beforeEach(() => {
    closeDatabase();
    runMigrations(getDatabase());
  });

  afterAll(() => {
    closeDatabase();
  });

  it('executa o fluxo CRUD completo pelos cinco endpoints (POST, GET, GET/:id, PUT, DELETE)', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');

    const criada = await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId));

    expect(criada.status).toBe(201);
    expect(criada.body).toEqual({
      id: 1,
      ...payloadBase(quartoId, clienteId),
      valor_total_centavos: 75000,
      status: 'pendente',
    });

    const lista = await request(realApp).get('/reservas');
    expect(lista.status).toBe(200);
    expect(lista.body).toEqual([criada.body]);

    const detalhe = await request(realApp).get('/reservas/1');
    expect(detalhe.status).toBe(200);
    expect(detalhe.body).toEqual(criada.body);

    const payloadAtualizacao = payloadBase(quartoId, clienteId, {
      checkin: '2026-12-12',
      checkout: '2026-12-16',
    });
    const atualizada = await request(realApp).put('/reservas/1').send(payloadAtualizacao);
    expect(atualizada.status).toBe(200);
    expect(atualizada.body).toEqual({
      id: 1,
      ...payloadAtualizacao,
      valor_total_centavos: 60000,
      status: 'pendente',
    });

    const excluida = await request(realApp).delete('/reservas/1');
    expect(excluida.status).toBe(204);
    expect(excluida.text).toBe('');

    const aposExclusao = await request(realApp).get('/reservas');
    expect(aposExclusao.status).toBe(200);
    expect(aposExclusao.body).toEqual([]);
  });

  it('rejeita valor_total_centavos e status enviados no POST e PUT com 400', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');

    expect(
      (await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId, { valor_total_centavos: 100 }))).status
    ).toBe(400);
    expect(
      (await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId, { status: 'pendente' }))).status
    ).toBe(400);

    const criada = await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId));
    expect(
      (await request(realApp).put(`/reservas/${criada.body.id}`).send(payloadBase(quartoId, clienteId, { valor_total_centavos: 100 }))).status
    ).toBe(400);
    expect(
      (await request(realApp).put(`/reservas/${criada.body.id}`).send(payloadBase(quartoId, clienteId, { status: 'confirmada' }))).status
    ).toBe(400);
  });

  it('executa o ciclo de vida completo (check-in e check-out) e bloqueia transições inválidas ou repetidas com 409', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');

    const reserva1 = await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId));
    expect(reserva1.body.status).toBe('pendente');

    // Check-out direto de pendente -> 409
    expect((await request(realApp).patch(`/reservas/${reserva1.body.id}/checkout`)).status).toBe(409);

    const checkin = await request(realApp).patch(`/reservas/${reserva1.body.id}/checkin`);
    expect(checkin.status).toBe(200);
    expect(checkin.body.status).toBe('confirmada');

    // Repetição de check-in -> 409
    expect((await request(realApp).patch(`/reservas/${reserva1.body.id}/checkin`)).status).toBe(409);

    const checkout = await request(realApp).patch(`/reservas/${reserva1.body.id}/checkout`);
    expect(checkout.status).toBe(200);
    expect(checkout.body.status).toBe('concluida');

    // Repetição de check-out e edição de concluída -> 409
    expect((await request(realApp).patch(`/reservas/${reserva1.body.id}/checkout`)).status).toBe(409);
    expect((await request(realApp).put(`/reservas/${reserva1.body.id}`).send(payloadBase(quartoId, clienteId))).status).toBe(409);

    const reserva2 = await request(realApp)
      .post('/reservas')
      .send(payloadBase(quartoId, clienteId, { checkin: '2026-12-15', checkout: '2026-12-20' }));
    const cancelada = await request(realApp).patch(`/reservas/${reserva2.body.id}/cancelar`);
    expect(cancelada.status).toBe(200);
    expect(cancelada.body.status).toBe('cancelada');

    // Repetição de cancelar, check-out e edição de cancelada -> 409
    expect((await request(realApp).patch(`/reservas/${reserva2.body.id}/cancelar`)).status).toBe(409);
    const checkoutCancelada = await request(realApp).patch(`/reservas/${reserva2.body.id}/checkout`);
    expect(checkoutCancelada.status).toBe(409);
    expect(checkoutCancelada.body.status).toBe('error');
    expect((await request(realApp).put(`/reservas/${reserva2.body.id}`).send(payloadBase(quartoId, clienteId))).status).toBe(409);

    const novaNoMesmoPeriodo = await request(realApp)
      .post('/reservas')
      .send(payloadBase(quartoId, clienteId, { checkin: '2026-12-15', checkout: '2026-12-20' }));
    expect(novaNoMesmoPeriodo.status).toBe(201);
  });

  it('POST /reservas com sobreposição de datas retorna 409 e datas adjacentes retornam 201', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');

    await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId));

    const conflito = await request(realApp)
      .post('/reservas')
      .send(payloadBase(quartoId, clienteId, { checkin: '2026-12-08', checkout: '2026-12-12' }));
    expect(conflito.status).toBe(409);

    const adjacente = await request(realApp)
      .post('/reservas')
      .send(payloadBase(quartoId, clienteId, { checkin: '2026-12-10', checkout: '2026-12-14' }));
    expect(adjacente.status).toBe(201);
  });

  it('POST /reservas em quarto em manutenção retorna 409', async () => {
    const quartoId = criarQuartoNoBanco(102, 'manutencao');
    const clienteId = criarClienteNoBanco('12345678909');

    const resposta = await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId));

    expect(resposta.status).toBe(409);
    expect(resposta.body.status).toBe('error');
    expect(resposta.body.message).toMatch(/manutenção/);
  });

  it('POST /reservas com quarto ou cliente inexistente retorna 404', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');

    const semQuarto = await request(realApp).post('/reservas').send(payloadBase(999, clienteId));
    expect(semQuarto.status).toBe(404);

    const semCliente = await request(realApp).post('/reservas').send(payloadBase(quartoId, 999));
    expect(semCliente.status).toBe(404);
  });

  it('PUT /reservas/:id mantendo o próprio período retorna 200 (preservando valor) e conflito com outra retorna 409', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');
    const cliente2Id = criarClienteNoBanco('98765432100', 'João Souza');

    const primeira = await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId));
    const segunda = await request(realApp)
      .post('/reservas')
      .send(payloadBase(quartoId, clienteId, { checkin: '2026-12-12', checkout: '2026-12-15' }));

    // Altera a diária do quarto no banco; ao editar apenas cliente_id, o valor original deve ser preservado
    getDatabase().prepare('UPDATE quartos SET valor_diaria_centavos = 30000 WHERE id = ?').run(quartoId);

    const mantemPeriodo = await request(realApp)
      .put(`/reservas/${primeira.body.id}`)
      .send(payloadBase(quartoId, cliente2Id));
    expect(mantemPeriodo.status).toBe(200);
    expect(mantemPeriodo.body.cliente_id).toBe(cliente2Id);
    expect(mantemPeriodo.body.valor_total_centavos).toBe(75000);
    expect(mantemPeriodo.body.status).toBe('pendente');

    const conflito = await request(realApp)
      .put(`/reservas/${segunda.body.id}`)
      .send(payloadBase(quartoId, clienteId, { checkin: '2026-12-06', checkout: '2026-12-14' }));
    expect(conflito.status).toBe(409);
  });

  it('GET, PUT e DELETE /reservas/:id de reserva inexistente retornam 404', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');

    const getRes = await request(realApp).get('/reservas/999');
    expect(getRes.status).toBe(404);
    expect(getRes.body).toEqual({ status: 'error', message: 'Reserva não encontrada' });

    const putRes = await request(realApp).put('/reservas/999').send(payloadBase(quartoId, clienteId));
    expect(putRes.status).toBe(404);
    expect(putRes.body).toEqual({ status: 'error', message: 'Reserva não encontrada' });

    const delRes = await request(realApp).delete('/reservas/999');
    expect(delRes.status).toBe(404);
    expect(delRes.body).toEqual({ status: 'error', message: 'Reserva não encontrada' });
  });

  it('DELETE e PATCH /cancelar de reserva com pagamento vinculado retornam 409, e PUT abaixo do pago retorna 409', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');
    const criada = await request(realApp).post('/reservas').send(payloadBase(quartoId, clienteId));

    getDatabase()
      .prepare(
        `INSERT INTO pagamentos (reserva_id, valor_centavos, data_pagamento, metodo)
         VALUES (?, 45000, '2026-12-05', 'pix')`
      )
      .run(criada.body.id);

    const respostaDelete = await request(realApp).delete(`/reservas/${criada.body.id}`);
    expect(respostaDelete.status).toBe(409);
    expect(respostaDelete.body.status).toBe('error');
    expect(respostaDelete.body.message).toMatch(/pagamentos vinculados/i);

    const respostaCancelar = await request(realApp).patch(`/reservas/${criada.body.id}/cancelar`);
    expect(respostaCancelar.status).toBe(409);
    expect(respostaCancelar.body.message).toMatch(/pagamentos vinculados/i);

    // 2 noites × 15000 = 30000 < 45000 já pagos
    const respostaPutMenor = await request(realApp)
      .put(`/reservas/${criada.body.id}`)
      .send(payloadBase(quartoId, clienteId, { checkout: '2026-12-07' }));
    expect(respostaPutMenor.status).toBe(409);
    expect(respostaPutMenor.body.message).toMatch(/inferior ao total já pago/i);
  });

  it('POST /reservas com datas inválidas ou JSON malformado retorna 400', async () => {
    const quartoId = criarQuartoNoBanco(101);
    const clienteId = criarClienteNoBanco('12345678909');

    const dataInexistente = await request(realApp)
      .post('/reservas')
      .send(payloadBase(quartoId, clienteId, { checkin: '2026-02-30' }));
    expect(dataInexistente.status).toBe(400);

    const jsonMalformado = await request(realApp)
      .post('/reservas')
      .set('Content-Type', 'application/json')
      .send('{ "quarto_id": ');
    expect(jsonMalformado.status).toBe(400);
    expect(jsonMalformado.body).toEqual({
      status: 'error',
      message: 'JSON inválido no corpo da requisição',
    });
  });
});
