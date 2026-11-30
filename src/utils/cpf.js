/**
 * Normaliza um CPF removendo pontos, traços e espaços.
 * Retorna string vazia se a entrada for nula/indefinida ou contiver
 * caracteres arbitrários (como letras ou símbolos não permitidos).
 *
 * @param {string|number|null|undefined} cpf
 * @returns {string} Apenas os dígitos do CPF (string vazia se inválido/ausente).
 */
function normalizarCpf(cpf) {
  if (cpf === null || cpf === undefined) return '';
  const texto = String(cpf);
  if (/[^0-9.\- ]/.test(texto)) return '';
  return texto.replace(/\D/g, '');
}

function calcularDigitoVerificador(base, pesoInicial) {
  let soma = 0;
  for (let i = 0; i < base.length; i += 1) {
    soma += Number(base[i]) * (pesoInicial - i);
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/**
 * Valida matematicamente um CPF, verificando tipo textual, caracteres permitidos,
 * quantidade de dígitos (11), rejeição de dígitos repetidos e conferência dos
 * dois dígitos verificadores.
 *
 * @param {string} cpf
 * @returns {boolean} true se o CPF for válido, false caso contrário.
 */
function validarCpf(cpf) {
  if (typeof cpf !== 'string') return false;

  const digitos = normalizarCpf(cpf);
  if (digitos.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digitos)) return false;

  const dv1 = calcularDigitoVerificador(digitos.slice(0, 9), 10);
  if (dv1 !== Number(digitos[9])) return false;

  const dv2 = calcularDigitoVerificador(digitos.slice(0, 10), 11);
  return dv2 === Number(digitos[10]);
}

module.exports = { normalizarCpf, validarCpf };
