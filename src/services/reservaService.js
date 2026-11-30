const reservaModel = require('../models/reservaModel');
const AppError = require('../utils/AppError');

const STATUS_VALIDOS = ['pendente', 'confirmada', 'cancelada', 'concluida'];
const PADRAO_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

const CODIGO_FOREIGN_KEY = 'SQLITE_CONSTRAINT_FOREIGNKEY';

const MSG_COM_PAGAMENTOS = 'Não é possível excluir a reserva pois existem pagamentos vinculados a ela';
const MSG_QUARTO_MANUTENCAO = 'O quarto está em manutenção e não pode receber ou confirmar reservas';
const MSG_CONFLITO_DATAS = 'Já existe uma reserva ativa para este quarto no período informado';

/**
 * Converte qualquer erro lançado pelo Model em um AppError seguro.
 * - AppError (ex.: erros de validação do próprio serviço) é preservado.
 * - Violações de FOREIGN KEY (corridas entre verificação e gravação) viram 409.
 * - Qualquer outro erro vira 500 genérico, sem expor mensagens internas do SQLite;
 *   o erro original fica em `cause` para o log do middleware global.
 */
function traduzirErro(err, mensagemForeignKey = MSG_COM_PAGAMENTOS) {
  if (err instanceof AppError) return err;

  if (err && err.code === CODIGO_FOREIGN_KEY) {
    return new AppError(mensagemForeignKey, 409);
  }

  const erro = new AppError('Erro interno do servidor', 500);
  erro.cause = err;
  return erro;
}

/** Executa `fn` garantindo que somente AppError seguros saiam do serviço. */
function executar(fn, mensagemForeignKey) {
  try {
    return fn();
  } catch (err) {
    throw traduzirErro(err, mensagemForeignKey);
  }
}

/**
 * Valida o identificador recebido (número inteiro positivo ou string apenas com dígitos).
 * @returns {number}
 */
function validarId(id) {
  const valor = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;

  if (!Number.isSafeInteger(valor) || valor <= 0) {
    throw new AppError('ID da reserva inválido: informe um inteiro positivo', 400);
  }

  return valor;
}

function validarInteiroPositivo(valor, campo) {
  if (valor === undefined || valor === null) {
    throw new AppError(`O campo "${campo}" é obrigatório`, 400);
  }

  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor <= 0) {
    throw new AppError(`O campo "${campo}" deve ser um número inteiro positivo`, 400);
  }

  return valor;
}

function validarValorTotalCentavos(valor) {
  if (valor === undefined || valor === null) {
    throw new AppError('O campo "valor_total_centavos" é obrigatório', 400);
  }

  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < 0) {
    throw new AppError('O campo "valor_total_centavos" deve ser um número inteiro maior ou igual a zero', 400);
  }

  return valor;
}

function validarDataIso(valor, campo) {
  if (valor === undefined || valor === null) {
    throw new AppError(`O campo "${campo}" é obrigatório`, 400);
  }

  if (typeof valor !== 'string' || !PADRAO_DATA_ISO.test(valor)) {
    throw new AppError(`O campo "${campo}" deve estar no formato YYYY-MM-DD e ser uma data válida`, 400);
  }

  const [ano, mes, dia] = valor.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));

  if (
    Number.isNaN(data.getTime()) ||
    data.getUTCFullYear() !== ano ||
    data.getUTCMonth() !== mes - 1 ||
    data.getUTCDate() !== dia
  ) {
    throw new AppError(`O campo "${campo}" deve estar no formato YYYY-MM-DD e ser uma data válida`, 400);
  }

  return valor;
}

/**
 * Valida os campos obrigatórios da reserva e devolve um objeto limpo
 * (campos desconhecidos são descartados).
 */
function validarDadosReserva(dados) {
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new AppError('Corpo da requisição inválido: informe os dados da reserva', 400);
  }

  const quartoId = validarInteiroPositivo(dados.quarto_id, 'quarto_id');
  const clienteId = validarInteiroPositivo(dados.cliente_id, 'cliente_id');
  const checkin = validarDataIso(dados.checkin, 'checkin');
  const checkout = validarDataIso(dados.checkout, 'checkout');

  if (checkout <= checkin) {
    throw new AppError('A data de checkout deve ser posterior à data de checkin', 400);
  }

  const valorTotalCentavos = validarValorTotalCentavos(dados.valor_total_centavos);

  if (dados.status === undefined || dados.status === null) {
    throw new AppError('O campo "status" é obrigatório', 400);
  }
  if (!STATUS_VALIDOS.includes(dados.status)) {
    throw new AppError(`O campo "status" deve ser um destes valores: ${STATUS_VALIDOS.join(', ')}`, 400);
  }

  return {
    quarto_id: quartoId,
    cliente_id: clienteId,
    checkin,
    checkout,
    valor_total_centavos: valorTotalCentavos,
    status: dados.status,
  };
}

function verificarEntidadesEDisponibilidade(reserva, ignorarReservaId = null, exigirQuartoDisponivel = true) {
  const quarto = reservaModel.findQuartoById(reserva.quarto_id);
  if (!quarto) {
    throw new AppError('Quarto não encontrado', 404);
  }

  const cliente = reservaModel.findClienteById(reserva.cliente_id);
  if (!cliente) {
    throw new AppError('Cliente não encontrado', 404);
  }

  if (exigirQuartoDisponivel && quarto.status === 'manutencao') {
    throw new AppError(MSG_QUARTO_MANUTENCAO, 409);
  }

  if (reserva.status !== 'cancelada') {
    const conflito = reservaModel.findConflitoDatas(
      reserva.quarto_id,
      reserva.checkin,
      reserva.checkout,
      ignorarReservaId
    );
    if (conflito) {
      throw new AppError(MSG_CONFLITO_DATAS, 409);
    }
  }
}

