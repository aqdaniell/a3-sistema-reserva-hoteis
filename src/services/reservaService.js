const reservaModel = require('../models/reservaModel');
const AppError = require('../utils/AppError');

const PADRAO_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

const CODIGO_FOREIGN_KEY = 'SQLITE_CONSTRAINT_FOREIGNKEY';

const MSG_COM_PAGAMENTOS = 'Não é possível excluir a reserva pois existem pagamentos vinculados a ela';
const MSG_CANCELAR_COM_PAGAMENTOS = 'Não é possível cancelar a reserva pois existem pagamentos vinculados a ela';
const MSG_QUARTO_MANUTENCAO = 'O quarto está em manutenção e não pode receber ou confirmar reservas';
const MSG_CONFLITO_DATAS = 'Já existe uma reserva ativa para este quarto no período informado';
const MSG_VALOR_INFERIOR_PAGO = 'O novo valor total da reserva não pode ser inferior ao total já pago';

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

function calcularValorTotalCentavos(valorDiariaCentavos, checkin, checkout) {
  const [anoIn, mesIn, diaIn] = checkin.split('-').map(Number);
  const [anoOut, mesOut, diaOut] = checkout.split('-').map(Number);
  const noites = (Date.UTC(anoOut, mesOut - 1, diaOut) - Date.UTC(anoIn, mesIn - 1, diaIn)) / MS_POR_DIA;

  if (!Number.isSafeInteger(valorDiariaCentavos) || !Number.isSafeInteger(noites) || noites <= 0) {
    throw new AppError('O valor total da reserva excede o limite numérico seguro permitido', 400);
  }

  const total = valorDiariaCentavos * noites;
  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new AppError('O valor total da reserva excede o limite numérico seguro permitido', 400);
  }

  return total;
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
 * Valida os campos obrigatórios da reserva e devolve um objeto limpo.
 * Rejeita explicitamente `valor_total_centavos` e `status` quando enviados pelo cliente.
 */
function validarDadosReserva(dados) {
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new AppError('Corpo da requisição inválido: informe os dados da reserva', 400);
  }

  if (dados.valor_total_centavos !== undefined) {
    throw new AppError('O campo "valor_total_centavos" é calculado automaticamente e não deve ser informado', 400);
  }

  if (dados.status !== undefined) {
    throw new AppError('O campo "status" não deve ser informado nesta operação; utilize as rotas de transição de status', 400);
  }

  const quartoId = validarInteiroPositivo(dados.quarto_id, 'quarto_id');
  const clienteId = validarInteiroPositivo(dados.cliente_id, 'cliente_id');
  const checkin = validarDataIso(dados.checkin, 'checkin');
  const checkout = validarDataIso(dados.checkout, 'checkout');

  if (checkout <= checkin) {
    throw new AppError('A data de checkout deve ser posterior à data de checkin', 400);
  }

  return {
    quarto_id: quartoId,
    cliente_id: clienteId,
    checkin,
    checkout,
  };
}

