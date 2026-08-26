# Deploy

## Vercel + PostgreSQL gerenciado

### 1. Banco

Crie um PostgreSQL (Supabase, Neon ou Railway) e pegue duas URLs:

- `DATABASE_URL` — via pooler, usada pela aplicação
- `DIRECT_URL` — conexão direta, usada pelas migrations

Serverless abre e fecha conexões o tempo todo; sem pooler o banco esgota.

### 2. Variáveis de ambiente

```
DATABASE_URL
DIRECT_URL
NEXT_PUBLIC_APP_URL      # https://seu-dominio.com
BOOKING_TOKEN_SECRET     # 48+ bytes aleatórios
APP_TIMEZONE             # America/Sao_Paulo
```

Opcional — liga o assistente de IA do painel (docs/IA.md); sem ela, o resto
da aplicação funciona normalmente:

```
ANTHROPIC_API_KEY
```

Gere o segredo:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

> Trocar `BOOKING_TOKEN_SECRET` invalida todos os links de gerenciamento já
> enviados aos clientes. Trate como segredo de longa duração.

### 3. Migrations

```bash
npx prisma migrate deploy
```

Rode no pipeline de deploy, **não** no build — build roda em paralelo e
concorrência de migration corrompe estado.

### 4. Build

`npm run build` já executa `prisma generate` antes do `next build`.

---

## Antes de abrir ao público

- [ ] Autenticação e RBAC no `/admin` (hoje o painel está aberto)
- [ ] Rate limiting em Redis/Upstash — o atual é em memória e não sobrevive
      a múltiplas instâncias
- [ ] Row Level Security no PostgreSQL, como defesa em profundidade do
      isolamento entre barbearias
- [ ] Backup automático e teste de restauração
- [ ] Monitoramento de erro (Sentry ou equivalente)
- [ ] Política de privacidade e termos publicados

## Trocando de infraestrutura

O domínio não conhece Prisma. Só a camada `server/` toca o banco. Migrar para
outro ORM ou outro provedor de dados significa reescrever `server/`, mantendo
`domain/` e seus testes intactos.
