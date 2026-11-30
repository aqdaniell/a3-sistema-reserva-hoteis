const MS_POR_DIA = 24 * 60 * 60 * 1000;
const PADRAO_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

const formatadorMoeda = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

/**
 * Converte um valor inteiro em centavos para texto formatado em reais (ex.: 15000 -> "R$ 150,00").
 */
export function centavosParaReais(centavos) {
  if (!Number.isFinite(centavos)) return 'R$ 0,00';
  return formatadorMoeda.format(centavos / 100);
}

/**
 * Converte centavos para string editável em inputs (ex.: 15050 -> "150,50").
 */
export function centavosParaInput(centavos) {
  if (!Number.isFinite(centavos)) return '';
  return (centavos / 100).toFixed(2).replace('.', ',');
}

/**
 * Converte valor em reais (string como "150,50", "1.250,00", "R$ 150,00" ou número)
 * para inteiro em centavos. Retorna null se inválido.
 */
export function reaisParaCentavos(valor) {
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return null;
    return Math.round(valor * 100);
  }

  if (typeof valor !== 'string') return null;
  const limpo = valor.replace(/[R$\s]/g, '').trim();
  if (!limpo) return null;

  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo;

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalizado)) return null;

  const numero = Number(normalizado);
  if (!Number.isFinite(numero)) return null;
  return Math.round(numero * 100);
}

/**
 * Formata data ISO (YYYY-MM-DD) para DD/MM/YYYY.
 */
export function formatarData(dataIso) {
  if (typeof dataIso !== 'string' || !PADRAO_DATA_ISO.test(dataIso)) return '—';
  const [ano, mes, dia] = dataIso.split('-');
  return `${dia}/${mes}/${ano}`;
}

/**
 * Retorna a data local atual no formato YYYY-MM-DD.
 */
export function dataHojeIso() {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Calcula a quantidade de noites entre checkin e checkout (YYYY-MM-DD).
 * O dia do checkout não conta como diária. Retorna null se as datas forem inválidas ou checkout <= checkin.
 */
export function calcularNoites(checkin, checkout) {
  if (typeof checkin !== 'string' || typeof checkout !== 'string') return null;
  if (!PADRAO_DATA_ISO.test(checkin) || !PADRAO_DATA_ISO.test(checkout)) return null;

  const [a1, m1, d1] = checkin.split('-').map(Number);
  const [a2, m2, d2] = checkout.split('-').map(Number);
  const dt1 = new Date(Date.UTC(a1, m1 - 1, d1));
  const dt2 = new Date(Date.UTC(a2, m2 - 1, d2));

  if (
    dt1.getUTCFullYear() !== a1 || dt1.getUTCMonth() !== m1 - 1 || dt1.getUTCDate() !== d1 ||
    dt2.getUTCFullYear() !== a2 || dt2.getUTCMonth() !== m2 - 1 || dt2.getUTCDate() !== d2
  ) {
    return null;
  }

  const noites = (dt2.getTime() - dt1.getTime()) / MS_POR_DIA;
  return Number.isInteger(noites) && noites > 0 ? noites : null;
}

/**
 * Remove qualquer caractere não numérico de um CPF.
 */
export function normalizarCpf(cpf) {
  if (cpf === null || cpf === undefined) return '';
  return String(cpf).replace(/\D/g, '');
}

/**
 * Formata um CPF de 11 dígitos como 000.000.000-00.
 */
export function formatarCpf(cpf) {
  const digitos = normalizarCpf(cpf);
  if (digitos.length !== 11) return String(cpf ?? '');
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

/**
 * Aplica máscara progressiva de CPF durante digitação em campos de formulário.
 */
export function aplicarMascaraCpf(valor) {
  const d = normalizarCpf(valor).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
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
 * Valida matematicamente um CPF (11 dígitos, sem repetição e dígitos verificadores).
 */
export function validarCpf(cpf) {
  if (typeof cpf !== 'string') return false;
  if (/[^0-9.\- ]/.test(cpf)) return false;

  const digitos = normalizarCpf(cpf);
  if (digitos.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digitos)) return false;

  const dv1 = calcularDigitoVerificador(digitos.slice(0, 9), 10);
  if (dv1 !== Number(digitos[9])) return false;

  const dv2 = calcularDigitoVerificador(digitos.slice(0, 10), 11);
  return dv2 === Number(digitos[10]);
}

const LABELS_STATUS = {
  disponivel: 'Disponível',
  manutencao: 'Manutenção',
  pendente: 'Pendente',
  confirmada: 'Confirmada',
  concluida: 'Concluída',
  cancelada: 'Cancelada',
};

const LABELS_METODO = {
  pix: 'PIX',
  dinheiro: 'Dinheiro',
  cartao_credito: 'Cartão de Crédito',
  cartao_debito: 'Cartão de Débito',
};

export function formatarStatus(status) {
  return LABELS_STATUS[status] || status || '—';
}

export function formatarMetodoPagamento(metodo) {
  return LABELS_METODO[metodo] || metodo || '—';
}
