// Proteção: os testes integrados executam migrations em memória (NODE_ENV=test).
if (process.env.NODE_ENV !== 'test') {
  throw new Error(
    `tests/securityHardening.test.js só pode ser executado com NODE_ENV=test (atual: ${process.env.NODE_ENV}).`
  );
}

const request = require('supertest');
const app = require('../src/app');
const { getDatabase, closeDatabase } = require('../src/database/connection');
const { runMigrations } = require('../src/database/migrate');
const { CPFS_VALIDOS } = require('./helpers/fixtures');

function gerarEmailComTamanho(tamanho) {
  const dominio = '@exemplo.com';
  return `${'a'.repeat(tamanho - dominio.length)}${dominio}`;
}

describe('Fase 1 — Parte A: Cabeçalhos HTTP de segurança (Helmet + CSP)', () => {
  beforeEach(() => {
    closeDatabase();
    runMigrations(getDatabase());
  });

  afterAll(() => {
    closeDatabase();
  });

  function validarCabecalhosSeguranca(response) {
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');

    const csp = response.headers['content-security-policy'];
    expect(csp).toBeDefined();
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline' https://fonts.googleapis.com");
    expect(csp).toContain("font-src 'self' https://fonts.gstatic.com");
    expect(csp).toContain("img-src 'self' data:");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('upgrade-insecure-requests');
  }

  it('aplica cabeçalhos de segurança e remove X-Powered-By na página inicial (GET /)', async () => {
    const response = await request(app).get('/');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('/js/main.js');
    expect(response.text).toContain('/css/tokens.css');
    validarCabecalhosSeguranca(response);
  });

  it('mantém ativos estáticos do frontend acessíveis com cabeçalhos de segurança', async () => {
    const [jsRes, cssRes] = await Promise.all([
      request(app).get('/js/main.js'),
      request(app).get('/css/tokens.css'),
    ]);

    expect(jsRes.status).toBe(200);
    expect(cssRes.status).toBe(200);
    validarCabecalhosSeguranca(jsRes);
    validarCabecalhosSeguranca(cssRes);
  });

  it.each(['/health', '/quartos', '/clientes', '/reservas', '/pagamentos'])(
    'aplica cabeçalhos de segurança e remove X-Powered-By na rota de API GET %s',
    async (rota) => {
      const response = await request(app).get(rota);

      expect(response.status).toBe(200);
      validarCabecalhosSeguranca(response);
    }
  );

  it('aplica cabeçalhos de segurança também em respostas de erro 404', async () => {
    const response = await request(app).get('/rota-inexistente-hardening');

    expect(response.status).toBe(404);
    validarCabecalhosSeguranca(response);
  });
});

