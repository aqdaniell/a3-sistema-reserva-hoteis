// Teste E2E integrado cobrindo os 4 módulos (Clientes, Quartos, Reservas e Pagamentos)
// e todas as regras de negócio corrigidas após a integração.
if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    `tests/integracaoFluxoCompleto.test.js só pode ser executado com NODE_ENV=test (atual: ${process.env.NODE_ENV}).`
  );
}

const request = require('supertest');
const app = require('../src/app');
const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const { CPFS_VALIDOS } = require('./helpers/fixtures');

beforeEach(() => {
  closeDatabase();
  runMigrations(getDatabase());
});

afterAll(() => {
  closeDatabase();
});

describe('Integração E2E — Fluxo completo entre Clientes, Quartos, Reservas e Pagamentos', () => {
  it('executa ciclo completo: cadastro, cálculo automático, snapshot, pagamentos parciais/teto, manutenção e check-out', async () => {
    // 1. Criar clientes com CPFs válidos via API
    const c1 = await request(app).post('/clientes').send({
      nome: 'Maria Silva',
      cpf: CPFS_VALIDOS.MARIA,
      email: 'maria@exemplo.com',
    });
    const c2 = await request(app).post('/clientes').send({
      nome: 'João Souza',
      cpf: CPFS_VALIDOS.JOAO,
    });
    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);

    // 2. Criar quarto via API (diária R$ 200,00 = 20000 centavos)
    const quarto = await request(app).post('/quartos').send({
      numero: 301,
      tipo: 'suite',
      status: 'disponivel',
      valor_diaria_centavos: 20000,
    });
    expect(quarto.status).toBe(201);

    // 3. Criar reserva de 4 noites (checkout não conta como diária -> 4 × 20000 = 80000, nasce 'pendente')
    const reserva = await request(app).post('/reservas').send({
      quarto_id: quarto.body.id,
      cliente_id: c1.body.id,
      checkin: '2026-12-01',
      checkout: '2026-12-05',
    });
    expect(reserva.status).toBe(201);
    expect(reserva.body.valor_total_centavos).toBe(80000);
    expect(reserva.body.status).toBe('pendente');

    // 4. Tentar colocar quarto em manutenção enquanto há reserva pendente -> 409
    const manutencaoComPendente = await request(app).put(`/quartos/${quarto.body.id}`).send({
      numero: 301,
      tipo: 'suite',
      status: 'manutencao',
      valor_diaria_centavos: 20000,
    });
    expect(manutencaoComPendente.status).toBe(409);

    // 5. Alterar a diária do quarto para 30000 e trocar apenas o cliente da reserva -> valor preservado (snapshot = 80000)
    const quartoReajustado = await request(app).put(`/quartos/${quarto.body.id}`).send({
      numero: 301,
      tipo: 'suite',
      status: 'disponivel',
      valor_diaria_centavos: 30000,
    });
    expect(quartoReajustado.status).toBe(200);

    const reservaEditadaCliente = await request(app).put(`/reservas/${reserva.body.id}`).send({
      quarto_id: quarto.body.id,
      cliente_id: c2.body.id,
      checkin: '2026-12-01',
      checkout: '2026-12-05',
    });
    expect(reservaEditadaCliente.status).toBe(200);
    expect(reservaEditadaCliente.body.valor_total_centavos).toBe(80000);

    // 6. Pagamento parcial de 50000 não altera status da reserva ('pendente') e impede cancelamento (409)
    const pag1 = await request(app).post('/pagamentos').send({
      reserva_id: reserva.body.id,
      valor_centavos: 50000,
      data_pagamento: '2026-12-01',
      metodo: 'pix',
    });
    expect(pag1.status).toBe(201);

    const reservaAposPag1 = await request(app).get(`/reservas/${reserva.body.id}`);
    expect(reservaAposPag1.body.status).toBe('pendente');

    const cancelarComPagamento = await request(app).patch(`/reservas/${reserva.body.id}/cancelar`);
    expect(cancelarComPagamento.status).toBe(409);

    // 7. Reduzir reserva para 1 noite (1 × 30000 = 30000 < 50000 já pagos) -> 409
    const reducaoAbaixoDoPago = await request(app).put(`/reservas/${reserva.body.id}`).send({
      quarto_id: quarto.body.id,
      cliente_id: c2.body.id,
      checkin: '2026-12-01',
      checkout: '2026-12-02',
    });
    expect(reducaoAbaixoDoPago.status).toBe(409);

    // 8. Check-in (pendente -> confirmada) e check-out (confirmada -> concluida)
    expect((await request(app).patch(`/reservas/${reserva.body.id}/checkout`)).status).toBe(409);
    expect((await request(app).patch(`/reservas/${reserva.body.id}/checkin`)).status).toBe(200);
    expect((await request(app).patch(`/reservas/${reserva.body.id}/checkin`)).status).toBe(409);

    // Quarto ainda bloqueado para manutenção com reserva confirmada
    const manutencaoComConfirmada = await request(app).put(`/quartos/${quarto.body.id}`).send({
      numero: 301,
      tipo: 'suite',
      status: 'manutencao',
      valor_diaria_centavos: 30000,
    });
    expect(manutencaoComConfirmada.status).toBe(409);

    expect((await request(app).patch(`/reservas/${reserva.body.id}/checkout`)).status).toBe(200);
    expect((await request(app).patch(`/reservas/${reserva.body.id}/checkout`)).status).toBe(409);

    // 9. Reserva concluída ainda tem saldo pendente de 30000: aceita quitar e bloqueia excesso
    const pagExcesso = await request(app).post('/pagamentos').send({
      reserva_id: reserva.body.id,
      valor_centavos: 30001,
      data_pagamento: '2026-12-05',
      metodo: 'cartao_debito',
    });
    expect(pagExcesso.status).toBe(409);

    const pag2 = await request(app).post('/pagamentos').send({
      reserva_id: reserva.body.id,
      valor_centavos: 30000,
      data_pagamento: '2026-12-05',
      metodo: 'cartao_debito',
    });
    expect(pag2.status).toBe(201);

    const pagAposQuitada = await request(app).post('/pagamentos').send({
      reserva_id: reserva.body.id,
      valor_centavos: 1,
      data_pagamento: '2026-12-05',
      metodo: 'dinheiro',
    });
    expect(pagAposQuitada.status).toBe(409);

    // 10. Após check-out (concluida), quarto pode entrar em manutenção (200)
    const manutencaoLiberada = await request(app).put(`/quartos/${quarto.body.id}`).send({
      numero: 301,
      tipo: 'suite',
      status: 'manutencao',
      valor_diaria_centavos: 30000,
    });
    expect(manutencaoLiberada.status).toBe(200);
    expect(manutencaoLiberada.body.status).toBe('manutencao');
  });
});
