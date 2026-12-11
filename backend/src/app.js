import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from './db.js';
import { authenticate, authorize, signToken } from './auth.js';

export const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(morgan(process.env.NODE_ENV === 'test' ? 'tiny' : 'dev'));

const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) return res.status(400).json({ error: 'Dados inválidos.', detalhes: result.error.issues });
  req.body = result.data;
  next();
};
const idParam = z.object({ id: z.coerce.number().int().positive() });
const ACCOUNT_RETENTION_DAYS = 60;

function processExpiredAccountRemovals() {
  const now = new Date();
  const users = db.prepare(
    'SELECT id_usuario FROM usuario WHERE ativo=0 AND exclusao_em IS NOT NULL',
  ).all();

  for (const user of users) {
    const record = db.prepare(
      'SELECT exclusao_em FROM usuario WHERE id_usuario=?',
    ).get(user.id_usuario);
    if (!record?.exclusao_em) continue;
    if (new Date(record.exclusao_em).getTime() > now.getTime()) continue;

    db.prepare(`
      UPDATE usuario
      SET nome=?,
          email=?,
          senha_hash=?,
          telefone=NULL,
          cargo=NULL,
          removido_em=?,
          exclusao_em=?,
          reativado_em=NULL
      WHERE id_usuario=?
    `).run(
      `Profissional removido ${user.id_usuario}`,
      `removido-${user.id_usuario}-${randomUUID()}@contas.invalid`,
      bcrypt.hashSync(randomUUID(), 10),
      record.exclusao_em,
      record.exclusao_em,
      user.id_usuario,
    );
  }
}

processExpiredAccountRemovals();
const accountRemovalCleanup = setInterval(processExpiredAccountRemovals, 24 * 60 * 60 * 1000);
accountRemovalCleanup.unref?.();
function getIsoWeekday(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date.getUTCDay() || 7;
}
const dateValue = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => getIsoWeekday(value) !== null, { message: 'Data inválida.' });
const weekdayDate = dateValue.refine((value) => {
  const weekday = getIsoWeekday(value);
  return weekday !== null && weekday <= 5;
}, { message: 'A data deve ser de segunda a sexta-feira.' });

function timeToMinutes(value) {
  if (!/^\d{2}:\d{2}$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return (hours * 60) + minutes;
}

function validateDuration(startTime, endTime, maxMinutes, label) {
  if (!startTime || !endTime) return null;
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start === null || end === null) return 'Horário inválido.';
  if (end <= start) return 'O horário de término deve ser posterior ao início.';
  if (end - start > maxMinutes) return `A duração máxima é de ${label}.`;
  return null;
}

app.get('/api/health', (_, res) => res.json({ status: 'ok', sistema: 'SGCV' }));

