const pagamentoService = require('../services/pagamentoService');

/**
 * Lista todos os pagamentos cadastrados.
 */
function listar(req, res, next) {
  try {
    const pagamentos = pagamentoService.listar();
    return res.status(200).json(pagamentos);
  } catch (error) {
    return next(error);
  }
}

/**
 * Busca um pagamento pelo ID informado nos parâmetros da rota.
 */
function buscarPorId(req, res, next) {
  try {
    const pagamento = pagamentoService.buscarPorId(req.params?.id);
    return res.status(200).json(pagamento);
  } catch (error) {
    return next(error);
  }
}

/**
 * Cria um novo pagamento com os dados recebidos no corpo da requisição.
 */
function criar(req, res, next) {
  try {
    const pagamento = pagamentoService.criar(req.body);
    return res.status(201).json(pagamento);
  } catch (error) {
    return next(error);
  }
}

/**
 * Atualiza integralmente um pagamento existente.
 */
function atualizar(req, res, next) {
  try {
    const pagamento = pagamentoService.atualizar(req.params?.id, req.body);
    return res.status(200).json(pagamento);
  } catch (error) {
    return next(error);
  }
}

/**
 * Exclui um pagamento pelo ID e retorna 204 sem corpo.
 */
function excluir(req, res, next) {
  try {
    pagamentoService.excluir(req.params?.id);
    return res.status(204).send();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  excluir,
};
