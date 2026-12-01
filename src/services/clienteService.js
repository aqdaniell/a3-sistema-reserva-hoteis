const clienteModel = require('../models/clienteModel');
const AppError = require('../utils/AppError');
const { normalizarCpf, validarCpf } = require('../utils/cpf');

const CODIGO_UNIQUE = 'SQLITE_CONSTRAINT_UNIQUE';
const CODIGO_FOREIGN_KEY = 'SQLITE_CONSTRAINT_FOREIGNKEY';

const MAX_NOME = 150;
const MAX_TELEFONE = 30;
const MAX_EMAIL = 254;

const MSG_CPF_DUPLICADO = 'Já existe um cliente cadastrado com este CPF';
const MSG_COM_RESERVAS = 'Não é possível excluir o cliente pois existem reservas vinculadas a ele';

function traduzirErro(err, mensagemForeignKey = MSG_COM_RESERVAS) {
  if (err instanceof AppError) return err;

  if (err && err.code === CODIGO_UNIQUE) {
    return new AppError(MSG_CPF_DUPLICADO, 409);
  }

  if (err && err.code === CODIGO_FOREIGN_KEY) {
    return new AppError(mensagemForeignKey, 409);
  }

  const erro = new AppError('Erro interno do servidor', 500);
  erro.cause = err;
  return erro;
}

function executar(fn, mensagemForeignKey) {
  try {
    return fn();
  } catch (err) {
    throw traduzirErro(err, mensagemForeignKey);
  }
}

function validarId(id) {
  const valor = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : id;

  if (!Number.isSafeInteger(valor) || valor <= 0) {
    throw new AppError('ID do cliente inválido: informe um inteiro positivo', 400);
  }

  return valor;
}

function validarDadosCliente(dados) {
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new AppError('Corpo da requisição inválido: informe os dados do cliente', 400);
  }

  if (dados.nome === undefined || dados.nome === null) {
    throw new AppError('O campo "nome" é obrigatório', 400);
  }
  if (typeof dados.nome !== 'string' || dados.nome.trim().length === 0) {
    throw new AppError('O campo "nome" deve ser um texto não vazio', 400);
  }
  const nome = dados.nome.trim();
  if (nome.length > MAX_NOME) {
    throw new AppError(`O campo "nome" deve ter no máximo ${MAX_NOME} caracteres`, 400);
  }

  if (dados.cpf === undefined || dados.cpf === null) {
    throw new AppError('O campo "cpf" é obrigatório', 400);
  }
  if (typeof dados.cpf !== 'string') {
    throw new AppError('O campo "cpf" deve ser um texto válido', 400);
  }
  if (/[^0-9.\- ]/.test(dados.cpf)) {
    throw new AppError('O campo "cpf" deve conter apenas dígitos, pontos, traços ou espaços', 400);
  }

  const cpf = normalizarCpf(dados.cpf);
  if (cpf.length !== 11) {
    throw new AppError('O campo "cpf" deve conter exatamente 11 dígitos', 400);
  }
  if (/^(\d)\1{10}$/.test(cpf)) {
    throw new AppError('O campo "cpf" não pode conter todos os dígitos iguais', 400);
  }
  if (!validarCpf(dados.cpf)) {
    throw new AppError('O campo "cpf" é inválido', 400);
  }

  let telefone = null;
  if (dados.telefone !== undefined && dados.telefone !== null) {
    if (typeof dados.telefone !== 'string' || dados.telefone.trim().length === 0) {
      throw new AppError('O campo "telefone" deve ser um texto não vazio', 400);
    }
    telefone = dados.telefone.trim();
    if (telefone.length > MAX_TELEFONE) {
      throw new AppError(`O campo "telefone" deve ter no máximo ${MAX_TELEFONE} caracteres`, 400);
    }
  }

  let email = null;
  if (dados.email !== undefined && dados.email !== null) {
    if (typeof dados.email !== 'string') {
      throw new AppError('O campo "email" deve ser um endereço válido', 400);
    }
    email = dados.email.trim();
    if (email.length > MAX_EMAIL) {
      throw new AppError(`O campo "email" deve ter no máximo ${MAX_EMAIL} caracteres`, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError('O campo "email" deve ser um endereço válido', 400);
    }
  }

  return {
    nome,
    cpf,
    telefone,
    email,
  };
}

function listar() {
  return executar(() => clienteModel.findAll());
}

function buscarPorId(id) {
  const idValido = validarId(id);

  return executar(() => {
    const cliente = clienteModel.findById(idValido);
    if (!cliente) {
      throw new AppError('Cliente não encontrado', 404);
    }
    return cliente;
  });
}

function criar(dados) {
  const cliente = validarDadosCliente(dados);

  return executar(() => {
    if (clienteModel.findByCpf(cliente.cpf)) {
      throw new AppError(MSG_CPF_DUPLICADO, 409);
    }
    return clienteModel.create(cliente);
  });
}

function atualizar(id, dados) {
  const idValido = validarId(id);
  const cliente = validarDadosCliente(dados);

  return executar(() => {
    if (!clienteModel.findById(idValido)) {
      throw new AppError('Cliente não encontrado', 404);
    }

    const existente = clienteModel.findByCpf(cliente.cpf);
    if (existente && existente.id !== idValido) {
      throw new AppError(MSG_CPF_DUPLICADO, 409);
    }

    const atualizado = clienteModel.update(idValido, cliente);
    if (!atualizado) {
      throw new AppError('Cliente não encontrado', 404);
    }
    return atualizado;
  });
}

function excluir(id) {
  const idValido = validarId(id);

  executar(() => {
    if (!clienteModel.findById(idValido)) {
      throw new AppError('Cliente não encontrado', 404);
    }

    if (clienteModel.hasReservas(idValido)) {
      throw new AppError(MSG_COM_RESERVAS, 409);
    }

    if (!clienteModel.remove(idValido)) {
      throw new AppError('Cliente não encontrado', 404);
    }
  });
}

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  excluir,
};