app.post('/api/auth/login', validate(z.object({ email: z.email(), senha: z.string().min(6) })), (req, res) => {
  const email = req.body.email.trim().toLowerCase();
  const user = db.prepare('SELECT * FROM usuario WHERE email = ?').get(email);
  if (!user || !user.ativo || !bcrypt.compareSync(req.body.senha, user.senha_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }
  db.prepare('INSERT INTO usuario_acesso (id_usuario,data_acesso) VALUES (?,?)').run(user.id_usuario, new Date().toISOString());
  res.json({ token: signToken(user), user: { id: user.id_usuario, nome: user.nome, email: user.email, perfil: user.perfil } });
});

app.use('/api', authenticate);

app.get('/api/usuarios/me', (req, res) => res.json(req.user));
app.get('/api/usuarios', authorize('Direção'), (_, res) => {
  const users = db.prepare('SELECT id_usuario,nome,email,perfil,telefone,cargo,area,ativo,removido_em,exclusao_em,reativado_em FROM usuario ORDER BY nome').all();
  res.json(users.map((user) => {
    const acessos = db.prepare('SELECT data_acesso FROM usuario_acesso WHERE id_usuario=? ORDER BY data_acesso DESC LIMIT 20').all(user.id_usuario);
    return { ...user, ultimo_acesso: acessos[0]?.data_acesso ?? null, acessos };
  }));
});
app.post('/api/usuarios', authorize('Direção'), validate(z.object({
  nome:z.string().min(2),
  email:z.email(),
  senha:z.string().min(6),
  perfil:z.enum(['Direção','Oficineiro','Profissional de Saúde']),
  telefone:z.string().optional(),
  cargo:z.string().optional(),
  area:z.string().optional(),
})), (req,res)=>{
  try {
    const r = db.prepare('INSERT INTO usuario(nome,email,senha_hash,perfil,telefone,cargo,area,ativo) VALUES(?,?,?,?,?,?,?,1)').run(req.body.nome,req.body.email.toLowerCase(),bcrypt.hashSync(req.body.senha,10),req.body.perfil,req.body.telefone||null,req.body.cargo||null,req.body.area||null);
    res.status(201).json(db.prepare('SELECT id_usuario,nome,email,perfil,telefone,cargo,area,ativo FROM usuario WHERE id_usuario=?').get(r.lastInsertRowid));
  } catch {
    res.status(409).json({ error:'E-mail já cadastrado.' });
  }
});
app.patch('/api/usuarios/:id', authorize('Direção'), validate(z.object({
  nome:z.string().min(2).optional(),
  email:z.email().optional(),
  senha:z.string().min(6).optional(),
  perfil:z.enum(['Direção','Oficineiro','Profissional de Saúde']).optional(),
  telefone:z.string().optional(),
  cargo:z.string().optional(),
  area:z.string().optional(),
  ativo:z.boolean().optional()
}).refine(v=>Object.keys(v).length>0)), (req,res)=>{
  const id=Number(req.params.id);
  if (req.body.ativo === false && req.user.sub === id) {
    return res.status(400).json({error:'Não é possível remover o próprio acesso.'});
  }
  const current=db.prepare('SELECT ativo FROM usuario WHERE id_usuario=?').get(id);
  if (!current) return res.status(404).json({error:'Usuário não encontrado.'});
  const fields=[];
  const values=[];
  for (const [key,value] of Object.entries(req.body)) {
    if (key === 'senha') {
      fields.push('senha_hash = ?');
      values.push(bcrypt.hashSync(value,10));
    } else if (key === 'ativo') {
      fields.push('ativo = ?');
      values.push(value ? 1 : 0);
      if (value) {
        fields.push('removido_em = NULL');
        fields.push('exclusao_em = NULL');
        fields.push('reativado_em = ?');
        values.push(new Date().toISOString());
      } else {
        const removedAt=new Date();
        const deletionAt=new Date(removedAt);
        deletionAt.setUTCDate(deletionAt.getUTCDate()+ACCOUNT_RETENTION_DAYS);
        fields.push('removido_em = ?');
        fields.push('exclusao_em = ?');
        fields.push('reativado_em = NULL');
        values.push(removedAt.toISOString(), deletionAt.toISOString());
      }
    } else {
      fields.push(`${key} = ?`);
      values.push(value);
    }
  }
  try {
    values.push(id);
    db.prepare(`UPDATE usuario SET ${fields.join(',')} WHERE id_usuario=?`).run(...values);
  } catch {
    return res.status(409).json({error:'E-mail já cadastrado.'});
  }
  res.json(db.prepare('SELECT * FROM usuario WHERE id_usuario=?').get(id));
});

app.get('/api/idosos', authorize('Direção','Oficineiro','Profissional de Saúde'), (req,res)=>{
  let sql='SELECT * FROM idoso WHERE 1=1', params=[];
  if(req.query.nome){sql+=' AND nome LIKE ?';params.push(`%${req.query.nome}%`);} 
  if(req.query.situacao){sql+=' AND situacao = ?';params.push(req.query.situacao);} 
  const idosos = db.prepare(sql+' ORDER BY nome').all(...params);
  res.json(idosos.map((idoso) => ({
    ...idoso,
    responsaveis: db.prepare('SELECT * FROM responsavel WHERE id_idoso=?').all(idoso.id_idoso),
  })));
});
app.get('/api/idosos/:id', authorize('Direção','Oficineiro','Profissional de Saúde'), (req,res)=>{
  const id=Number(req.params.id); const idoso=db.prepare('SELECT * FROM idoso WHERE id_idoso=?').get(id); if(!idoso)return res.status(404).json({error:'Participante não encontrado.'});
  idoso.responsaveis=db.prepare('SELECT * FROM responsavel WHERE id_idoso=?').all(id); res.json(idoso);
});
app.post('/api/idosos', authorize('Direção'), validate(z.object({ nome:z.string().min(2), data_nascimento:z.string().regex(/^\d{4}-\d{2}-\d{2}$/), contatos_emergencia:z.string().min(8), telefone:z.string().optional(), endereco:z.string().optional(), restricoes_saude:z.string().optional(), responsavel:z.object({nome:z.string().min(2),telefone:z.string().min(8),email:z.email().optional().or(z.literal('')),vinculo:z.string().min(2)}) })), (req,res)=>{
  const tx=db.transaction(()=>{const r=db.prepare('INSERT INTO idoso(nome,data_nascimento,contatos_emergencia,telefone,endereco,restricoes_saude,situacao) VALUES(?,?,?,?,?,?,\'ativo\')').run(req.body.nome,req.body.data_nascimento,req.body.contatos_emergencia,req.body.telefone||null,req.body.endereco||null,req.body.restricoes_saude||null);const id=r.lastInsertRowid;const x=req.body.responsavel;db.prepare('INSERT INTO responsavel(id_idoso,nome,telefone,email,vinculo) VALUES(?,?,?,?,?)').run(id,x.nome,x.telefone,x.email||null,x.vinculo);return id;});
  const id=tx(); res.status(201).json(db.prepare('SELECT * FROM idoso WHERE id_idoso=?').get(id));
});
app.patch('/api/idosos/:id', authorize('Direção'), validate(z.object({ nome:z.string().optional(), data_nascimento:z.string().optional(), contatos_emergencia:z.string().optional(), telefone:z.string().optional(), endereco:z.string().optional(), restricoes_saude:z.string().optional(), situacao:z.enum(['ativo','inativo','desligado']).optional(), motivo_desligamento:z.string().optional(), responsavel:z.object({nome:z.string().min(2),telefone:z.string().min(8),email:z.email().optional().or(z.literal('')),vinculo:z.string().min(2)}).optional() }).refine(v=>v.situacao!=='desligado'||!!v.motivo_desligamento,{message:'Motivo obrigatório para desligamento.'})), (req,res)=>{
  const id=Number(req.params.id); if(!db.prepare('SELECT 1 FROM idoso WHERE id_idoso=?').get(id))return res.status(404).json({error:'Participante não encontrado.'});
  const { responsavel, ...idosoFields } = req.body;
  const fields=Object.keys(idosoFields).map(k=>`${k}=?`); if(!fields.length&&!responsavel)return res.status(400).json({error:'Nenhum campo informado.'});
  const update=db.transaction(()=>{
    if(fields.length)db.prepare(`UPDATE idoso SET ${fields.join(',')} WHERE id_idoso=?`).run(...Object.values(idosoFields),id);
    if(responsavel){
      const current=db.prepare('SELECT id_responsavel FROM responsavel WHERE id_idoso=? ORDER BY id_responsavel LIMIT 1').get(id);
      if(current)db.prepare('UPDATE responsavel SET nome=?,telefone=?,email=?,vinculo=? WHERE id_responsavel=?').run(responsavel.nome,responsavel.telefone,responsavel.email||null,responsavel.vinculo,current.id_responsavel);
      else db.prepare('INSERT INTO responsavel(id_idoso,nome,telefone,email,vinculo) VALUES(?,?,?,?,?)').run(id,responsavel.nome,responsavel.telefone,responsavel.email||null,responsavel.vinculo);
    }
  });
  update();
  res.json(db.prepare('SELECT * FROM idoso WHERE id_idoso=?').get(id));
});

app.get('/api/oficinas', authenticate, (req,res)=>{
  const oficinas=db.prepare('SELECT o.*,u.nome AS oficineiro FROM oficina o JOIN usuario u ON u.id_usuario=o.id_oficineiro ORDER BY o.nome').all();
  res.json(oficinas.map((oficina)=>({
    ...oficina,
    horarios:db.prepare('SELECT dia_semana,hora_inicio,hora_fim FROM horario_oficina WHERE id_oficina=? ORDER BY dia_semana,hora_inicio').all(oficina.id_oficina),
  })));
});
app.post('/api/oficinas', authorize('Direção'), validate(z.object({ nome:z.string().min(2), descricao:z.string().optional(), capacidade_maxima:z.coerce.number().int().positive(), id_oficineiro:z.coerce.number().int().positive(), situacao:z.enum(['planejada','em andamento','concluida','cancelada']).optional(), horarios:z.array(z.object({dia_semana:z.number().int().min(1).max(5),hora_inicio:z.string().regex(/^\d{2}:\d{2}$/),hora_fim:z.string().regex(/^\d{2}:\d{2}$/)})).min(1), data_inicio:z.string().optional(),data_fim:z.string().optional()})), (req,res)=>{
  const o=req.body;
  for(const schedule of o.horarios){
    const durationError=validateDuration(schedule.hora_inicio,schedule.hora_fim,120,'2 horas');
    if(durationError)return res.status(400).json({error:durationError});
  }
  const responsable=db.prepare('SELECT * FROM usuario WHERE id_usuario=? AND perfil=? AND ativo=1').get(o.id_oficineiro,'Oficineiro');if(!responsable)return res.status(400).json({error:'Oficineiro inválido.'});
  for(const h of o.horarios){for(const x of db.prepare('SELECT ho.* FROM horario_oficina ho JOIN oficina of ON of.id_oficina=ho.id_oficina WHERE ho.dia_semana=? AND of.id_oficineiro=? AND of.situacao<>\'cancelada\'').all(h.dia_semana,o.id_oficineiro)){if(h.hora_inicio<x.hora_fim&&h.hora_fim>x.hora_inicio)return res.status(409).json({error:'Conflito de horário para o oficineiro.'});}}
  const tx=db.transaction(()=>{const r=db.prepare('INSERT INTO oficina(id_oficineiro,nome,descricao,capacidade_maxima,situacao,data_inicio,data_fim) VALUES(?,?,?,?,?,?,?)').run(o.id_oficineiro,o.nome,o.descricao||null,o.capacidade_maxima,o.situacao||'planejada',o.data_inicio||null,o.data_fim||null);for(const h of o.horarios)db.prepare('INSERT INTO horario_oficina(id_oficina,dia_semana,hora_inicio,hora_fim) VALUES(?,?,?,?)').run(r.lastInsertRowid,h.dia_semana,h.hora_inicio,h.hora_fim);return r.lastInsertRowid});res.status(201).json(db.prepare('SELECT * FROM oficina WHERE id_oficina=?').get(tx()));
});
app.patch('/api/oficinas/:id', authorize('Direção'), validate(z.object({
  nome:z.string().min(2).optional(),
  descricao:z.string().optional(),
  capacidade_maxima:z.coerce.number().int().positive().optional(),
  id_oficineiro:z.coerce.number().int().positive().optional(),
  situacao:z.enum(['planejada','em andamento','concluida','cancelada']).optional(),
  horarios:z.array(z.object({dia_semana:z.number().int().min(1).max(5),hora_inicio:z.string().regex(/^\d{2}:\d{2}$/),hora_fim:z.string().regex(/^\d{2}:\d{2}$/)})).min(1).optional(),
  data_inicio:z.string().optional(),
  data_fim:z.string().optional(),
}).refine((value)=>Object.keys(value).length>0)), (req,res)=>{
  const id=Number(req.params.id);
  const current=db.prepare('SELECT * FROM oficina WHERE id_oficina=?').get(id);
  if(!current)return res.status(404).json({error:'Oficina não encontrada.'});
  const {horarios,...fieldsToUpdate}=req.body;
  const responsibleId=fieldsToUpdate.id_oficineiro ?? current.id_oficineiro;
  const responsable=db.prepare('SELECT * FROM usuario WHERE id_usuario=? AND perfil=? AND ativo=1').get(responsibleId,'Oficineiro');
  if(!responsable)return res.status(400).json({error:'Oficineiro inválido.'});
  if(fieldsToUpdate.capacidade_maxima!==undefined){
    const activeEnrollments=db.prepare("SELECT COUNT(*) AS total FROM inscricao WHERE id_oficina=? AND status='ativa'").get(id).total;
    if(fieldsToUpdate.capacidade_maxima<activeEnrollments)return res.status(400).json({error:'A capacidade não pode ser menor que as inscrições ativas.'});
  }
  const requestedSchedule=horarios ?? db.prepare('SELECT dia_semana,hora_inicio,hora_fim FROM horario_oficina WHERE id_oficina=?').all(id);
  for(const schedule of requestedSchedule){
    const durationError=validateDuration(schedule.hora_inicio,schedule.hora_fim,120,'2 horas');
    if(durationError)return res.status(400).json({error:durationError});
    const conflicts=db.prepare("SELECT ho.* FROM horario_oficina ho JOIN oficina o ON o.id_oficina=ho.id_oficina WHERE ho.dia_semana=? AND o.id_oficineiro=? AND o.id_oficina<>? AND o.situacao<>'cancelada'").all(schedule.dia_semana,responsibleId,id);
    if(conflicts.some((conflict)=>schedule.hora_inicio<conflict.hora_fim&&schedule.hora_fim>conflict.hora_inicio))return res.status(409).json({error:'Conflito de horário para o oficineiro.'});
  }
  const update=db.transaction(()=>{
    const fields=Object.keys(fieldsToUpdate).map((key)=>`${key}=?`);
    if(fields.length)db.prepare(`UPDATE oficina SET ${fields.join(',')} WHERE id_oficina=?`).run(...Object.values(fieldsToUpdate),id);
    if(horarios){
      db.prepare('DELETE FROM horario_oficina WHERE id_oficina=?').run(id);
      for(const schedule of horarios)db.prepare('INSERT INTO horario_oficina(id_oficina,dia_semana,hora_inicio,hora_fim) VALUES(?,?,?,?)').run(id,schedule.dia_semana,schedule.hora_inicio,schedule.hora_fim);
    }
  });
  update();
  res.json(db.prepare('SELECT * FROM oficina WHERE id_oficina=?').get(id));
});

app.get('/api/inscricoes', authorize('Direção','Oficineiro','Profissional de Saúde'), (req,res)=>{
  const rows=db.prepare('SELECT i.*,io.nome AS participante,o.nome AS oficina FROM inscricao i JOIN idoso io ON io.id_idoso=i.id_idoso JOIN oficina o ON o.id_oficina=i.id_oficina ORDER BY i.data_matricula DESC,i.id_iscricao DESC').all();
  res.json(rows);
});
app.post('/api/inscricoes', authorize('Direção','Oficineiro'), validate(z.object({id_idoso:z.coerce.number().positive(),id_oficina:z.coerce.number().positive(),data_matricula:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)})), (req,res)=>{
  const {id_idoso,id_oficina,data_matricula}=req.body;const idoso=db.prepare('SELECT * FROM idoso WHERE id_idoso=?').get(id_idoso);if(!idoso||idoso.situacao!=='ativo')return res.status(400).json({error:'Participante ativo obrigatório.'});
  const oficina=db.prepare('SELECT * FROM oficina WHERE id_oficina=?').get(id_oficina);if(!oficina||oficina.situacao==='cancelada')return res.status(400).json({error:'Oficina indisponível.'});
  if(req.user.perfil==='Oficineiro'&&oficina.id_oficineiro!==req.user.sub)return res.status(403).json({error:'Inscrição permitida apenas em oficinas sob sua responsabilidade.'});
  const vagas=db.prepare("SELECT COUNT(*) c FROM inscricao WHERE id_oficina=? AND status='ativa'").get(id_oficina).c;if(vagas>=oficina.capacidade_maxima)return res.status(409).json({error:'Capacidade máxima atingida.'});
  const horarios=db.prepare('SELECT * FROM horario_oficina WHERE id_oficina=?').all(id_oficina);for(const h of horarios){for(const x of db.prepare("SELECT ho.* FROM inscricao i JOIN horario_oficina ho ON ho.id_oficina=i.id_oficina WHERE i.id_idoso=? AND i.status='ativa' AND ho.dia_semana=?").all(id_idoso,h.dia_semana)){if(h.hora_inicio<x.hora_fim&&h.hora_fim>x.hora_inicio)return res.status(409).json({error:'Conflito de horário para o participante.'});}}
  try{const r=db.prepare("INSERT INTO inscricao(id_idoso,id_oficina,data_matricula,status) VALUES(?,?,?,'ativa')").run(id_idoso,id_oficina,data_matricula);res.status(201).json(db.prepare('SELECT * FROM inscricao WHERE id_iscricao=?').get(r.lastInsertRowid));}catch{return res.status(409).json({error:'Inscrição já existe.'});}
});
app.patch('/api/inscricoes/:id/cancelar', authorize('Direção','Oficineiro'), (req,res)=>{const id=Number(req.params.id);const enrollment=db.prepare('SELECT * FROM inscricao WHERE id_iscricao=?').get(id);if(!enrollment)return res.status(404).json({error:'Inscrição ativa não encontrada.'});const workshop=db.prepare('SELECT id_oficineiro FROM oficina WHERE id_oficina=?').get(enrollment.id_oficina);if(req.user.perfil==='Oficineiro'&&workshop?.id_oficineiro!==req.user.sub)return res.status(403).json({error:'Cancelamento permitido apenas em oficinas sob sua responsabilidade.'});const r=db.prepare("UPDATE inscricao SET status='cancelada' WHERE id_iscricao=? AND status='ativa'").run(id);if(!r.changes)return res.status(404).json({error:'Inscrição ativa não encontrada.'});res.json(db.prepare('SELECT * FROM inscricao WHERE id_iscricao=?').get(id));});

