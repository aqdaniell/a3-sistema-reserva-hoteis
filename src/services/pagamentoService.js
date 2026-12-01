const pagamentoModel = require('../models/pagamentoModel');
const AppError = require('../utils/AppError');

const METODOS_VALIDOS = ['pix', 'dinheiro', 'cartao_credito', 'cartao_debito'];
const MSG_NAO_ENCONTRADO = 'Pagamento não encontrado';

/** Converte erros do Model em AppError seguros, preservando a causa dos erros internos. */
function traduzirErro(err) {
  if (err instanceof AppError) return err;
  if (err && err.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    return new AppError('Reserva vinculada ao pagamento não existe', 409);
  }

  const erro = new AppError('Erro interno do servidor', 500);
  erro.cause = err;
  return erro;
}

/** Executa uma operação do Model sem expor detalhes internos do banco. */
function executar(fn) {
  try {
    return fn();
  } catch (err) {
    throw traduzirErro(err);
  }
}

/** Valida ID positivo, aceitando strings de dígitos nos parâmetros de rota. */
function validarId(id) {
  const valor = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;
  if (!Number.isSafeInteger(valor) || valor <= 0) {
    throw new AppError('ID do pagamento inválido: informe um inteiro positivo', 400);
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

/** Valida os campos obrigatórios e descarta campos desconhecidos. */
function validarDadosPagamento(dados) {
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new AppError('Corpo da requisição inválido: informe os dados do pagamento', 400);
  }

  const reservaId = validarInteiroPositivo(dados.reserva_id, 'reserva_id');
  const valorCentavos = validarInteiroPositivo(dados.valor_centavos, 'valor_centavos');

  const data = dados.data_pagamento;
  if (data === undefined || data === null) {
    throw new AppError('O campo "data_pagamento" é obrigatório', 400);
  }
  if (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data.length !== 10) {
    throw new AppError('O campo "data_pagamento" deve ser uma data válida no formato YYYY-MM-DD', 400);
  }
  const dataIso = new Date(`${data}T00:00:00.000Z`);
  if (!Number.isFinite(dataIso.getTime()) || dataIso.toISOString().slice(0, 10) !== data) {
    throw new AppError('O campo "data_pagamento" deve ser uma data válida no formato YYYY-MM-DD', 400);
  }

  if (dados.metodo === undefined || dados.metodo === null) {
    throw new AppError('O campo "metodo" é obrigatório', 400);
  }
  if (!METODOS_VALIDOS.includes(dados.metodo)) {
    throw new AppError(`O campo "metodo" deve ser um destes valores: ${METODOS_VALIDOS.join(', ')}`, 400);
  }

  return { reserva_id: reservaId, valor_centavos: valorCentavos, data_pagamento: data, metodo: dados.metodo };
}

/**
 * Garante que a reserva existe, não está cancelada e que a soma dos pagamentos
 * (incluindo o novo valor) não ultrapassa o valor_total_centavos da reserva.
 * Reservas concluídas só aceitam pagamentos enquanto houver saldo pendente.
 */
function validarReserva(reservaId, valorCentavos, ignorarPagamentoId = null) {
  const reserva = pagamentoModel.findReservaById(reservaId);
  if (!reserva) {
    throw new AppError('Reserva não encontrada', 404);
  }
  if (reserva.status === 'cancelada') {
    throw new AppError('Não é possível registrar pagamento para uma reserva cancelada', 409);
  }

  const pagamentosExistentes = pagamentoModel.findByReservaId(reservaId);
  const totalPagoOutros = pagamentosExistentes
    .filter((item) => item.id !== ignorarPagamentoId)
    .reduce((acumulador, item) => {
      const somaParcial = acumulador + item.valor_centavos;
      if (!Number.isSafeInteger(somaParcial)) {
        throw new AppError('A soma dos pagamentos excede o limite numérico seguro permitido', 400);
      }
      return somaParcial;
    }, 0);

  const novoTotalPago = totalPagoOutros + valorCentavos;
  if (!Number.isSafeInteger(novoTotalPago)) {
    throw new AppError('A soma dos pagamentos excede o limite numérico seguro permitido', 400);
  }

  if (novoTotalPago > reserva.valor_total_centavos) {
    throw new AppError('A soma dos pagamentos não pode ultrapassar o valor total da reserva', 409);
  }
}

/** Lista todos os pagamentos. */
function listar() {
  return executar(() => pagamentoModel.findAll());
}

/** Busca um pagamento por ID; retorna 404 se não existir. */
function buscarPorId(id) {
  const idValido = validarId(id);
  return executar(() => {
    const pagamento = pagamentoModel.findById(idValido);
    if (!pagamento) throw new AppError(MSG_NAO_ENCONTRADO, 404);
    return pagamento;
  });
}

/** Cria um pagamento para uma reserva existente, não cancelada e com saldo disponível. */
function criar(dados) {
  const pagamento = validarDadosPagamento(dados);
  return executar(() => {
    validarReserva(pagamento.reserva_id, pagamento.valor_centavos, null);
    return pagamentoModel.create(pagamento);
  });
}

/** Atualização completa (PUT): exige os quatro campos do pagamento. */
function atualizar(id, dados) {
  const idValido = validarId(id);
  const pagamento = validarDadosPagamento(dados);
  return executar(() => {
    if (!pagamentoModel.findById(idValido)) throw new AppError(MSG_NAO_ENCONTRADO, 404);
    validarReserva(pagamento.reserva_id, pagamento.valor_centavos, idValido);
    const atualizado = pagamentoModel.update(idValido, pagamento);
    if (!atualizado) throw new AppError(MSG_NAO_ENCONTRADO, 404);
    return atualizado;
  });
}

/** Exclui um pagamento pelo ID; retorna 404 se não existir. */
function excluir(id) {
  const idValido = validarId(id);
  executar(() => {
    if (!pagamentoModel.findById(idValido)) throw new AppError(MSG_NAO_ENCONTRADO, 404);
    if (!pagamentoModel.remove(idValido)) throw new AppError(MSG_NAO_ENCONTRADO, 404);
  });
}

module.exports = { listar, buscarPorId, criar, atualizar, excluir };
