# Arquitetura

## Princípio

Regra de negócio não mora em componente React nem em route handler. Mora em
`src/domain/` (pura) ou em `src/server/` (orquestração com banco).

```
UI (app/, components/)
   ↓ chama
APPLICATION (server/)
   ↓ usa
DOMAIN (domain/)          ← puro, testável, sem I/O
   ↑ persistido por
INFRASTRUCTURE (lib/prisma, lib/tokens)
```

## Por que o motor de disponibilidade é uma função pura

`getAvailableSlots()` recebe tudo por parâmetro — inclusive `now`. Não lê
relógio global, não abre conexão, não chama rede.

Consequências práticas:

- **Testável de verdade.** Os 24 testes rodam em 14ms e cobrem horário de
  verão, virada de mês, folga, almoço, buffer e colisão.
- **Determinística.** "Falha só às sextas às 19h" deixa de existir.
- **Reutilizável.** A mesma função serve o agendamento público, a remarcação
  e a validação final na transação.

A ponte com o banco fica em `server/availability-service.ts`, cuja única
responsabilidade é carregar o estado do dia e converter instantes UTC para
minutos locais.

## Tempo

O banco guarda UTC. A regra de negócio fala em *minutos desde a meia-noite no
fuso da barbearia*. `domain/time.ts` faz a ponte usando `Intl`, que já conhece
o histórico de horário de verão — não reimplementamos offsets.

A conversão `fromLocal()` faz duas passagens porque o offset depende do
próprio instante: a primeira estimativa usa o offset do palpite inicial, a
segunda corrige nas bordas de mudança de horário.

## Dinheiro

Sempre em **centavos, inteiro**. Nunca float. Formatação só na borda da UI,
via `formatBRL()`.

Preço é **congelado por snapshot** em `appointment_services` no momento da
reserva. Se a barbearia reajustar a tabela amanhã, o agendamento de hoje
mantém o valor combinado — e o relatório histórico continua correto.

## Multi-tenancy

Toda tabela relevante carrega `organizationId`. Toda query da aplicação filtra
por ele.

Para defesa em profundidade em produção, ativar Row Level Security no
PostgreSQL: mesmo um bug de aplicação que esqueça o filtro não consegue
atravessar tenants.

## Estados do agendamento

```
PENDING ──→ CONFIRMED ──→ CHECKED_IN ──→ IN_PROGRESS ──→ COMPLETED
   │            │              │               │
   └────────────┴──────────────┴───────────────┴──→ CANCELLED
                │              │
                └──────────────┴──→ NO_SHOW
```

Transições inválidas são bloqueadas em `domain/appointment-status.ts` — não
na UI. O painel, a API pública e as rotinas automáticas passam todos pela
mesma tabela.

`BLOCKING_STATUSES` define quais estados ainda ocupam a agenda. Cancelado e
no-show liberam o horário; o resto não.

## Abstrações preparadas para o futuro

Duas interfaces existem para permitir integração real sem refatorar nada:

- `WhatsAppProvider` — hoje `LogProvider`; amanhã Meta Cloud API, Twilio,
  Zenvia ou Evolution.
- `PaymentGateway` — hoje `ManualGateway`; amanhã Mercado Pago, Stripe ou Asaas.

Nenhuma das duas simula sucesso falso. O provider de log registra o estado
real da fila; o gateway manual devolve pedido pendente que só vira `PAID`
quando alguém confirma o recebimento. Faturamento imaginário em relatório de
dono de barbearia seria pior do que funcionalidade faltando.
