# BARBER OS

**Sua barbearia no automático.**

Agenda, clientes, pagamentos e WhatsApp em um só lugar — com um fluxo público
de agendamento que **não exige cadastro**.

---

## A decisão central: agendamento sem conta

A maior parte dos agendamentos online morre na tela de "crie sua conta". Este
produto elimina esse passo por completo:

| Passo | O cliente digita |
|---|---|
| 1. Unidade | nada |
| 2. Serviço | nada |
| 3. Profissional | nada |
| 4. Horário | nada |
| 5. Confirmação | nome + WhatsApp |

Não existe senha, não existe verificação por e-mail, não existe login. O
registro em `clients` é criado (ou reaproveitado) **por telefone**, dentro da
mesma transação que grava o agendamento — então o histórico do cliente se
acumula sozinho, visita após visita, sem que ele jamais crie uma conta.

Para acessar o próprio agendamento depois, o cliente recebe um link com um
**token opaco assinado com HMAC** (`/b/<token>`). O link é a credencial. Token
adulterado é rejeitado antes de qualquer consulta ao banco, o que impede
enumeração de agendamentos.

Isso também é bom para LGPD: coletamos o mínimo necessário para atender e
avisar o cliente. Nada além.

---

## Como rodar

Pré-requisitos: **Node 20+** e um **PostgreSQL**.

```bash
git clone <este-repositorio>
cd barber-dj
npm install

cp .env.example .env
# edite DATABASE_URL e BOOKING_TOKEN_SECRET
# (opcional) defina ANTHROPIC_API_KEY para ligar o assistente de IA do painel

npm run db:push     # cria as tabelas
npm run db:seed     # carrega a barbearia de demonstração
npm run dev
```

Gerando um segredo de token:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Rotas

| Rota | O que é |
|---|---|
| `/` | Landing page do SaaS |
| `/black-jack-barber` | Vitrine pública da barbearia |
| `/black-jack-barber/agendar` | **Fluxo de agendamento** |
| `/b/<token>` | Portal do cliente (sem login) |
| `/admin` | Painel: dashboard, agenda, clientes |

### Testes

```bash
npm test        # 30 testes — motor de disponibilidade + datas do assistente
npm run typecheck
```

---

## Arquitetura

Camadas separadas de propósito — nenhuma regra de negócio dentro de componente
React.

```
src/
├── domain/          # regras puras, sem I/O — testáveis isoladamente
│   ├── availability.ts       motor de horários (o coração)
│   ├── time.ts               aritmética com timezone, sem dependências
│   ├── appointment-status.ts máquina de estados
│   ├── pricing.ts            dinheiro em centavos, comissão
│   ├── phone.ts              normalização E.164
│   └── errors.ts             erros com código estável
│
├── server/          # orquestração: banco + domínio
│   ├── availability-service.ts   carrega o dia e delega ao motor puro
│   ├── booking-service.ts        criar / cancelar / remarcar
│   ├── payments.ts               fechamento de caixa e comissão
│   ├── messaging.ts              WhatsAppProvider (abstração)
│   ├── admin-queries.ts          KPIs e insights
│   ├── audit.ts                  trilha de auditoria
│   └── assistant/                agente de IA do painel — só leitura
│
├── app/             # rotas Next.js (App Router)
│   ├── api/                      contratos validados com Zod
│   ├── [slug]/                   páginas públicas por barbearia
│   ├── b/[token]/                portal do cliente
│   └── admin/                    painel
│
├── components/      # UI
└── lib/             # prisma, env, tokens, rate limit
```

### Motor de disponibilidade

`getAvailableSlots()` é uma **função pura**: recebe tudo por parâmetro,
inclusive o `now`. Isso a torna determinística e testável — e ela é a regra
mais cara de errar do produto (dois clientes na mesma cadeira).

Ela considera:

