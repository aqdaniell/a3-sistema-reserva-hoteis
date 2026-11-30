const reservaService = require('../services/reservaService');

/**
 * Lista todas as reservas cadastradas.
 */
function listar(req, res, next) {
  try {
    const reservas = reservaService.listar();
    return res.status(200).json(reservas);
  } catch (error) {
    return next(error);
  }
}

/**
 * Busca uma reserva pelo ID informado nos parâmetros da rota.
 */
function buscarPorId(req, res, next) {
  try {
    const reserva = reservaService.buscarPorId(req.params?.id);
    return res.status(200).json(reserva);
  } catch (error) {
    return next(error);
  }
}

/**
 * Cria uma nova reserva com os dados recebidos no corpo da requisição.
 */
function criar(req, res, next) {
  try {
    const reserva = reservaService.criar(req.body);
    return res.status(201).json(reserva);
  } catch (error) {
    return next(error);
  }
}

/**
 * Atualiza integralmente uma reserva existente.
 */
function atualizar(req, res, next) {
  try {
    const reserva = reservaService.atualizar(req.params?.id, req.body);
    return res.status(200).json(reserva);
  } catch (error) {
    return next(error);
  }
}

/**
 * Realiza check-in de uma reserva pelo ID.
 */
function realizarCheckin(req, res, next) {
  try {
    const reserva = reservaService.realizarCheckin(req.params?.id);
    return res.status(200).json(reserva);
  } catch (error) {
    return next(error);
  }
}

/**
 * Realiza check-out de uma reserva pelo ID.
 */
function realizarCheckout(req, res, next) {
  try {
    const reserva = reservaService.realizarCheckout(req.params?.id);
    return res.status(200).json(reserva);
  } catch (error) {
    return next(error);
  }
}

/**
 * Cancela uma reserva pelo ID.
 */
function cancelar(req, res, next) {
  try {
    const reserva = reservaService.cancelar(req.params?.id);
    return res.status(200).json(reserva);
  } catch (error) {
    return next(error);
  }
}

/**
 * Exclui uma reserva pelo ID e retorna 204 sem corpo.
 */
function excluir(req, res, next) {
  try {
    reservaService.excluir(req.params?.id);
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
  realizarCheckin,
  realizarCheckout,
  cancelar,
  excluir,
};
