# SGCV Backend

API REST em Node.js/Express, SQLite e JWT conforme os requisitos RF-01 a RF-26 e RN-01 a RN-10.

## Executar

```bash
npm install
```

Crie a primeira conta de Direção com variáveis de ambiente no PowerShell e execute o seed:

```powershell
$env:SGCV_ADMIN_NAME = "Nome do administrador"
$env:SGCV_ADMIN_EMAIL = "admin@seudominio.com"
$env:SGCV_ADMIN_PASSWORD = "uma-senha-forte-com-12-caracteres"
$env:JWT_SECRET = "uma-chave-aleatoria-longa"
npm run seed
npm run dev
```

O seed não cria usuários demonstrativos. Ele cria somente a conta inicial de Direção, exige senha de pelo menos 12 caracteres e pode ser executado novamente sem duplicar o administrador. Cadastre os demais integrantes pela gestão da equipe. A API usa a porta `3001` por padrão.

## Uso

O login retorna um JWT. Envie nas rotas protegidas:

```text
Authorization: Bearer <token>
```

Use `CORS_ORIGIN`, `JWT_SECRET`, `PORT` e `DB_FILE` no ambiente. Sem `DB_FILE`, o banco fica em `backend/data/sgcv.sqlite`.

## Testes

```bash
npm test
```

Os testes usam um banco SQLite em memória e não alteram o banco de desenvolvimento.