describe('Fase 1 — Parte B: Segurança dos cálculos monetários (unitários)', () => {
  it('reservaService.criar rejeita com AppError 400 quando valor_diaria_centavos × noites ultrapassa MAX_SAFE_INTEGER', () => {
    jest.isolateModules(() => {
      const reservaModelMock = {
        findQuartoById: jest.fn().mockReturnValue({
          id: 1,
          numero: 101,
          tipo: 'luxo',
          status: 'disponivel',
          valor_diaria_centavos: Number.MAX_SAFE_INTEGER,
        }),
        findClienteById: jest.fn().mockReturnValue({ id: 1, nome: 'Maria', cpf: CPFS_VALIDOS.MARIA }),
        findConflitoDatas: jest.fn().mockReturnValue(null),
        create: jest.fn(),
      };
      jest.doMock('../src/models/reservaModel', () => reservaModelMock);

      try {
        const IsolatedAppError = require('../src/utils/AppError');
        const reservaService = require('../src/services/reservaService');
        try {
          reservaService.criar({
            quarto_id: 1,
            cliente_id: 1,
            checkin: '2026-12-01',
            checkout: '2026-12-03',
          });
          throw new Error('Era esperado lançar AppError 400');
        } catch (err) {
          expect(err).toBeInstanceOf(IsolatedAppError);
          expect(err.statusCode).toBe(400);
          expect(err.message).toMatch(/limite numérico seguro/i);
        }
        expect(reservaModelMock.create).not.toHaveBeenCalled();
      } finally {
        jest.dontMock('../src/models/reservaModel');
      }
    });
  });

  it('pagamentoService.criar rejeita com AppError 400 quando soma de pagamentos ultrapassa MAX_SAFE_INTEGER', () => {
    jest.isolateModules(() => {
      const pagamentoModelMock = {
        findReservaById: jest.fn().mockReturnValue({
          id: 1,
          valor_total_centavos: Number.MAX_SAFE_INTEGER,
          status: 'confirmada',
        }),
        findByReservaId: jest.fn().mockReturnValue([
          { id: 10, reserva_id: 1, valor_centavos: 1000 },
        ]),
        create: jest.fn(),
      };
      jest.doMock('../src/models/pagamentoModel', () => pagamentoModelMock);

      try {
        const IsolatedAppError = require('../src/utils/AppError');
        const pagamentoService = require('../src/services/pagamentoService');
        try {
          pagamentoService.criar({
            reserva_id: 1,
            valor_centavos: Number.MAX_SAFE_INTEGER,
            data_pagamento: '2026-12-01',
            metodo: 'pix',
          });
          throw new Error('Era esperado lançar AppError 400');
        } catch (err) {
          expect(err).toBeInstanceOf(IsolatedAppError);
          expect(err.statusCode).toBe(400);
          expect(err.message).toMatch(/limite numérico seguro/i);
        }
        expect(pagamentoModelMock.create).not.toHaveBeenCalled();
      } finally {
        jest.dontMock('../src/models/pagamentoModel');
      }
    });
  });

  it('pagamentoService.criar rejeita com AppError 400 se a soma parcial de pagamentos existentes exceder MAX_SAFE_INTEGER', () => {
    jest.isolateModules(() => {
      const pagamentoModelMock = {
        findReservaById: jest.fn().mockReturnValue({
          id: 1,
          valor_total_centavos: Number.MAX_SAFE_INTEGER,
          status: 'confirmada',
        }),
        findByReservaId: jest.fn().mockReturnValue([
          { id: 10, reserva_id: 1, valor_centavos: Number.MAX_SAFE_INTEGER },
          { id: 11, reserva_id: 1, valor_centavos: 10 },
        ]),
        create: jest.fn(),
      };
      jest.doMock('../src/models/pagamentoModel', () => pagamentoModelMock);

      try {
        const IsolatedAppError = require('../src/utils/AppError');
        const pagamentoService = require('../src/services/pagamentoService');
        try {
          pagamentoService.criar({
            reserva_id: 1,
            valor_centavos: 1,
            data_pagamento: '2026-12-01',
            metodo: 'pix',
          });
          throw new Error('Era esperado lançar AppError 400');
        } catch (err) {
          expect(err).toBeInstanceOf(IsolatedAppError);
          expect(err.statusCode).toBe(400);
          expect(err.message).toMatch(/limite numérico seguro/i);
        }
        expect(pagamentoModelMock.create).not.toHaveBeenCalled();
      } finally {
        jest.dontMock('../src/models/pagamentoModel');
      }
    });
  });
});

