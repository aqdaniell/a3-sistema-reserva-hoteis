# a3-sistema-reserva-hoteis

[![CI](https://github.com/aqdaniell/a3-sistema-reserva-hoteis/actions/workflows/ci.yml/badge.svg)](https://github.com/aqdaniell/a3-sistema-reserva-hoteis/actions/workflows/ci.yml)

Sistema de reserva e gestão de hotéis — Projeto A3 UNISUL

---

## Tecnologias Utilizadas

- **Runtime:** [Node.js](https://nodejs.org/) (v22+ — recomendado v24)
- **Framework Web:** [Express](https://expressjs.com/) (v5)
- **Banco de Dados:** SQLite via [better-sqlite3](https://github.com/WiseLibs/better-sqlite3)
- **Testes Automatizados:** [Jest](https://jestjs.io/) e [Supertest](https://github.com/ladjs/supertest)
- **Hot Reload (Desenvolvimento):** [Nodemon](https://nodemon.io/)

---

## Estrutura do Projeto

```text
a3-sistema-reserva-hoteis/
├── docs/
│   └── inconsistencias-regras-negocio.md  # Pendências de regras de negócio mapeadas na integração
├── src/
│   ├── controllers/      # Controladores (health, quartos, clientes, reservas e pagamentos)
│   ├── database/         # Conexão SQLite, runner e migrations (.sql)
│   ├── models/           # Acesso parametrizado ao banco de dados
│   ├── routes/           # Definição e registro centralizado das rotas da API (index.js)
│   ├── services/         # Regras de negócio e validações de cada módulo
│   ├── utils/            # Utilitários compartilhados (AppError, CPF)
│   ├── app.js            # Configuração do Express, middlewares e rotas
│   └── server.js         # Inicialização do servidor HTTP, banco e migrations
├── tests/                # Testes unitários, de integração e ponta a ponta (Jest + Supertest)
├── .env.example          # Exemplo das variáveis de ambiente utilizadas
├── .gitignore
├── jest.config.js        # Configuração do Jest
├── LICENSE
├── package.json
├── package-lock.json
└── README.md
```

---

## Instalação e Execução

### 1. Pré-requisitos
- [Node.js](https://nodejs.org/) **v22 ou superior** (recomendado **v24**), exigido pelo `better-sqlite3@^13.2.0`.
- Como o `better-sqlite3` v13 compila um módulo nativo via `node-gyp`, em ambiente local é necessário ter ferramentas de compilação C++ (no Windows, *Visual Studio Build Tools* com o workload *"Desktop development with C++"*; no Linux, `python3`, `make` e `g++`).
- Alternativamente, é possível instalar e testar o projeto via [Docker](https://www.docker.com/) usando a imagem `node:24`, sem instalar compiladores localmente.

### 2. Instalar as dependências
Na raiz do repositório:

```bash
npm ci
```

*(Ou `npm install` caso esteja atualizando dependências.)*

### 3. Executar em modo de desenvolvimento
Inicia o servidor com recarregamento automático (Nodemon):

```bash
npm run dev
```

O servidor ficará disponível em `http://localhost:3000`. As migrations do banco SQLite (`database.sqlite`) são aplicadas automaticamente na inicialização.

#### Variáveis de ambiente

As variáveis utilizadas estão documentadas no arquivo [.env.example](.env.example):

| Variável | Padrão | Descrição |
| :--- | :--- | :--- |
| `PORT` | `3000` | Porta em que o servidor HTTP é iniciado |

> A aplicação ainda não carrega arquivos `.env` automaticamente. Para usar outra porta, defina a variável no terminal antes de iniciar o servidor, por exemplo no PowerShell: `$env:PORT=4000; npm start` (ou `PORT=4000 npm start` no Linux/macOS).

### 4. Executar em modo normal

```bash
npm start
```

### 5. Executar os testes

```bash
npm test
```

Para gerar o relatório de cobertura (verificando o mínimo global de 75% de linhas em `src/**/*.js`):

```bash
npm run test:coverage
```

> Durante os testes, o banco SQLite é criado em memória (`:memory:`), sem afetar o arquivo `database.sqlite` usado na execução normal.

#### Executando instalação e testes via Docker (Node 24)

Caso não possua o compilador C++ instalado no host (por exemplo, no Windows):

```bash
docker run --rm -v "${PWD}:/app" -v /app/node_modules -v /app/coverage -w /app node:24 sh -c "npm ci && npm run test:coverage"
```

---

## Integração Contínua (CI) e Cobertura

O projeto utiliza **GitHub Actions** ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) para executar automaticamente a suíte de testes e validar a cobertura de código de produção (`src/**/*.js`):

- **Quando executa:** em todo `push` na branch `main` e em todo `Pull Request` com destino `main` (ambiente `ubuntu-latest` com Node.js 24).
- **Comando executado:** `npm ci` seguido de `npm run test:coverage`.
- **Limite mínimo exigido:** **75% de cobertura global de linhas** (`coverageThreshold.global.lines: 75` em `jest.config.js`). O workflow falha automaticamente se qualquer teste falhar ou se a cobertura ficar abaixo de 75%.
- **Onde consultar os resultados:** na aba **Actions** do repositório no GitHub e na seção de *Checks* de cada Pull Request.

---

## Rotas Disponíveis

Todas as rotas são registradas em `src/routes/index.js`. Os valores monetários são manipulados em **centavos** (inteiros) e as datas seguem o formato ISO 8601 (`YYYY-MM-DD`).

### Health Check

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/health` | Verifica se o servidor e a conexão com o SQLite estão funcionando |

Exemplo de resposta:

```json
{
  "status": "ok",
  "uptime": 1.23,
  "timestamp": "2026-11-16T23:00:00.000Z",
  "database": "connected"
}
```

### Quartos (`/quartos`)

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/quartos` | Lista todos os quartos ordenados por número |
| `GET` | `/quartos/:id` | Busca um quarto pelo ID |
| `POST` | `/quartos` | Cadastra um novo quarto (`numero`, `tipo`, `status`, `valor_diaria_centavos`) |
| `PUT` | `/quartos/:id` | Atualiza integralmente um quarto existente |
| `DELETE` | `/quartos/:id` | Remove um quarto (bloqueado se houver reservas vinculadas) |

### Clientes (`/clientes`)

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/clientes` | Lista todos os clientes cadastrados |
| `GET` | `/clientes/:id` | Busca um cliente pelo ID |
| `POST` | `/clientes` | Cadastra um novo cliente (`nome`, `cpf`, `telefone?`, `email?`) |
| `PUT` | `/clientes/:id` | Atualiza integralmente um cliente existente |
| `DELETE` | `/clientes/:id` | Remove um cliente (bloqueado se houver reservas vinculadas) |

### Reservas (`/reservas`)

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/reservas` | Lista todas as reservas |
| `GET` | `/reservas/:id` | Busca uma reserva pelo ID |
| `POST` | `/reservas` | Cria uma reserva (`quarto_id`, `cliente_id`, `checkin`, `checkout`) — nasce `pendente` e calcula `valor_total_centavos` automaticamente (`valor_diaria_centavos × noites`) |
| `PUT` | `/reservas/:id` | Atualiza dados cadastrais de uma reserva ativa (`quarto_id`, `cliente_id`, `checkin`, `checkout`), sem alterar `status`; recalcula o valor somente se quarto ou datas mudarem |
| `PATCH` | `/reservas/:id/checkin` | Realiza o check-in da reserva (`pendente` → `confirmada`) |
| `PATCH` | `/reservas/:id/checkout` | Realiza o check-out da reserva (`confirmada` → `concluida`) |
| `PATCH` | `/reservas/:id/cancelar` | Cancela uma reserva ativa sem pagamentos (`pendente`/`confirmada` → `cancelada`) |
| `DELETE` | `/reservas/:id` | Remove uma reserva (bloqueado se houver pagamentos vinculados) |

### Pagamentos (`/pagamentos`)

| Método | Rota | Descrição |
| :--- | :--- | :--- |
| `GET` | `/pagamentos` | Lista todos os pagamentos |
| `GET` | `/pagamentos/:id` | Busca um pagamento pelo ID |
| `POST` | `/pagamentos` | Registra um pagamento (`reserva_id`, `valor_centavos`, `data_pagamento`, `metodo`) |
| `PUT` | `/pagamentos/:id` | Atualiza integralmente um pagamento existente |
| `DELETE` | `/pagamentos/:id` | Remove um pagamento pelo ID |

---

## Licença

Distribuído sob a licença MIT. Veja o arquivo [LICENSE](LICENSE).
