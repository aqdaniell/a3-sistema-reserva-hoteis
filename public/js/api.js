/**
 * Erro padronizado retornado pela API REST ou por falha de rede.
 */
export class ApiError extends Error {
  constructor(message, status = 0, payload = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function parseResponseBody(response) {
  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }

  const text = await response.text();
  return text || null;
}

/**
 * Executa uma requisição HTTP via fetch contra a API na mesma origem.
 *
 * @param {string} path Caminho da rota (ex.: '/quartos', '/reservas/1/checkin').
 * @param {object} [options]
 * @param {string} [options.method='GET']
 * @param {object} [options.body]
 * @param {AbortSignal} [options.signal]
 */
export async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' };
  const fetchOptions = { method, headers, signal };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, fetchOptions);
  } catch (err) {
    throw new ApiError('Não foi possível conectar ao servidor. Verifique se a API está em execução.', 0, err);
  }

  const data = await parseResponseBody(response);

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && typeof data.message === 'string' && data.message.trim()
        ? data.message
        : `Erro na requisição (HTTP ${response.status})`;
    throw new ApiError(message, response.status, data);
  }

  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  health: (options) => request('/health', { ...options, method: 'GET' }),
};
