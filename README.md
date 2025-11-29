# 🐾 IAgente "Bolota" - Assistente Virtual de Medicamentos Veterinários

O **IAgente "Bolota"** é um assistente virtual especialista em medicamentos veterinários que combina informações científicas do PubMed com dados de disponibilidade comercial, fornecendo respostas inteligentes e responsáveis sobre medicamentos veterinários.

## 📋 Índice

- [Sobre o Projeto](#sobre-o-projeto)
- [Tecnologias Utilizadas](#tecnologias-utilizadas)
- [Pré-requisitos](#pré-requisitos)
- [Instalação](#instalação)
- [Configuração](#configuração)
- [Executando a Aplicação](#executando-a-aplicação)
- [Estrutura do Projeto](#estrutura-do-projeto)
- [Telas da Aplicação](#telas-da-aplicação)
- [Scripts Disponíveis](#scripts-disponíveis)
- [Testes](#testes)

## 🎯 Sobre o Projeto

O IAgente "Bolota" foi desenvolvido para:

- **Integrar com PubMed**: Buscar artigos científicos relacionados a medicamentos veterinários
- **Consultar Estoque Local**: Verificar disponibilidade e preços de produtos através de um banco de dados SQLite
- **Fornecer Respostas Inteligentes**: Utilizar IA para gerar respostas contextuais e responsáveis
- **Alertar sobre Prescrição**: Sempre alertar sobre a necessidade de prescrição veterinária

### Funcionalidades Principais

- ✅ Autenticação JWT com perfis de usuário (veterinary/internal)
- ✅ Chat interativo com o agente IA
- ✅ Busca de artigos científicos no PubMed
- ✅ Consulta de estoque e preços de medicamentos
- ✅ Logs estruturados e métricas Prometheus
- ✅ Webhooks para integração com sistemas externos

## 🛠️ Tecnologias Utilizadas

### Backend
- **Node.js** com **TypeScript**
- **Express.js** - Framework web
- **SQLite** - Banco de dados
- **JWT** - Autenticação
- **OpenAI/Perplexity** - Integração com IA
- **PubMed E-utilities** - API de artigos científicos
- **Jest** - Testes unitários
- **Prometheus** - Métricas

### Frontend
- **React 19** com **TypeScript**
- **Vite** - Build tool
- **Tailwind CSS** - Estilização
- **Vitest** - Testes unitários
- **Playwright** - Testes E2E

## 📦 Pré-requisitos

Antes de começar, certifique-se de ter instalado:

- **Node.js** (versão 18 ou superior)
- **npm** (versão 9 ou superior) ou **yarn**
- **Git**

Para verificar as versões instaladas:

```bash
node --version
npm --version
git --version
```

## 🚀 Instalação

Siga os passos abaixo para configurar o projeto do zero:

### Passo 1: Clonar o Repositório

```bash
git clone <url-do-repositorio>
cd challenge-bolota
```

### Passo 2: Instalar Dependências do Backend

```bash
cd backend
npm install
cd ..
```

### Passo 3: Instalar Dependências do Frontend

```bash
cd frontend
npm install
cd ..
```

## ⚙️ Configuração

### Passo 1: Configurar Variáveis de Ambiente do Backend

Crie um arquivo `.env` na pasta `backend/`:

```bash
cd backend
touch .env
```

Adicione as seguintes variáveis ao arquivo `.env`:

```env
# Ambiente
NODE_ENV=development
PORT=3000

# Autenticação JWT (OBRIGATÓRIO)
JWT_SECRET=sua-chave-secreta-super-segura-aqui-altere-isso
JWT_EXPIRES_IN=1h

# Banco de Dados
DATABASE_PATH=data/app.db

# Caminho do CSV de produtos (relativo à raiz do projeto)
INVENTORY_CSV_PATH=../dados_produtos.csv

# PubMed API (Opcional - para melhor performance)
PUBMED_API_KEY=sua-chave-pubmed-opcional
PUBMED_TIMEOUT_MS=4000
PUBMED_MAX_RETRIES=2

# Perplexity/OpenAI API (Opcional - para respostas com IA)
PERPLEXITY_API_KEY=sua-chave-perplexity-opcional
PERPLEXITY_MODEL=sonar
PERPLEXITY_MAX_TOKENS=2000
PERPLEXITY_TEMPERATURE=0.7

# Usuários customizados (Opcional - formato JSON)
# AUTH_USERS=[{"id":"user-1","username":"user@example.com","password":"senha123","role":"veterinary","name":"Nome do Usuário"}]
```

**⚠️ Importante:**
- O `JWT_SECRET` é obrigatório e deve ser uma string segura
- As chaves de API são opcionais, mas recomendadas para melhor funcionalidade
- Se não fornecer `AUTH_USERS`, serão usados usuários padrão (veja abaixo)

### Passo 2: Usuários Padrão

O sistema vem com usuários padrão pré-configurados:

| Email | Senha | Perfil |
|-------|-------|--------|
| `vet@example.com` | `vet123` | veterinary |
| `internal@example.com` | `internal123` | internal |

### Passo 3: Migrar Dados do CSV para o Banco de Dados

Execute o script de migração para popular o banco de dados com os produtos do CSV:

```bash
cd backend
npm run migrate
```

Este comando irá:
- Criar o banco de dados SQLite em `backend/data/app.db`
- Criar as tabelas necessárias
- Importar os produtos do arquivo `dados_produtos.csv`
- Criar os usuários padrão

## ▶️ Executando a Aplicação

### Modo Desenvolvimento

#### Terminal 1 - Backend

```bash
cd backend
npm run dev
```

O backend estará rodando em `http://localhost:3000`

#### Terminal 2 - Frontend

```bash
cd frontend
npm run dev
```

O frontend estará rodando em `http://localhost:5173` (ou outra porta disponível)

### Modo Produção

#### Build do Backend

```bash
cd backend
npm run build
npm start
```

#### Build do Frontend

```bash
cd frontend
npm run build
npm run preview
```

## 📁 Estrutura do Projeto

```
challenge-bolota/
├── backend/                 # API Backend
│   ├── src/
│   │   ├── config/         # Configurações e variáveis de ambiente
│   │   ├── modules/        # Módulos de negócio (auth, integrations, etc)
│   │   ├── routes/        # Rotas da API
│   │   ├── middlewares/   # Middlewares Express
│   │   ├── infra/         # Infraestrutura (DB, webhooks, monitoring)
│   │   ├── scripts/       # Scripts utilitários (migração)
│   │   └── server.ts      # Ponto de entrada do servidor
│   ├── data/              # Banco de dados SQLite
│   ├── tests/             # Testes unitários
│   └── package.json
│
├── frontend/               # Aplicação React
│   ├── src/
│   │   ├── components/    # Componentes React
│   │   ├── pages/         # Páginas da aplicação
│   │   ├── hooks/         # React hooks customizados
│   │   └── App.tsx        # Componente principal
│   └── package.json
│
├── screenshots/           # Imagens das telas
├── dados_produtos.csv     # Dados de produtos para importação
└── README.md             # Este arquivo
```

## 📸 Telas da Aplicação

### Tela de Login

![Tela de Login](./screenshots/01-login-page.png)

A tela de login permite acesso ao sistema com as credenciais configuradas. Use um dos usuários padrão ou configure usuários customizados através da variável `AUTH_USERS`.

### Tela de Chat

![Tela de Chat](./screenshots/02-chat-page.png)

A tela de chat permite interagir com o IAgente "Bolota", fazendo perguntas sobre medicamentos veterinários. O agente fornece informações científicas, verifica disponibilidade e sempre alerta sobre a necessidade de prescrição veterinária.

## 📜 Scripts Disponíveis

### Backend

```bash
cd backend

# Desenvolvimento (com hot-reload)
npm run dev

# Build para produção
npm run build

# Executar em produção
npm start

# Verificar tipos TypeScript
npm run type-check

# Executar linter
npm run lint

# Executar testes
npm test

# Migrar CSV para banco de dados
npm run migrate
```

### Frontend

```bash
cd frontend

# Desenvolvimento (com hot-reload)
npm run dev

# Build para produção
npm run build

# Preview da build de produção
npm run preview

# Verificar tipos TypeScript
npm run type-check

# Executar linter
npm run lint

# Executar testes unitários
npm test

# Executar testes em modo watch
npm run test:watch

# Executar testes com cobertura
npm run test:coverage
```

## 🧪 Testes

### Backend

Os testes do backend utilizam Jest e Supertest:

```bash
cd backend
npm test
```

### Frontend

Os testes do frontend utilizam Vitest e Testing Library:

```bash
cd frontend
npm test
```

Para testes E2E com Playwright:

```bash
cd frontend
npx playwright test
```

## 🔍 Endpoints da API

### Autenticação

- `POST /auth/login` - Login e obtenção de token JWT
- `GET /auth/profile` - Obter perfil do usuário autenticado

### Chat e Mensagens

- `POST /api/messages` - Enviar mensagem ao agente
- `GET /api/messages/:conversationId` - Obter histórico de mensagens

### Produtos e Estoque

- `GET /api/products` - Listar produtos
- `GET /api/products/:id` - Obter produto específico
- `GET /api/products/search?q=termo` - Buscar produtos

### Health Check

- `GET /health` - Verificar saúde da aplicação
- `GET /metrics` - Métricas Prometheus

## 🔐 Segurança

- Autenticação JWT obrigatória para rotas protegidas
- Senhas são hasheadas com bcrypt
- Validação de entrada com Zod
- CORS configurado para desenvolvimento

## 📝 Notas Importantes

1. **Banco de Dados**: O SQLite é criado automaticamente na primeira execução do script de migração
2. **CSV de Produtos**: O arquivo `dados_produtos.csv` deve estar na raiz do projeto
3. **Portas**: Backend usa porta 3000 por padrão, Frontend usa porta 5173 (Vite)
4. **Variáveis de Ambiente**: Sempre configure pelo menos o `JWT_SECRET` antes de iniciar

## 🤝 Contribuindo

1. Faça um fork do projeto
2. Crie uma branch para sua feature (`git checkout -b feature/AmazingFeature`)
3. Commit suas mudanças (`git commit -m 'Add some AmazingFeature'`)
4. Push para a branch (`git push origin feature/AmazingFeature`)
5. Abra um Pull Request

## 📄 Licença

Este projeto foi desenvolvido como parte de um desafio técnico.

---

**Desenvolvido com ❤️ para o cuidado de animais**