describe('Fase 1 — Parte B: Segurança dos cálculos monetários (integração HTTP E2E)', () => {
  beforeEach(() => {
    closeDatabase();
    runMigrations(getDatabase());
  });

  afterAll(() => {
    closeDatabase();
  });

  async function criarClienteEQuartoExtremo() {
    const cliente = await request(app).post('/clientes').send({
      nome: 'Maria Silva',
      cpf: CPFS_VALIDOS.MARIA,
    });
    const quarto = await request(app).post('/quartos').send({
      numero: 901,
      tipo: 'presidencial',
      status: 'disponivel',
      valor_diaria_centavos: Number.MAX_SAFE_INTEGER,
    });
    return { cliente: cliente.body, quarto: quarto.body };
  }

  it('POST /reservas retorna 400 (e não 500) quando valor_diaria_centavos × noites ultrapassa MAX_SAFE_INTEGER', async () => {
    const { cliente, quarto } = await criarClienteEQuartoExtremo();

    const resposta = await request(app).post('/reservas').send({
      quarto_id: quarto.id,
      cliente_id: cliente.id,
      checkin: '2026-12-01',
      checkout: '2026-12-03',
    });

    expect(resposta.status).toBe(400);
    expect(resposta.body.status).toBe('error');
    expect(resposta.body.message).toMatch(/limite numérico seguro/i);
  });

  it('PUT /reservas/:id retorna 400 quando recálculo ultrapassa MAX_SAFE_INTEGER', async () => {
    const { cliente, quarto } = await criarClienteEQuartoExtremo();

    const criada = await request(app).post('/reservas').send({
      quarto_id: quarto.id,
      cliente_id: cliente.id,
      checkin: '2026-12-01',
      checkout: '2026-12-02',
    });
    expect(criada.status).toBe(201);
    expect(criada.body.valor_total_centavos).toBe(Number.MAX_SAFE_INTEGER);

    const resposta = await request(app).put(`/reservas/${criada.body.id}`).send({
      quarto_id: quarto.id,
      cliente_id: cliente.id,
      checkin: '2026-12-01',
      checkout: '2026-12-03',
    });

    expect(resposta.status).toBe(400);
    expect(resposta.body.status).toBe('error');
    expect(resposta.body.message).toMatch(/limite numérico seguro/i);
  });

  it('POST /pagamentos retorna 400 quando soma dos pagamentos ultrapassa MAX_SAFE_INTEGER', async () => {
    const { cliente, quarto } = await criarClienteEQuartoExtremo();
    const reserva = await request(app).post('/reservas').send({
      quarto_id: quarto.id,
      cliente_id: cliente.id,
      checkin: '2026-12-01',
      checkout: '2026-12-02',
    });

    const pag1 = await request(app).post('/pagamentos').send({
      reserva_id: reserva.body.id,
      valor_centavos: 1000,
      data_pagamento: '2026-12-01',
      metodo: 'pix',
    });
    expect(pag1.status).toBe(201);

    const pag2 = await request(app).post('/pagamentos').send({
      reserva_id: reserva.body.id,
      valor_centavos: Number.MAX_SAFE_INTEGER,
      data_pagamento: '2026-12-01',
      metodo: 'pix',
    });

    expect(pag2.status).toBe(400);
    expect(pag2.body.status).toBe('error');
    expect(pag2.body.message).toMatch(/limite numérico seguro/i);
  });
});