app.get('/api/frequencias', authorize('Direção','Oficineiro','Profissional de Saúde'), (req,res)=>{
  let sql='SELECT f.*,io.nome AS participante,o.nome AS oficina,u.nome AS oficineiro FROM frequencia f JOIN idoso io ON io.id_idoso=f.id_idoso JOIN oficina o ON o.id_oficina=f.id_oficina JOIN usuario u ON u.id_usuario=o.id_oficineiro WHERE 1=1';
  const params=[];
  if(req.query.id_oficina){sql+=' AND f.id_oficina=?';params.push(Number(req.query.id_oficina));}
  if(req.query.id_idoso){sql+=' AND f.id_idoso=?';params.push(Number(req.query.id_idoso));}
  if(req.query.inicio){sql+=' AND f.data_registro>=?';params.push(req.query.inicio);}
  if(req.query.fim){sql+=' AND f.data_registro<=?';params.push(req.query.fim);}
  if(req.user.perfil==='Oficineiro'){sql+=' AND o.id_oficineiro=?';params.push(req.user.sub);}
  res.json(db.prepare(sql+' ORDER BY f.data_registro DESC,f.id_frequencia DESC').all(...params));
});
app.get('/api/oficinas/:id/frequencias', authorize('Direção','Oficineiro'), (req,res)=>{const id=Number(req.params.id);if(req.user.perfil==='Oficineiro'&&!db.prepare('SELECT 1 FROM oficina WHERE id_oficina=? AND id_oficineiro=?').get(id,req.user.sub))return res.status(403).json({error:'Esta oficina não pertence a você.'});res.json(db.prepare('SELECT * FROM frequencia WHERE id_oficina=? AND data_registro=?').all(id,req.query.data||new Date().toISOString().slice(0,10)));});
app.post('/api/frequencias', authorize('Direção','Oficineiro'), validate(z.object({id_idoso:z.coerce.number().positive(),id_oficina:z.coerce.number().positive(),data_registro:dateValue,status:z.enum(['presente','ausente','ausencia_justificada'])})), (req,res)=>{
  const o=db.prepare('SELECT * FROM oficina WHERE id_oficina=?').get(req.body.id_oficina);if(!o||(req.user.perfil==='Oficineiro'&&o.id_oficineiro!==req.user.sub))return res.status(403).json({error:'Registro permitido apenas na oficina responsável.'});
  const weekday = getIsoWeekday(req.body.data_registro);
  const scheduledDays = db.prepare('SELECT dia_semana FROM horario_oficina WHERE id_oficina=?').all(o.id_oficina);
  if (!scheduledDays.some((schedule) => schedule.dia_semana === weekday)) {
    return res.status(400).json({error:'A frequência só pode ser registrada nos dias programados da oficina.'});
  }
  db.prepare('INSERT INTO frequencia(id_idoso,id_oficina,data_registro,status) VALUES(?,?,?,?) ON CONFLICT(id_idoso,id_oficina,data_registro) DO UPDATE SET status=excluded.status').run(req.body.id_idoso,req.body.id_oficina,req.body.data_registro,req.body.status);res.json({ok:true});
});

