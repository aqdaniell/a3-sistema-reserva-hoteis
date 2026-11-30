const { getDatabase } = require('../database/connection');

const COLUNAS = ['nome', 'cpf', 'telefone', 'email'];

/**
 * Lista todos os clientes, ordenados por ID.
 *
 * @returns {Array<object>}
 */
function findAll() {
  return getDatabase().prepare('SELECT * FROM clientes ORDER BY id').all();
}

/**
 * @param {number} id
 * @returns {object|null} O cliente ou null caso não exista.
 */
function findById(id) {
  return getDatabase().prepare('SELECT * FROM clientes WHERE id = ?').get(id) ?? null;
}

/**
 * @param {string} cpf
 * @returns {object|null} O cliente ou null caso não exista.
 */
function findByCpf(cpf) {
  return getDatabase().prepare('SELECT * FROM clientes WHERE cpf = ?').get(cpf) ?? null;
}

/**
 * Insere um cliente. Violações de constraints do banco são propagadas.
 *
 * @param {{nome: string, cpf: string, telefone?: string|null, email?: string|null}} data
 * @returns {object} O cliente criado.
 */
function create(data) {
  const db = getDatabase();
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO clientes (nome, cpf, telefone, email)
       VALUES (@nome, @cpf, @telefone, @email)`
    )
    .run({
      nome: data.nome,
      cpf: data.cpf,
      telefone: data.telefone ?? null,
      email: data.email ?? null,
    });

  return findById(lastInsertRowid);
}

/**
 * Atualiza apenas as colunas informadas em `data` (nome, cpf, telefone, email).
 * Campos desconhecidos são ignorados. Violações de constraints do banco são propagadas.
 *
 * @param {number} id
 * @param {object} data
 * @returns {object|null} O cliente atualizado ou null caso não exista.
 */
function update(id, data) {
  const colunas = COLUNAS.filter((coluna) => data[coluna] !== undefined);

  if (colunas.length > 0) {
    // Os nomes das colunas vêm da lista fixa COLUNAS; os valores são parametrizados.
    const sets = colunas.map((coluna) => `${coluna} = @${coluna}`).join(', ');
    const params = { id };
    for (const coluna of colunas) params[coluna] = data[coluna];

    const { changes } = getDatabase().prepare(`UPDATE clientes SET ${sets} WHERE id = @id`).run(params);
    if (changes === 0) return null;
  }

  return findById(id);
}

/**
 * Exclui um cliente. Violações de chave estrangeira são propagadas.
 *
 * @param {number} id
 * @returns {boolean} true se um registro foi excluído; false se não existia.
 */
function remove(id) {
  return getDatabase().prepare('DELETE FROM clientes WHERE id = ?').run(id).changes > 0;
}

/**
 * @param {number} id
 * @returns {boolean} true se existir ao menos uma reserva vinculada ao cliente.
 */
function hasReservas(id) {
  return getDatabase().prepare('SELECT 1 FROM reservas WHERE cliente_id = ? LIMIT 1').get(id) !== undefined;
}

module.exports = {
  findAll,
  findById,
  findByCpf,
  create,
  update,
  remove,
  hasReservas,
};
