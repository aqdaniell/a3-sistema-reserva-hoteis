const { getDatabase } = require('../database/connection');

const COLUNAS = ['quarto_id', 'cliente_id', 'checkin', 'checkout', 'valor_total_centavos', 'status'];

/**
 * Lista todas as reservas, ordenadas por ID.
 *
 * @returns {Array<object>}
 */
function findAll() {
  return getDatabase().prepare('SELECT * FROM reservas ORDER BY id').all();
}

/**
 * @param {number} id
 * @returns {object|null} A reserva ou null caso não exista.
 */
function findById(id) {
  return getDatabase().prepare('SELECT * FROM reservas WHERE id = ?').get(id) ?? null;
}

/**
 * Insere uma reserva. Valores monetários permanecem em centavos.
 * Violações de constraints do banco são propagadas.
 *
 * @param {{quarto_id: number, cliente_id: number, checkin: string, checkout: string, valor_total_centavos: number, status: string}} data
 * @returns {object} A reserva criada.
 */
function create(data) {
  const db = getDatabase();
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO reservas (quarto_id, cliente_id, checkin, checkout, valor_total_centavos, status)
       VALUES (@quarto_id, @cliente_id, @checkin, @checkout, @valor_total_centavos, @status)`
    )
    .run({
      quarto_id: data.quarto_id,
      cliente_id: data.cliente_id,
      checkin: data.checkin,
      checkout: data.checkout,
      valor_total_centavos: data.valor_total_centavos,
      status: data.status,
    });

  return findById(lastInsertRowid);
}

/**
 * Atualiza apenas as colunas informadas em `data` (quarto_id, cliente_id,
 * checkin, checkout, valor_total_centavos, status). Campos desconhecidos são ignorados.
 * Violações de constraints do banco são propagadas.
 *
 * @param {number} id
 * @param {object} data
 * @returns {object|null} A reserva atualizada ou null caso não exista.
 */
function update(id, data) {
  const colunas = COLUNAS.filter((coluna) => data[coluna] !== undefined);

  if (colunas.length > 0) {
    // Os nomes das colunas vêm da lista fixa COLUNAS; os valores são parametrizados.
    const sets = colunas.map((coluna) => `${coluna} = @${coluna}`).join(', ');
    const params = { id };
    for (const coluna of colunas) params[coluna] = data[coluna];

    const { changes } = getDatabase().prepare(`UPDATE reservas SET ${sets} WHERE id = @id`).run(params);
    if (changes === 0) return null;
  }

  return findById(id);
}

/**
 * Exclui uma reserva. Violações de chave estrangeira são propagadas.
 *
 * @param {number} id
 * @returns {boolean} true se um registro foi excluído; false se não existia.
 */
function remove(id) {
  return getDatabase().prepare('DELETE FROM reservas WHERE id = ?').run(id).changes > 0;
}

/**
 * @param {number} id
 * @returns {boolean} true se existir ao menos um pagamento vinculado à reserva.
 */
function hasPagamentos(id) {
  return getDatabase().prepare('SELECT 1 FROM pagamentos WHERE reserva_id = ? LIMIT 1').get(id) !== undefined;
}

/**
 * Soma o valor total (em centavos) dos pagamentos vinculados à reserva.
 *
 * @param {number} id
 * @returns {number}
 */
function sumPagamentosByReservaId(id) {
  const row = getDatabase()
    .prepare('SELECT COALESCE(SUM(valor_centavos), 0) AS total FROM pagamentos WHERE reserva_id = ?')
    .get(id);
  return row ? row.total : 0;
}

/**
 * @param {number} id
 * @returns {object|null} O quarto ou null caso não exista.
 */
function findQuartoById(id) {
  return getDatabase().prepare('SELECT * FROM quartos WHERE id = ?').get(id) ?? null;
}

/**
 * @param {number} id
 * @returns {object|null} O cliente ou null caso não exista.
 */
function findClienteById(id) {
  return getDatabase().prepare('SELECT * FROM clientes WHERE id = ?').get(id) ?? null;
}

/**
 * Detecta se existe reserva ativa (status != 'cancelada') para o mesmo quarto
 * com sobreposição no intervalo [checkin, checkout).
 *
 * @param {number} quartoId
 * @param {string} checkin
 * @param {string} checkout
 * @param {number|null} [ignorarReservaId=null]
 * @returns {object|null} A reserva conflitante ou null caso não haja conflito.
 */
function findConflitoDatas(quartoId, checkin, checkout, ignorarReservaId = null) {
  const temIgnorar = ignorarReservaId !== null && ignorarReservaId !== undefined;
  const filtroIgnorar = temIgnorar ? 'AND id != @ignorarReservaId' : '';
  const params = temIgnorar
    ? { quartoId, checkin, checkout, ignorarReservaId }
    : { quartoId, checkin, checkout };

  return (
    getDatabase()
      .prepare(
        `SELECT * FROM reservas
         WHERE quarto_id = @quartoId
           AND status != 'cancelada'
           ${filtroIgnorar}
           AND checkin < @checkout
           AND checkout > @checkin
         ORDER BY checkin, id
         LIMIT 1`
      )
      .get(params) ?? null
  );
}

module.exports = {
  findAll,
  findById,
  create,
  update,
  remove,
  hasPagamentos,
  sumPagamentosByReservaId,
  findQuartoById,
  findClienteById,
  findConflitoDatas,
};