app.post('/api/ocorrencias', authorize('Profissional de Saúde'), validate(z.object({id_idoso:z.coerce.number().positive(),id_oficina:z.coerce.number().positive().optional(),tipo:z.string().min(2),data_ocorrencia:z.string().min(10),descricao:z.string().min(5),providencia:z.string().optional()})), (req,res)=>{
  const participant=db.prepare('SELECT situacao FROM idoso WHERE id_idoso=?').get(req.body.id_idoso);
  if(!participant||participant.situacao!=='ativo')return res.status(400).json({error:'É necessário um participante ativo para registrar a ocorrência.'});
  const tx=db.transaction(()=>{const r=db.prepare('INSERT INTO ocorrencia(id_idoso,id_profissional,id_oficina,tipo,data_ocorrencia,descricao,resolvida) VALUES(?,?,?,?,?,?,?)').run(req.body.id_idoso,req.user.sub,req.body.id_oficina||null,req.body.tipo,req.body.data_ocorrencia,req.body.descricao,req.body.providencia?1:0);if(req.body.providencia)db.prepare('INSERT INTO providencia(id_ocorrencia,data_registro,descricao) VALUES(?,?,?)').run(r.lastInsertRowid,new Date().toISOString(),req.body.providencia);return r.lastInsertRowid});res.status(201).json(db.prepare('SELECT * FROM ocorrencia WHERE id_ocorrencia=?').get(tx()));
});
app.get('/api/ocorrencias', authorize('Direção','Profissional de Saúde'), (req,res)=>{
  const rows=db.prepare('SELECT o.*,io.nome AS participante,u.nome AS profissional,of.nome AS oficina,p.descricao AS providencia,p.data_registro AS data_providencia FROM ocorrencia o JOIN idoso io ON io.id_idoso=o.id_idoso JOIN usuario u ON u.id_usuario=o.id_profissional LEFT JOIN oficina of ON of.id_oficina=o.id_oficina LEFT JOIN providencia p ON p.id_ocorrencia=o.id_ocorrencia ORDER BY o.data_ocorrencia DESC,o.id_ocorrencia DESC').all();
  res.json(rows);
});
app.post('/api/ocorrencias/:id/providencias', authorize('Direção','Profissional de Saúde'), validate(z.object({descricao:z.string().min(5),encerrar:z.boolean().optional()})), (req,res)=>{
  const id=Number(req.params.id);
  if(!db.prepare('SELECT 1 FROM ocorrencia WHERE id_ocorrencia=?').get(id))return res.status(404).json({error:'Ocorrência não encontrada.'});
  const current=db.prepare('SELECT id_providencia FROM providencia WHERE id_ocorrencia=?').get(id);
  const save=db.transaction(()=>{
    if(current)db.prepare('UPDATE providencia SET data_registro=?,descricao=? WHERE id_providencia=?').run(new Date().toISOString(),req.body.descricao,current.id_providencia);
    else db.prepare('INSERT INTO providencia(id_ocorrencia,data_registro,descricao) VALUES(?,?,?)').run(id,new Date().toISOString(),req.body.descricao);
    db.prepare('UPDATE ocorrencia SET resolvida=? WHERE id_ocorrencia=?').run(req.body.encerrar?1:0,id);
  });
  save();
  res.json(db.prepare('SELECT * FROM providencia WHERE id_ocorrencia=?').get(id));
});

