# Inconsistências de regras de negócio entre módulos

> Levantadas na integração dos módulos (branch `integracao/modulos`).
> **Status:** todas as 5 inconsistências foram **resolvidas** nesta branch conforme decisões oficiais da equipe.

| # | Inconsistência | Módulos | Status |
|---|---|---|---|
| 1 | O valor total da reserva vem do cliente da API e não é calculado | Reservas, Quartos, Pagamentos | ✅ **Resolvida** |
| 2 | Pagamentos não limita o total pago nem considera o status da reserva | Pagamentos, Reservas | ✅ **Resolvida** |
| 3 | O `PUT` de reservas contorna o fluxo de status; check-out sem check-in | Reservas | ✅ **Resolvida** |
| 4 | Quarto pode ir para `manutencao` mesmo com reservas ativas | Quartos, Reservas | ✅ **Resolvida** |
| 5 | Os testes usam CPFs inválidos inseridos direto no banco | Testes (Reservas, Pagamentos, Clientes) | ✅ **Resolvida** |

---

## 1. Cálculo do valor total da reserva (atenção especial)

### Como está hoje
- `POST /reservas` e `PUT /reservas/:id` exigem `valor_total_centavos` no corpo da requisição (`reservaService.validarDadosReserva`).
- A única validação é que o valor seja um **inteiro ≥ 0** (`validarValorTotalCentavos`). Zero é aceito.
- O serviço já carrega o quarto (`reservaModel.findQuartoById`) para checar existência e manutenção, mas **não usa** `quarto.valor_diaria_centavos`.
- Ao trocar datas ou quarto pelo `PUT`, o valor não é recalculado.

### Exemplo concreto
Quarto com diária de `15000` (R$ 150,00), check-in `2026-12-01` e check-out `2026-12-05` (4 noites):

| Valor esperado | Valores aceitos hoje |
|---|---|
| `60000` (R$ 600,00) | `0`, `100`, `9999999`, qualquer inteiro ≥ 0 |

### Impacto
- **Financeiro:** é possível reservar de graça ou cobrar um valor errado, por erro do front-end ou de propósito, porque o valor é enviado por quem chama a API.
- **Pagamentos:** o módulo usa a reserva como referência. Se o valor total estiver errado, qualquer regra futura de "reserva quitada" ou de saldo devedor também fica errada (veja o item 2).
- **Integridade:** a mesma reserva pode ter o período alterado de 4 para 10 noites mantendo o valor antigo.
- **Relatórios:** faturamento e ocupação ficam inconsistentes com as diárias cadastradas.

### Possível correção (a decidir)
1. Calcular no `reservaService`: `valor_total_centavos = quarto.valor_diaria_centavos × noites`, onde `noites = (checkout − checkin)` em dias. As datas já são validadas como ISO e `checkout > checkin`.
2. Recalcular no `PUT` quando `quarto_id`, `checkin` ou `checkout` mudarem.
3. Gravar o valor calculado como **retrato** (snapshot): se a diária do quarto mudar depois, as reservas já existentes não mudam. O schema atual já suporta isso.
4. Decidir o que fazer com `valor_total_centavos` enviado pelo cliente: ignorar, rejeitar (400) ou aceitar só como desconto autorizado, o que exigiria uma regra própria.

**Efeito nos testes:** os testes de `reservaService`, `reservaController` e `reservaRoutes` enviam `valor_total_centavos` fixo (`75000`, `45000`, `0` etc.) e precisariam ser ajustados.

---

## 2. Pagamentos sem limite e sem considerar o status da reserva

### Como está hoje
- `pagamentoService.validarReserva` só bloqueia reserva **inexistente** (404) ou **cancelada** (409).
- Não compara a soma dos pagamentos (`pagamentoModel.findByReservaId`) com `valor_total_centavos`.
- Aceita pagamento de reserva `concluida`.
- Registrar um pagamento não muda o status da reserva (por exemplo, de `pendente` para `confirmada`).
- Cancelar uma reserva que já tem pagamentos é permitido, e não existe registro de estorno.

### Impacto
- Pagamentos acima do valor da reserva (pagamento em duplicidade) passam sem aviso.
- Não existe a noção de "reserva quitada" nem de "saldo devedor".
- Uma reserva cancelada pode ficar com dinheiro recebido sem tratamento.
- Depende do item 1: sem valor total confiável, não é possível limitar o total pago.

### Possível correção (a decidir)
Bloquear (409) quando `soma + novo valor > valor_total_centavos`, também no `PUT`. Definir se reservas `concluida` aceitam pagamento e se cancelar com pagamentos exige estorno.

---

## 3. `PUT /reservas/:id` contorna o fluxo de status

### Como está hoje
- O `PUT` aceita qualquer status válido (`pendente`, `confirmada`, `cancelada`, `concluida`) sem olhar o status atual. Por exemplo, dá para ir de `cancelada` para `concluida` ou de `concluida` para `pendente`.
- `PATCH /:id/checkout` só bloqueia reserva `cancelada`. Ou seja, permite ir de `pendente` direto para `concluida` sem check-in, e repetir o check-out de uma reserva já concluída.
- Check-in apenas muda o status para `confirmada`, então não há diferença entre "confirmada" e "hóspede presente".

### Impacto
As regras de `PATCH /checkin`, `/checkout` e `/cancelar` perdem o efeito, porque o `PUT` faz qualquer transição. O histórico de estadas fica pouco confiável.

### Possível correção (a decidir)
Restringir o `PUT` a dados cadastrais (datas, quarto, cliente) e deixar a mudança de status só nos `PATCH`, com uma máquina de estados explícita. Avaliar um status próprio para "hospedado" (exige migration).

---

## 4. Quarto em `manutencao` com reservas ativas

### Como está hoje
`quartoService.atualizar` muda o status do quarto para `manutencao` sem checar reservas `pendente` ou `confirmada` futuras. Reservas só bloqueia quartos em manutenção na criação, no `PUT` e no check-in.

### Impacto
Reservas já confirmadas ficam presas: o check-in passa a falhar com 409 e o hóspede só descobre na chegada.

### Possível correção (a decidir)
Bloquear (409) ou avisar ao colocar em manutenção um quarto com reservas ativas a partir da data atual. Outra opção é exigir remanejamento ou cancelamento antes.

---

## 5. CPFs inválidos nas massas de teste

### Como está hoje
Os testes de Reservas, Pagamentos e alguns de Clientes inserem clientes direto via SQL com CPFs como `12345678901` e `11111111111`. Esses CPFs passam no `CHECK` do banco (11 dígitos), mas **falham** em `validarCpf`, a validação de dígitos verificadores do módulo Clientes.

### Impacto
Hoje nenhum. Se a validação de dígitos verificadores for levada para o banco (por exemplo, com um trigger) ou se as massas passarem a ser criadas via `POST /clientes`, esses testes vão quebrar.

### Possível correção (a decidir)
Padronizar fixtures com CPFs válidos (por exemplo, `52998224725`) em um helper compartilhado de testes.