/**
 * Lista todas as reservas.
 * @returns {Array<object>}
 */
function listar() {
  return executar(() => reservaModel.findAll());
}

/**
 * Busca uma reserva pelo ID.
 * @throws {AppError} 400 para ID inválido; 404 se a reserva não existir.
 */
function buscarPorId(id) {
  const idValido = validarId(id);

  return executar(() => {
    const reserva = reservaModel.findById(idValido);
    if (!reserva) {
      throw new AppError('Reserva não encontrada', 404);
    }
    return reserva;
  });
}

/**
 * Cria uma reserva após validar os dados, existência de quarto/cliente,
 * status do quarto e ausência de conflito de datas.
 */
function criar(dados) {
  const reserva = validarDadosReserva(dados);

  return executar(() => {
    verificarEntidadesEDisponibilidade(reserva, null, true);
    return reservaModel.create(reserva);
  }, 'Quarto ou cliente referenciado não existe');
}

/**
 * Atualização completa (PUT): exige os seis campos.
 * Ignora a própria reserva ao checar conflito de datas.
 */
function atualizar(id, dados) {
  const idValido = validarId(id);
  const reserva = validarDadosReserva(dados);

  return executar(() => {
    if (!reservaModel.findById(idValido)) {
      throw new AppError('Reserva não encontrada', 404);
    }

    verificarEntidadesEDisponibilidade(reserva, idValido, reserva.status !== 'cancelada');

    const atualizada = reservaModel.update(idValido, reserva);
    if (!atualizada) {
      throw new AppError('Reserva não encontrada', 404);
    }

    return atualizada;
  }, 'Quarto ou cliente referenciado não existe');
}

/**
 * Realiza check-in (transiciona status para 'confirmada').
 */
function realizarCheckin(id) {
  const idValido = validarId(id);

  return executar(() => {
    const reserva = reservaModel.findById(idValido);
    if (!reserva) {
      throw new AppError('Reserva não encontrada', 404);
    }
    if (reserva.status === 'cancelada') {
      throw new AppError('Não é possível realizar check-in de uma reserva cancelada', 409);
    }
    if (reserva.status === 'concluida') {
      throw new AppError('Não é possível realizar check-in de uma reserva já concluída', 409);
    }

    const quarto = reservaModel.findQuartoById(reserva.quarto_id);
    if (!quarto) {
      throw new AppError('Quarto não encontrado', 404);
    }
    if (quarto.status === 'manutencao') {
      throw new AppError(MSG_QUARTO_MANUTENCAO, 409);
    }

    const conflito = reservaModel.findConflitoDatas(reserva.quarto_id, reserva.checkin, reserva.checkout, idValido);
    if (conflito) {
      throw new AppError(MSG_CONFLITO_DATAS, 409);
    }

    const atualizada = reservaModel.update(idValido, { status: 'confirmada' });
    if (!atualizada) {
      throw new AppError('Reserva não encontrada', 404);
    }
    return atualizada;
  });
}

/**
 * Realiza check-out (transiciona status para 'concluida').
 * Bloqueia check-out direto de reserva cancelada (409).
 */
function realizarCheckout(id) {
  const idValido = validarId(id);

  return executar(() => {
    const reserva = reservaModel.findById(idValido);
    if (!reserva) {
      throw new AppError('Reserva não encontrada', 404);
    }
    if (reserva.status === 'cancelada') {
      throw new AppError('Não é possível realizar check-out de uma reserva cancelada', 409);
    }

    const atualizada = reservaModel.update(idValido, { status: 'concluida' });
    if (!atualizada) {
      throw new AppError('Reserva não encontrada', 404);
    }
    return atualizada;
  });
}

/**
 * Cancela uma reserva (transiciona status para 'cancelada').
 */
function cancelar(id) {
  const idValido = validarId(id);

  return executar(() => {
    const reserva = reservaModel.findById(idValido);
    if (!reserva) {
      throw new AppError('Reserva não encontrada', 404);
    }
    if (reserva.status === 'concluida') {
      throw new AppError('Não é possível cancelar uma reserva já concluída', 409);
    }

    const atualizada = reservaModel.update(idValido, { status: 'cancelada' });
    if (!atualizada) {
      throw new AppError('Reserva não encontrada', 404);
    }
    return atualizada;
  });
}

/**
 * Exclui uma reserva. Bloqueia (409) se existir qualquer pagamento vinculado.
 */
function excluir(id) {
  const idValido = validarId(id);

  executar(() => {
    if (!reservaModel.findById(idValido)) {
      throw new AppError('Reserva não encontrada', 404);
    }

    if (reservaModel.hasPagamentos(idValido)) {
      throw new AppError(MSG_COM_PAGAMENTOS, 409);
    }

    if (!reservaModel.remove(idValido)) {
      throw new AppError('Reserva não encontrada', 404);
    }
  });
}

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  realizarCheckin,
  realizarCheckout,
  cancelar,
  excluir,
};