app.get('/api/comunicacoes', authorize('Direção'), (req,res)=>{
  res.json(db.prepare('SELECT c.*,r.nome AS responsavel,r.id_idoso,io.nome AS participante,u.nome AS registrado_por FROM comunicacao_responsavel c JOIN responsavel r ON r.id_responsavel=c.id_responsavel JOIN idoso io ON io.id_idoso=r.id_idoso JOIN usuario u ON u.id_usuario=c.id_direcao ORDER BY c.data_comunicacao DESC,c.id_comunicacao DESC').all());
});
app.post('/api/comunicacoes', authorize('Direção'), validate(z.object({id_responsavel:z.coerce.number().positive(),data_comunicacao:z.string().min(10),meio_utilizado:z.string().min(2),motivo:z.string().min(5)})), (req,res)=>{const r=db.prepare('INSERT INTO comunicacao_responsavel(id_responsavel,id_direcao,data_comunicacao,meio_utilizado,motivo) VALUES(?,?,?,?,?)').run(req.body.id_responsavel,req.user.sub,req.body.data_comunicacao,req.body.meio_utilizado,req.body.motivo);res.status(201).json(db.prepare('SELECT * FROM comunicacao_responsavel WHERE id_comunicacao=?').get(r.lastInsertRowid));});

app.post('/api/eventos', authorize('Direção'), validate(z.object({nome:z.string().min(2),descricao:z.string().optional(),data_evento:weekdayDate,hora_inicio:z.string().regex(/^\d{2}:\d{2}$/).optional(),hora_fim:z.string().regex(/^\d{2}:\d{2}$/).optional()})), (req,res)=>{
  const durationError=validateDuration(req.body.hora_inicio,req.body.hora_fim,240,'4 horas');
  if(durationError)return res.status(400).json({error:durationError});
  const r=db.prepare('INSERT INTO evento(nome,descricao,data_evento,hora_inicio,hora_fim) VALUES(?,?,?,?,?)').run(req.body.nome,req.body.descricao||null,req.body.data_evento,req.body.hora_inicio||null,req.body.hora_fim||null);
  res.status(201).json(db.prepare('SELECT * FROM evento WHERE id_evento=?').get(r.lastInsertRowid));
});
app.patch('/api/eventos/:id', authorize('Direção'), validate(z.object({nome:z.string().min(2).optional(),descricao:z.string().optional(),data_evento:weekdayDate.optional(),hora_inicio:z.string().regex(/^\d{2}:\d{2}$/).optional(),hora_fim:z.string().regex(/^\d{2}:\d{2}$/).optional()}).refine((value)=>Object.keys(value).length>0)), (req,res)=>{
  const id=Number(req.params.id);
  const current=db.prepare('SELECT * FROM evento WHERE id_evento=?').get(id);
  if(!current)return res.status(404).json({error:'Evento não encontrado.'});
  const startTime=req.body.hora_inicio ?? current.hora_inicio;
  const endTime=req.body.hora_fim ?? current.hora_fim;
  const durationError=validateDuration(startTime,endTime,240,'4 horas');
  if(durationError)return res.status(400).json({error:durationError});
  const fields=Object.keys(req.body).map((key)=>`${key}=?`);
  db.prepare(`UPDATE evento SET ${fields.join(',')} WHERE id_evento=?`).run(...Object.values(req.body),id);
  res.json(db.prepare('SELECT * FROM evento WHERE id_evento=?').get(id));
});
app.get('/api/eventos', authenticate, (req,res)=>{let sql='SELECT * FROM evento WHERE 1=1',params=[];if(req.query.mes){sql+=' AND substr(data_evento,1,7)=?';params.push(req.query.mes);}res.json(db.prepare(sql+' ORDER BY data_evento,hora_inicio').all(...params));});

