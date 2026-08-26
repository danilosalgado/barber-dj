# Contratos da API

Todas as entradas são validadas com Zod no servidor. Erros seguem o formato:

```json
{ "error": { "code": "BOOKING_SLOT_UNAVAILABLE", "message": "…", "details": [] } }
```

O `code` é o contrato estável; a `message` é o texto que o cliente lê.

---

## `GET /api/availability`

Grade de horários realmente reserváveis.

**Query**

| Parâmetro | Tipo | Obrigatório |
|---|---|---|
| `organizationId` | uuid | sim |
| `locationId` | uuid | sim |
| `serviceId` | uuid (repetível) | sim |
| `barberId` | uuid | não — ausente = qualquer profissional |
| `startDate` | `YYYY-MM-DD` | sim |
| `days` | 1–14 (padrão 7) | não |

**200**

```json
{
  "days": [
    { "date": "2026-08-26", "slots": [
      { "time": "10:00", "startMin": 600, "barberIds": ["uuid"] }
    ]}
  ],
  "firstAvailable": { "date": "2026-08-26", "slot": { "time": "10:00", "startMin": 600, "barberIds": ["uuid"] } }
}
```

`barberIds` alimenta o modo "qualquer profissional": o servidor escolhe entre
os livres, distribuindo a demanda em vez de sobrecarregar o primeiro da lista.

---

## `POST /api/appointments`

Cria o agendamento. **Não exige autenticação nem cadastro.**

```json
{
  "organizationId": "uuid",
  "locationId": "uuid",
  "serviceIds": ["uuid"],
  "barberId": null,
  "date": "2026-08-26",
  "time": "18:30",
  "client": {
    "name": "Nome do cliente",
    "phone": "(11) 90000-0000",
    "email": "opcional@exemplo.com",
    "note": "opcional",
    "marketingOptIn": true
  }
}
```

Repare no que **não** está no schema: senha, confirmação de senha, aceite de
criação de conta.

**201**

```json
{
  "appointmentId": "uuid",
  "code": "BJ7K2M",
  "manageToken": "…",
  "manageUrl": "https://app/b/…"
}
```

**Erros relevantes**

| Código | HTTP | Quando |
|---|---|---|
| `BOOKING_SLOT_UNAVAILABLE` | 409 | horário tomado entre a grade e o POST |
| `BARBER_NOT_AVAILABLE` | 409 | profissional ocupado ou de folga |
| `SERVICE_NOT_FOUND` | 404 | serviço inativo ou de outra organização |
| `RATE_LIMITED` | 429 | mais de 8 tentativas por minuto no mesmo IP |
| `VALIDATION_ERROR` | 400 | campos inválidos (com `details` por campo) |

Limite: 8 requisições por minuto por IP.

---

## `PATCH /api/appointments/:token`

Cancelar ou remarcar. A credencial é o token assinado do link — sem login.

Token adulterado é rejeitado com `APPOINTMENT_NOT_FOUND` **antes** de consultar
o banco, o que impede enumeração.

**Cancelar**

```json
{ "action": "cancel", "reason": "opcional" }
```

Respeita a janela de cortesia (`cancelFreeUntilHours`). Fora do prazo:
`CANCELLATION_WINDOW_CLOSED` (409). A equipe cancela sem essa restrição.

**Remarcar**

```json
{ "action": "reschedule", "date": "2026-08-27", "time": "14:00", "barberId": null }
```

Atualiza o agendamento existente — não cria cliente novo, não duplica
histórico, e registra a mudança na auditoria.

---

## `POST /api/admin/assistant`

Pergunta ao assistente de IA do painel (ver `docs/IA.md`). Somente leitura —
nenhuma chamada aqui cancela, remarca ou envia mensagem.

```json
{
  "message": "quais clientes não voltam há 45 dias?",
  "history": [{ "role": "user", "text": "..." }, { "role": "assistant", "text": "..." }]
}
```

`history` é opcional (máx. 16 turnos) — o cliente reenvia o que já foi dito,
o servidor não guarda sessão.

**200**

```json
{
  "reply": "3 clientes não voltam há mais de 45 dias: ...",
  "trace": [{ "name": "clientes_inativos", "input": { "days": 45 } }]
}
```

`trace` lista as ferramentas que o modelo consultou para montar a resposta —
o painel mostra isso como "Consultei: …" para dar transparência sobre a
origem do número.

**Erros relevantes**

| Código | HTTP | Quando |
|---|---|---|
| `AI_NOT_CONFIGURED` | 503 | `ANTHROPIC_API_KEY` não definida no servidor |
| `AI_UNAVAILABLE` | 502 | a Anthropic API falhou ou não respondeu |
| `RATE_LIMITED` | 429 | mais de 15 perguntas por minuto do mesmo IP |

Limite: 15 requisições por minuto por IP.