describe('Fase 1 — Parte C: Limites máximos dos campos textuais', () => {
  beforeEach(() => {
    closeDatabase();
    runMigrations(getDatabase());
  });

  afterAll(() => {
    closeDatabase();
  });

  describe('Cliente — nome (máx. 150), telefone (máx. 30), email (máx. 254)', () => {
    it('aceita dados válidos normais e valores exatamente no limite (150, 30 e 254 caracteres)', async () => {
      const nomeNoLimite = 'A'.repeat(150);
      const telefoneNoLimite = '9'.repeat(30);
      const emailNoLimite = gerarEmailComTamanho(254);

      const resValido = await request(app).post('/clientes').send({
        nome: 'Maria Silva',
        cpf: CPFS_VALIDOS.MARIA,
        telefone: '(48) 99999-0000',
        email: 'maria@exemplo.com',
      });
      expect(resValido.status).toBe(201);

      const resNoLimite = await request(app).post('/clientes').send({
        nome: `  ${nomeNoLimite}  `,
        cpf: CPFS_VALIDOS.JOAO,
        telefone: `  ${telefoneNoLimite}  `,
        email: `  ${emailNoLimite}  `,
      });
      expect(resNoLimite.status).toBe(201);
      expect(resNoLimite.body.nome).toBe(nomeNoLimite);
      expect(resNoLimite.body.telefone).toBe(telefoneNoLimite);
      expect(resNoLimite.body.email).toBe(emailNoLimite);
    });

    it('rejeita com 400 nome com 151 caracteres no POST e no PUT', async () => {
      const postRes = await request(app).post('/clientes').send({
        nome: 'A'.repeat(151),
        cpf: CPFS_VALIDOS.MARIA,
      });
      expect(postRes.status).toBe(400);
      expect(postRes.body).toEqual({
        status: 'error',
        message: 'O campo "nome" deve ter no máximo 150 caracteres',
      });

      const criado = await request(app).post('/clientes').send({
        nome: 'Maria',
        cpf: CPFS_VALIDOS.MARIA,
      });
      const putRes = await request(app).put(`/clientes/${criado.body.id}`).send({
        nome: 'B'.repeat(151),
        cpf: CPFS_VALIDOS.MARIA,
      });
      expect(putRes.status).toBe(400);
      expect(putRes.body.message).toBe('O campo "nome" deve ter no máximo 150 caracteres');
    });

    it('rejeita com 400 telefone com 31 caracteres e email com 255 caracteres', async () => {
      const resTel = await request(app).post('/clientes').send({
        nome: 'Maria',
        cpf: CPFS_VALIDOS.MARIA,
        telefone: '9'.repeat(31),
      });
      expect(resTel.status).toBe(400);
      expect(resTel.body).toEqual({
        status: 'error',
        message: 'O campo "telefone" deve ter no máximo 30 caracteres',
      });

      const resEmail = await request(app).post('/clientes').send({
        nome: 'Maria',
        cpf: CPFS_VALIDOS.MARIA,
        email: gerarEmailComTamanho(255),
      });
      expect(resEmail.status).toBe(400);
      expect(resEmail.body).toEqual({
        status: 'error',
        message: 'O campo "email" deve ter no máximo 254 caracteres',
      });
    });

    it('rejeita com 400 campos vazios e inválidos em clientes', async () => {
      const resNomeVazio = await request(app).post('/clientes').send({
        nome: '   ',
        cpf: CPFS_VALIDOS.MARIA,
      });
      expect(resNomeVazio.status).toBe(400);

      const resTelVazio = await request(app).post('/clientes').send({
        nome: 'Maria',
        cpf: CPFS_VALIDOS.MARIA,
        telefone: '   ',
      });
      expect(resTelVazio.status).toBe(400);

      const resEmailInvalido = await request(app).post('/clientes').send({
        nome: 'Maria',
        cpf: CPFS_VALIDOS.MARIA,
        email: 'email-sem-arroba',
      });
      expect(resEmailInvalido.status).toBe(400);

      const resTelInvalido = await request(app).post('/clientes').send({
        nome: 'Maria',
        cpf: CPFS_VALIDOS.MARIA,
        telefone: 48999990000,
      });
      expect(resTelInvalido.status).toBe(400);
    });
  });

  describe('Quarto — tipo (máx. 60)', () => {
    it('aceita tipo válido normal e exatamente no limite de 60 caracteres', async () => {
      const tipoNoLimite = 'S'.repeat(60);

      const resValido = await request(app).post('/quartos').send({
        numero: 101,
        tipo: 'suite',
        status: 'disponivel',
        valor_diaria_centavos: 20000,
      });
      expect(resValido.status).toBe(201);

      const resNoLimite = await request(app).post('/quartos').send({
        numero: 102,
        tipo: `  ${tipoNoLimite}  `,
        status: 'disponivel',
        valor_diaria_centavos: 25000,
      });
      expect(resNoLimite.status).toBe(201);
      expect(resNoLimite.body.tipo).toBe(tipoNoLimite);
    });

    it('rejeita com 400 tipo com 61 caracteres no POST e no PUT', async () => {
      const postRes = await request(app).post('/quartos').send({
        numero: 101,
        tipo: 'S'.repeat(61),
        status: 'disponivel',
        valor_diaria_centavos: 20000,
      });
      expect(postRes.status).toBe(400);
      expect(postRes.body).toEqual({
        status: 'error',
        message: 'O campo "tipo" deve ter no máximo 60 caracteres',
      });

      const criado = await request(app).post('/quartos').send({
        numero: 101,
        tipo: 'casal',
        status: 'disponivel',
        valor_diaria_centavos: 20000,
      });
      const putRes = await request(app).put(`/quartos/${criado.body.id}`).send({
        numero: 101,
        tipo: 'T'.repeat(61),
        status: 'disponivel',
        valor_diaria_centavos: 20000,
      });
      expect(putRes.status).toBe(400);
      expect(putRes.body.message).toBe('O campo "tipo" deve ter no máximo 60 caracteres');
    });

    it('rejeita com 400 tipo vazio e tipo inválido', async () => {
      const resVazio = await request(app).post('/quartos').send({
        numero: 101,
        tipo: '   ',
        status: 'disponivel',
        valor_diaria_centavos: 20000,
      });
      expect(resVazio.status).toBe(400);

      const resInvalido = await request(app).post('/quartos').send({
        numero: 101,
        tipo: 12345,
        status: 'disponivel',
        valor_diaria_centavos: 20000,
      });
      expect(resInvalido.status).toBe(400);
    });
  });
});
