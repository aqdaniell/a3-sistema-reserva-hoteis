const { ApiError, request, api } = require('../../public/js/api');

function criarRespostaMock({ status = 200, ok = status >= 200 && status < 300, contentType = 'application/json', jsonData, textData = '' } = {}) {
  return {
    status,
    ok,
    headers: {
      get: (nome) => (nome.toLowerCase() === 'content-type' ? contentType : null),
    },
    json: jest.fn(async () => {
      if (jsonData instanceof Error) throw jsonData;
      return jsonData;
    }),
    text: jest.fn(async () => textData),
  };
}

describe('public/js/api', () => {
  let fetchSpy;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('GET retorna JSON desserializado sem enviar Content-Type nem body', async () => {
    const quartos = [{ id: 1, numero: 101 }];
    fetchSpy.mockResolvedValueOnce(criarRespostaMock({ status: 200, jsonData: quartos }));

    const resultado = await api.get('/quartos');

    expect(resultado).toEqual(quartos);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('/quartos', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: undefined,
    });
  });

  it('POST envia Content-Type application/json e corpo serializado', async () => {
    const payload = { numero: 101, tipo: 'solteiro', status: 'disponivel', valor_diaria_centavos: 15000 };
    fetchSpy.mockResolvedValueOnce(criarRespostaMock({ status: 201, jsonData: { id: 1, ...payload } }));

    const resultado = await api.post('/quartos', payload);

    expect(resultado).toEqual({ id: 1, ...payload });
    expect(fetchSpy).toHaveBeenCalledWith('/quartos', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: undefined,
    });
  });

  it('DELETE com HTTP 204 retorna null sem tentar ler corpo', async () => {
    const mockRes = criarRespostaMock({ status: 204, ok: true, contentType: '' });
    fetchSpy.mockResolvedValueOnce(mockRes);

    const resultado = await api.delete('/quartos/1');

    expect(resultado).toBeNull();
    expect(mockRes.json).not.toHaveBeenCalled();
    expect(mockRes.text).not.toHaveBeenCalled();
  });

  it('PUT, PATCH e health encaminham método e caminho corretos', async () => {
    fetchSpy
      .mockResolvedValueOnce(criarRespostaMock({ status: 200, jsonData: { id: 1 } }))
      .mockResolvedValueOnce(criarRespostaMock({ status: 200, jsonData: { status: 'confirmada' } }))
      .mockResolvedValueOnce(criarRespostaMock({ status: 200, jsonData: { status: 'ok' } }));

    await api.put('/quartos/1', { numero: 102 });
    await api.patch('/reservas/1/checkin');
    const health = await api.health();

    expect(fetchSpy).toHaveBeenNthCalledWith(1, '/quartos/1', expect.objectContaining({ method: 'PUT' }));
    expect(fetchSpy).toHaveBeenNthCalledWith(2, '/reservas/1/checkin', expect.objectContaining({ method: 'PATCH' }));
    expect(fetchSpy).toHaveBeenNthCalledWith(3, '/health', expect.objectContaining({ method: 'GET' }));
    expect(health).toEqual({ status: 'ok' });
  });

  it('repassa AbortSignal para fetch', async () => {
    const controller = new AbortController();
    fetchSpy.mockResolvedValueOnce(criarRespostaMock({ status: 200, jsonData: [] }));

    await request('/clientes', { signal: controller.signal });

    expect(fetchSpy).toHaveBeenCalledWith('/clientes', expect.objectContaining({ signal: controller.signal }));
  });

  it('lança ApiError com a mensagem da API quando resposta não é ok', async () => {
    const payloadErro = { status: 'error', message: 'Quarto possui reservas vinculadas' };
    fetchSpy.mockResolvedValueOnce(criarRespostaMock({ status: 409, ok: false, jsonData: payloadErro }));

    await expect(api.delete('/quartos/1')).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'Quarto possui reservas vinculadas',
      payload: payloadErro,
    });
  });

  it('usa mensagem fallback HTTP quando erro não traz JSON válido ou message', async () => {
    fetchSpy.mockResolvedValueOnce(
      criarRespostaMock({ status: 502, ok: false, contentType: 'text/plain', textData: 'Bad Gateway' })
    );

    try {
      await api.get('/quartos');
      throw new Error('Era esperado lançar ApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(502);
      expect(err.message).toBe('Erro na requisição (HTTP 502)');
    }
  });

  it('trata JSON inválido no corpo de erro sem quebrar o parser', async () => {
    fetchSpy.mockResolvedValueOnce(
      criarRespostaMock({ status: 500, ok: false, jsonData: new SyntaxError('JSON quebrado') })
    );

    await expect(api.get('/quartos')).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      message: 'Erro na requisição (HTTP 500)',
      payload: null,
    });
  });

  it('converte falha de rede do fetch em ApiError com status 0', async () => {
    const erroRede = new TypeError('Failed to fetch');
    fetchSpy.mockRejectedValueOnce(erroRede);

    try {
      await api.get('/health');
      throw new Error('Era esperado lançar ApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(0);
      expect(err.message).toMatch(/Não foi possível conectar ao servidor/);
      expect(err.payload).toBe(erroRede);
    }
  });
});
