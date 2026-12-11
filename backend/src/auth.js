import jwt from 'jsonwebtoken';
import { db } from './db.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'alterar-em-producao-sgcv-2026';

export function signToken(user) {
  return jwt.sign({ sub: user.id_usuario, email: user.email, perfil: user.perfil, nome: user.nome }, JWT_SECRET, { expiresIn: '8h' });
}

export function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Autenticação requerida.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT ativo FROM usuario WHERE id_usuario=?').get(req.user.sub);
    if (!user || !user.ativo) {
      return res.status(401).json({ error: 'Conta inativa ou removida.' });
    }
    next();
  } catch {
    return res.status(401).json({ error: 'Token inválido ou expirado.' });
  }
}

export function authorize(...perfis) {
  return (req, res, next) => {
    if (!perfis.includes(req.user.perfil)) return res.status(403).json({ error: 'Acesso não permitido para este perfil.' });
    next();
  };
}