- horário de funcionamento da unidade, com "último horário de entrada"
- turno do profissional, folga semanal e intervalo de almoço
- férias e afastamentos
- bloqueios pontuais (do profissional ou da unidade inteira)
- agendamentos existentes
- duração somada de múltiplos serviços
- buffer de higienização após o atendimento
- antecedência mínima e janela máxima de reserva
- alinhamento à grade (nunca devolve 11:07)

### Como o double booking é impedido

Três barreiras:

1. **Na grade** — horário ocupado nem aparece.
2. **Na revalidação** — o servidor recalcula a disponibilidade ao receber o
   POST. A grade que o cliente viu pode ter minutos de idade.
3. **Na transação** — `SELECT … FOR UPDATE` na linha do barbeiro + isolamento
   `Serializable` + checagem de conflito antes do INSERT. Fecha a janela de
   corrida entre a verificação e a gravação.

Se dois pedidos chegarem no mesmo milissegundo, o segundo recebe
`BOOKING_SLOT_UNAVAILABLE` — e o frontend o devolve automaticamente para a
grade já atualizada, em vez de deixá-lo tentando confirmar no vazio.

---

## O que está implementado

- [x] Fluxo público de agendamento em 5 passos, sem cadastro
- [x] Motor de disponibilidade com 24 testes
- [x] Criação de agendamento com proteção transacional contra double booking
- [x] Cliente criado na confirmação, deduplicado por telefone
- [x] Portal do cliente sem login (token HMAC), com cancelamento
- [x] Remarcação preservando o histórico (não duplica cliente nem agendamento)
- [x] Máquina de estados do agendamento
- [x] Painel: dashboard com KPIs e insights, agenda do dia, base de clientes
- [x] Fechamento de caixa com comissão calculada por serviço
- [x] Camada de mensageria abstrata + fila persistida
- [x] Trilha de auditoria, rate limiting, validação Zod server-side
- [x] Seed com 3 unidades, 12 profissionais, 300 clientes e agenda de 15 dias
- [x] Assistente de IA no painel — chat com tool-use sobre a Claude API,
      **somente leitura** (resumo do dia, agenda, clientes, ranking de
      profissionais). Ver `docs/IA.md`

## O que ficou para as próximas fases

Deliberadamente fora do MVP — a base já está preparada para receber:

- Autenticação do painel e RBAC completo (o schema já tem `Role` e `User`)
- Integração real de WhatsApp (basta implementar `WhatsAppProvider`)
- Gateway de pagamento (basta implementar `PaymentGateway`)
- Ferramentas de **escrita** no assistente de IA (cancelar/remarcar por
  chat), com confirmação explícita na UI — hoje ele só lê
- Automation builder visual, estoque, fidelidade
- Agenda com drag-and-drop, relatórios exportáveis

> Nota sobre o painel: nesta fase ele opera sobre a primeira organização do
> banco (modo demonstração). Ao plugar autenticação, troque
> `resolveOrganization()` pela organização da sessão — todas as queries já
> são escopadas por `organizationId`.

---

## Segurança

- Toda entrada validada com Zod **no servidor**; nada vindo do frontend é confiado
- Disponibilidade sempre recalculada no servidor antes de gravar
- Token de gerenciamento assinado com HMAC e verificado em tempo constante
- Rate limiting no endpoint público de agendamento
- Isolamento multi-tenant por `organizationId` em todas as queries
- Erros de domínio com código estável; stack trace nunca vaza para o cliente
- Segredos apenas em variáveis de ambiente (`.env` fora do versionamento)

---

## Deploy

Preparado para **Vercel + PostgreSQL gerenciado** (Supabase, Neon ou Railway).

```bash
# Variáveis obrigatórias em produção
DATABASE_URL
DIRECT_URL              # conexão direta, para migrations
NEXT_PUBLIC_APP_URL
BOOKING_TOKEN_SECRET
```

O `build` roda `prisma generate` antes do `next build`. Rode as migrations no
pipeline de deploy, não no build.

A arquitetura é desacoplada o suficiente para trocar a infraestrutura: o
domínio não conhece Prisma, e o Prisma só é tocado pela camada `server/`.
