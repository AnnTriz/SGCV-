import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app.js';
import { db } from '../src/db.js';

const password = 'password-test-123';
const accounts = [
  ['Direção de teste', 'director@test.local', 'Direção'],
  ['Oficineiro de teste', 'instructor@test.local', 'Oficineiro'],
  ['Profissional de saúde de teste', 'health@test.local', 'Profissional de Saúde'],
];

beforeAll(() => {
  const insertUser = db.prepare('INSERT INTO usuario (nome,email,senha_hash,perfil,ativo) VALUES (?,?,?,?,1)');
  for (const [name, email, profile] of accounts) {
    insertUser.run(name, email, bcrypt.hashSync(password, 4), profile);
  }
});

async function login(email = 'director@test.local', senha = password) {
  const response = await request(app).post('/api/auth/login').send({ email, senha });
  return response.body.token;
}

async function createParticipant(token) {
  return request(app).post('/api/idosos').set('Authorization', `Bearer ${token}`).send({
    nome: 'Participante de teste',
    data_nascimento: '1950-05-10',
    contatos_emergencia: '11988887777',
    telefone: '11999990000',
    endereco: 'Rua de teste, 10',
    responsavel: { nome: 'Responsável de teste', telefone: '11988887777', email: '', vinculo: 'Filha' },
  });
}

