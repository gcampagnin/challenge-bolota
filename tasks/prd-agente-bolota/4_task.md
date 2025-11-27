## markdown

## status: completed # Opções: pending, in-progress, completed, excluded

<task_context>
<domain>engine/backend/conversation</domain>
<type>implementation</type>
<scope>core_feature</scope>
<complexity>high</complexity>
<dependencies>external_apis,http_server</dependencies>
</task_context>

# Tarefa 4.0: Conversation Orchestrator & REST Endpoints

<critical>Ler os arquivos de prd.md e techspec.md desta pasta, se você não ler esses arquivos sua tarefa será invalidada</critical>

## Visão Geral

Construir o serviço de conversação que coordena PubMed e inventário, expõe os endpoints REST principais e garante inclusão do alerta regulatório e tratamento de exceções.

<requirements>
- Implementar `ConversationService.handleMessage` e `triggerAvailabilityCheck` com estado efêmero e detecção de confirmações positivas.
- Endpoints `POST /api/v1/messages` e `/api/v1/messages/{messageId}/availability` com validação Zod e respostas estruturadas.
- Middleware pós-processamento anexando “Uso somente com prescrição veterinária.” quando aplicável.
- Fluxo de fallback para respostas negativas, ausência de artigos e falhas de integrações.
</requirements>

## Subtarefas

- [x] 4.1 Implementar `ConversationService` e camada de intents (regras/NLP leve) para confirmações.
- [x] 4.2 Criar rotas REST com DTOs validados via Zod e integração com PubMed/Inventory via dispatcher.
- [x] 4.3 Adicionar middleware de alerta obrigatório e formatos de resposta alinhados ao PRD.
- [x] 4.4 Escrever testes unitários e de integração cobrindo happy path, nenhum artigo, indisponibilidade e falhas de webhook.

## Detalhes de Implementação

- Referenciar `techspec.md` seções "Fluxo Conversacional Principal", "Endpoints de API" e "Abordagem de Testes".
- Assegurar conformidade com RF-1 a RF-10 definidos em `prd.md`.

## Critérios de Sucesso

- Respostas científicas entregues em até 5s incluindo pergunta sobre estoque.
- Disponibilidade retorna preço/quantidade com alerta obrigatório em todos os paths.
- Testes Supertest validam fluxo completo, incluindo tratamento de falhas externas.

## Arquivos relevantes
- `backend/src/modules/conversation/*`
- `backend/src/routes/conversation.routes.ts`
- `backend/src/middleware/alert/*`
- `backend/tests/conversation/*.test.ts`