app.get('/api/idosos/:id/historico', authorize('Direção'), (req,res)=>{const id=Number(req.params.id);res.json({inscricoes:db.prepare('SELECT * FROM inscricao WHERE id_idoso=?').all(id),frequencias:db.prepare('SELECT * FROM frequencia WHERE id_idoso=? ORDER BY data_registro').all(id),ocorrencias:db.prepare('SELECT o.*,p.descricao AS providencia FROM ocorrencia o LEFT JOIN providencia p ON p.id_ocorrencia=o.id_ocorrencia WHERE o.id_idoso=?').all(id)});});
app.get('/api/configuracoes/faltas', authorize('Direção'), (_,res)=>{
  const limite=Number(db.prepare("SELECT valor FROM configuracao WHERE chave='limite_faltas'").get()?.valor||3);
  res.json({limite});
});
app.put('/api/configuracoes/faltas', authorize('Direção'), validate(z.object({limite:z.coerce.number().int().positive().max(30)})), (req,res)=>{db.prepare("INSERT INTO configuracao(chave,valor) VALUES('limite_faltas',?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor").run(String(req.body.limite));res.json({limite:req.body.limite});});
app.get('/api/painel', authorize('Direção'), (req,res)=>{
  const limite=Number(db.prepare("SELECT valor FROM configuracao WHERE chave='limite_faltas'").get()?.valor||3);
  const participantes=db.prepare("SELECT COUNT(*) AS total FROM idoso WHERE situacao='ativo'").get().total;
  const equipe=db.prepare('SELECT COUNT(*) AS total FROM usuario WHERE ativo=1').get().total;
  const oficinas=db.prepare("SELECT COUNT(*) AS total FROM oficina WHERE situacao IN ('planejada','em andamento')").get().total;
  const faltas=db.prepare("SELECT COUNT(*) AS total FROM frequencia WHERE status IN ('ausente','ausencia_justificada')").get().total;
  const presencas=db.prepare("SELECT COUNT(*) AS total FROM frequencia WHERE status='presente'").get().total;
  const ocorrencias=db.prepare('SELECT COUNT(*) AS total FROM ocorrencia').get().total;
  const sinalizados=db.prepare("SELECT io.id_idoso,io.nome,COUNT(*) AS consecutivas FROM frequencia f JOIN idoso io ON io.id_idoso=f.id_idoso WHERE f.status='ausente' GROUP BY io.id_idoso,io.nome HAVING consecutivas>=? ORDER BY consecutivas DESC").all(limite);
  res.json({participantes,equipe,oficinas,presencas,faltas,ocorrencias,frequencia:presencas+faltas?Math.round(presencas/(presencas+faltas)*100):0,limite_faltas:limite,sinalizados});
});
app.get('/api/idosos/:id/resumo/:mes', authorize('Direção'), (req,res)=>{const id=Number(req.params.id),mes=req.params.mes;res.json({presencas:db.prepare("SELECT * FROM frequencia WHERE id_idoso=? AND substr(data_registro,1,7)=?").all(id,mes),ocorrencias:db.prepare("SELECT o.*,p.descricao AS providencia FROM ocorrencia o LEFT JOIN providencia p ON p.id_ocorrencia=o.id_ocorrencia WHERE o.id_idoso=? AND substr(o.data_ocorrencia,1,7)=?").all(id,mes)});});

app.use((err, req, res, next) => { console.error(err); res.status(500).json({ error: 'Erro interno do servidor.' }); });
