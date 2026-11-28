const clienteService = require('../services/clienteService');

/**
 * Lista todos os clientes cadastrados.
 */
function listar(req, res, next) {
  try {
    const clientes = clienteService.listar();
    return res.status(200).json(clientes);
  } catch (error) {
    return next(error);
  }
}

/**
 * Busca um cliente pelo ID informado nos parâmetros da rota.
 */
function buscarPorId(req, res, next) {
  try {
    const cliente = clienteService.buscarPorId(req.params?.id);
    return res.status(200).json(cliente);
  } catch (error) {
    return next(error);
  }
}

/**
 * Cria um novo cliente com os dados recebidos no corpo da requisição.
 */
function criar(req, res, next) {
  try {
    const cliente = clienteService.criar(req.body);
    return res.status(201).json(cliente);
  } catch (error) {
    return next(error);
  }
}

/**
 * Atualiza integralmente um cliente existente.
 */
function atualizar(req, res, next) {
  try {
    const cliente = clienteService.atualizar(req.params?.id, req.body);
    return res.status(200).json(cliente);
  } catch (error) {
    return next(error);
  }
}

/**
 * Exclui um cliente pelo ID e retorna 204 sem corpo.
 */
function excluir(req, res, next) {
  try {
    clienteService.excluir(req.params?.id);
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