function verificarEntidadesEDisponibilidade(reserva, ignorarReservaId = null) {
  const quarto = reservaModel.findQuartoById(reserva.quarto_id);
  if (!quarto) {
    throw new AppError('Quarto não encontrado', 404);
  }

  const cliente = reservaModel.findClienteById(reserva.cliente_id);
  if (!cliente) {
    throw new AppError('Cliente não encontrado', 404);
  }

  if (quarto.status === 'manutencao') {
    throw new AppError(MSG_QUARTO_MANUTENCAO, 409);
  }

  const conflito = reservaModel.findConflitoDatas(
    reserva.quarto_id,
    reserva.checkin,
    reserva.checkout,
    ignorarReservaId
  );
  if (conflito) {
    throw new AppError(MSG_CONFLITO_DATAS, 409);
  }

  return quarto;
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
 * O valor total é calculado automaticamente e toda reserva nasce como 'pendente'.
 */
function criar(dados) {
  const reserva = validarDadosReserva(dados);

  return executar(() => {
    const quarto = verificarEntidadesEDisponibilidade(reserva, null);
    const valorTotalCentavos = calcularValorTotalCentavos(
      quarto.valor_diaria_centavos,
      reserva.checkin,
      reserva.checkout
    );

    return reservaModel.create({
      ...reserva,
      valor_total_centavos: valorTotalCentavos,
      status: 'pendente',
    });
  }, 'Quarto ou cliente referenciado não existe');
}

/**
 * Atualização de dados cadastrais (PUT): não altera status.
 * Preserva o valor original quando quarto_id, checkin e checkout não mudam;
 * recalcula quando algum deles muda e bloqueia (409) se ficar abaixo do total já pago.
 */
function atualizar(id, dados) {
  const idValido = validarId(id);
  const reserva = validarDadosReserva(dados);

  return executar(() => {
    const existente = reservaModel.findById(idValido);
    if (!existente) {
      throw new AppError('Reserva não encontrada', 404);
    }

    if (existente.status === 'cancelada' || existente.status === 'concluida') {
      throw new AppError('Não é possível editar uma reserva cancelada ou concluída', 409);
    }

    const quarto = verificarEntidadesEDisponibilidade(reserva, idValido);

    const alterouCalculo =
      reserva.quarto_id !== existente.quarto_id ||
      reserva.checkin !== existente.checkin ||
      reserva.checkout !== existente.checkout;

    const valorTotalCentavos = alterouCalculo
      ? calcularValorTotalCentavos(quarto.valor_diaria_centavos, reserva.checkin, reserva.checkout)
      : existente.valor_total_centavos;

    if (alterouCalculo) {
      const totalPago = reservaModel.sumPagamentosByReservaId(idValido);
      if (valorTotalCentavos < totalPago) {
        throw new AppError(MSG_VALOR_INFERIOR_PAGO, 409);
      }
    }

    const atualizada = reservaModel.update(idValido, {
      ...reserva,
      valor_total_centavos: valorTotalCentavos,
    });
    if (!atualizada) {
      throw new AppError('Reserva não encontrada', 404);
    }

    return atualizada;
  }, 'Quarto ou cliente referenciado não existe');
}

/**
 * Realiza check-in (transiciona status exclusivamente de 'pendente' para 'confirmada').
 */
function realizarCheckin(id) {
  const idValido = validarId(id);

  return executar(() => {
    const reserva = reservaModel.findById(idValido);
    if (!reserva) {
      throw new AppError('Reserva não encontrada', 404);
    }
    if (reserva.status === 'confirmada') {
      throw new AppError('O check-in desta reserva já foi realizado', 409);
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
 * Realiza check-out (transiciona status exclusivamente de 'confirmada' para 'concluida').
 */
function realizarCheckout(id) {
  const idValido = validarId(id);

  return executar(() => {
    const reserva = reservaModel.findById(idValido);
    if (!reserva) {
      throw new AppError('Reserva não encontrada', 404);
    }
    if (reserva.status === 'pendente') {
      throw new AppError('Não é possível realizar check-out sem antes realizar o check-in', 409);
    }
    if (reserva.status === 'cancelada') {
      throw new AppError('Não é possível realizar check-out de uma reserva cancelada', 409);
    }
    if (reserva.status === 'concluida') {
      throw new AppError('O check-out desta reserva já foi realizado', 409);
    }

    const atualizada = reservaModel.update(idValido, { status: 'concluida' });
    if (!atualizada) {
      throw new AppError('Reserva não encontrada', 404);
    }
    return atualizada;
  });
}

/**
 * Cancela uma reserva (transiciona de 'pendente' ou 'confirmada' para 'cancelada').
 * Bloqueia (409) se já estiver cancelada, concluída ou possuir pagamentos registrados.
 */
function cancelar(id) {
  const idValido = validarId(id);

  return executar(() => {
    const reserva = reservaModel.findById(idValido);
    if (!reserva) {
      throw new AppError('Reserva não encontrada', 404);
    }
    if (reserva.status === 'cancelada') {
      throw new AppError('A reserva já está cancelada', 409);
    }
    if (reserva.status === 'concluida') {
      throw new AppError('Não é possível cancelar uma reserva já concluída', 409);
    }
    if (reservaModel.hasPagamentos(idValido)) {
      throw new AppError(MSG_CANCELAR_COM_PAGAMENTOS, 409);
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
