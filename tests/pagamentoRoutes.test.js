if (process.env.NODE_ENV !== 'test') {
  throw new Error('tests/pagamentoRoutes.test.js exige NODE_ENV=test para proteger o banco real.');
}

const request = require('supertest');
const app = require('../src/app');
const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const pagamentoModel = require('../src/models/pagamentoModel');

const dados = { reserva_id: 1, valor_centavos: 15000, data_pagamento: '2026-12-01', metodo: 'pix' };

beforeEach(() => {
  closeDatabase();
  const db = getDatabase();
  runMigrations(db);
  db.prepare('INSERT INTO clientes (id, nome, cpf) VALUES (?, ?, ?)').run(1, 'Maria', '52998224725');
  db.prepare('INSERT INTO quartos (id, numero, tipo, status, valor_diaria_centavos) VALUES (?, ?, ?, ?, ?)')
    .run(1, 101, 'solteiro', 'disponivel', 15000);
  const inserir = db.prepare('INSERT INTO reservas (id, quarto_id, cliente_id, checkin, checkout, valor_total_centavos, status) VALUES (?, 1, 1, ?, ?, 60000, ?)');
  inserir.run(1, '2026-12-01', '2026-12-05', 'confirmada');
  inserir.run(2, '2026-12-06', '2026-12-10', 'cancelada');
  inserir.run(3, '2026-12-11', '2026-12-15', 'pendente');
  inserir.run(4, '2026-12-16', '2026-12-20', 'concluida');
});

afterEach(() => {
  jest.restoreAllMocks();
  closeDatabase();
});

