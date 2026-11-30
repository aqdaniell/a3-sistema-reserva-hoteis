// Garante que todas as rotas dos módulos continuam registradas em src/routes/index.js.
// Protege contra a perda silenciosa de rotas durante a resolução de conflitos de merge.
if (process.env.NODE_ENV !== 'test') {
  throw new Error(`tests/routes.test.js só pode ser executado com NODE_ENV=test (atual: ${process.env.NODE_ENV}).`);
}

const request = require('supertest');
const app = require('../src/app');
const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');

const MSG_ROTA_NAO_ENCONTRADA = 'Rota não encontrada';

beforeEach(() => {
  closeDatabase();
  runMigrations(getDatabase());
});

afterAll(() => {
  closeDatabase();
});

describe('Registro das rotas da aplicação', () => {
  it('GET /health está registrada', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('status', 'ok');
  });

  it.each(['/quartos', '/clientes', '/reservas', '/pagamentos'])('GET %s está registrada e lista registros', async (rota) => {
    const response = await request(app).get(rota);

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body)).toBe(true);
  });

  // Recursos inexistentes devem gerar o 404 do próprio módulo (ex.: "Cliente não encontrado"),
  // nunca o 404 genérico de rota não registrada.
  it.each([
    ['get', '/quartos/999'],
    ['put', '/quartos/999'],
    ['delete', '/quartos/999'],
    ['post', '/quartos'],
    ['get', '/clientes/999'],
    ['put', '/clientes/999'],
    ['delete', '/clientes/999'],
    ['post', '/clientes'],
    ['get', '/reservas/999'],
    ['put', '/reservas/999'],
    ['delete', '/reservas/999'],
    ['post', '/reservas'],
    ['patch', '/reservas/999/checkin'],
    ['patch', '/reservas/999/checkout'],
    ['patch', '/reservas/999/cancelar'],
    ['get', '/pagamentos/999'],
    ['put', '/pagamentos/999'],
    ['delete', '/pagamentos/999'],
    ['post', '/pagamentos'],
  ])('%s %s é tratada pelo módulo correspondente', async (metodo, rota) => {
    const response = await request(app)[metodo](rota).send({});

    expect(response.body.message).not.toBe(MSG_ROTA_NAO_ENCONTRADA);
    expect([200, 201, 204, 400, 404, 409]).toContain(response.status);
  });

  it('mantém o 404 genérico para rotas não registradas', async () => {
    const response = await request(app).get('/rota-inexistente');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ status: 'error', message: MSG_ROTA_NAO_ENCONTRADA });
  });
});
