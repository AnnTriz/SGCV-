import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dbFile = process.env.DB_FILE || path.resolve(process.cwd(), 'data', 'sgcv.sqlite');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
export const db = new Database(dbFile);
db.pragma('foreign_keys = ON');

export function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS usuario (
      id_usuario INTEGER PRIMARY KEY AUTOINCREMENT,
      nome VARCHAR(100) NOT NULL,
      email VARCHAR(150) NOT NULL UNIQUE,
      senha_hash VARCHAR(255) NOT NULL,
      perfil VARCHAR(50) NOT NULL,
      telefone VARCHAR(20),
      cargo VARCHAR(100),
      area VARCHAR(100),
      ativo BOOLEAN NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS usuario_acesso (
      id_acesso INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario INTEGER NOT NULL,
      data_acesso DATETIME NOT NULL,
      FOREIGN KEY(id_usuario) REFERENCES usuario(id_usuario)
    );
    CREATE TABLE IF NOT EXISTS idoso (
      id_idoso INTEGER PRIMARY KEY AUTOINCREMENT,
      nome VARCHAR(100) NOT NULL,
      data_nascimento DATE NOT NULL,
      contatos_emergencia VARCHAR(255) NOT NULL,
      telefone VARCHAR(20),
      endereco VARCHAR(255),
      restricoes_saude TEXT,
      situacao VARCHAR(20) NOT NULL DEFAULT 'ativo',
      motivo_desligamento TEXT
    );
    CREATE TABLE IF NOT EXISTS responsavel (
      id_responsavel INTEGER PRIMARY KEY AUTOINCREMENT,
      id_idoso INTEGER NOT NULL,
      nome VARCHAR(100) NOT NULL,
      telefone VARCHAR(20) NOT NULL,
      email VARCHAR(150),
      vinculo VARCHAR(50) NOT NULL,
      FOREIGN KEY(id_idoso) REFERENCES idoso(id_idoso)
    );
    CREATE TABLE IF NOT EXISTS oficina (
      id_oficina INTEGER PRIMARY KEY AUTOINCREMENT,
      id_oficineiro INTEGER NOT NULL,
      nome VARCHAR(100) NOT NULL,
      descricao VARCHAR(255),
      capacidade_maxima INTEGER NOT NULL,
      situacao VARCHAR(20) NOT NULL DEFAULT 'planejada',
      data_inicio DATE,
      data_fim DATE,
      FOREIGN KEY(id_oficineiro) REFERENCES usuario(id_usuario)
    );
    CREATE TABLE IF NOT EXISTS horario_oficina (
      id_horario INTEGER PRIMARY KEY AUTOINCREMENT,
      id_oficina INTEGER NOT NULL,
      dia_semana INTEGER NOT NULL,
      hora_inicio TIME NOT NULL,
      hora_fim TIME NOT NULL,
      FOREIGN KEY(id_oficina) REFERENCES oficina(id_oficina) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS inscricao (
      id_iscricao INTEGER PRIMARY KEY AUTOINCREMENT,
      id_idoso INTEGER NOT NULL,
      id_oficina INTEGER NOT NULL,
      data_matricula DATE NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'ativa',
      UNIQUE(id_idoso, id_oficina),
      FOREIGN KEY(id_idoso) REFERENCES idoso(id_idoso),
      FOREIGN KEY(id_oficina) REFERENCES oficina(id_oficina)
    );
    CREATE TABLE IF NOT EXISTS frequencia (
      id_frequencia INTEGER PRIMARY KEY AUTOINCREMENT,
      id_idoso INTEGER NOT NULL,
      id_oficina INTEGER NOT NULL,
      data_registro DATE NOT NULL,
      status VARCHAR(20) NOT NULL,
      UNIQUE(id_idoso, id_oficina, data_registro),
      FOREIGN KEY(id_idoso) REFERENCES idoso(id_idoso),
      FOREIGN KEY(id_oficina) REFERENCES oficina(id_oficina)
    );
    CREATE TABLE IF NOT EXISTS ocorrencia (
      id_ocorrencia INTEGER PRIMARY KEY AUTOINCREMENT,
      id_idoso INTEGER NOT NULL,
      id_profissional INTEGER NOT NULL,
      id_oficina INTEGER,
      tipo VARCHAR(50) NOT NULL,
      data_ocorrencia DATETIME NOT NULL,
      descricao TEXT NOT NULL,
      resolvida BOOLEAN NOT NULL DEFAULT 0,
      FOREIGN KEY(id_idoso) REFERENCES idoso(id_idoso),
      FOREIGN KEY(id_profissional) REFERENCES usuario(id_usuario),
      FOREIGN KEY(id_oficina) REFERENCES oficina(id_oficina)
    );
    CREATE TABLE IF NOT EXISTS providencia (
      id_providencia INTEGER PRIMARY KEY AUTOINCREMENT,
      id_ocorrencia INTEGER NOT NULL UNIQUE,
      data_registro DATETIME NOT NULL,
      descricao TEXT NOT NULL,
      FOREIGN KEY(id_ocorrencia) REFERENCES ocorrencia(id_ocorrencia)
    );
    CREATE TABLE IF NOT EXISTS comunicacao_responsavel (
      id_comunicacao INTEGER PRIMARY KEY AUTOINCREMENT,
      id_responsavel INTEGER NOT NULL,
      id_direcao INTEGER NOT NULL,
      data_comunicacao DATETIME NOT NULL,
      meio_utilizado VARCHAR(50) NOT NULL,
      motivo TEXT NOT NULL,
      FOREIGN KEY(id_responsavel) REFERENCES responsavel(id_responsavel),
      FOREIGN KEY(id_direcao) REFERENCES usuario(id_usuario)
    );
    CREATE TABLE IF NOT EXISTS evento (
      id_evento INTEGER PRIMARY KEY AUTOINCREMENT,
      nome VARCHAR(100) NOT NULL,
      descricao TEXT,
      data_evento DATE NOT NULL,
      hora_inicio TIME,
      hora_fim TIME
    );
    CREATE TABLE IF NOT EXISTS configuracao (
      chave VARCHAR(50) PRIMARY KEY,
      valor TEXT NOT NULL
    );
  `);
  const idosoColumns = db.prepare('PRAGMA table_info(idoso)').all().map((column) => column.name);
  if (!idosoColumns.includes('telefone')) db.exec('ALTER TABLE idoso ADD COLUMN telefone VARCHAR(20)');
  if (!idosoColumns.includes('endereco')) db.exec('ALTER TABLE idoso ADD COLUMN endereco VARCHAR(255)');
  const userColumns = db.prepare('PRAGMA table_info(usuario)').all().map((column) => column.name);
  if (!userColumns.includes('telefone')) db.exec('ALTER TABLE usuario ADD COLUMN telefone VARCHAR(20)');
  if (!userColumns.includes('cargo')) db.exec('ALTER TABLE usuario ADD COLUMN cargo VARCHAR(100)');
  if (!userColumns.includes('area')) db.exec('ALTER TABLE usuario ADD COLUMN area VARCHAR(100)');
  if (!userColumns.includes('removido_em')) db.exec('ALTER TABLE usuario ADD COLUMN removido_em DATETIME');
  if (!userColumns.includes('exclusao_em')) db.exec('ALTER TABLE usuario ADD COLUMN exclusao_em DATETIME');
  if (!userColumns.includes('reativado_em')) db.exec('ALTER TABLE usuario ADD COLUMN reativado_em DATETIME');
  const eventColumns = db.prepare('PRAGMA table_info(evento)').all().map((column) => column.name);
  if (!eventColumns.includes('hora_inicio')) db.exec('ALTER TABLE evento ADD COLUMN hora_inicio TIME');
  if (!eventColumns.includes('hora_fim')) db.exec('ALTER TABLE evento ADD COLUMN hora_fim TIME');
}

initDb();