describe('pagamentoRoutes — API REST com SQLite em memória', () => {
  it('lista pagamentos vazios', async () => {
    const res = await request(app).get('/pagamentos');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
  it('realiza CRUD completo e mantém a reserva após exclusão', async () => {
    const criado = await request(app).post('/pagamentos').send({ ...dados, id: 999, status: 'pago' });
    expect(criado.status).toBe(201);
    const id = criado.body.id;
    expect(id).toBeGreaterThan(0);
    expect(id).not.toBe(999);
    expect(criado.body).toEqual({ id, ...dados });
    const lista = await request(app).get('/pagamentos');
    expect(lista.status).toBe(200);
    expect(lista.body).toEqual([criado.body]);
    const consulta = await request(app).get(`/pagamentos/${id}`);
    expect(consulta.status).toBe(200);
    expect(consulta.body).toEqual(criado.body);
    const novos = { ...dados, reserva_id: 3, valor_centavos: 23000, metodo: 'cartao_credito', data_pagamento: '2026-12-02' };
    const atualizado = await request(app).put(`/pagamentos/${id}`).send(novos);
    expect(atualizado.status).toBe(200);
    expect(atualizado.body).toEqual({ id, ...novos });
    expect(pagamentoModel.findById(id)).toEqual(atualizado.body);
    const excluido = await request(app).delete(`/pagamentos/${id}`);
    expect(excluido.status).toBe(204);
    expect(excluido.text).toBe('');
    expect(pagamentoModel.findById(id)).toBeNull();
    expect(pagamentoModel.findReservaById(3)).not.toBeNull();
    const ausente = await request(app).get(`/pagamentos/${id}`);
    expect(ausente.status).toBe(404);
    expect(ausente.body).toEqual({ status: 'error', message: 'Pagamento não encontrado' });
  });
  it.each(['pix', 'dinheiro', 'cartao_credito', 'cartao_debito'])('registra método %s', async (metodo) => {
    const res = await request(app).post('/pagamentos').send({ ...dados, metodo });
    expect(res.status).toBe(201);
    expect(res.body.metodo).toBe(metodo);
  });
  it.each([{ reserva_id: '1' }, { reserva_id: 0 }, { valor_centavos: 0 }, { valor_centavos: 1.5 }, { valor_centavos: '100' }, { data_pagamento: '2026-02-30' }, { data_pagamento: '2026-12-01T12:00:00Z' }, { metodo: 'boleto' }])('rejeita dados inválidos %j no POST e PUT', async (alteracao) => {
    const original = pagamentoModel.create(dados);
    const payload = { ...dados, ...alteracao };
    const post = await request(app).post('/pagamentos').send(payload);
    const put = await request(app).put(`/pagamentos/${original.id}`).send(payload);
    expect(post.status).toBe(400);
    expect(put.status).toBe(400);
    expect(post.body.status).toBe('error');
    expect(put.body.status).toBe('error');
    expect(pagamentoModel.findAll()).toEqual([original]);
  });
  it('exige corpo completo no POST e PUT', async () => {
    const original = pagamentoModel.create(dados);
    expect((await request(app).post('/pagamentos').send({})).status).toBe(400);
    expect((await request(app).put(`/pagamentos/${original.id}`).send({ metodo: 'dinheiro' })).status).toBe(400);
    expect(pagamentoModel.findById(original.id)).toEqual(original);
  });
  it.each(['abc', '0', '-1', '1.5', '9007199254740992'])('rejeita identificador inválido %s', async (id) => {
    const rota = `/pagamentos/${id}`;
    expect((await request(app).get(rota)).status).toBe(400);
    expect((await request(app).put(rota).send(dados)).status).toBe(400);
    expect((await request(app).delete(rota)).status).toBe(400);
  });
  it('retorna 404 no GET, PUT e DELETE de pagamento inexistente', async () => {
    const rota = '/pagamentos/999';
    const respostas = [await request(app).get(rota), await request(app).put(rota).send(dados), await request(app).delete(rota)];
    for (const res of respostas) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ status: 'error', message: 'Pagamento não encontrado' });
    }
  });
  it.each([[999, 404, 'Reserva não encontrada'], [2, 409, 'Não é possível registrar pagamento para uma reserva cancelada']])('bloqueia reserva %s no POST e PUT', async (reserva_id, status, message) => {
    const original = pagamentoModel.create(dados);
    const payload = { ...dados, reserva_id };
    const respostas = [await request(app).post('/pagamentos').send(payload), await request(app).put(`/pagamentos/${original.id}`).send(payload)];
    for (const res of respostas) {
      expect(res.status).toBe(status);
      expect(res.body).toEqual({ status: 'error', message });
    }
    expect(pagamentoModel.findAll()).toEqual([original]);
  });
  it('impede atualização após cancelamento da reserva vinculada', async () => {
    const original = pagamentoModel.create(dados);
    getDatabase().prepare("UPDATE reservas SET status = 'cancelada' WHERE id = 1").run();
    expect((await request(app).put(`/pagamentos/${original.id}`).send(dados)).status).toBe(409);
    expect((await request(app).get(`/pagamentos/${original.id}`)).status).toBe(200);
    expect((await request(app).delete(`/pagamentos/${original.id}`)).status).toBe(204);
  });
  it('retorna 500 genérico sem expor detalhes do SQLite', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(pagamentoModel, 'findAll').mockImplementationOnce(() => { throw new Error('segredo do banco'); });
    const res = await request(app).get('/pagamentos');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ status: 'error', message: 'Erro interno do servidor' });
    expect(log).toHaveBeenCalled();
  });
  it('permite pagamentos parciais até o total, bloqueia excesso com 409 e aceita concluída apenas com saldo pendente', async () => {
    // Reserva 1 (confirmada, 60000): 25000 + 35000 = 60000 -> OK; +1 -> 409
    const p1 = await request(app).post('/pagamentos').send({ ...dados, reserva_id: 1, valor_centavos: 25000 });
    const p2 = await request(app).post('/pagamentos').send({ ...dados, reserva_id: 1, valor_centavos: 35000 });
    expect(p1.status).toBe(201);
    expect(p2.status).toBe(201);

    const excesso = await request(app).post('/pagamentos').send({ ...dados, reserva_id: 1, valor_centavos: 1 });
    expect(excesso.status).toBe(409);
    expect(excesso.body.message).toMatch(/ultrapassar o valor total/i);

    // PUT no p1 de 25000 para 25001 (outros=35000 -> 60001 > 60000) -> 409; para 20000 -> 200
    expect((await request(app).put(`/pagamentos/${p1.body.id}`).send({ ...dados, reserva_id: 1, valor_centavos: 25001 })).status).toBe(409);
    expect((await request(app).put(`/pagamentos/${p1.body.id}`).send({ ...dados, reserva_id: 1, valor_centavos: 20000 })).status).toBe(200);

    // Reserva 4 (concluida, 60000): aceita pagamento enquanto houver saldo; após quitar, bloqueia com 409
    expect((await request(app).post('/pagamentos').send({ ...dados, reserva_id: 4, valor_centavos: 60000 })).status).toBe(201);
    expect((await request(app).post('/pagamentos').send({ ...dados, reserva_id: 4, valor_centavos: 100 })).status).toBe(409);

    // Registrar pagamento não altera o status da reserva (reserva 3 segue pendente)
    expect((await request(app).post('/pagamentos').send({ ...dados, reserva_id: 3, valor_centavos: 60000 })).status).toBe(201);
    expect(pagamentoModel.findReservaById(3).status).toBe('pendente');
  });
  it('preserva a rota de saúde existente', async () => {
    expect((await request(app).get('/health')).status).toBe(200);
  });
});
