# SGCV

Sistema de Gestão de Centros de Convivência. O projeto é composto por uma API em Node.js/Express com banco SQLite e uma interface web em React.

## Pré-requisitos

- Node.js e npm instalados.
- PowerShell (os comandos abaixo usam sintaxe do Windows).

## Executar localmente

O backend e o frontend devem ser iniciados em terminais separados.

### 1. Preparar e iniciar o backend

No primeiro terminal, a partir da pasta raiz do projeto:

```powershell
cd backend
npm install
Copy-Item .env.example .env
```

Edite `backend/.env` e substitua `JWT_SECRET` por uma chave aleatória e privada. Não compartilhe nem envie esse arquivo ao Git.

Antes de criar a conta inicial, defina os dados do administrador no mesmo terminal. A senha precisa ter pelo menos 12 caracteres:

```powershell
$env:SGCV_ADMIN_NAME = "Nome do administrador"
$env:SGCV_ADMIN_EMAIL = "admin@exemplo.com"
$env:SGCV_ADMIN_PASSWORD = "uma-senha-com-pelo-menos-12-caracteres"
npm run seed
```

O seed cria a conta inicial com o perfil Direção e pode ser executado novamente sem duplicá-la. Inicie a API:

```powershell
npm run dev
```

Por padrão, a API fica em `http://localhost:3001`. Para verificar se está respondendo, acesse `http://localhost:3001/api/health`.

### 2. Preparar e iniciar o frontend

Abra um segundo terminal na pasta raiz do projeto e execute:

```powershell
cd frontend
npm install
npm run dev
```

Abra no navegador o endereço informado pelo Vite, normalmente `http://localhost:5173`. O frontend usa `http://localhost:3001` como endereço padrão da API. Para usar outro endereço, configure `VITE_API_URL` no ambiente do frontend antes de iniciar o Vite.

Entre com o e-mail e a senha definidos para a conta inicial. Cadastre os demais integrantes pela gestão da equipe.

## Banco de dados e configuração

O backend cria e inicializa o banco SQLite automaticamente. Por padrão, o arquivo fica em `backend/data/sgcv.sqlite`; é possível configurar outro caminho com `DB_FILE`.

As opções disponíveis estão em `backend/.env.example`:

- `PORT`: porta da API (padrão `3001`).
- `JWT_SECRET`: chave usada para assinar os tokens de autenticação.
- `CORS_ORIGIN`: origem autorizada para o frontend (padrão `http://localhost:5173`).
- `DB_FILE`: caminho do arquivo SQLite.

O seed lê `SGCV_ADMIN_NAME`, `SGCV_ADMIN_EMAIL` e `SGCV_ADMIN_PASSWORD` das variáveis de ambiente do terminal.

## Testes e build

Para executar os testes da API:

```powershell
cd backend
npm test
```

Para gerar o build do frontend:

```powershell
cd frontend
npm run build
```

Consulte [backend/README.md](./backend/README.md) para mais detalhes sobre a API.
