# Relatório de testes - CRUD e tratamento de erros

Data da execução: 11/12/2026

## Resumo

- Comando: `npm test -- --run`
- Arquivo de evidências: `test/api.test.js`
- Resultado geral: **15 testes aprovados, 0 falhas**
- Arquivo de saída: `test-results.log`
- Duração da execução: **1,40 s**

## Casos executados

| # | Cenário testado | Resultado esperado | Resultado obtido | Status |
|---|---|---|---|---|
| 1 | Login com credenciais inválidas | HTTP 401 e acesso negado | HTTP 401 retornado | Aprovado |
| 2 | Remoção temporária e reativação da conta de profissional | Remoção agenda 60 dias, bloqueia login e reativação cancela os campos de remoção | Comportamento confirmado por HTTP 200 e login HTTP 401 antes da reativação | Aprovado |
| 3 | Duração máxima de oficinas e eventos | Oficina rejeita mais de 2 horas; evento rejeita mais de 4 horas | Validações HTTP 400 confirmadas; evento de 4 horas aprovado | Aprovado |
| 4 | Conta inativa submetida ao login | A resposta usa a mesma mensagem de dados inválidos | HTTP 401 com `E-mail ou senha inválidos.` | Aprovado |
| 5 | Verificação do endpoint de integridade | HTTP 200 com status `ok` | HTTP 200 com status `ok` | Aprovado |
| 6 | Consulta protegida sem autenticação | HTTP 401 | HTTP 401 | Aprovado |
| 7 | Direção consulta usuários | HTTP 200 e lista atualizada com último acesso | HTTP 200 e dados persistidos corretamente | Aprovado |
| 8 | Cadastro com nome e data inválidos | HTTP 400 com validação de dados inválidos | HTTP 400 e validação bloqueada | Aprovado |
| 9 | Cadastro e edição de participante | Cadastro HTTP 201, consulta HTTP 200 e atualização HTTP 200 | Dados atualizados persistidos corretamente | Aprovado |
| 10 | Oficinas, inscrições, chamadas, eventos e configurações | Operações válidas persistidas; regras inválidas rejeitadas | Persistência correta e validações aplicadas | Aprovado |
| 11 | Ocorrências, providências e comunicações | HTTP 201/200 e dados relacionados persistidos | HTTP 201/200 e dados relacionados persistidos | Aprovado |
| 12 | Profissional de Saúde tenta registrar frequência | HTTP 403 por perfil não autorizado | HTTP 403 | Aprovado |
| 13 | CRUD completo de participante com exclusão lógica | Create HTTP 201, Read HTTP 200, Update HTTP 200, cancelamento HTTP 200 e situação `desligado` persistida | Todos os passos obtiveram os resultados esperados | Aprovado |
| 14 | Dados inválidos em cadastro e atualização; registro inexistente | Cadastro inválido HTTP 400; atualização inexistente HTTP 404 | Validações HTTP 400 e 404 confirmadas | Aprovado |
| 15 | Consultas e cancelamentos de registros inexistentes | HTTP 404 para participante, inscrição, oficina e evento | HTTP 404 com mensagens correspondentes | Aprovado |

## Evidência de execução

```text
Test Files  1 passed (1)
Tests       15 passed (15)
Start at    16:33:05
Duration    1.40 s
```

## Regras verificadas

- Contas removidas não conseguem entrar no sistema.
- Contas removidas podem ser reativadas pela Direção.
- Remoção da própria conta não é permitida.
- Credenciais inválidas, contas inativas e contas removidas usam a resposta genérica de dados inválidos no login.
- Participantes e funcionários são tratados como exclusão lógica.
- Cancelamentos e desligamentos preservam registros históricos.
- A API rejeita dados inválidos e recursos inexistentes.
- Oficinas e eventos inválidos, conflitos de horário e perfis não autorizados são bloqueados.

## Observação sobre exclusão

A API não executa exclusão física da conta no momento da remoção. O cadastro fica inativo e recebe uma data de exclusão definitiva em até 60 dias. O histórico operacional não é apagado. A reativação cancela os campos de remoção pendentes.
