const { calcularIndicadoresDashboard } = require('../../public/js/pages/dashboardPage');

describe('public/js/pages/dashboardPage — calcularIndicadoresDashboard', () => {
  it('retorna todos os indicadores zerados quando não há registros', () => {
    const resultado = calcularIndicadoresDashboard({
      quartos: [],
      clientes: [],
      reservas: [],
      pagamentos: [],
    });

    expect(resultado).toEqual({
      totalClientes: 0,
      totalQuartos: 0,
      quartosDisponiveis: 0,
      quartosManutencao: 0,
      reservasPendentes: 0,
      reservasConfirmadas: 0,
      reservasConcluidas: 0,
      reservasCanceladas: 0,
      reservasAtivas: 0,
      totalRecebido: 0,
      saldoPendente: 0,
      reservasRecentes: [],
      pagamentosRecentes: [],
    });
  });

  it('calcula contagens, saldo pendente (excluindo canceladas) e total recebido exatamente como o Dashboard original', () => {
    const quartos = [
      { id: 1, numero: 101, status: 'disponivel' },
      { id: 2, numero: 102, status: 'disponivel' },
      { id: 3, numero: 103, status: 'manutencao' },
    ];
    const clientes = [{ id: 1 }, { id: 2 }];
    const reservas = [
      { id: 1, valor_total_centavos: 40000, status: 'pendente' }, // pago 15000 -> saldo 25000
      { id: 2, valor_total_centavos: 60000, status: 'confirmada' }, // pago 60000 -> saldo 0
      { id: 3, valor_total_centavos: 30000, status: 'concluida' }, // pago 10000 -> saldo 20000
      { id: 4, valor_total_centavos: 50000, status: 'cancelada' }, // cancelada -> excluída do saldo
    ];
    const pagamentos = [
      { id: 1, reserva_id: 1, valor_centavos: 15000, data_pagamento: '2026-12-01' },
      { id: 2, reserva_id: 2, valor_centavos: 40000, data_pagamento: '2026-12-02' },
      { id: 3, reserva_id: 2, valor_centavos: 20000, data_pagamento: '2026-12-03' },
      { id: 4, reserva_id: 3, valor_centavos: 10000, data_pagamento: '2026-12-04' },
    ];

    const res = calcularIndicadoresDashboard({ quartos, clientes, reservas, pagamentos });

    expect(res.totalClientes).toBe(2);
    expect(res.totalQuartos).toBe(3);
    expect(res.quartosDisponiveis).toBe(2);
    expect(res.quartosManutencao).toBe(1);
    expect(res.reservasPendentes).toBe(1);
    expect(res.reservasConfirmadas).toBe(1);
    expect(res.reservasConcluidas).toBe(1);
    expect(res.reservasCanceladas).toBe(1);
    expect(res.reservasAtivas).toBe(2);
    expect(res.totalRecebido).toBe(85000);
    expect(res.saldoPendente).toBe(45000); // 25000 + 0 + 20000 (cancelada ignorada)
  });

  it('nunca gera saldoPendente negativo mesmo se pagamentos excederem o valor da reserva', () => {
    const res = calcularIndicadoresDashboard({
      reservas: [{ id: 1, valor_total_centavos: 10000, status: 'confirmada' }],
      pagamentos: [{ id: 1, reserva_id: 1, valor_centavos: 15000, data_pagamento: '2026-12-01' }],
    });

    expect(res.totalRecebido).toBe(15000);
    expect(res.saldoPendente).toBe(0);
  });

  it('ordena reservasRecentes por id desc (top 5) e pagamentosRecentes por data_pagamento desc e id desc (top 5) sem mutar os arrays originais', () => {
    const reservas = [1, 2, 3, 4, 5, 6].map((id) => ({
      id,
      valor_total_centavos: 10000,
      status: 'pendente',
    }));
    const pagamentos = [
      { id: 1, reserva_id: 1, valor_centavos: 1000, data_pagamento: '2026-12-01' },
      { id: 2, reserva_id: 1, valor_centavos: 1000, data_pagamento: '2026-12-05' },
      { id: 3, reserva_id: 1, valor_centavos: 1000, data_pagamento: '2026-12-05' },
      { id: 4, reserva_id: 1, valor_centavos: 1000, data_pagamento: '2026-12-03' },
      { id: 5, reserva_id: 1, valor_centavos: 1000, data_pagamento: '2026-12-06' },
      { id: 6, reserva_id: 1, valor_centavos: 1000, data_pagamento: '2026-12-02' },
    ];

    const res = calcularIndicadoresDashboard({ reservas, pagamentos });

    expect(res.reservasRecentes.map((r) => r.id)).toEqual([6, 5, 4, 3, 2]);
    expect(res.pagamentosRecentes.map((p) => p.id)).toEqual([5, 3, 2, 4, 6]);
    // Garante que os arrays de entrada não foram mutados
    expect(reservas.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pagamentos.map((p) => p.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
