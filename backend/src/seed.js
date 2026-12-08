import bcrypt from 'bcryptjs';
import { db } from './db.js';

const accounts = [
  [
    process.env.SGCV_ADMIN_NAME,
    process.env.SGCV_ADMIN_EMAIL,
    process.env.SGCV_ADMIN_PASSWORD,
    'Direção',
  ],
];

const [adminName, adminEmail, adminPassword, adminProfile] = accounts[0];
if (!adminName || !adminEmail || !adminPassword || adminPassword.length < 12) {
  throw new Error('Defina SGCV_ADMIN_NAME, SGCV_ADMIN_EMAIL e SGCV_ADMIN_PASSWORD (mínimo 12 caracteres).');
}

db.prepare('INSERT OR IGNORE INTO usuario (nome,email,senha_hash,perfil,ativo) VALUES (?,?,?,?,1)')
  .run(adminName, adminEmail.toLowerCase(), bcrypt.hashSync(adminPassword, 10), adminProfile);
db.prepare("INSERT OR IGNORE INTO configuracao (chave,valor) VALUES ('limite_faltas','3')").run();
console.log('Administrador inicial e configurações criados.');
