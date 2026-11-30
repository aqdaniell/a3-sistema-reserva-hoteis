const { getDatabase } = require('../database/connection');

const COLUNAS = ['reserva_id', 'valor_centavos', 'data_pagamento', 'metodo'];

/**
 * Lista todos os pagamentos, ordenados por ID.
 *
 * @returns {Array<object>}
 */
function findAll() {
  return getDatabase().prepare('SELECT * FROM pagamentos ORDER BY id').all();
}

/**
 * @param {number} id
 * @returns {object|null} O pagamento ou null caso não exista.
 */
function findById(id) {
  return getDatabase().prepare('SELECT * FROM pagamentos WHERE id = ?').get(id) ?? null;
}

/**
 * @param {number} reservaId
 * @returns {Array<object>} Os pagamentos vinculados à reserva, ordenados por ID.
 */
function findByReservaId(reservaId) {
  return getDatabase().prepare('SELECT * FROM pagamentos WHERE reserva_id = ? ORDER BY id').all(reservaId);
}

/**
 * @param {number} reservaId
 * @returns {object|null} A reserva ou null caso não exista.
 */
function findReservaById(reservaId) {
  return getDatabase().prepare('SELECT * FROM reservas WHERE id = ?').get(reservaId) ?? null;
}

/**
 * Insere um pagamento. Valores monetários permanecem em centavos.
 * Violações de constraints do banco são propagadas.
 *
 * @param {{reserva_id: number, valor_centavos: number, data_pagamento: string, metodo: string}} data
 * @returns {object} O pagamento criado.
 */
function create(data) {
  const db = getDatabase();
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO pagamentos (reserva_id, valor_centavos, data_pagamento, metodo)
       VALUES (@reserva_id, @valor_centavos, @data_pagamento, @metodo)`
    )
    .run({
      reserva_id: data.reserva_id,
      valor_centavos: data.valor_centavos,
      data_pagamento: data.data_pagamento,
      metodo: data.metodo,
    });

  return findById(lastInsertRowid);
}

/**
 * Atualiza apenas as colunas informadas em data. Campos desconhecidos são ignorados.
 * Violações de constraints do banco são propagadas.
 *
 * @param {number} id
 * @param {object} data
 * @returns {object|null} O pagamento atualizado ou null caso não exista.
 */
function update(id, data) {
  const colunas = COLUNAS.filter((coluna) => data[coluna] !== undefined);

  if (colunas.length > 0) {
    // Os nomes das colunas vêm da lista fixa COLUNAS; os valores são parametrizados.
    const sets = colunas.map((coluna) => `${coluna} = @${coluna}`).join(', ');
    const params = { id };
    for (const coluna of colunas) params[coluna] = data[coluna];

    const { changes } = getDatabase().prepare(`UPDATE pagamentos SET ${sets} WHERE id = @id`).run(params);
    if (changes === 0) return null;
  }

  return findById(id);
}

/**
 * Exclui um pagamento. Violações de chave estrangeira são propagadas.
 *
 * @param {number} id
 * @returns {boolean} true se um registro foi excluído; false se não existia.
 */
function remove(id) {
  return getDatabase().prepare('DELETE FROM pagamentos WHERE id = ?').run(id).changes > 0;
}

module.exports = {
  findAll,
  findById,
  findByReservaId,
  findReservaById,
  create,
  update,
  remove,
};
