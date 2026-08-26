# Assistente de IA

## A decisão: só leitura

O painel tem um chat (`/admin`, botão "IA" no canto inferior direito) que
responde perguntas em linguagem natural sobre a operação — "como estamos
hoje?", "quem fatura mais este mês?", "quais clientes não voltam há 45
dias?" — consultando o banco de verdade via *tool use* da Claude Messages
API. Nada de número inventado: cada resposta que envolve dado real passa por
uma ferramenta.

A escolha deliberada é que **nenhuma ferramenta escreve**. O assistente não
cancela agendamento, não remarca, não dispara WhatsApp e não baixa
pagamento. Ele lê `resumo_do_dia`, `agenda_do_dia`, `buscar_clientes`,
`historico_cliente`, `ranking_profissionais` e `clientes_inativos` — todas
em `src/server/assistant/tools.ts` — e devolve texto. Se o dono pedir uma
ação, o sistema prompt instrui o modelo a apontar a tela certa (Agenda,
Clientes) em vez de fingir que fez algo.

Isso segue o mesmo princípio do `WhatsAppProvider` e do `PaymentGateway`
(ver `docs/ARQUITETURA.md`): esta base nunca simula sucesso. Um agente de
chat que pudesse cancelar um agendamento de verdade a partir de uma frase
ambígua é o tipo de atalho que economiza cinco minutos e custa a confiança
do cliente uma vez. Quando uma ferramenta de escrita fizer sentido (ex.:
"cancele o das 15h"), ela deve pedir confirmação explícita na UI antes de
chamar a mesma `booking-service.ts` que a Agenda já usa — não reescrever a
regra de cancelamento dentro do agente.

## Como funciona

```
src/domain/assistant-dates.ts   "amanhã" -> "2026-08-27" (puro, testado)
src/server/assistant/queries.ts leituras específicas do assistente (Prisma)
src/server/assistant/tools.ts   schema das ferramentas + dispatcher
src/server/assistant/agent.ts   loop de tool-use sobre a Anthropic API
src/app/api/admin/assistant/    POST — recebe pergunta, devolve resposta + trace
src/components/ai-assistant.tsx chat flutuante do painel
```

O loop em `agent.ts` segue o padrão padrão de tool-use: manda a pergunta com
as ferramentas disponíveis, e enquanto o modelo pedir `tool_use`, executa
**todas** as chamadas daquela rodada (o modelo pode pedir mais de uma em
paralelo), devolve os resultados como `tool_result` e deixa ele continuar —
até 6 rodadas, para nenhuma cadeia de raciocínio rodar indefinidamente (e
gerar custo) por causa de uma pergunta ambígua.

A resposta da API inclui `trace`: a lista de ferramentas consultadas. O chat
mostra isso como "Consultei: agenda, ranking de profissionais" abaixo da
resposta — transparência sobre de onde veio o número, não uma caixa preta.

## Configuração

```
ANTHROPIC_API_KEY=sk-ant-...
ANTHROPIC_MODEL=claude-sonnet-4-5   # opcional, já é o padrão
```

Sem `ANTHROPIC_API_KEY`, o endpoint responde `503 AI_NOT_CONFIGURED` e o
chat mostra o aviso — o resto do painel funciona normalmente, a IA é
estritamente opt-in.

## Limites conhecidos (aceitáveis para esta fase)

- **Sem histórico persistido.** A conversa vive no `useState` do componente;
  atualizar a página zera o chat. Como o assistente é só consulta, o custo
  de perder o histórico é baixo — mas se isso incomodar, o próximo passo é
  uma tabela `AssistantMessage` escopada por `organizationId` e sessão do
  painel, não um cache em memória (mesma razão do rate limiter documentado
  em `docs/DEPLOY.md`: não sobrevive a múltiplas instâncias).
- **Rate limit em memória**, 15 req/min por IP — mesma limitação estrutural
  do endpoint público de agendamento.
- **Modo demonstração.** Como o resto do painel, opera sobre
  `resolveOrganization()` (a primeira organização do banco) até a
  autenticação ser plugada.