describe('SGCV API', () => {
  it('rejeita login inválido', async () => {
    const response = await request(app).post('/api/auth/login').send({ email: 'director@test.local', senha: 'errada' });
    expect(response.status).toBe(401);
  });

  it('programa exclusão em 60 dias e permite reativar a conta', async () => {
    const directorToken = await login();
    const instructor = db.prepare("SELECT id_usuario FROM usuario WHERE email=?").get('instructor@test.local');

    const removed = await request(app)
      .patch(`/api/usuarios/${instructor.id_usuario}`)
      .set('Authorization', `Bearer ${directorToken}`)
      .send({ ativo: false });
    expect(removed.status).toBe(200);
    expect(removed.body.ativo).toBe(0);
    expect(removed.body.removido_em).toEqual(expect.any(String));
    expect(removed.body.exclusao_em).toEqual(expect.any(String));

    const inactiveLogin = await request(app).post('/api/auth/login').send({
      email: 'instructor@test.local',
      senha: password,
    });
    expect(inactiveLogin.status).toBe(401);

    const reactivated = await request(app)
      .patch(`/api/usuarios/${instructor.id_usuario}`)
      .set('Authorization', `Bearer ${directorToken}`)
      .send({ ativo: true });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.ativo).toBe(1);
    expect(reactivated.body.removido_em).toBeNull();
    expect(reactivated.body.exclusao_em).toBeNull();
  });

  it('difere a duração máxima de oficinas e eventos', async () => {
    const token = await login();
    const instructorId = db.prepare("SELECT id_usuario FROM usuario WHERE email='instructor@test.local'").get().id_usuario;

    const longWorkshop = await request(app).post('/api/oficinas').set('Authorization', `Bearer ${token}`).send({
      nome: 'Oficina longa',
      capacidade_maxima: 5,
      id_oficineiro: instructorId,
      horarios: [{ dia_semana: 1, hora_inicio: '08:00', hora_fim: '11:00' }],
    });
    expect(longWorkshop.status).toBe(400);
    expect(longWorkshop.body.error).toBe('A duração máxima é de 2 horas.');

    const longEvent = await request(app).post('/api/eventos').set('Authorization', `Bearer ${token}`).send({
      nome: 'Evento longo',
      data_evento: '2026-05-22',
      hora_inicio: '08:00',
      hora_fim: '13:00',
    });
    expect(longEvent.status).toBe(400);
    expect(longEvent.body.error).toBe('A duração máxima é de 4 horas.');

    const eventWithFourHours = await request(app).post('/api/eventos').set('Authorization', `Bearer ${token}`).send({
      nome: 'Evento permitido',
      data_evento: '2026-05-22',
      hora_inicio: '08:00',
      hora_fim: '12:00',
    });
    expect(eventWithFourHours.status).toBe(201);
  });

  it('trata conta inativa como dados inválidos', async () => {
    db.prepare("UPDATE usuario SET ativo=0 WHERE email=?").run('director@test.local');

    const response = await request(app).post('/api/auth/login').send({
      email: 'director@test.local',
      senha: password,
    });

    db.prepare("UPDATE usuario SET ativo=1 WHERE email=?").run('director@test.local');

    expect(response.status).toBe(401);
    expect(response.body.error).toBe('E-mail ou senha inválidos.');
  });

  it('health responde', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });

  it('bloqueia rota direta sem perfil', async () => {
    const response = await request(app).get('/api/usuarios');
    expect(response.status).toBe(401);
  });

  it('Direção acessa usuários', async () => {
    const token = await login();
    const response = await request(app).get('/api/usuarios').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(3);
    const director = response.body.find((user) => user.email === 'director@test.local');
    expect(director.ultimo_acesso).toEqual(expect.any(String));
    expect(director.acessos[0].data_acesso).toBe(director.ultimo_acesso);
  });

  it('valida dados inválidos no backend', async () => {
    const token = await login();
    const response = await request(app).post('/api/idosos').set('Authorization', `Bearer ${token}`).send({ nome: '', data_nascimento: '2026' });
    expect(response.status).toBe(400);
  });

  it('preserva telefone e contato de emergência no cadastro e edição', async () => {
    const token = await login();
    const created = await createParticipant(token);
    expect(created.status).toBe(201);
    const id = created.body.id_idoso;

    const fetched = await request(app).get(`/api/idosos/${id}`).set('Authorization', `Bearer ${token}`);
    expect(fetched.body.telefone).toBe('11999990000');
    expect(fetched.body.endereco).toBe('Rua de teste, 10');
    expect(fetched.body.responsaveis[0]).toMatchObject({ nome: 'Responsável de teste', telefone: '11988887777' });

    const listed = await request(app).get('/api/idosos').set('Authorization', `Bearer ${token}`);
    expect(listed.body.find((idoso) => idoso.id_idoso === id)).toMatchObject({
      telefone: '11999990000',
      responsaveis: [{ nome: 'Responsável de teste', telefone: '11988887777' }],
    });

    const updated = await request(app).patch(`/api/idosos/${id}`).set('Authorization', `Bearer ${token}`).send({
      nome: 'Participante atualizado',
      contatos_emergencia: '11977776666',
      telefone: '11966665555',
      endereco: 'Rua atualizada, 20',
      situacao: 'ativo',
      responsavel: { nome: 'Contato atualizado', telefone: '11977776666', email: '', vinculo: 'Filho' },
    });
    expect(updated.status).toBe(200);
    const refetched = await request(app).get(`/api/idosos/${id}`).set('Authorization', `Bearer ${token}`);
    expect(refetched.body.telefone).toBe('11966665555');
    expect(refetched.body.endereco).toBe('Rua atualizada, 20');
    expect(refetched.body.responsaveis[0]).toMatchObject({ nome: 'Contato atualizado', telefone: '11977776666' });
  });

  it('persiste oficinas, inscrições, chamadas, eventos e configurações', async () => {
    const token = await login();
    const instructorId = db.prepare("SELECT id_usuario FROM usuario WHERE email='instructor@test.local'").get().id_usuario;
    const participant = await createParticipant(token);
    const participantId = participant.body.id_idoso;

    for (const weekendDay of [6, 7]) {
      const weekendWorkshop = await request(app).post('/api/oficinas').set('Authorization', `Bearer ${token}`).send({
        nome: 'Oficina de fim de semana',
        capacidade_maxima: 5,
        id_oficineiro: instructorId,
        horarios: [{ dia_semana: weekendDay, hora_inicio: '10:00', hora_fim: '11:00' }],
      });
      expect(weekendWorkshop.status).toBe(400);
    }

    const createdWorkshop = await request(app).post('/api/oficinas').set('Authorization', `Bearer ${token}`).send({
      nome: 'Oficina de teste',
      descricao: 'Atividade de teste',
      capacidade_maxima: 5,
      id_oficineiro: instructorId,
      horarios: [{ dia_semana: 1, hora_inicio: '10:00', hora_fim: '11:00' }],
    });
    expect(createdWorkshop.status).toBe(201);
    const workshopId = createdWorkshop.body.id_oficina;
    for (const situacao of ['inativo', 'desligado']) {
      const participantToBlock = await createParticipant(token);
      const participantIdToBlock = participantToBlock.body.id_idoso;
      const statusUpdate = await request(app).patch(`/api/idosos/${participantIdToBlock}`).set('Authorization', `Bearer ${token}`).send({
        situacao,
        ...(situacao === 'desligado' ? { motivo_desligamento: 'Solicitação de teste' } : {}),
      });
      expect(statusUpdate.status).toBe(200);
      const blockedEnrollment = await request(app).post('/api/inscricoes').set('Authorization', `Bearer ${token}`).send({
        id_idoso: participantIdToBlock,
        id_oficina: workshopId,
        data_matricula: '2026-05-20',
      });
      expect(blockedEnrollment.status).toBe(400);
      expect(blockedEnrollment.body.error).toBe('Participante ativo obrigatório.');
    }
    const weekendWorkshopUpdate = await request(app).patch(`/api/oficinas/${workshopId}`).set('Authorization', `Bearer ${token}`).send({
      horarios: [{ dia_semana: 7, hora_inicio: '10:00', hora_fim: '11:00' }],
    });
    expect(weekendWorkshopUpdate.status).toBe(400);

    const workshops = await request(app).get('/api/oficinas').set('Authorization', `Bearer ${token}`);
    expect(workshops.body.find((workshop) => workshop.id_oficina === workshopId).horarios).toEqual([
      { dia_semana: 1, hora_inicio: '10:00', hora_fim: '11:00' },
    ]);

    const enrollment = await request(app).post('/api/inscricoes').set('Authorization', `Bearer ${token}`).send({
      id_idoso: participantId,
      id_oficina: workshopId,
      data_matricula: '2026-05-20',
    });
    expect(enrollment.status).toBe(201);
    const enrollments = await request(app).get('/api/inscricoes').set('Authorization', `Bearer ${token}`);
    expect(enrollments.body[0]).toMatchObject({ id_idoso: participantId, id_oficina: workshopId, status: 'ativa' });

    const attendance = await request(app).post('/api/frequencias').set('Authorization', `Bearer ${token}`).send({
      id_idoso: participantId,
      id_oficina: workshopId,
      data_registro: '2026-05-18',
      status: 'presente',
    });
    expect(attendance.status).toBe(200);
    const unscheduledAttendance = await request(app).post('/api/frequencias').set('Authorization', `Bearer ${token}`).send({
      id_idoso: participantId,
      id_oficina: workshopId,
      data_registro: '2026-05-21',
      status: 'presente',
    });
    expect(unscheduledAttendance.status).toBe(400);
    const attendanceList = await request(app).get(`/api/frequencias?id_oficina=${workshopId}`).set('Authorization', `Bearer ${token}`);
    expect(attendanceList.body[0]).toMatchObject({ id_idoso: participantId, status: 'presente' });

    for (const weekendDate of ['2026-05-23', '2026-05-24']) {
      const weekendEvent = await request(app).post('/api/eventos').set('Authorization', `Bearer ${token}`).send({
        nome: 'Evento de fim de semana',
        data_evento: weekendDate,
      });
      expect(weekendEvent.status).toBe(400);
    }

    const event = await request(app).post('/api/eventos').set('Authorization', `Bearer ${token}`).send({
      nome: 'Evento de teste',
      data_evento: '2026-05-22',
      hora_inicio: '14:00',
      hora_fim: '15:00',
    });
    expect(event.status).toBe(201);
    const weekendEventUpdate = await request(app).patch(`/api/eventos/${event.body.id_evento}`).set('Authorization', `Bearer ${token}`).send({
      data_evento: '2026-05-24',
    });
    expect(weekendEventUpdate.status).toBe(400);
    const editedEvent = await request(app).patch(`/api/eventos/${event.body.id_evento}`).set('Authorization', `Bearer ${token}`).send({ nome: 'Evento atualizado' });
    expect(editedEvent.body.nome).toBe('Evento atualizado');

    const setting = await request(app).put('/api/configuracoes/faltas').set('Authorization', `Bearer ${token}`).send({ limite: 4 });
    expect(setting.body.limite).toBe(4);
    const settingRead = await request(app).get('/api/configuracoes/faltas').set('Authorization', `Bearer ${token}`);
    expect(settingRead.body.limite).toBe(4);
  });

  it('persiste ocorrências, providências e comunicações com responsáveis', async () => {
    const directorToken = await login();
    const healthToken = await login('health@test.local');
    const participant = await createParticipant(directorToken);
    const responsibleId = db.prepare('SELECT id_responsavel FROM responsavel WHERE id_idoso=?').get(participant.body.id_idoso).id_responsavel;

    for (const situacao of ['inativo', 'desligado']) {
      const participantToBlock = await createParticipant(directorToken);
      const statusUpdate = await request(app).patch(`/api/idosos/${participantToBlock.body.id_idoso}`).set('Authorization', `Bearer ${directorToken}`).send({
        situacao,
        ...(situacao === 'desligado' ? { motivo_desligamento: 'Solicitação de teste' } : {}),
      });
      expect(statusUpdate.status).toBe(200);
      const blockedOccurrence = await request(app).post('/api/ocorrencias').set('Authorization', `Bearer ${healthToken}`).send({
        id_idoso: participantToBlock.body.id_idoso,
        tipo: 'Acompanhamento',
        data_ocorrencia: '2026-05-22T09:00:00.000Z',
        descricao: 'Registro de atendimento de teste.',
      });
      expect(blockedOccurrence.status).toBe(400);
      expect(blockedOccurrence.body.error).toBe('É necessário um participante ativo para registrar a ocorrência.');
    }

    const occurrence = await request(app).post('/api/ocorrencias').set('Authorization', `Bearer ${healthToken}`).send({
      id_idoso: participant.body.id_idoso,
      tipo: 'Acompanhamento',
      data_ocorrencia: '2026-05-22T09:00:00.000Z',
      descricao: 'Registro de atendimento de teste.',
    });
    expect(occurrence.status).toBe(201);

    const savedAction = await request(app).post(`/api/ocorrencias/${occurrence.body.id_ocorrencia}/providencias`)
      .set('Authorization', `Bearer ${healthToken}`)
      .send({ descricao: 'Contato realizado com o responsável.', encerrar: true });
    expect(savedAction.status).toBe(200);
    const occurrences = await request(app).get('/api/ocorrencias').set('Authorization', `Bearer ${directorToken}`);
    expect(occurrences.body[0]).toMatchObject({
      id_ocorrencia: occurrence.body.id_ocorrencia,
      resolvida: 1,
      providencia: 'Contato realizado com o responsável.',
    });

    const directorAction = await request(app).post(`/api/ocorrencias/${occurrence.body.id_ocorrencia}/providencias`)
      .set('Authorization', `Bearer ${directorToken}`)
      .send({ descricao: 'Providência registrada pela Direção.', encerrar: true });
    expect(directorAction.status).toBe(200);
    const directorOccurrences = await request(app).get('/api/ocorrencias').set('Authorization', `Bearer ${directorToken}`);
    expect(directorOccurrences.body[0]).toMatchObject({
      id_ocorrencia: occurrence.body.id_ocorrencia,
      resolvida: 1,
      providencia: 'Providência registrada pela Direção.',
    });

    const communication = await request(app).post('/api/comunicacoes').set('Authorization', `Bearer ${directorToken}`).send({
      id_responsavel: responsibleId,
      data_comunicacao: '2026-05-22T10:00:00.000Z',
      meio_utilizado: 'Telefone',
      motivo: 'Acompanhamento do participante.',
    });
    expect(communication.status).toBe(201);
    const communications = await request(app).get('/api/comunicacoes').set('Authorization', `Bearer ${directorToken}`);
    expect(communications.body[0]).toMatchObject({
      id_responsavel: responsibleId,
      participante: 'Participante de teste',
      meio_utilizado: 'Telefone',
    });
  });

  it('Profissional de saúde não registra frequências', async () => {
    const token = await login('health@test.local');
    const response = await request(app).post('/api/frequencias').set('Authorization', `Bearer ${token}`).send({
      id_idoso: 1,
      id_oficina: 1,
      data_registro: '2026-12-04',
      status: 'presente',
    });
    expect(response.status).toBe(403);
  });

  it('CRUD de participante: cria, consulta, atualiza e realiza exclusão lógica', async () => {
    const token = await login();

    const created = await createParticipant(token);
    expect(created.status).toBe(201);
    const id = created.body.id_idoso;

    const read = await request(app).get(`/api/idosos/${id}`).set('Authorization', `Bearer ${token}`);
    expect(read.status).toBe(200);
    expect(read.body.nome).toBe('Participante de teste');

    const updated = await request(app).patch(`/api/idosos/${id}`).set('Authorization', `Bearer ${token}`).send({
      nome: 'Participante atualizado',
      situacao: 'ativo',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.nome).toBe('Participante atualizado');

    const workshopResponse = await request(app).post('/api/oficinas').set('Authorization', `Bearer ${token}`).send({
      nome: `Oficina do participante ${id}`,
      capacidade_maxima: 5,
      id_oficineiro: db.prepare("SELECT id_usuario FROM usuario WHERE email='instructor@test.local'").get().id_usuario,
      horarios: [{ dia_semana: 2, hora_inicio: '13:00', hora_fim: '14:00' }],
    });
    expect(workshopResponse.status).toBe(201);
    const workshopId = workshopResponse.body.id_oficina;

    const enrollment = await request(app).post('/api/inscricoes').set('Authorization', `Bearer ${token}`).send({
      id_idoso: id,
      id_oficina: workshopId,
      data_matricula: '2026-05-20',
    });
    expect(enrollment.status).toBe(201);

    const cancelled = await request(app)
      .patch(`/api/inscricoes/${enrollment.body.id_iscricao}/cancelar`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelada');

    const disconnected = await request(app).patch(`/api/idosos/${id}`).set('Authorization', `Bearer ${token}`).send({
      situacao: 'desligado',
      motivo_desligamento: 'Encerramento solicitado em teste',
    });
    expect(disconnected.status).toBe(200);
    expect(disconnected.body.situacao).toBe('desligado');
  });

  it('valida dados inválidos em cadastro e atualização', async () => {
    const token = await login();

    const invalidCreate = await request(app).post('/api/idosos').set('Authorization', `Bearer ${token}`).send({
      nome: '',
      data_nascimento: 'data-inválida',
      contatos_emergencia: '',
    });
    expect(invalidCreate.status).toBe(400);
    expect(invalidCreate.body.error).toBe('Dados inválidos.');

    const invalidUpdate = await request(app).patch('/api/idosos/999999').set('Authorization', `Bearer ${token}`).send({
      nome: 'Nome válido',
    });
    expect(invalidUpdate.status).toBe(404);
    expect(invalidUpdate.body.error).toBe('Participante não encontrado.');
  });

  it('trata consultas e cancelamentos de registros inexistentes', async () => {
    const token = await login();

    const missingParticipant = await request(app).get('/api/idosos/999999').set('Authorization', `Bearer ${token}`);
    expect(missingParticipant.status).toBe(404);
    expect(missingParticipant.body.error).toBe('Participante não encontrado.');

    const missingEnrollment = await request(app)
      .patch('/api/inscricoes/999999/cancelar')
      .set('Authorization', `Bearer ${token}`);
    expect(missingEnrollment.status).toBe(404);
    expect(missingEnrollment.body.error).toBe('Inscrição ativa não encontrada.');

    const missingWorkshop = await request(app).patch('/api/oficinas/999999').set('Authorization', `Bearer ${token}`).send({
      nome: 'Oficina inexistente',
    });
    expect(missingWorkshop.status).toBe(404);
    expect(missingWorkshop.body.error).toBe('Oficina não encontrada.');

    const missingEvent = await request(app).patch('/api/eventos/999999').set('Authorization', `Bearer ${token}`).send({
      nome: 'Evento inexistente',
    });
    expect(missingEvent.status).toBe(404);
    expect(missingEvent.body.error).toBe('Evento não encontrado.');
  });
});
