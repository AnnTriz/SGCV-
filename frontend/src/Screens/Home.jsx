import React, { useEffect, useMemo, useState } from 'react';
import { defaultScreen, screens } from '../screenCatalog';
import { api } from '../api';

const navigationGroups = [
  { title: 'Visão geral', ids: [defaultScreen.id] },
  { title: 'Participantes', ids: ['listagem_de_participantes', 'ocorr_ncias_e_atendimentos_de_sa_de'] },
  { title: 'Equipe', ids: ['gest_o_da_equipe'] },
  { title: 'Oficinas', ids: ['oficinas_e_atividades', 'minhas_oficinas', 'calend_rio_e_agenda_de_eventos', 'registro_de_presen_a_chamada'] },
];

const accessByRole = {
  administradora: screens.filter(({ id }) => id !== 'minhas_oficinas').map(({ id }) => id),
  oficineiro: [
    'perfil_e_hist_rico_do_participante',
    'minhas_oficinas',
    'registro_de_presen_a_chamada',
    'listagem_de_participantes',
    'oficinas_e_atividades',
    'modal_de_inscri_o_em_oficina',
    'calend_rio_e_agenda_de_eventos',
  ],
  saude: [
    'listagem_de_participantes',
    'perfil_e_hist_rico_do_participante',
    'ocorr_ncias_e_atendimentos_de_sa_de',
    'calend_rio_e_agenda_de_eventos',
  ],
};

const homeByRole = {
  administradora: defaultScreen.id,
  oficineiro: 'minhas_oficinas',
  saude: 'ocorr_ncias_e_atendimentos_de_sa_de',
};

const weekdays = [
  { value: 1, label: 'Segunda-feira', plural: 'Segundas' },
  { value: 2, label: 'Terça-feira', plural: 'Terças' },
  { value: 3, label: 'Quarta-feira', plural: 'Quartas' },
  { value: 4, label: 'Quinta-feira', plural: 'Quintas' },
  { value: 5, label: 'Sexta-feira', plural: 'Sextas' },
];
const workshopStatuses = ['Planejada', 'Em andamento', 'Concluída', 'Cancelada'];
const DEFAULT_ABSENCE_ALERT_THRESHOLD = 3;
const PAGE_SIZE = 30;
const WEEKDAY_EVENT_ERROR = 'Eventos só podem ser cadastrados de segunda a sexta-feira.';

function formatDateValue(dateValue) {
  return new Date(`${dateValue}T00:00:00`).toLocaleDateString('pt-BR');
}
const pageDetails = {
  painel_e_indicadores_da_dire_o: { eyebrow: 'Bem-vindo(a) de volta', description: 'Acompanhe o que está acontecendo no centro hoje.' },
  listagem_de_participantes: { description: 'Consulte e acompanhe as pessoas atendidas pelo centro.', action: 'Novo participante' },
  perfil_e_hist_rico_do_participante: { description: 'Acompanhe informações, atividades e histórico de cada participante.' },
  ocorr_ncias_e_atendimentos_de_sa_de: { description: 'Registre e acompanhe atendimentos com cuidado e confidencialidade.', action: 'Registrar ocorrência' },
  gest_o_da_equipe: { description: 'Gerencie profissionais, responsabilidades e acessos ao sistema.', action: 'Adicionar profissional' },
  perfil_do_profissional: { description: 'Consulte os dados profissionais, o acesso e o histórico do integrante da equipe.' },
  oficinas_e_atividades: { description: 'Organize as atividades oferecidas pelo centro.', action: 'Nova oficina' },
  minhas_oficinas: { description: 'Veja suas próximas atividades e acompanhe as turmas.', action: 'Nova oficina' },
  modal_de_inscri_o_em_oficina: { description: 'Consulte as inscrições registradas nas oficinas.' },
  calend_rio_e_agenda_de_eventos: { description: 'Planeje a agenda de oficinas e eventos do centro.', action: 'Novo evento' },
  registro_de_presen_a_chamada: { description: 'Registre a presença dos participantes nas atividades.', action: 'Iniciar chamada' },
};

const initialRows = {
  listagem_de_participantes: [],
  gest_o_da_equipe: [],
  oficinas_e_atividades: [],
  modal_de_inscri_o_em_oficina: [],
  ocorr_ncias_e_atendimentos_de_sa_de: [],
  registro_de_presen_a_chamada: [],
  calend_rio_e_agenda_de_eventos: [],
};

function getWorkshopParticipantNames(workshop, enrollments) {
  const cancelledNames = new Set(
    enrollments
      .filter((enrollment) => enrollment.detail === workshop.name && enrollment.status === 'Cancelada')
      .map((enrollment) => enrollment.name),
  );
  const names = new Set([
    ...enrollments
      .filter((enrollment) => enrollment.detail === workshop.name && enrollment.status !== 'Cancelada')
      .map((enrollment) => enrollment.name),
  ]);
  cancelledNames.forEach((name) => names.delete(name));
  return names;
}

function calcularIdade(dataNascimento) {
  const nascimento = new Date(`${dataNascimento}T00:00:00`);
  if (Number.isNaN(nascimento.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nascimento.getFullYear();
  if (hoje.getMonth() < nascimento.getMonth()
    || (hoje.getMonth() === nascimento.getMonth() && hoje.getDate() < nascimento.getDate())) idade -= 1;
  return idade;
}

function mapParticipant(idoso) {
  const idade = calcularIdade(idoso.data_nascimento);
  const responsible = idoso.responsaveis?.[0];
  return {
    id: idoso.id_idoso,
    name: idoso.nome,
    detail: `PC-${String(idoso.id_idoso).padStart(5, '0')}`,
    secondary: idade !== null ? `${idade} anos` : 'Idade não informada',
    status: idoso.situacao === 'desligado' ? 'Desligado' : idoso.situacao === 'inativo' ? 'Inativo' : 'Ativo',
    phone: idoso.telefone || '',
    birthDate: idoso.data_nascimento,
    address: idoso.endereco || '',
    emergencyName: responsible?.nome || '',
    emergencyPhone: responsible?.telefone || idoso.contatos_emergencia || '',
    reference: responsible?.nome
      ? `${responsible.nome}${responsible.vinculo ? ` — ${responsible.vinculo}` : ''}`
      : '',
    responsibleId: responsible?.id_responsavel,
    exitReason: idoso.motivo_desligamento || '',
    contactsEmergency: idoso.contatos_emergencia,
    restrictions: idoso.restricoes_saude || '',
  };
}

function mapProfessional(item, currentUserId) {
  const accessHistory = (item.acessos ?? []).map(({ data_acesso }) => {
    const date = new Date(data_acesso);
    return {
      date: date.toLocaleDateString('pt-BR'),
      time: date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
  });
  return {
    id: item.id_usuario,
    name: item.nome,
    detail: item.cargo || item.perfil,
    secondary: item.area || 'Equipe SGCV',
    status: item.ativo ? 'Ativo' : 'Inativo',
    email: item.email,
    phone: item.telefone || '',
    profile: item.perfil === 'Direção' ? 'Administradora' : item.perfil === 'Profissional de Saúde' ? 'Saúde' : 'Oficineiro',
    accountStatus: item.ativo ? 'Ativa' : 'Inativa',
    isCurrentUser: item.id_usuario === currentUserId,
    lastAccess: accessHistory[0] ? `${accessHistory[0].date} · ${accessHistory[0].time}` : '',
    accessHistory,
    removedAt: item.removido_em || '',
    deletionAt: item.exclusao_em || '',
    reactivatedAt: item.reativado_em || '',
  };
}

function mapWorkshop(item) {
  const schedules = item.horarios ?? [];
  const days = [...new Set(schedules.map((schedule) => schedule.dia_semana))].sort();
  const startTime = schedules[0]?.hora_inicio ?? '';
  const endTime = schedules[0]?.hora_fim ?? '';
  return {
    id: item.id_oficina,
    name: item.nome,
    description: item.descricao || '',
    detail: schedules.length ? formatWorkshopSchedule(days, startTime, endTime) : 'Horário não definido',
    secondary: item.oficineiro,
    status: item.situacao === 'em andamento' ? 'Em andamento' : item.situacao === 'concluida' ? 'Concluída' : item.situacao === 'cancelada' ? 'Cancelada' : 'Planejada',
    capacity: String(item.capacidade_maxima),
    idOficineiro: item.id_oficineiro,
    days,
    startTime,
    endTime,
    schedules,
    sessions: [],
  };
}

function mapEnrollment(item) {
  return {
    id: item.id_iscricao,
    participantId: item.id_idoso,
    workshopId: item.id_oficina,
    name: item.participante,
    detail: item.oficina,
    secondary: item.data_matricula,
    status: item.status === 'cancelada' ? 'Cancelada' : 'Confirmada',
  };
}

function mapAttendance(item) {
  return {
    id: item.id_frequencia,
    participantId: item.id_idoso,
    workshopId: item.id_oficina,
    name: item.participante,
    detail: `PC-${String(item.id_idoso).padStart(5, '0')}`,
    secondary: item.oficina,
    attendanceDate: item.data_registro,
    status: item.status === 'presente' ? 'Presente' : item.status === 'ausencia_justificada' ? 'Ausência justificada' : 'Ausente',
  };
}

function normalizeAbsenceAlertDescription(description) {
  return String(description ?? '').replace(/\s*\(limite:\s*\d+\)\.?$/i, '.');
}

function mapOccurrence(item) {
  const eventDate = new Date(item.data_ocorrencia);
  return {
    id: item.id_ocorrencia,
    participantId: item.id_idoso,
    workshopId: item.id_oficina,
    name: item.tipo,
    detail: item.participante,
    secondary: Number.isNaN(eventDate.getTime()) ? item.data_ocorrencia : eventDate.toLocaleString('pt-BR'),
    date: item.data_ocorrencia,
    status: item.resolvida ? 'Encerrada' : 'Em acompanhamento',
    providencia: item.providencia || '',
    observacoes: item.tipo === 'Alerta de faltas'
      ? normalizeAbsenceAlertDescription(item.descricao)
      : item.descricao,
    professional: item.profissional,
    closedAt: item.data_providencia,
  };
}

function mapEvent(item) {
  return {
    id: item.id_evento,
    name: item.nome,
    description: item.descricao || '',
    date: item.data_evento,
    startTime: item.hora_inicio || '',
    endTime: item.hora_fim || '',
    detail: item.data_evento,
    secondary: 'Evento do centro',
    status: 'Agendado',
    kind: 'event',
  };
}

function schedulesOverlap(first, second) {
  const firstDays = new Set(first.days ?? []);
  if (!(second.days ?? []).some((day) => firstDays.has(day))) return false;
  const firstStart = timeToMinutes(first.startTime);
  const firstEnd = timeToMinutes(first.endTime);
  const secondStart = timeToMinutes(second.startTime);
  const secondEnd = timeToMinutes(second.endTime);
  if ([firstStart, firstEnd, secondStart, secondEnd].some((time) => time === null)) return false;
  return firstStart < secondEnd && secondStart < firstEnd;
}

function findParticipantScheduleConflict(participantName, targetWorkshop, workshops, enrollments) {
  const targetRecord = targetWorkshop.source ?? targetWorkshop;
  return workshops.find((workshop) => (
    workshop !== targetRecord
    && workshop.status !== 'Cancelada'
    && getWorkshopParticipantNames(workshop, enrollments).has(participantName)
    && schedulesOverlap(targetWorkshop, workshop)
  ));
}

const columnsByScreen = {
  listagem_de_participantes: ['Participante', 'Código', 'Idade', 'Situação', 'Alerta de faltas'],
  gest_o_da_equipe: ['Profissional', 'Cargo', 'Área', 'Acesso ao sistema'],
  oficinas_e_atividades: ['Oficina', 'Horário', 'Responsável', 'Vagas', 'Situação'],
  minhas_oficinas: ['Oficina', 'Próximo encontro', 'Vagas', 'Situação'],
  modal_de_inscri_o_em_oficina: ['Participante', 'Oficina', 'Inscrição', 'Situação'],
  ocorr_ncias_e_atendimentos_de_sa_de: ['Atendimento', 'Participante', 'Data', 'Situação'],
  registro_de_presen_a_chamada: ['Participante', 'Código', 'Atividade', 'Presença', 'Contato'],
};

const participantFields = [
  'Nome completo',
  'Data de nascimento',
  'Telefone',
  'Endereço',
  'Nome do contato de emergência',
  'Telefone do contato de emergência',
  'Situação do participante',
  'Motivo do desligamento',
];
const professionalFields = ['Nome completo', 'Cargo', 'Área', 'E-mail', 'Telefone'];

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getWeekdayNumber(dateValue) {
  const date = new Date(`${dateValue}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date.getDay() || 7;
}

function isWeekendDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

function formatBrazilianPhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;

  const areaCode = digits.slice(0, 2);
  const subscriber = digits.slice(2);
  if (!subscriber) return `(${areaCode})`;
  const firstGroupLength = subscriber.startsWith('9') ? 5 : 4;
  const formattedSubscriber = subscriber.length > firstGroupLength
    ? `${subscriber.slice(0, firstGroupLength)}-${subscriber.slice(firstGroupLength)}`
    : subscriber;
  return `(${areaCode}) ${formattedSubscriber}`;
}

function isValidBrazilianPhone(value) {
  return /^\d{10,11}$/.test(String(value ?? '').replace(/\D/g, ''));
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function dateOffset(dateValue, offset) {
  const date = new Date(`${dateValue}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return localDateValue(date);
}

function getParticipantDailyAttendance(participantName, attendanceRecords, workshops, enrollments, throughDate) {
  const participantRecords = attendanceRecords
    .filter((record) => record.name === participantName)
    .map((record) => ({ ...record, attendanceDate: record.attendanceDate ?? localDateValue() }))
    .filter((record) => !throughDate || record.attendanceDate <= throughDate);
  if (!participantRecords.length) return [];

  const recordsByDate = new Map();
  participantRecords.forEach((record) => {
    const recordsForDate = recordsByDate.get(record.attendanceDate) ?? new Map();
    recordsForDate.set(record.secondary, record);
    recordsByDate.set(record.attendanceDate, recordsForDate);
  });
  const startDate = participantRecords.reduce((earliest, record) => (
    record.attendanceDate < earliest ? record.attendanceDate : earliest
  ), participantRecords[0].attendanceDate);
  const endDate = throughDate ?? participantRecords.reduce((latest, record) => (
    record.attendanceDate > latest ? record.attendanceDate : latest
  ), participantRecords[0].attendanceDate);
  const participantWorkshops = workshops.filter((workshop) => (
    !['Cancelada', 'Concluída'].includes(workshop.status)
    && getWorkshopParticipantNames(workshop, enrollments).has(participantName)
  ));
  const dailyAttendance = [];
  for (let dateValue = startDate; dateValue <= endDate; dateValue = dateOffset(dateValue, 1)) {
    const date = new Date(`${dateValue}T12:00:00`);
    const weekday = ((date.getDay() + 6) % 7) + 1;
    const recordsForDate = recordsByDate.get(dateValue) ?? new Map();
    const expectedWorkshopNames = new Set(
      participantWorkshops
        .filter((workshop) => workshop.days?.includes(weekday))
        .map((workshop) => workshop.name),
    );
    recordsForDate.forEach((record, workshopName) => expectedWorkshopNames.add(workshopName));
    if (!expectedWorkshopNames.size) continue;

    const expectedRecords = [...expectedWorkshopNames].map((workshopName) => recordsForDate.get(workshopName));
    const recordedStatuses = expectedRecords.filter(Boolean).map((record) => record.status);
    let status = 'Pendente';
    if (recordedStatuses.includes('Presente')) {
      status = 'Presente';
    } else if (recordedStatuses.includes('Ausência justificada')) {
      status = 'Ausência justificada';
    } else if (expectedRecords.every((record) => record && ['Ausente', 'Falta'].includes(record.status))) {
      status = 'Ausente';
    }
    dailyAttendance.push({ date: dateValue, status });
  }
  return dailyAttendance;
}

function getParticipantAbsenceStreak(participantName, attendanceRecords, workshops, enrollments, throughDate, afterDate) {
  const dailyAttendance = getParticipantDailyAttendance(
    participantName,
    attendanceRecords,
    workshops,
    enrollments,
    throughDate,
  ).filter((day) => !afterDate || day.date > afterDate);
  const streak = [];
  let hasAbsenceInStreak = false;
  for (let index = dailyAttendance.length - 1; index >= 0; index -= 1) {
    if (dailyAttendance[index].status === 'Pendente' && !hasAbsenceInStreak) continue;
    if (dailyAttendance[index].status !== 'Ausente') break;
    hasAbsenceInStreak = true;
    streak.unshift(dailyAttendance[index].date);
  }
  return streak;
}

function getParticipantConsecutiveAbsences(participantName, attendanceRecords, workshops, enrollments, throughDate, afterDate) {
  return getParticipantAbsenceStreak(
    participantName,
    attendanceRecords,
    workshops,
    enrollments,
    throughDate,
    afterDate,
  ).length;
}

function getParticipantAbsenceAlertResetDate(participantName, occurrences) {
  return (occurrences ?? [])
    .filter((occurrence) => (
      occurrence.detail === participantName
      && occurrence.status === 'Encerrada'
      && occurrence.closedAt
    ))
    .reduce((latestDate, occurrence) => (
      occurrence.closedAt > latestDate ? occurrence.closedAt : latestDate
    ), '');
}

const fieldsByScreen = {
  listagem_de_participantes: participantFields,
  gest_o_da_equipe: professionalFields,
  minhas_oficinas: ['Nome da oficina', 'Dias da semana', 'Horário de início', 'Horário de término', 'Vagas'],
  calend_rio_e_agenda_de_eventos: ['Nome do evento', 'Descrição', 'Data de realização', 'Horário de início', 'Horário de término'],
  oficinas_e_atividades: ['Nome da oficina', 'Descrição', 'Responsável', 'Dias da semana', 'Horário de início', 'Horário de término', 'Vagas', 'Situação'],
  ocorr_ncias_e_atendimentos_de_sa_de: ['Tipo de atendimento', 'Participante', 'Data', 'Observações'],
};

function getScreenFromHash(role = 'administradora') {
  const id = decodeURIComponent(window.location.hash.slice(1));
  const allowedIds = accessByRole[role];
  return screens.find((screen) => screen.id === id && allowedIds.includes(screen.id))
    ?? screens.find((screen) => screen.id === homeByRole[role])
    ?? defaultScreen;
}

function Home({ user: authenticatedUser, onLogout }) {
  const initialRole = accessByRole[authenticatedUser?.role] ? authenticatedUser.role : 'administradora';
  const [role] = useState(initialRole);
  const [activeScreen, setActiveScreen] = useState(() => getScreenFromHash(initialRole));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [filters, setFilters] = useState({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [formError, setFormError] = useState('');
  const [deleteAccountConfirmation, setDeleteAccountConfirmation] = useState(null);
  const [occurrenceParticipantQuery, setOccurrenceParticipantQuery] = useState('');
  const [selectedOccurrenceParticipant, setSelectedOccurrenceParticipant] = useState(null);
  const [participantSuggestionsOpen, setParticipantSuggestionsOpen] = useState(false);
  const [occurrenceParticipantError, setOccurrenceParticipantError] = useState('');
  const [occurrenceProvidenciaDraft, setOccurrenceProvidenciaDraft] = useState('');
  const [occurrenceCloseRequested, setOccurrenceCloseRequested] = useState(false);
  const [absenceAlertOpeningId, setAbsenceAlertOpeningId] = useState(null);
  const [workshopScheduleError, setWorkshopScheduleError] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [selectedRow, setSelectedRow] = useState(null);
  const [selectedParticipant, setSelectedParticipant] = useState(null);
  const [selectedProfessional, setSelectedProfessional] = useState(null);
  const [selectedAttendanceWorkshopId, setSelectedAttendanceWorkshopId] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(() => localDateValue());
  const [attendanceView, setAttendanceView] = useState('list');
  const [attendancePeriodStart, setAttendancePeriodStart] = useState(() => dateOffset(localDateValue(), -30));
  const [attendancePeriodEnd, setAttendancePeriodEnd] = useState(() => localDateValue());
  const [callStarted, setCallStarted] = useState(false);
  const [attendanceCloseRequested, setAttendanceCloseRequested] = useState(false);
  const [notice, setNotice] = useState('');
  const [rows, setRows] = useState(initialRows);
  const [dashboardSummary, setDashboardSummary] = useState(null);
  const [absenceThreshold, setAbsenceThreshold] = useState(DEFAULT_ABSENCE_ALERT_THRESHOLD);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [lastRefreshVersion, setLastRefreshVersion] = useState(0);
  const selectedFacilitatorName = authenticatedUser.name;
  const isAttendanceScreen = activeScreen.id === 'registro_de_presen_a_chamada';
  useEffect(() => {
    const syncScreen = () => {
      const screen = getScreenFromHash(role);
      setActiveScreen(screen);
      if (window.location.hash !== `#${screen.id}`) window.location.hash = screen.id;
      setSidebarOpen(false);
      setSearch('');
      setFilters({});
      setFiltersOpen(false);
      setSelectedRow(null);
      setEditingEntry(null);
      setDeleteAccountConfirmation(null);
      if (screen.id !== 'perfil_e_hist_rico_do_participante') setSelectedParticipant(null);
      if (screen.id !== 'perfil_do_profissional') setSelectedProfessional(null);
      setCallStarted(false);
      setNotice('');
      setModalOpen(false);
    };
    window.addEventListener('hashchange', syncScreen);
    return () => window.removeEventListener('hashchange', syncScreen);
  }, [role]);

  useEffect(() => {
    document.title = `${activeScreen.title} | SGCV - Sistema de Gestão de Centros de Convivência`;
  }, [activeScreen]);

  useEffect(() => {
    let cancelled = false;
    const isDirector = role === 'administradora';
    const canReadOccurrences = isDirector || role === 'saude';
    const loadData = async () => {
      try {
        const [idosos, oficinas, inscricoes, frequencias, eventos, ocorrencias, users, summary, absenceConfig] = await Promise.all([
          api.idosos.list(),
          api.oficinas.list(),
          api.inscricoes.list(),
          api.frequencias.list(),
          api.eventos.list(),
          canReadOccurrences ? api.ocorrencias.list() : Promise.resolve([]),
          isDirector ? api.users.list() : Promise.resolve([]),
          isDirector ? api.painel() : Promise.resolve(null),
          isDirector ? api.limiteFaltas() : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setRows({
          listagem_de_participantes: idosos.map(mapParticipant),
          gest_o_da_equipe: users.map((item) => mapProfessional(item, authenticatedUser.id)),
          oficinas_e_atividades: oficinas.map(mapWorkshop),
          modal_de_inscri_o_em_oficina: inscricoes.map(mapEnrollment),
          registro_de_presen_a_chamada: frequencias.map(mapAttendance),
          ocorr_ncias_e_atendimentos_de_sa_de: ocorrencias.map(mapOccurrence),
          calend_rio_e_agenda_de_eventos: eventos.map(mapEvent),
        });
        setDashboardSummary(summary);
        if (absenceConfig) setAbsenceThreshold(absenceConfig.limite);
        if (refreshVersion > lastRefreshVersion) {
          setLastRefreshVersion(refreshVersion);
          setNotice('Dados atualizados com sucesso.');
        }
      } catch (error) {
        if (!cancelled) setNotice(`Não foi possível carregar os dados: ${error.message}`);
      }
    };
    loadData();
    return () => { cancelled = true; };
  }, [activeScreen.id, role, authenticatedUser.id, refreshVersion]);

  useEffect(() => {
    setOccurrenceProvidenciaDraft(selectedRow?.providencia ?? '');
    setOccurrenceCloseRequested(false);
  }, [selectedRow]);

  const facilitators = rows.gest_o_da_equipe.filter((person) => (
    person.status === 'Ativo'
    && person.profile === 'Oficineiro'
  ));
  const currentFacilitator = facilitators.find((person) => person.name === selectedFacilitatorName)
    ?? facilitators[0]
    ?? { name: authenticatedUser.name, initials: authenticatedUser.initials };
  const attendanceWorkshops = (rows.oficinas_e_atividades ?? []).filter((workshop) => (
    role !== 'oficineiro' || workshop.idOficineiro === authenticatedUser.id
  ));
  const selectedAttendanceWorkshop = attendanceWorkshops.find((workshop) => String(workshop.id) === selectedAttendanceWorkshopId)
    ?? attendanceWorkshops[0]
    ?? null;
  const attendanceDateIsScheduled = Boolean(selectedAttendanceWorkshop?.days?.includes(getWeekdayNumber(attendanceDate)));
  const attendanceScheduleDescription = selectedAttendanceWorkshop
    ? formatWorkshopSchedule(
      selectedAttendanceWorkshop.days ?? [],
      selectedAttendanceWorkshop.startTime,
      selectedAttendanceWorkshop.endTime,
    )
    : '';
  const attendanceScheduleError = `A frequência só pode ser registrada nos dias programados: ${attendanceScheduleDescription}.`;
  const attendanceRecords = rows.registro_de_presen_a_chamada ?? [];
  const attendanceParticipants = selectedAttendanceWorkshop
    ? [...new Set([
      ...(rows.modal_de_inscri_o_em_oficina ?? [])
        .filter((enrollment) => enrollment.detail === selectedAttendanceWorkshop.name && enrollment.status !== 'Cancelada')
        .map((enrollment) => enrollment.name),
      ...attendanceRecords
        .filter((record) => record.secondary === selectedAttendanceWorkshop.name && record.attendanceDate === attendanceDate)
        .map((record) => record.name),
    ])].map((name) => {
      const participant = (rows.listagem_de_participantes ?? []).find((record) => record.name === name);
      const attendance = attendanceRecords.find((record) => (
        record.name === name
        && record.secondary === selectedAttendanceWorkshop.name
        && (record.attendanceDate ?? attendanceDate) === attendanceDate
      ));
      const absenceAlertResetDate = getParticipantAbsenceAlertResetDate(
        name,
        rows.ocorr_ncias_e_atendimentos_de_sa_de,
      );
      return {
        name,
        detail: participant?.detail ?? attendance?.detail ?? '—',
        secondary: selectedAttendanceWorkshop.name,
        status: attendance?.status === 'Falta' ? 'Ausente' : attendance?.status ?? 'Pendente',
        attendanceDate,
        consecutiveAbsences: getParticipantConsecutiveAbsences(
          name,
          attendanceRecords,
          rows.oficinas_e_atividades ?? [],
          rows.modal_de_inscri_o_em_oficina ?? [],
          attendanceDate,
          absenceAlertResetDate,
        ),
      };
    })
    : [];
  const attendanceHistoryRows = selectedAttendanceWorkshop
    ? Object.values(attendanceRecords
      .filter((record) => (
        record.secondary === selectedAttendanceWorkshop.name
        && (record.attendanceDate ?? attendanceDate) >= attendancePeriodStart
        && (record.attendanceDate ?? attendanceDate) <= attendancePeriodEnd
        && ['Presente', 'Ausente', 'Falta', 'Ausência justificada'].includes(record.status)
      ))
      .reduce((history, record) => {
        const summary = history[record.name] ?? {
          name: record.name,
          detail: record.detail,
          total: 0,
          presentCount: 0,
          absentCount: 0,
          justifiedCount: 0,
        };
        summary.total += 1;
        if (record.status === 'Presente') summary.presentCount += 1;
        if (record.status === 'Ausente' || record.status === 'Falta') summary.absentCount += 1;
        if (record.status === 'Ausência justificada') summary.justifiedCount += 1;
        history[record.name] = summary;
        return history;
      }, {}))
    : [];
  const occurrenceAbsenceAlerts = activeScreen.id === 'ocorr_ncias_e_atendimentos_de_sa_de'
    ? (rows.listagem_de_participantes ?? [])
      .map((participant) => ({
        ...participant,
        consecutiveAbsences: getParticipantConsecutiveAbsences(
          participant.name,
          attendanceRecords,
          rows.oficinas_e_atividades ?? [],
          rows.modal_de_inscri_o_em_oficina ?? [],
          undefined,
          getParticipantAbsenceAlertResetDate(
            participant.name,
            rows.ocorr_ncias_e_atendimentos_de_sa_de,
          ),
        ),
      }))
      .filter((participant) => participant.status === 'Ativo' && participant.consecutiveAbsences >= absenceThreshold)
      .sort((first, second) => second.consecutiveAbsences - first.consecutiveAbsences)
    : [];
  const occurrenceAlertRows = occurrenceAbsenceAlerts.map((participant) => {
    const savedAlert = (rows.ocorr_ncias_e_atendimentos_de_sa_de ?? []).find((record) => (
      record.participantId === participant.id
      && record.name === 'Alerta de faltas'
      && record.status === 'Em acompanhamento'
    ));
    return {
      ...(savedAlert ?? {
        id: `alerta-faltas-${participant.id}`,
        name: 'Alerta de faltas',
        detail: participant.name,
        secondary: new Date().toLocaleString('pt-BR'),
        status: 'Em acompanhamento',
      }),
      kind: 'absence-alert',
      participantId: participant.id,
      participant,
      consecutiveAbsences: participant.consecutiveAbsences,
      observacoes: savedAlert
        ? normalizeAbsenceAlertDescription(savedAlert.observacoes)
        : `Alerta automático: ${participant.consecutiveAbsences} faltas consecutivas.`,
    };
  });
  const isAttendanceHistoryView = activeScreen.id === 'registro_de_presen_a_chamada' && attendanceView === 'history';
  const pageRows = activeScreen.id === 'minhas_oficinas'
    ? (rows.oficinas_e_atividades ?? [])
      .filter((workshop) => workshop.secondary === currentFacilitator.name)
      .map((workshop) => {
        const capacity = workshop.capacity;
        return { ...workshop, capacity, responsible: workshop.secondary, secondary: capacity ? `${capacity} vagas` : 'Não informado' };
      })
    : activeScreen.id === 'oficinas_e_atividades' && role === 'oficineiro'
      ? (rows.oficinas_e_atividades ?? []).filter((workshop) => workshop.idOficineiro === authenticatedUser.id)
    : activeScreen.id === 'listagem_de_participantes'
      ? (rows.listagem_de_participantes ?? []).map((participant) => ({
        ...participant,
        consecutiveAbsences: getParticipantConsecutiveAbsences(
          participant.name,
          attendanceRecords,
          rows.oficinas_e_atividades ?? [],
          rows.modal_de_inscri_o_em_oficina ?? [],
          undefined,
          getParticipantAbsenceAlertResetDate(
            participant.name,
            rows.ocorr_ncias_e_atendimentos_de_sa_de,
          ),
        ),
      }))
    : activeScreen.id === 'registro_de_presen_a_chamada'
      ? isAttendanceHistoryView ? attendanceHistoryRows : attendanceParticipants
    : activeScreen.id === 'ocorr_ncias_e_atendimentos_de_sa_de'
      ? [
        ...occurrenceAlertRows,
        ...(rows.ocorr_ncias_e_atendimentos_de_sa_de ?? [])
          .filter((record) => !occurrenceAlertRows.some((alert) => alert.id === record.id)),
      ]
    : rows[activeScreen.id] ?? [];
  const columns = isAttendanceHistoryView
    ? ['Participante', 'Encontros registrados', 'Presente', 'Ausente', 'Ausência justificada']
    : columnsByScreen[activeScreen.id] ?? ['Nome', 'Detalhes', 'Informações', 'Situação'];
  const filteredRows = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('pt-BR');
    return pageRows.filter((row) => {
      const columnValues = getRowValues(row, activeScreen.id, absenceThreshold);
      const searchableValues = [...columnValues, row.email, row.lastAccess, row.profile];
      const matchesSearch = !query || searchableValues.some((value) => String(value ?? '').toLocaleLowerCase('pt-BR').includes(query));
      const matchesFilters = columns.every((column, index) => !filters[column] || columnValues[index] === filters[column]);
      return matchesSearch && matchesFilters;
    });
  }, [activeScreen.id, absenceThreshold, columns, filters, pageRows, search]);
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  useEffect(() => {
    setCurrentPage(1);
  }, [activeScreen.id, attendanceDate, attendancePeriodEnd, attendancePeriodStart, attendanceView, filters, search, selectedAttendanceWorkshopId]);
  useEffect(() => {
    setCurrentPage((pageNumber) => Math.min(pageNumber, pageCount));
  }, [pageCount]);
  const visibleRows = isAttendanceScreen
    ? filteredRows
    : filteredRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstVisibleRow = filteredRows.length
    ? isAttendanceScreen ? 1 : ((currentPage - 1) * PAGE_SIZE) + 1
    : 0;
  const lastVisibleRow = isAttendanceScreen
    ? filteredRows.length
    : Math.min(currentPage * PAGE_SIZE, filteredRows.length);

  const page = pageDetails[activeScreen.id] ?? { description: 'Acompanhe as informações e atividades do centro.' };
  const formScreenId = editingEntry?.screenId ?? activeScreen.id;
  const fields = (formScreenId === 'gest_o_da_equipe' && editingEntry
    ? [...professionalFields, 'Perfil de acesso', 'Situação da conta']
    : formScreenId === 'gest_o_da_equipe'
      ? [...professionalFields, 'Perfil de acesso', 'Situação da conta', 'Senha']
      : fieldsByScreen[formScreenId] ?? ['Nome', 'Detalhes'])
    .filter((field) => !(
      formScreenId === 'listagem_de_participantes'
      && !editingEntry
      && ['Situação do participante', 'Motivo do desligamento'].includes(field)
    ));
  const formEntityName = {
    listagem_de_participantes: 'participante',
    gest_o_da_equipe: 'profissional',
    oficinas_e_atividades: 'oficina',
    calend_rio_e_agenda_de_eventos: 'evento',
  }[formScreenId] ?? 'registro';
  const isEditingCurrentAdmin = editingEntry?.screenId === 'gest_o_da_equipe'
    && role === 'administradora'
    && editingEntry.record.isCurrentUser;
  const occurrenceParticipants = rows.listagem_de_participantes ?? [];
  const activeOccurrenceParticipants = occurrenceParticipants.filter((participant) => participant.status === 'Ativo');
  const normalizedParticipantQuery = normalizeSearchText(occurrenceParticipantQuery.trim());
  const participantSuggestions = activeOccurrenceParticipants.filter((participant) => (
    !normalizedParticipantQuery || normalizeSearchText(participant.name).includes(normalizedParticipantQuery)
  ));
  const isDashboard = activeScreen.id === defaultScreen.id;
  const isCalendar = activeScreen.id === 'calend_rio_e_agenda_de_eventos';
  const isProfile = activeScreen.id === 'perfil_e_hist_rico_do_participante';
  const isProfessionalProfile = activeScreen.id === 'perfil_do_profissional';
  const isWorkshopScreen = ['oficinas_e_atividades', 'minhas_oficinas'].includes(activeScreen.id);
  const today = new Date();
  const maxBirthDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const currentAdmin = rows.gest_o_da_equipe.find((person) => person.isCurrentUser) ?? {
    id: authenticatedUser.id,
    name: authenticatedUser.name,
    email: authenticatedUser.email,
    initials: authenticatedUser.initials,
    profile: 'Administradora',
    status: 'Ativo',
    accountStatus: 'Ativa',
  };
  const currentProfessional = selectedProfessional ?? currentAdmin;
  const user = authenticatedUser;
  const allowedIds = accessByRole[role];
  const homeScreen = screens.find((screen) => screen.id === homeByRole[role]) ?? defaultScreen;
  const canCreate = activeScreen.id === 'ocorr_ncias_e_atendimentos_de_sa_de'
    ? role === 'saude'
    : role === 'administradora';
  const canStartAttendance = role === 'administradora' || role === 'oficineiro';

  function openEntryModal() {
    setEditingEntry(null);
    setFormError('');
    setDeleteAccountConfirmation(null);
    if (activeScreen.id === 'oficinas_e_atividades' || activeScreen.id === 'calend_rio_e_agenda_de_eventos') {
      setWorkshopScheduleError('');
      setScheduleError('');
    }
    if (activeScreen.id === 'ocorr_ncias_e_atendimentos_de_sa_de') {
      setOccurrenceParticipantQuery('');
      setSelectedOccurrenceParticipant(null);
      setParticipantSuggestionsOpen(false);
      setOccurrenceParticipantError('');
    }
    setModalOpen(true);
  }

  function closeEntryModal() {
    setModalOpen(false);
    setEditingEntry(null);
    setFormError('');
  }

  async function updateAbsenceThreshold(value) {
    try {
      const result = await api.configurarFaltas(Number(value));
      setAbsenceThreshold(result.limite);
      setNotice(`Alerta de faltas configurado para ${result.limite} encontros consecutivos.`);
    } catch (error) {
      setNotice(error.message);
    }
  }

  function openEditModal(record, screenId) {
    setSelectedRow(null);
    setEditingEntry({ record, screenId });
    setFormError('');
    setWorkshopScheduleError('');
    setScheduleError('');
    setDeleteAccountConfirmation(null);
    setModalOpen(true);
  }

  function saveRecord(screenId, record, createNotice, updateNotice) {
    if (editingEntry?.screenId === screenId) {
      const currentRecords = rows[screenId] ?? [];
      const recordIndex = currentRecords.findIndex((item) => (
        editingEntry.record.id != null
          ? item.id === editingEntry.record.id
          : item === editingEntry.record
      ));
      if (recordIndex < 0) {
        setFormError('Este registro não está mais disponível. Feche e abra a ficha novamente.');
        return false;
      }
      setRows((current) => ({
        ...current,
        [screenId]: (current[screenId] ?? []).map((item, index) => (
          index === recordIndex
          || (record.id != null && item.id === record.id)
            ? record
            : item
        )),
      }));
      if (screenId === 'listagem_de_participantes') setSelectedParticipant(record);
      if (screenId === 'gest_o_da_equipe' && activeScreen.id === 'perfil_do_profissional') setSelectedProfessional(record);
      setSelectedRow(null);
      setNotice(updateNotice);
    } else {
      setRows((current) => ({
        ...current,
        [screenId]: [record, ...(current[screenId] ?? [])],
      }));
      setNotice(createNotice);
    }
    setModalOpen(false);
    setEditingEntry(null);
    setFormError('');
    setRefreshVersion((version) => version + 1);
    return true;
  }

  async function saveOccurrenceProvidencia(closeOccurrence) {
    if (role !== 'saude' && role !== 'administradora') {
      setNotice('Somente profissionais de Saúde e a Direção podem gerenciar esta ocorrência.');
      return;
    }
    if (!selectedRow) return;
    const providencia = occurrenceProvidenciaDraft.trim();
    if (!providencia) {
      setFormError('Informe a providência adotada antes de salvar ou encerrar a ocorrência.');
      return;
    }
    if (closeOccurrence && selectedRow.status === 'Encerrada') {
      setNotice('Esta ocorrência já está encerrada.');
      return;
    }
    try {
      const savedProvidence = await api.ocorrencias.providencia(selectedRow.id, { descricao: providencia, encerrar: closeOccurrence });
      const updatedRecord = {
        ...selectedRow,
        providencia,
        status: closeOccurrence ? 'Encerrada' : 'Em acompanhamento',
        closedAt: closeOccurrence ? savedProvidence.data_registro : selectedRow.closedAt,
      };
      setRows((current) => ({
        ...current,
        ocorr_ncias_e_atendimentos_de_sa_de: (current.ocorr_ncias_e_atendimentos_de_sa_de ?? [])
          .map((record) => record.id === selectedRow.id ? updatedRecord : record),
      }));
      setSelectedRow(updatedRecord);
      setOccurrenceCloseRequested(false);
      setFormError('');
      setNotice(closeOccurrence
        ? selectedRow.kind === 'absence-alert'
          ? 'Providência registrada; participante liberado e alerta removido.'
          : 'Providência registrada e ocorrência encerrada com sucesso.'
        : 'Providência registrada. A ocorrência permanece em acompanhamento.');
    } catch (error) {
      setFormError(error.message);
    }
  }

  async function openAbsenceAlertDetails(participant) {
    if (role !== 'saude') return;
    const ongoingAlert = (rows.ocorr_ncias_e_atendimentos_de_sa_de ?? []).find((record) => (
      record.participantId === participant.id
      && record.name === 'Alerta de faltas'
      && record.status === 'Em acompanhamento'
    ));
    if (ongoingAlert) {
      setSelectedRow({
        ...ongoingAlert,
        kind: 'absence-alert',
        consecutiveAbsences: participant.consecutiveAbsences,
        participant,
        observacoes: normalizeAbsenceAlertDescription(ongoingAlert.observacoes),
      });
      return;
    }

    setAbsenceAlertOpeningId(participant.id);
    setNotice('');
    const date = new Date().toISOString();
    const description = `Alerta automático: ${participant.consecutiveAbsences} faltas consecutivas.`;
    try {
      const created = await api.ocorrencias.create({
        id_idoso: participant.id,
        tipo: 'Alerta de faltas',
        data_ocorrencia: date,
        descricao: description,
      });
      const occurrence = {
        ...mapOccurrence({
          ...created,
          participante: participant.name,
          profissional: authenticatedUser.name,
          providencia: '',
          data_providencia: null,
        }),
        kind: 'absence-alert',
        consecutiveAbsences: participant.consecutiveAbsences,
        participant,
      };
      setRows((current) => ({
        ...current,
        ocorr_ncias_e_atendimentos_de_sa_de: [
          occurrence,
          ...(current.ocorr_ncias_e_atendimentos_de_sa_de ?? []),
        ],
      }));
      setSelectedRow(occurrence);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setAbsenceAlertOpeningId(null);
    }
  }

  async function removeUserAccess(person) {
    if (role !== 'administradora') return;
    if (person.isCurrentUser) {
      setNotice('A administradora não pode remover o próprio acesso.');
      return;
    }
    if (!person.id) {
      setNotice('Este profissional não possui uma conta vinculada ao servidor.');
      return;
    }
    try {
      const updated = await api.users.update(person.id, { ativo: false });
      const staffRecord = {
        ...person,
        status: 'Inativo',
        accountStatus: 'Inativa',
        removedAt: updated.removido_em || '',
        deletionAt: updated.exclusao_em || '',
        reactivatedAt: '',
      };
      setRows((current) => ({
        ...current,
        gest_o_da_equipe: (current.gest_o_da_equipe ?? []).map((record) => record.id === person.id ? staffRecord : record),
      }));
      setDeleteAccountConfirmation(null);
      setSelectedRow(staffRecord);
      setSelectedProfessional(staffRecord);
      setNotice(`Acesso de ${person.name} removido. Exclusão definitiva prevista para 60 dias.`);
    } catch (error) {
      setFormError(error.message);
    }
  }

  async function reactivateUserAccess(person) {
    if (role !== 'administradora' || person.isCurrentUser) return;
    if (!person.id) {
      setNotice('Este profissional não possui uma conta vinculada ao servidor.');
      return;
    }
    try {
      const updated = await api.users.update(person.id, { ativo: true });
      const staffRecord = {
        ...person,
        status: 'Ativo',
        accountStatus: 'Ativa',
        removedAt: '',
        deletionAt: '',
        reactivatedAt: updated.reativado_em || '',
      };
      setRows((current) => ({
        ...current,
        gest_o_da_equipe: (current.gest_o_da_equipe ?? []).map((record) => record.id === person.id ? staffRecord : record),
      }));
      setSelectedRow(staffRecord);
      setSelectedProfessional(staffRecord);
      setNotice(`Acesso de ${person.name} reativado.`);
    } catch (error) {
      setFormError(error.message);
    }
  }

  function saveEntry(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const screenId = formScreenId;
    const existingRecord = editingEntry?.record;
    setFormError('');
    if (screenId === 'ocorr_ncias_e_atendimentos_de_sa_de' && role !== 'saude') {
      setFormError('Somente usuários com perfil Saúde podem registrar ocorrências.');
      return;
    }
    if (screenId === 'listagem_de_participantes') {
      const name = formData.get('Nome completo')?.toString().trim() ?? '';
      const birthDate = formData.get('Data de nascimento')?.toString() ?? '';
      const phoneInput = formData.get('Telefone')?.toString().trim() ?? '';
      const address = formData.get('Endereço')?.toString().trim() ?? '';
      const emergencyName = formData.get('Nome do contato de emergência')?.toString().trim() ?? '';
      const emergencyPhoneInput = formData.get('Telefone do contato de emergência')?.toString().trim() ?? '';
      const participantStatus = formData.get('Situação do participante')?.toString() ?? existingRecord?.status ?? 'Ativo';
      const exitReason = formData.get('Motivo do desligamento')?.toString().trim() ?? '';
      if ((phoneInput && !isValidBrazilianPhone(phoneInput))
        || (emergencyPhoneInput && !isValidBrazilianPhone(emergencyPhoneInput))) {
        setFormError('Informe os telefones com DDD e 8 ou 9 dígitos.');
        return;
      }
      if (participantStatus === 'Desligado' && !exitReason) {
        setFormError('Informe o motivo do desligamento do participante.');
        return;
      }
      const phone = formatBrazilianPhone(phoneInput);
      const emergencyPhone = formatBrazilianPhone(emergencyPhoneInput);
      const existingCodes = (rows.listagem_de_participantes ?? [])
        .map((row) => Number(row.detail.match(/^PC-(\d+)$/)?.[1] ?? 0));
      const nextCode = Math.max(0, ...existingCodes) + 1;
      let ageLabel = existingRecord?.secondary ?? 'Idade não informada';
      if (birthDate) {
        const birth = new Date(`${birthDate}T00:00:00`);
        const today = new Date();
        let age = today.getFullYear() - birth.getFullYear();
        if (today.getMonth() < birth.getMonth()
          || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age -= 1;
        ageLabel = `${age} anos`;
      }
      const entry = {
        ...existingRecord,
        name,
        detail: existingRecord?.detail ?? `PC-${String(nextCode).padStart(5, '0')}`,
        secondary: ageLabel,
        status: participantStatus,
        phone,
        address,
        birthDate,
        emergencyName,
        emergencyPhone,
        exitReason: participantStatus === 'Desligado' ? exitReason : '',
      };

      if (!editingEntry) {
        if (!birthDate || !emergencyPhone) {
          setFormError('Informe data de nascimento e telefone de emergência.');
          return;
        }
        api.idosos.create({
          nome: name,
          data_nascimento: birthDate,
          contatos_emergencia: emergencyPhone,
          telefone: phone,
          endereco: address,
          restricoes_saude: '',
          responsavel: {
            nome: emergencyName || name,
            telefone: emergencyPhone,
            email: '',
            vinculo: 'Responsável familiar',
          },
        }).then((created) => {
          entry.id = created.id_idoso;
          saveRecord(screenId, entry, 'Participante cadastrado com sucesso.', 'Dados do participante atualizados com sucesso.');
        }).catch((error) => setFormError(error.message));
      } else {
        const situacao = participantStatus === 'Desligado' ? 'desligado' : participantStatus === 'Inativo' ? 'inativo' : 'ativo';
        api.idosos.update(existingRecord.id, {
          nome: name,
          ...(birthDate ? { data_nascimento: birthDate } : {}),
          contatos_emergencia: emergencyPhone,
          telefone: phone,
          endereco: address,
          restricoes_saude: '',
          situacao,
          responsavel: {
            nome: emergencyName || name,
            telefone: emergencyPhone,
            email: '',
            vinculo: 'Responsável familiar',
          },
          ...(situacao === 'desligado' ? { motivo_desligamento: exitReason } : {}),
        }).then(() => saveRecord(screenId, entry, 'Participante cadastrado com sucesso.', 'Dados do participante atualizados com sucesso.'))
          .catch((error) => setFormError(error.message));
      }
      return;
    }
    if (screenId === 'gest_o_da_equipe') {
      const name = formData.get('Nome completo')?.toString().trim() ?? '';
      const email = formData.get('E-mail')?.toString().trim() ?? '';
      const phoneInput = formData.get('Telefone')?.toString().trim() ?? '';
      const selectedProfile = formData.get('Perfil de acesso')?.toString() ?? '';
      const accountStatus = formData.get('Situação da conta')?.toString() ?? 'Ativa';
      const password = formData.get('Senha')?.toString() ?? '';

      if (!name || !email) {
        setFormError('Informe o nome e o e-mail do profissional.');
        return;
      }
      if (!isValidEmail(email)) {
        setFormError('Informe um endereço de e-mail válido, com @ e domínio.');
        return;
      }
      if (phoneInput && !isValidBrazilianPhone(phoneInput)) {
        setFormError('Informe o telefone com DDD e 8 ou 9 dígitos.');
        return;
      }

      const profileMap = {
        Administradora: 'Direção', Direção: 'Direção', Oficineiro: 'Oficineiro',
        Saúde: 'Profissional de Saúde', 'Profissional de Saúde': 'Profissional de Saúde',
      };
      const apiProfile = profileMap[selectedProfile || existingRecord?.profile] ?? '';
      if (!apiProfile) {
        setFormError('Selecione um perfil de acesso válido.');
        return;
      }

      const entry = {
        ...existingRecord,
        name,
        detail: formData.get('Cargo')?.toString().trim() ?? existingRecord?.detail ?? '',
        secondary: formData.get('Área')?.toString().trim() ?? existingRecord?.secondary ?? 'Equipe SGCV',
        status: accountStatus === 'Ativa' ? 'Ativo' : 'Inativo',
        email,
        phone: formatBrazilianPhone(phoneInput),
        profile: selectedProfile || existingRecord?.profile || 'Oficineiro',
        accountStatus,
        accessHistory: existingRecord?.accessHistory ?? [],
      };
      const professionalPayload = {
        nome: name,
        email,
        perfil: apiProfile,
        telefone: entry.phone,
        cargo: entry.detail,
        area: entry.secondary,
      };

      if (!editingEntry) {
        if (password.length < 6) {
          setFormError('A senha deve ter pelo menos 6 caracteres.');
          return;
        }
        api.users.create({ ...professionalPayload, senha: password })
          .then((created) => {
            entry.id = created.id_usuario;
            entry.status = created.ativo ? 'Ativo' : 'Inativo';
            entry.accountStatus = created.ativo ? 'Ativa' : 'Inativa';
            saveRecord(screenId, entry, 'Profissional cadastrado e acesso criado com sucesso.', 'Dados do profissional atualizados com sucesso.');
          })
          .catch((error) => setFormError(error.message));
      } else {
        const updatePayload = {
          ...professionalPayload,
          ativo: accountStatus === 'Ativa',
          ...(password ? { senha: password } : {}),
        };
        api.users.update(existingRecord.id, updatePayload)
          .then(() => saveRecord(screenId, entry, 'Profissional cadastrado e acesso criado com sucesso.', 'Dados do profissional atualizados com sucesso.'))
          .catch((error) => setFormError(error.message));
      }
      return;
    }
    if (screenId === 'oficinas_e_atividades') {
      const responsible = formData.get('Responsável')?.toString() ?? '';
      if (!facilitators.some((person) => person.name === responsible)) {
        setFormError('Selecione um oficineiro ativo como responsável.');
        return;
      }
      const days = formData.getAll('Dias da semana').map(Number);
      if (!days.length) {
        setWorkshopScheduleError('Selecione pelo menos um dia da semana.');
        return;
      }
      if (days.some((day) => !weekdays.some(({ value }) => value === day))) {
        setWorkshopScheduleError('Oficinas só podem ser agendadas de segunda a sexta-feira.');
        return;
      }
      const startTime = formData.get('Horário de início')?.toString() ?? '';
      const endTime = formData.get('Horário de término')?.toString() ?? '';
      const timeError = validateTimeRange(startTime, endTime, 120);
      if (timeError) {
        setScheduleError(timeError);
        return;
      }
      const workshopName = formData.get('Nome da oficina')?.toString().trim() ?? '';
      const schedule = { days, startTime, endTime, source: existingRecord };
      const workshops = rows.oficinas_e_atividades ?? [];
      const facilitatorConflict = workshops.find((workshop) => (
        workshop !== existingRecord
        && workshop.status !== 'Cancelada'
        && workshop.secondary === responsible
        && schedulesOverlap(schedule, workshop)
      ));
      if (facilitatorConflict) {
        setFormError(`Este oficineiro já está responsável por "${facilitatorConflict.name}" em um horário coincidente.`);
        return;
      }
      if (existingRecord) {
        const enrolledParticipants = getWorkshopParticipantNames(
          existingRecord,
          rows.modal_de_inscri_o_em_oficina ?? [],
        );
        for (const participantName of enrolledParticipants) {
          const participantConflict = findParticipantScheduleConflict(
            participantName,
            schedule,
            workshops,
            rows.modal_de_inscri_o_em_oficina ?? [],
          );
          if (participantConflict) {
            setFormError(`${participantName} já está inscrito em "${participantConflict.name}" nesse horário. Ajuste o horário ou as inscrições antes de salvar.`);
            return;
          }
        }
      }
      const capacityValue = formData.get('Vagas')?.toString().trim() ?? '';
      const capacity = Number(capacityValue);
      if (!Number.isInteger(capacity) || capacity < 1) {
        setFormError('Informe uma quantidade inteira de vagas maior que zero.');
        return;
      }
      const entry = {
        ...existingRecord,
        name: workshopName,
        description: formData.get('Descrição')?.toString().trim() ?? existingRecord?.description ?? '',
        detail: formatWorkshopSchedule(days, startTime, endTime),
        secondary: responsible,
        status: formData.get('Situação')?.toString() ?? existingRecord?.status ?? 'Planejada',
        capacity: String(capacity),
        days,
        startTime,
        endTime,
      };
      const facilitator = facilitators.find((person) => person.name === responsible);
      const workshopPayload = {
        nome: workshopName,
        descricao: entry.description,
        capacidade_maxima: capacity,
        id_oficineiro: facilitator.id,
        situacao: entry.status === 'Em andamento' ? 'em andamento' : entry.status === 'Concluída' ? 'concluida' : entry.status === 'Cancelada' ? 'cancelada' : 'planejada',
        horarios: days.map((dia_semana) => ({ dia_semana, hora_inicio: startTime, hora_fim: endTime })),
      };
      const saveWorkshop = existingRecord
        ? api.oficinas.update(existingRecord.id, workshopPayload)
        : api.oficinas.create(workshopPayload);
      saveWorkshop.then((saved) => {
        entry.id = saved.id_oficina ?? existingRecord?.id;
        entry.idOficineiro = facilitator.id;
        saveRecord(
          screenId,
          entry,
          'Oficina cadastrada e oficineiro designado com sucesso.',
          'Oficina atualizada com sucesso.',
        );
      }).catch((error) => setFormError(error.message));
      return;
    }
    if (screenId === 'calend_rio_e_agenda_de_eventos') {
      const eventDate = formData.get('Data de realização')?.toString() ?? '';
      if (isWeekendDate(eventDate)) {
        setFormError(WEEKDAY_EVENT_ERROR);
        return;
      }
      const startTime = formData.get('Horário de início')?.toString() ?? '';
      const endTime = formData.get('Horário de término')?.toString() ?? '';
      const timeError = validateTimeRange(startTime, endTime, 240);
      if (timeError) {
        setScheduleError(timeError);
        return;
      }
      const entry = {
        ...existingRecord,
        name: formData.get('Nome do evento')?.toString().trim() ?? '',
        description: formData.get('Descrição')?.toString().trim() ?? '',
        date: eventDate,
        startTime,
        endTime,
        detail: eventDate,
        secondary: 'Evento do centro',
        status: existingRecord?.status ?? 'Agendado',
        kind: 'event',
      };
      const eventPayload = {
        nome: entry.name,
        descricao: entry.description,
        data_evento: entry.date,
        hora_inicio: startTime,
        hora_fim: endTime,
      };
      const saveEvent = existingRecord
        ? api.eventos.update(existingRecord.id, eventPayload)
        : api.eventos.create(eventPayload);
      saveEvent.then((saved) => {
        entry.id = saved.id_evento ?? existingRecord?.id;
        saveRecord(
          screenId,
          entry,
          'Evento do centro cadastrado com sucesso.',
          'Evento atualizado com sucesso.',
        );
      }).catch((error) => setFormError(error.message));
      return;
    }
    if (screenId === 'ocorr_ncias_e_atendimentos_de_sa_de') {
      const participantCode = formData.get('Código do participante')?.toString() ?? '';
      const participantName = formData.get('Participante')?.toString().trim() ?? '';
      const participant = (rows.listagem_de_participantes ?? []).find((row) => row.detail === participantCode);
      if (!participant || participant.status !== 'Ativo' || participant.name !== participantName) {
        setOccurrenceParticipantError('Selecione um participante ativo para registrar a ocorrência.');
        return;
      }
      const observation = formData.get('Observações')?.toString().trim() ?? '';
      const occurrenceType = formData.get('Tipo de atendimento')?.toString().trim() ?? '';
      const occurrenceDate = formData.get('Data')?.toString() ?? new Date().toLocaleDateString('pt-BR');
      const entry = {
        ...existingRecord,
        name: occurrenceType,
        detail: participantName,
        secondary: occurrenceDate,
        status: existingRecord?.status === 'Encerrada' ? 'Encerrada' : 'Em acompanhamento',
        providencia: existingRecord?.providencia ?? '',
        observacoes: observation,
      };
      api.ocorrencias.create({
        id_idoso: participant.id,
        tipo: occurrenceType,
        data_ocorrencia: occurrenceDate,
        descricao: observation,
      }).then((saved) => {
        entry.id = saved.id_ocorrencia;
        entry.participantId = participant.id;
        saveRecord(screenId, entry, 'Ocorrência registrada em acompanhamento.', 'Ocorrência registrada em acompanhamento.');
      }).catch((error) => setFormError(error.message));
      return;
    }
    const values = fields.map((field) => formData.get(field) || '');
    const entry = {
      name: values[0],
      detail: values[1] || 'Novo registro',
      secondary: values[2] || new Date().toLocaleDateString('pt-BR'),
      status: 'Ativo',
    };
    saveRecord(screenId, entry, 'Registro salvo com sucesso.', 'Registro atualizado com sucesso.');
  }

  async function updateAttendance(name, workshopName, status) {
    if (!callStarted) {
      setNotice('Inicie a chamada para registrar a frequência.');
      return;
    }
    if (['Cancelada', 'Concluída'].includes(selectedAttendanceWorkshop?.status)) {
      setNotice('Não é possível registrar frequência em uma oficina cancelada ou concluída.');
      return;
    }
    if (!attendanceDateIsScheduled) {
      setNotice(attendanceScheduleError);
      return;
    }
    const records = attendanceRecords;
    const matchingIndex = records.findIndex((record) => (
      record.name === name
      && record.secondary === workshopName
      && (record.attendanceDate ?? attendanceDate) === attendanceDate
    ));
    const participant = (rows.listagem_de_participantes ?? []).find((record) => record.name === name);
    if (!participant?.id || !selectedAttendanceWorkshop?.id) {
      setNotice('Não foi possível vincular a frequência ao participante e à oficina.');
      return;
    }
    const apiStatus = status === 'Presente' ? 'presente' : status === 'Ausência justificada' ? 'ausencia_justificada' : 'ausente';
    try {
      await api.frequencias.create({
        id_idoso: participant.id,
        id_oficina: selectedAttendanceWorkshop.id,
        data_registro: attendanceDate,
        status: apiStatus,
      });
    } catch (error) {
      setNotice(error.message);
      return;
    }
    const baseRecord = {
      participantId: participant.id,
      workshopId: selectedAttendanceWorkshop.id,
      name,
      detail: participant.detail,
      secondary: workshopName,
      attendanceDate,
      status,
    };
    const attendanceWithoutCurrent = matchingIndex >= 0
      ? records.filter((_, index) => index !== matchingIndex)
      : records;
    const streakRecords = [baseRecord, ...attendanceWithoutCurrent];
    const absenceAlertResetDate = getParticipantAbsenceAlertResetDate(
      name,
      rows.ocorr_ncias_e_atendimentos_de_sa_de,
    );
    const streakDates = getParticipantAbsenceStreak(
      name,
      streakRecords,
      rows.oficinas_e_atividades ?? [],
      rows.modal_de_inscri_o_em_oficina ?? [],
      attendanceDate,
      absenceAlertResetDate,
    );
    const currentDayStatus = getParticipantDailyAttendance(
      name,
      streakRecords,
      rows.oficinas_e_atividades ?? [],
      rows.modal_de_inscri_o_em_oficina ?? [],
      attendanceDate,
    ).find((day) => day.date === attendanceDate)?.status;
    const updatedRecord = { ...baseRecord, consecutiveAbsences: streakDates.length };
    const updatedAttendanceRecords = [updatedRecord, ...attendanceWithoutCurrent];
    setRows((current) => ({
      ...current,
      registro_de_presen_a_chamada: updatedAttendanceRecords,
    }));
    if (status === 'Ausente' && currentDayStatus !== 'Ausente') {
      setNotice(`Ausência registrada na oficina para ${name}; o dia só conta como falta após confirmar todas as atividades previstas.`);
    } else if (status === 'Ausente' && streakDates.length >= absenceThreshold) {
      setNotice(`${name} atingiu ${absenceThreshold} dias consecutivos sem comparecimento. O participante está sinalizado para acompanhamento.`);
    } else if (status === 'Ausente' && streakDates.length > 0) {
      setNotice(`${status} registrado para ${name}. ${streakDates.length} dia(s) consecutivo(s) sem comparecimento.`);
    } else {
      setNotice(status === 'Ausência justificada'
        ? `Ausência justificada registrada para ${name}.`
        : `${status} registrado para ${name}.`);
    }
  }

  async function enrollParticipants(workshop, participants) {
    const responsible = workshop.responsible ?? workshop.secondary;
    const currentWorkshop = (rows.oficinas_e_atividades ?? []).find((record) => record.name === workshop.name);
    if (['Cancelada', 'Concluída'].includes(currentWorkshop?.status ?? workshop.status)) {
      return `Não é possível realizar novas inscrições: a oficina está ${String(currentWorkshop?.status ?? workshop.status).toLocaleLowerCase('pt-BR')}.`;
    }
    if (role !== 'administradora' && !(role === 'oficineiro' && responsible === currentFacilitator.name)) {
      return 'Você só pode inscrever participantes em oficinas sob sua responsabilidade.';
    }
    const enrollments = rows.modal_de_inscri_o_em_oficina ?? [];
    for (const participant of participants) {
      const conflictingWorkshop = findParticipantScheduleConflict(
        participant.name,
        workshop,
        rows.oficinas_e_atividades ?? [],
        enrollments,
      );
      if (conflictingWorkshop) {
        return `${participant.name} já está inscrito em "${conflictingWorkshop.name}" em um horário coincidente.`;
      }
    }
    const failedParticipants = [];
    for (const participant of participants) {
      try {
        await api.inscricoes.create({
          id_idoso: participant.id,
          id_oficina: workshop.id,
          data_matricula: localDateValue(),
        });
      } catch (error) {
        failedParticipants.push({ participant, message: error.message });
      }
    }
    try {
      const savedEnrollments = await api.inscricoes.list();
      setRows((current) => ({
        ...current,
        modal_de_inscri_o_em_oficina: savedEnrollments.map(mapEnrollment),
      }));
    } catch (error) {
      return `As inscrições foram enviadas, mas não foi possível atualizar a lista: ${error.message}`;
    }
    const successfulCount = participants.length - failedParticipants.length;
    if (failedParticipants.length) {
      setNotice(`${successfulCount} inscrição(ões) concluída(s) em ${workshop.name}.`);
      return {
        error: failedParticipants.map(({ participant, message }) => `${participant.name}: ${message}`).join(' '),
        failedParticipantCodes: failedParticipants.map(({ participant }) => participant.detail),
      };
    }
    setNotice(`${participants.length} ${participants.length === 1 ? 'participante inscrito' : 'participantes inscritos'} em ${workshop.name}.`);
    return '';
  }

  async function cancelEnrollment(workshop, participantName) {
    const currentWorkshop = (rows.oficinas_e_atividades ?? []).find((record) => record.name === workshop.name);
    if ((currentWorkshop?.status ?? workshop.status) === 'Concluída') {
      setNotice('Não é possível cancelar inscrições em oficinas concluídas.');
      return;
    }
    const responsible = currentWorkshop?.secondary ?? workshop.responsible ?? workshop.secondary;
    if (role !== 'administradora' && !(role === 'oficineiro' && responsible === currentFacilitator.name)) {
      setNotice('Você só pode cancelar inscrições em oficinas sob sua responsabilidade.');
      return;
    }
    const enrollment = (rows.modal_de_inscri_o_em_oficina ?? []).find((item) => item.name === participantName && item.detail === workshop.name && item.status !== 'Cancelada');
    if (!enrollment?.id) {
      setNotice('Não foi possível localizar a inscrição para cancelamento.');
      return;
    }
    try {
      await api.inscricoes.cancelar(enrollment.id);
      const savedEnrollments = await api.inscricoes.list();
      setRows((current) => ({
        ...current,
        modal_de_inscri_o_em_oficina: savedEnrollments.map(mapEnrollment),
      }));
      setNotice(`Inscrição de ${participantName} em ${workshop.name} cancelada. O histórico de presenças foi preservado.`);
    } catch (error) {
      setNotice(error.message);
    }
  }

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="sidebar-backdrop" aria-label="Fechar menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar${sidebarOpen ? ' sidebar-open' : ''}`}>
        <a className="brand" href={`#${homeScreen.id}`} aria-label={`SGCV, ir para ${homeScreen.title}`}>
          <span className="brand-mark" aria-hidden="true">S</span>
          <span className="brand-copy"><strong>SGCV</strong><small>Sistema de Gestão de Centros de Convivência</small></span>
        </a>
        <div className="workspace-label">ESPAÇO DE TRABALHO</div>
        <nav className="side-navigation" aria-label="Navegação principal">
          {navigationGroups.map((group) => {
            const groupItems = group.ids.filter((id) => allowedIds.includes(id));
            if (!groupItems.length) return null;
            return (
              <section className="nav-section" key={group.title}>
                <h2>{group.title}</h2>
                {groupItems.map((id) => {
                const item = screens.find((screen) => screen.id === id);
                if (!item) return null;
                const selected = activeScreen.id === item.id;
                return (
                  <a
                    aria-current={selected ? 'page' : undefined}
                    className={`side-link${selected ? ' side-link-active' : ''}`}
                    href={`#${item.id}`}
                    key={item.id}
                    onClick={() => setSidebarOpen(false)}
                  >
                    <span className="side-link-icon" aria-hidden="true">{iconFor(item.id)}</span>
                    <span>{item.title}</span>
                  </a>
                );
                })}
              </section>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          <div className="avatar">{user.initials}</div>
          <div className="user-copy">
            <span>{authenticatedUser.roleLabel}</span>
            <strong>{user.name}</strong>
          </div>
          <button className="logout-button" type="button" aria-label="Sair" title="Sair" onClick={onLogout}>↪</button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <button className="mobile-menu" aria-label="Abrir navegação" onClick={() => setSidebarOpen(true)}>☰</button>
          <div className="breadcrumbs"><span>SGCV — Sistema de Gestão de Centros de Convivência</span><span className="crumb-separator">/</span><strong>{activeScreen.title}</strong></div>
          <div className="topbar-tools">
            <label className="global-search">
              <span aria-hidden="true">⌕</span>
              <input aria-label="Buscar nesta tela" placeholder="Buscar nesta tela..." value={search} onChange={(event) => setSearch(event.target.value)} />
              <kbd>/</kbd>
            </label>
            <button className="icon-button notification-button" aria-label="Notificações" title="Notificações" onClick={() => setNotice('Você não tem notificações novas.')}>
              <span aria-hidden="true">♧</span><i />
            </button>
            <div className="top-avatar" title={user.name}>{user.initials}</div>
          </div>
        </header>

        <main className="page-content">
          <div className="page-heading">
            <div>
              {page.eyebrow && <p className="eyebrow">{page.eyebrow}</p>}
              <h1>{activeScreen.title}</h1>
              <p>{page.description}</p>
            </div>
            {!isDashboard && !isCalendar && page.action
              && (activeScreen.id === 'registro_de_presen_a_chamada' ? canStartAttendance && !isAttendanceHistoryView : canCreate) && (
              <button
                className="primary-button"
                disabled={isAttendanceScreen && (
                  !selectedAttendanceWorkshop
                  || (!callStarted && ['Cancelada', 'Concluída'].includes(selectedAttendanceWorkshop.status))
                  || !attendanceDateIsScheduled
                )}
                onClick={() => {
                  if (isAttendanceScreen) {
                    if (!selectedAttendanceWorkshop) return;
                    if (!attendanceDateIsScheduled) return;
                    if (callStarted) {
                      setAttendanceCloseRequested(true);
                      setNotice('');
                    } else {
                      setCallStarted(true);
                      setAttendanceCloseRequested(false);
                      setNotice(`Chamada iniciada para ${selectedAttendanceWorkshop.name} em ${new Date(`${attendanceDate}T00:00:00`).toLocaleDateString('pt-BR')}.`);
                    }
                  } else {
                    openEntryModal();
                  }
                }}
              >
                <span aria-hidden="true">{callStarted ? '✓' : '＋'}</span>
                {callStarted ? 'Chamada iniciada' : page.action}
              </button>
            )}
          </div>

          {isAttendanceScreen && callStarted && attendanceCloseRequested && (
            <div className="attendance-close-confirmation" role="alertdialog" aria-labelledby="attendance-close-title">
              <strong id="attendance-close-title">Encerrar chamada?</strong>
              <div>
                <button className="primary-button" type="button" onClick={() => {
                  setCallStarted(false);
                  setAttendanceCloseRequested(false);
                  setNotice(`Chamada encerrada para ${selectedAttendanceWorkshop.name}.`);
                }}>Sim</button>
                <button className="secondary-button" type="button" onClick={() => setAttendanceCloseRequested(false)}>Não</button>
              </div>
            </div>
          )}
          {notice && <div className="notice" role="status"><span>✓</span>{notice}<button onClick={() => setNotice('')} aria-label="Fechar aviso">×</button></div>}
          {isDashboard ? (
            <Dashboard
              onNavigate={(id) => { window.location.hash = id; }}
              workshops={rows.oficinas_e_atividades ?? []}
              enrollments={rows.modal_de_inscri_o_em_oficina ?? []}
              summary={dashboardSummary}
              attendanceRecords={attendanceRecords}
              events={rows.calend_rio_e_agenda_de_eventos ?? []}
              absenceThreshold={absenceThreshold}
              onConfigureAbsences={updateAbsenceThreshold}
            />
          ) : isCalendar ? (
            <CalendarView
              events={pageRows}
              workshops={rows.oficinas_e_atividades ?? []}
              attendanceRecords={attendanceRecords}
              canAdd={role === 'administradora'}
              onAdd={openEntryModal}
              onWorkshopSelect={(workshop) => setSelectedRow({ ...workshop, kind: 'workshop', source: workshop })}
              onEventSelect={(event) => setSelectedRow({ ...event, kind: 'event', source: event })}
            />
          ) : isProfessionalProfile ? (
            <ProfessionalProfileView
              professional={currentProfessional}
              canEdit={role === 'administradora'}
              deleteConfirmation={deleteAccountConfirmation === currentProfessional}
              onBack={() => { window.location.hash = 'gest_o_da_equipe'; }}
              onEdit={() => openEditModal(currentProfessional, 'gest_o_da_equipe')}
              onRequestRemoveAccess={() => setDeleteAccountConfirmation(currentProfessional)}
              onCancelRemoveAccess={() => setDeleteAccountConfirmation(null)}
              onConfirmRemoveAccess={() => removeUserAccess(currentProfessional)}
              onConfirmReactivateAccess={() => reactivateUserAccess(currentProfessional)}
            />
          ) : isProfile ? (
            <ProfileView
              participant={selectedParticipant}
              onNavigate={(id) => { window.location.hash = id; }}
              canViewCare={allowedIds.includes('ocorr_ncias_e_atendimentos_de_sa_de')}
              allowedIds={allowedIds}
              canEdit={role === 'administradora'}
              onEdit={(participant) => openEditModal(participant, 'listagem_de_participantes')}
              attendanceRecords={attendanceRecords}
              enrollments={rows.modal_de_inscri_o_em_oficina ?? []}
              workshops={rows.oficinas_e_atividades ?? []}
              occurrences={rows.ocorr_ncias_e_atendimentos_de_sa_de ?? []}
              absenceThreshold={absenceThreshold}
            />
          ) : (
            <section className="content-card">
              <div className="table-toolbar">
                <div><h2>{isAttendanceScreen ? isAttendanceHistoryView ? 'Histórico de frequência' : 'Lista de presença' : activeScreen.title}</h2><span>{filteredRows.length} {filteredRows.length === 1 ? 'registro' : 'registros'}</span></div>
                <div className="toolbar-actions">
                  <button className="secondary-button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>☷ <span>Filtros</span></button>
                  <button className="secondary-button" onClick={() => {
                    setSearch('');
                    setFilters({});
                    setNotice('Atualizando dados...');
                    setRefreshVersion((version) => version + 1);
                  }}>↻ <span>Atualizar</span></button>
                </div>
              </div>
              {isAttendanceScreen && (
                <div className="attendance-workshop-picker">
                  <div className="attendance-view-tabs" role="tablist" aria-label="Consulta de frequência">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={!isAttendanceHistoryView}
                      className={!isAttendanceHistoryView ? 'attendance-view-tab active' : 'attendance-view-tab'}
                      onClick={() => { setAttendanceView('list'); setCallStarted(false); setAttendanceCloseRequested(false); }}
                    >
                      Lista de presença
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isAttendanceHistoryView}
                      className={isAttendanceHistoryView ? 'attendance-view-tab active' : 'attendance-view-tab'}
                      onClick={() => { setAttendanceView('history'); setCallStarted(false); setAttendanceCloseRequested(false); }}
                    >
                      Histórico
                    </button>
                  </div>
                  <label htmlFor="attendance-workshop">Oficina
                    <select
                      id="attendance-workshop"
                      value={selectedAttendanceWorkshop ? String(selectedAttendanceWorkshop.id) : ''}
                      onChange={(event) => {
                        setSelectedAttendanceWorkshopId(event.target.value);
                        setCallStarted(false);
                        setAttendanceCloseRequested(false);
                        setNotice('');
                      }}
                    >
                      {!selectedAttendanceWorkshop && <option value="">Nenhuma oficina disponível</option>}
                      {attendanceWorkshops.map((workshop) => (
                        <option key={workshop.id} value={String(workshop.id)}>{workshop.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="attendance-date-field" htmlFor="attendance-date">Data do encontro
                    <input id="attendance-date" type="date" value={attendanceDate} max={localDateValue()} onChange={(event) => { setAttendanceDate(event.target.value); setCallStarted(false); setAttendanceCloseRequested(false); }} />
                  </label>
                  {!isAttendanceHistoryView && (
                    <>
                      <small>
                        {['Cancelada', 'Concluída'].includes(selectedAttendanceWorkshop?.status)
                          ? `Consulta somente leitura: oficina ${selectedAttendanceWorkshop.status.toLocaleLowerCase('pt-BR')}. `
                          : role !== 'administradora' ? 'Você só pode registrar presença nas oficinas sob sua responsabilidade. ' : ''}
                        Alerta automático após {absenceThreshold} faltas consecutivas.
                      </small>
                      {selectedAttendanceWorkshop && !attendanceDateIsScheduled && (
                        <small className="autocomplete-error" role="alert">{attendanceScheduleError}</small>
                      )}
                    </>
                  )}
                </div>
              )}
              {filtersOpen && (
                <div className="table-filters" aria-label="Filtros da tabela">
                  {columns.map((column, index) => {
                    const values = [...new Set(pageRows.map((row) => getRowValues(row, activeScreen.id, absenceThreshold)[index]).filter(Boolean))];
                    return (
                      <label className="filter-field" key={column}>{column}
                        <select aria-label={`Filtrar por ${column}`} value={filters[column] ?? ''} onChange={(event) => setFilters((current) => ({ ...current, [column]: event.target.value }))}>
                          <option value="">Todos</option>
                          {values.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </label>
                    );
                  })}
                  <button className="plain-link clear-filters" onClick={() => setFilters({})}>Limpar filtros</button>
                </div>
              )}
              {filteredRows.length ? (
                <div className="table-scroll">
                  <table>
                    <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}<th aria-label="Ações" /></tr></thead>
                    <tbody>
                      {visibleRows.map((row, index) => (
                        <tr key={`${row.name}-${index}`}>
                          <td><div className="person-cell"><span className="row-avatar">{initials(row.name)}</span><strong>{row.name}</strong></div></td>
                          {isAttendanceHistoryView ? (
                            <>
                              <td>{row.total}</td>
                              <td><span className="status-pill status-green"><i />{row.presentCount}</span></td>
                              <td><span className="status-pill status-red"><i />{row.absentCount}</span></td>
                              <td><span className="status-pill status-blue"><i />{row.justifiedCount}</span></td>
                            </>
                          ) : (
                            <>
                              <td>{row.detail}                              </td><td>{row.secondary}</td>
                              {activeScreen.id === 'oficinas_e_atividades' && <td>{row.capacity ? `${row.capacity} vagas` : 'Não informado'}</td>}
                          {activeScreen.id === 'gest_o_da_equipe' && (
                            <td>
                              <div className="account-access-cell">
                                {row.accountStatus
                                  ? <span className={`status-pill ${statusClass(row.accountStatus)}`}><i />{row.accountStatus}</span>
                                  : <span className="account-not-set">Sem acesso</span>}
                                {row.accountStatus && <small>{row.lastAccess ? `Último acesso: ${row.lastAccess}` : 'Sem acessos registrados'}</small>}
                              </div>
                            </td>
                          )}
                          {activeScreen.id !== 'gest_o_da_equipe' && (
                            <td>
                              {isAttendanceScreen && callStarted ? (
                                <select
                                  className="attendance-status-select"
                                  aria-label={`Frequência de ${row.name}`}
                                  value={row.status === 'Pendente' ? '' : row.status}
                                  onChange={(event) => updateAttendance(row.name, selectedAttendanceWorkshop.name, event.target.value)}
                                >
                                  <option value="" disabled>Selecionar situação</option>
                                  <option value="Presente">Presente</option>
                                  <option value="Ausente">Ausente</option>
                                  <option value="Ausência justificada">Ausência justificada</option>
                                </select>
                              ) : <span className={`status-pill ${activeScreen.id === 'ocorr_ncias_e_atendimentos_de_sa_de' && row.name === 'Alerta de faltas' ? 'status-absence-alert' : statusClass(row.status)}`}><i />{row.status}</span>}
                            </td>
                          )}
                          {activeScreen.id === 'listagem_de_participantes' && (
                            <td>
                              {row.consecutiveAbsences >= absenceThreshold ? (
                                <span className="contact-alert"><i />Contatar responsável</span>
                              ) : row.consecutiveAbsences > 0 ? (
                                <span className="absence-count">{row.consecutiveAbsences} de {absenceThreshold} faltas consecutivas</span>
                              ) : <span className="absence-clear">—</span>}
                            </td>
                          )}
                          {activeScreen.id === 'registro_de_presen_a_chamada' && (
                            <td>
                              {row.consecutiveAbsences >= absenceThreshold ? (
                                <span className="contact-alert"><i />Contatar responsável</span>
                              ) : row.consecutiveAbsences > 0 ? (
                                <span className="absence-count">{row.consecutiveAbsences} falta{row.consecutiveAbsences > 1 ? 's' : ''} consecutiva{row.consecutiveAbsences > 1 ? 's' : ''}</span>
                              ) : <span className="absence-clear">—</span>}
                            </td>
                          )}
                            </>
                          )}
                          <td className="row-actions">
                            {isAttendanceHistoryView
                              ? null
                              : activeScreen.id === 'registro_de_presen_a_chamada'
                              ? (
                                <span className="absence-clear">{callStarted ? 'Chamada aberta' : 'Inicie a chamada para editar'}</span>
                              )
                              : activeScreen.id === 'listagem_de_participantes'
                                ? <button className="text-button" onClick={() => { setSelectedParticipant(row); window.location.hash = 'perfil_e_hist_rico_do_participante'; }}>Ver perfil</button>
                                : activeScreen.id === 'gest_o_da_equipe'
                                  ? <button className="text-button" onClick={() => { setSelectedProfessional(row); window.location.hash = 'perfil_do_profissional'; }}>Ver perfil</button>
                                  : row.kind === 'absence-alert'
                                    ? <button
                                      className="text-button"
                                      disabled={role === 'saude' && absenceAlertOpeningId === row.participantId}
                                      onClick={() => {
                                        if (role === 'saude') openAbsenceAlertDetails(row.participant);
                                        else setSelectedRow(row);
                                      }}
                                    >
                                      {role === 'saude' && absenceAlertOpeningId === row.participantId ? 'Criando ficha...' : 'Ver detalhes'}
                                    </button>
                                    : <button className="text-button" onClick={() => setSelectedRow(row)}>Ver detalhes</button>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state">
                  <span>⌕</span>
                  <strong>
                    {activeScreen.id === 'minhas_oficinas' || (isAttendanceScreen && role === 'oficineiro' && !selectedAttendanceWorkshop)
                      ? 'Nenhuma oficina atribuída'
                      : isAttendanceScreen && !selectedAttendanceWorkshop
                        ? 'Nenhuma oficina disponível'
                        : isAttendanceScreen && !pageRows.length
                          ? 'Nenhum participante inscrito nesta oficina'
                          : 'Nenhum resultado encontrado'}
                  </strong>
                  <p>
                    {activeScreen.id === 'minhas_oficinas'
                      ? 'As oficinas designadas para este oficineiro aparecerão aqui.'
                      : isAttendanceScreen && !selectedAttendanceWorkshop
                        ? 'Não há oficinas disponíveis para registrar presença.'
                        : isAttendanceScreen && !pageRows.length
                          ? 'Os participantes inscritos nesta oficina aparecerão aqui.'
                          : 'Tente buscar por outro termo.'}
                  </p>
                </div>
              )}
              <div className="table-footer">
                <span>Mostrando {firstVisibleRow}–{lastVisibleRow} de {filteredRows.length} registros</span>
                {!isAttendanceScreen && pageCount > 1 && (
                  <div aria-label="Paginação">
                    <button type="button" disabled={currentPage === 1} onClick={() => setCurrentPage((pageNumber) => pageNumber - 1)}>Voltar</button>
                    <span>Página {currentPage} de {pageCount}</span>
                    <button type="button" disabled={currentPage === pageCount} onClick={() => setCurrentPage((pageNumber) => pageNumber + 1)}>Próximo</button>
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {modalOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeEntryModal(); }}>
          <section className="entry-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="modal-heading">
              <div>
                <span className="modal-kicker">{editingEntry ? `EDITAR ${formEntityName.toLocaleUpperCase('pt-BR')}` : formScreenId === 'listagem_de_participantes' ? 'NOVO PARTICIPANTE' : formScreenId === 'gest_o_da_equipe' ? 'NOVO PROFISSIONAL' : 'NOVO REGISTRO'}</span>
                <h2 id="modal-title">{editingEntry ? `Editar ${formEntityName}` : page.action ?? 'Adicionar registro'}</h2>
              </div>
              <button className="close-button" onClick={closeEntryModal} aria-label="Fechar">×</button>
            </div>
            <form onSubmit={saveEntry}>
              {fields.map((field, index) => {
                if (formScreenId === 'oficinas_e_atividades' && field === 'Situação') {
                  const currentStatus = editingEntry?.record.status;
                  return (
                    <label className="form-field" key={field}>{field}
                      <select name={field} required defaultValue={workshopStatuses.includes(currentStatus) ? currentStatus : 'Planejada'}>
                        {workshopStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
                      </select>
                      <small className="autocomplete-help">Defina se a oficina está planejada, em andamento, concluída ou cancelada.</small>
                    </label>
                  );
                }
                if (formScreenId === 'gest_o_da_equipe' && field === 'Perfil de acesso') {
                  return (
                    <label className="form-field" key={field}>{field}
                      <select
                        name={field}
                        required
                        disabled={Boolean(editingEntry && isEditingCurrentAdmin)}
                        defaultValue={editingEntry?.record.profile ?? ''}
                        onChange={() => setFormError('')}
                      >
                        <option value="">{editingEntry ? 'Sem acesso' : 'Selecione um perfil'}</option>
                        <option value="Administradora">Administradora</option>
                        <option value="Oficineiro">Oficineiro</option>
                        <option value="Saúde">Saúde</option>
                      </select>
                      {isEditingCurrentAdmin && <small className="autocomplete-help">O perfil da sua própria conta não pode ser alterado.</small>}
                    </label>
                  );
                }
                if (formScreenId === 'gest_o_da_equipe' && field === 'Situação da conta') {
                  return (
                    <label className="form-field" key={field}>{field}
                      <select
                        name={field}
                        disabled={Boolean(editingEntry && isEditingCurrentAdmin)}
                        defaultValue={editingEntry?.record.accountStatus ?? 'Ativa'}
                      >
                        <option value="Ativa">Ativa</option>
                        <option value="Inativa">Inativa</option>
                      </select>
                      {editingEntry && !editingEntry.record.profile && <small className="autocomplete-help">Atribua um perfil para habilitar o acesso.</small>}
                      {editingEntry && isEditingCurrentAdmin && <small className="autocomplete-help">A situação da sua própria conta não pode ser alterada.</small>}
                    </label>
                  );
                }
                if (formScreenId === 'oficinas_e_atividades' && field === 'Dias da semana') {
                  return (
                    <fieldset className="form-field weekday-picker" key={field}>
                      <legend>{field}</legend>
                      <div className="weekday-options">
                        {weekdays.map((day) => (
                          <label className="weekday-option" key={day.value}>
                            <input
                              type="checkbox"
                              name={field}
                              value={day.value}
                              defaultChecked={editingEntry?.record.days?.includes(day.value) ?? false}
                              onChange={() => setWorkshopScheduleError('')}
                            />
                            <span>{day.label}</span>
                          </label>
                        ))}
                      </div>
                      <small className="autocomplete-help">Selecione um ou mais dias; a oficina se repete semanalmente.</small>
                      {workshopScheduleError && <small className="autocomplete-error" role="alert">{workshopScheduleError}</small>}
                    </fieldset>
                  );
                }
                if (activeScreen.id === 'ocorr_ncias_e_atendimentos_de_sa_de' && field === 'Participante') {
                  return (
                    <div className="form-field" key={field}>
                      <label htmlFor="occurrence-participant-input">{field}</label>
                      <div
                        className="participant-autocomplete"
                        onBlur={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget)) setParticipantSuggestionsOpen(false);
                        }}
                      >
                        <input
                          id="occurrence-participant-input"
                          name="Participante"
                          type="text"
                          autoComplete="off"
                          role="combobox"
                          aria-autocomplete="list"
                          aria-controls="occurrence-participant-suggestions"
                          aria-expanded={participantSuggestionsOpen && participantSuggestions.length > 0}
                          aria-invalid={Boolean(occurrenceParticipantError)}
                          aria-describedby={occurrenceParticipantError ? 'occurrence-participant-help occurrence-participant-error' : 'occurrence-participant-help'}
                          required
                          value={occurrenceParticipantQuery}
                          placeholder="Digite o nome do participante"
                          onFocus={() => {
                            if (!selectedOccurrenceParticipant) setParticipantSuggestionsOpen(true);
                          }}
                          onChange={(event) => {
                            setOccurrenceParticipantQuery(event.target.value);
                            setSelectedOccurrenceParticipant(null);
                            setOccurrenceParticipantError('');
                            setParticipantSuggestionsOpen(true);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') setParticipantSuggestionsOpen(false);
                          }}
                        />
                        <input type="hidden" name="Código do participante" value={selectedOccurrenceParticipant?.detail ?? ''} />
                        {participantSuggestionsOpen && (participantSuggestions.length ? (
                          <div className="participant-suggestions" id="occurrence-participant-suggestions" role="listbox" aria-label="Participantes ativos cadastrados">
                            {participantSuggestions.map((participant) => (
                              <button
                                className="participant-suggestion"
                                id={`participant-option-${participant.detail}`}
                                key={participant.detail}
                                type="button"
                                role="option"
                                aria-selected={selectedOccurrenceParticipant?.detail === participant.detail}
                                onClick={() => {
                                  setOccurrenceParticipantQuery(participant.name);
                                  setSelectedOccurrenceParticipant(participant);
                                  setOccurrenceParticipantError('');
                                  setParticipantSuggestionsOpen(false);
                                }}
                              >
                                <span>{participant.name}</span><small>{participant.detail} · {participant.secondary}</small>
                              </button>
                            ))}
                          </div>
                        ) : <div className="participant-suggestions-empty">Nenhum participante ativo encontrado.</div>)}
                      </div>
                      <small className="autocomplete-help" id="occurrence-participant-help">Selecione um participante com situação ativa.</small>
                      {selectedOccurrenceParticipant && <small className="autocomplete-selection">Cadastro selecionado: {selectedOccurrenceParticipant.detail}</small>}
                      {occurrenceParticipantError && <small className="autocomplete-error" id="occurrence-participant-error" role="alert">{occurrenceParticipantError}</small>}
                    </div>
                  );
                }
                if (formScreenId === 'listagem_de_participantes' && field === 'Situação do participante') {
                  return (
                    <label className="form-field" key={field}>{field}
                      <select name={field} required defaultValue={editingEntry?.record.status ?? 'Ativo'}>
                        <option value="Ativo">Ativo</option>
                        <option value="Inativo">Inativo</option>
                        {editingEntry && <option value="Desligado">Desligado</option>}
                      </select>
                    </label>
                  );
                }
                if (formScreenId === 'listagem_de_participantes' && field === 'Motivo do desligamento') {
                  return (
                    <label className="form-field" key={field}>{field}
                      <textarea
                        name={field}
                        rows="3"
                        defaultValue={editingEntry?.record.exitReason ?? ''}
                        placeholder="Descreva o motivo do desligamento"
                      />
                      <small className="autocomplete-help">Obrigatório quando a situação é Desligado.</small>
                    </label>
                  );
                }
                return (
                  <label className="form-field" key={field}>{field}
                    {field === 'Observações' || field === 'Descrição'
                      ? <textarea
                        name={field}
                        rows="3"
                        required={formScreenId === 'calend_rio_e_agenda_de_eventos' && field === 'Descrição'}
                        defaultValue={editingEntry ? getEditFieldValue(editingEntry.record, field) : undefined}
                        placeholder={`Informe ${field.toLocaleLowerCase('pt-BR')}`}
                      />
                      : formScreenId === 'oficinas_e_atividades' && field === 'Responsável'
                        ? <select name={field} required defaultValue={facilitators.some((person) => person.name === editingEntry?.record.secondary) ? editingEntry.record.secondary : ''}>
                          <option value="">Selecione um oficineiro</option>
                          {facilitators.map((person) => <option key={person.name} value={person.name}>{person.name}</option>)}
                        </select>
                        : <input
                          name={field}
                          type={field.includes('Data') ? 'date' : field.startsWith('Horário') ? 'time' : field === 'Vagas' ? 'number' : field === 'E-mail' ? 'email' : field.includes('Telefone') ? 'tel' : 'text'}
                          min={field === 'Vagas' ? '1' : undefined}
                          step={field === 'Vagas' ? '1' : undefined}
                          maxLength={field.includes('Telefone') ? 15 : undefined}
                          inputMode={field.includes('Telefone') ? 'numeric' : undefined}
                          defaultValue={editingEntry ? getEditFieldValue(editingEntry.record, field) : undefined}
                          required={index === 0
                            || (formScreenId === 'listagem_de_participantes' && field === 'Telefone do contato de emergência')
                            || (formScreenId === 'oficinas_e_atividades' && ['Responsável', 'Horário de início', 'Horário de término'].includes(field))
                            || (formScreenId === 'oficinas_e_atividades' && field === 'Vagas')
                            || (formScreenId === 'calend_rio_e_agenda_de_eventos' && ['Descrição', 'Data de realização', 'Horário de início', 'Horário de término'].includes(field))
                            || (formScreenId === 'listagem_de_participantes' && field === 'Data de nascimento' && (!editingEntry || Boolean(editingEntry.record.birthDate)))
                            || (formScreenId === 'gest_o_da_equipe' && field === 'E-mail' && Boolean(editingEntry?.record.profile))}
                          max={formScreenId === 'listagem_de_participantes' && field === 'Data de nascimento' ? maxBirthDate : undefined}
                          aria-invalid={(field === 'Horário de término' && Boolean(scheduleError))
                            || (formScreenId === 'calend_rio_e_agenda_de_eventos' && field === 'Data de realização' && formError === WEEKDAY_EVENT_ERROR)}
                          onChange={field.startsWith('Horário')
                            ? () => setScheduleError('')
                            : field.includes('Telefone')
                              ? (event) => {
                                event.target.value = formatBrazilianPhone(event.target.value);
                                setFormError('');
                              }
                              : field === 'E-mail'
                                ? () => setFormError('')
                                : formScreenId === 'calend_rio_e_agenda_de_eventos' && field === 'Data de realização'
                                  ? (event) => {
                                    if (isWeekendDate(event.target.value)) {
                                      event.target.value = '';
                                      setFormError(WEEKDAY_EVENT_ERROR);
                                    } else {
                                      setFormError('');
                                    }
                                  }
                                  : undefined}
                          placeholder={field.includes('Data') || field.startsWith('Horário') ? undefined : `Digite ${field.toLocaleLowerCase('pt-BR')}`}
                        />}
                    {field === 'Horário de término' && (
                      <>
                        <small className="autocomplete-help">
                          {formScreenId === 'calend_rio_e_agenda_de_eventos'
                            ? 'A duração máxima é de 4 horas.'
                            : 'A duração máxima é de 2 horas.'}
                        </small>
                        {scheduleError && <small className="autocomplete-error" role="alert">{scheduleError}</small>}
                      </>
                    )}
                    {formScreenId === 'calend_rio_e_agenda_de_eventos'
                      && field === 'Data de realização'
                      && formError === WEEKDAY_EVENT_ERROR
                      && <small className="autocomplete-error" role="alert">{formError}</small>}
                  </label>
                );
              })}
              {formError && formError !== WEEKDAY_EVENT_ERROR && <small className="autocomplete-error" role="alert">{formError}</small>}
              <div className="modal-actions">
                <button type="button" className="secondary-button" onClick={closeEntryModal}>Cancelar</button>
                <button type="submit" className="primary-button">{editingEntry ? 'Salvar alterações' : formScreenId === 'listagem_de_participantes' ? 'Cadastrar participante' : formScreenId === 'gest_o_da_equipe' ? 'Cadastrar profissional' : 'Salvar registro'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {selectedRow && (
        <div className="modal-backdrop" role="presentation">
          {selectedRow.kind === 'event' ? (
            <EventDetails
              event={selectedRow}
              canEdit={role === 'administradora'}
              onEdit={() => openEditModal(selectedRow.source ?? selectedRow, 'calend_rio_e_agenda_de_eventos')}
              onClose={() => setSelectedRow(null)}
            />
          ) : isWorkshopScreen || selectedRow.kind === 'workshop' ? (
            <WorkshopDetails
              workshop={selectedRow}
              participants={rows.listagem_de_participantes ?? []}
              enrollments={rows.modal_de_inscri_o_em_oficina ?? []}
              workshops={rows.oficinas_e_atividades ?? []}
              attendanceRecords={attendanceRecords}
              canEnroll={role === 'administradora' || (role === 'oficineiro' && (selectedRow.responsible ?? selectedRow.secondary) === currentFacilitator.name)}
              onEnroll={enrollParticipants}
              onCancelEnrollment={cancelEnrollment}
              canEdit={role === 'administradora'}
              onEdit={() => openEditModal(selectedRow.source ?? selectedRow, 'oficinas_e_atividades')}
              onClose={() => setSelectedRow(null)}
            />
          ) : (
            <section className="entry-modal" role="dialog" aria-modal="true" aria-labelledby="details-title">
              <div className="modal-heading"><div><span className="modal-kicker">{selectedRow.kind === 'absence-alert' ? 'FICHA DO ALERTA' : activeScreen.id === 'gest_o_da_equipe' ? 'PERFIL DO PROFISSIONAL' : 'DETALHES'}</span><h2 id="details-title">{selectedRow.kind === 'absence-alert' ? 'Alerta de faltas' : selectedRow.name}</h2></div><button className="close-button" onClick={() => setSelectedRow(null)} aria-label="Fechar detalhes">×</button></div>
              <dl className="detail-list">
                {selectedRow.kind === 'absence-alert' ? (
                  <>
                    <div><dt>Situação</dt><dd>{selectedRow.status === 'Encerrada' ? 'Liberado' : selectedRow.status}</dd></div>
                    <div><dt>Participante</dt><dd>{selectedRow.participant?.name ?? selectedRow.detail}</dd></div>
                    <div><dt>Faltas consecutivas</dt><dd>{selectedRow.consecutiveAbsences}</dd></div>
                    <div><dt>Responsável</dt><dd>{selectedRow.participant?.reference || selectedRow.participant?.emergencyName || 'Não informado'}</dd></div>
                    <div><dt>Telefone</dt><dd>{selectedRow.participant?.emergencyPhone || selectedRow.participant?.phone || 'Não informado'}</dd></div>
                    <div><dt>Data do alerta</dt><dd>{selectedRow.secondary}</dd></div>
                  </>
                ) : columns.map((column, index) => (
                  <div key={column}>
                    <dt>{column}</dt>
                    <dd>
                      {getRowValues(selectedRow, activeScreen.id, absenceThreshold)[index]}
                    </dd>
                  </div>
                ))}
                {role === 'administradora' && activeScreen.id === 'gest_o_da_equipe' && (
                  <>
                    {selectedRow.email && <div><dt>E-mail</dt><dd>{selectedRow.email}</dd></div>}
                    {selectedRow.profile && <div><dt>Perfil de acesso</dt><dd>{selectedRow.profile}</dd></div>}
                    {selectedRow.lastAccess && <div><dt>Último acesso</dt><dd>{selectedRow.lastAccess}</dd></div>}
                  </>
                )}
              </dl>
              {activeScreen.id === 'ocorr_ncias_e_atendimentos_de_sa_de' && (
                <section className="occurrence-providence" aria-labelledby="occurrence-providence-title">
                  <div className="section-heading">
                    <div>
                      <h3 id="occurrence-providence-title">
                        {selectedRow.kind === 'absence-alert' ? 'Providência para liberar o participante' : 'Providência associada'}
                      </h3>
                      <p>
                        {selectedRow.kind === 'absence-alert'
                          ? 'Registre a ação realizada para encerrar o alerta e reiniciar a contagem de faltas.'
                          : 'Obrigatória para encerrar uma ocorrência.'}
                      </p>
                    </div>
                  </div>
                  {selectedRow.observacoes && (
                    <div className="occurrence-observation">
                      <dt>Observações</dt>
                      <dd>{selectedRow.observacoes}</dd>
                    </div>
                  )}
                  {role === 'saude' || role === 'administradora' ? (
                    selectedRow.kind === 'absence-alert' && selectedRow.status === 'Encerrada' ? (
                      <>
                        <p className="occurrence-providence-text">{selectedRow.providencia}</p>
                        <p className="absence-alert-released" role="status">Participante liberado; o alerta de faltas foi encerrado.</p>
                      </>
                    ) : (
                      <div className="occurrence-providence-form">
                        <label className="form-field" htmlFor="occurrence-providence">
                          Descrição da providência adotada
                          <textarea
                            id="occurrence-providence"
                            name="Providência"
                            rows="4"
                            required
                            value={occurrenceProvidenciaDraft}
                            onChange={(event) => {
                              setOccurrenceProvidenciaDraft(event.target.value);
                              setFormError('');
                            }}
                            placeholder="Descreva o que foi feito pela equipe"
                          />
                        </label>
                        {selectedRow.status !== 'Encerrada' && selectedRow.kind !== 'absence-alert' && (
                          <label className="occurrence-close-option">
                            <input
                              type="checkbox"
                              checked={occurrenceCloseRequested}
                              onChange={(event) => setOccurrenceCloseRequested(event.target.checked)}
                            />
                            <span>Marcar esta ocorrência como encerrada</span>
                          </label>
                        )}
                        {formError && <small className="autocomplete-error" role="alert">{formError}</small>}
                        <div className="modal-actions">
                          <button
                            className="primary-button"
                            type="button"
                            onClick={() => saveOccurrenceProvidencia(selectedRow.kind === 'absence-alert' || occurrenceCloseRequested)}
                          >
                            Salvar providência
                          </button>
                        </div>
                      </div>
                    )
                  ) : (
                    <p className={selectedRow.providencia ? 'occurrence-providence-text' : 'workshop-empty'}>
                      {selectedRow.providencia || 'Nenhuma providência registrada.'}
                    </p>
                  )}
                </section>
              )}
              {role === 'administradora' && activeScreen.id === 'gest_o_da_equipe' && (
                <section className="account-history history-card" aria-labelledby="account-history-title">
                  <div className="section-heading">
                    <div><h3 id="account-history-title">Histórico de acessos</h3><p>Registros recentes de entrada no sistema</p></div>
                  </div>
                  {selectedRow.accessHistory?.length ? selectedRow.accessHistory.map((access, index) => (
                    <div className="history-item" key={`${access.date}-${access.time}-${index}`}>
                      <span className="history-icon" aria-hidden="true">↗</span>
                      <div><strong>Acesso realizado</strong><small>{access.date} · {access.time}</small></div>
                    </div>
                  )) : <p className="workshop-empty">Nenhum acesso registrado para este profissional.</p>}
                </section>
              )}
              {deleteAccountConfirmation === selectedRow && (
                <section className="account-delete-confirmation" role="alertdialog" aria-labelledby="delete-account-title">
                  <h3 id="delete-account-title">Remover acesso ao sistema?</h3>
                  <p>A conta ficará inativa imediatamente. Os dados pessoais poderão ser excluídos definitivamente após 60 dias e os registros profissionais serão preservados.</p>
                  <div className="modal-actions">
                    <button className="secondary-button" onClick={() => setDeleteAccountConfirmation(null)}>Cancelar</button>
                    <button className="primary-button" onClick={() => removeUserAccess(selectedRow)}>Confirmar remoção</button>
                  </div>
                </section>
              )}
              <div className="modal-actions">
                {role === 'administradora' && activeScreen.id === 'gest_o_da_equipe' && (
                  <>
                    {selectedRow.profile && (
                      selectedRow.status === 'Inativo'
                        ? <button
                            className="secondary-button"
                            disabled={selectedRow.isCurrentUser}
                            onClick={() => reactivateUserAccess(selectedRow)}
                          >
                            Reativar conta
                          </button>
                        : <button
                            className="secondary-button"
                            disabled={selectedRow.isCurrentUser}
                            title={selectedRow.isCurrentUser ? 'Não é possível remover o próprio acesso.' : undefined}
                            onClick={() => setDeleteAccountConfirmation(selectedRow)}
                          >
                            {selectedRow.isCurrentUser ? 'Seu acesso está protegido' : 'Remover acesso'}
                          </button>
                    )}
                    <button className="secondary-button" onClick={() => openEditModal(selectedRow, 'gest_o_da_equipe')}>Editar profissional</button>
                  </>
                )}
                <button className="primary-button" onClick={() => setSelectedRow(null)}>Fechar</button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function EventDetails({ event, canEdit, onEdit, onClose }) {
  const date = event.date
    ? new Date(`${event.date}T00:00:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'Data não informada';

  return (
    <section className="entry-modal event-modal" role="dialog" aria-modal="true" aria-labelledby="event-details-title">
      <div className="modal-heading">
        <div><span className="modal-kicker">FICHA DO EVENTO</span><h2 id="event-details-title">{event.name}</h2></div>
        <button className="close-button" onClick={onClose} aria-label="Fechar ficha do evento">×</button>
      </div>
      <div className="event-details-date">
        <span aria-hidden="true">▦</span>
        <div>
          <small>EVENTO DO CENTRO</small>
          <strong>{date}</strong>
          {event.startTime && event.endTime && <small>Horário: {formatTimeRange(event.startTime, event.endTime)}</small>}
        </div>
      </div>
      <section className="event-description-card">
        <h3>Descrição</h3>
        <p>{event.description || 'Nenhuma descrição informada.'}</p>
      </section>
        <div className="modal-actions">
          {canEdit && <button className="secondary-button" onClick={onEdit}>Editar evento</button>}
          <button className="primary-button" onClick={onClose}>Fechar ficha</button>
        </div>
    </section>
  );
}

function WorkshopDetails({ workshop, participants: participantRecords, enrollments, workshops, attendanceRecords, canEnroll, onEnroll, onCancelEnrollment, canEdit, onEdit, onClose }) {
  const profile = {
    category: workshop.category,
    description: workshop.description,
  };
  const enrollmentClosed = ['Cancelada', 'Concluída'].includes(workshop.status);
  const canEnrollInWorkshop = canEnroll && !enrollmentClosed;
  const participants = [...getWorkshopParticipantNames(workshop, enrollments)];
  const sessions = Object.values(attendanceRecords
    .filter((record) => record.workshopId === workshop.id)
    .reduce((byDate, record) => {
      const session = byDate[record.attendanceDate] ?? { date: record.attendanceDate, present: 0, total: 0 };
      session.total += 1;
      if (record.status === 'Presente') session.present += 1;
      byDate[record.attendanceDate] = session;
      return byDate;
    }, {}))
    .sort((first, second) => second.date.localeCompare(first.date))
    .slice(0, 5)
    .map((session) => ({
      date: formatDateValue(session.date),
      summary: 'Chamada registrada',
      attendance: `${session.present} de ${session.total} presentes`,
    }));
  const capacity = Number(workshop.capacity ?? 0);
  const responsible = workshop.responsible ?? workshop.secondary;
  const availableSeats = capacity ? Math.max(capacity - participants.length, 0) : Infinity;
  const activeParticipantRecords = participantRecords.filter((participant) => participant.status === 'Ativo');
  const availableParticipants = activeParticipantRecords.filter((participant) => !participants.includes(participant.name));
  const [enrollmentOpen, setEnrollmentOpen] = useState(false);
  const [selectedParticipantCodes, setSelectedParticipantCodes] = useState([]);
  const [participantQuery, setParticipantQuery] = useState('');
  const [participantSuggestionsOpen, setParticipantSuggestionsOpen] = useState(false);
  const [enrollmentError, setEnrollmentError] = useState('');
  const selectedParticipants = activeParticipantRecords.filter((participant) => selectedParticipantCodes.includes(participant.detail));
  const normalizedParticipantQuery = normalizeSearchText(participantQuery.trim());
  const participantSuggestions = availableParticipants.filter((participant) => !selectedParticipantCodes.includes(participant.detail) && (
    !normalizedParticipantQuery || normalizeSearchText(participant.name).includes(normalizedParticipantQuery)
  ));

  async function submitEnrollment(event) {
    event.preventDefault();
    if (participantQuery.trim()) {
      setEnrollmentError('Escolha o participante na lista antes de confirmar a inscrição.');
      setParticipantSuggestionsOpen(true);
      return;
    }
    if (!selectedParticipants.length || selectedParticipants.length !== selectedParticipantCodes.length
      || selectedParticipants.some((participant) => participants.includes(participant.name))) {
      setEnrollmentError('Selecione participantes ativos que ainda não estejam inscritos nesta oficina.');
      return;
    }
    if (selectedParticipants.length > availableSeats) {
      setEnrollmentError('A quantidade selecionada ultrapassa as vagas disponíveis.');
      return;
    }
    const result = await onEnroll(workshop, selectedParticipants);
    if (typeof result === 'string' && result) {
      setEnrollmentError(result);
      return;
    }
    if (result?.error) {
      setEnrollmentError(result.error);
      setSelectedParticipantCodes(result.failedParticipantCodes);
      return;
    }
    setEnrollmentOpen(false);
    setSelectedParticipantCodes([]);
    setParticipantQuery('');
    setParticipantSuggestionsOpen(false);
    setEnrollmentError('');
  }

  return (
    <section className="entry-modal workshop-modal" role="dialog" aria-modal="true" aria-labelledby="details-title">
      <div className="modal-heading">
        <div><span className="modal-kicker">FICHA DA OFICINA</span><h2 id="details-title">{workshop.name}</h2></div>
        <button className="close-button" onClick={onClose} aria-label="Fechar ficha da oficina">×</button>
      </div>
      <div className="workshop-identity">
        <span className="workshop-avatar" aria-hidden="true">✳</span>
        <div><strong>{profile.category ?? 'Atividade socioeducativa'}</strong><p>{workshop.detail} · Responsável: {responsible}</p></div>
        <span className={`status-pill ${statusClass(workshop.status)}`}><i />{workshop.status}</span>
      </div>
      <div className="workshop-metrics">
        <article><span>PARTICIPANTES</span><strong>{participants.length}</strong></article>
        <article><span>VAGAS DISPONÍVEIS</span><strong>{capacity ? Math.max(capacity - participants.length, 0) : '—'}</strong></article>
        <article><span>ENCONTROS RECENTES</span><strong>{sessions.length}</strong></article>
      </div>
      <div className="workshop-detail-grid">
        <section className="content-card workshop-about">
          <div className="section-heading"><div><h2>Sobre a oficina</h2><p>Informações e organização</p></div></div>
          <p className="workshop-description">{profile.description ?? 'Confira os dados e a programação desta oficina.'}</p>
          <div className="profile-facts">
            <div><span>RESPONSÁVEL</span><strong>{responsible || 'Não informado'}</strong></div>
            <div><span>DIA E HORÁRIO</span><strong>{workshop.detail || 'Não informado'}</strong></div>
            <div><span>CAPACIDADE</span><strong>{capacity ? `${capacity} vagas` : 'Não informado'}</strong></div>
            <div><span>SITUAÇÃO</span><strong>{workshop.status || 'Não informada'}</strong></div>
          </div>
        </section>
        <section className="content-card history-card workshop-history">
          <div className="section-heading"><div><h2>Encontros recentes</h2><p>Atividades realizadas pela turma</p></div></div>
          {sessions.length ? sessions.map((session) => (
            <div className="history-item" key={session.date}>
              <span className="history-icon" aria-hidden="true">✓</span>
              <div>
                <strong>{session.summary}</strong>
                <small>{session.date} · {session.attendance}</small>
              </div>
            </div>
          )) : <p className="workshop-empty">Ainda não há encontros registrados.</p>}
        </section>
        <section className="content-card history-card workshop-participants">
          <div className="section-heading">
            <div><h2>Participantes inscritos</h2><p>{participants.length} {participants.length === 1 ? 'pessoa vinculada' : 'pessoas vinculadas'}</p></div>
            {canEnrollInWorkshop && (
              <button
                className="plain-link"
                type="button"
                disabled={availableSeats <= 0}
                onClick={() => {
                  setEnrollmentOpen((open) => !open);
                  setParticipantQuery('');
                  setSelectedParticipantCodes([]);
                  setParticipantSuggestionsOpen(false);
                  setEnrollmentError('');
                }}
              >
                ＋ Inscrever participantes
              </button>
            )}
          </div>
          {enrollmentClosed && (
            <p className="workshop-enrollment-closed" role="status">
              Novas inscrições indisponíveis: esta oficina está {workshop.status.toLocaleLowerCase('pt-BR')}.
            </p>
          )}
          {enrollmentOpen && (
            <form className="workshop-enrollment" onSubmit={submitEnrollment}>
              <div className="form-field">
                <label htmlFor="workshop-participant-input">Participante</label>
                <div
                  className="participant-autocomplete"
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setParticipantSuggestionsOpen(false);
                  }}
                >
                  <input
                    id="workshop-participant-input"
                    type="text"
                    autoComplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-controls="workshop-participant-suggestions"
                    aria-expanded={participantSuggestionsOpen && participantSuggestions.length > 0}
                    aria-invalid={Boolean(enrollmentError)}
                    aria-describedby={enrollmentError ? 'workshop-participant-help workshop-participant-error' : 'workshop-participant-help'}
                    disabled={selectedParticipantCodes.length >= availableSeats}
                    value={participantQuery}
                    placeholder={selectedParticipantCodes.length >= availableSeats ? 'Vagas selecionadas' : 'Digite o nome do participante'}
                    onFocus={() => {
                      if (selectedParticipantCodes.length < availableSeats) setParticipantSuggestionsOpen(true);
                    }}
                    onChange={(event) => {
                      setParticipantQuery(event.target.value);
                      setEnrollmentError('');
                      setParticipantSuggestionsOpen(true);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setParticipantSuggestionsOpen(false);
                    }}
                  />
                  {participantSuggestionsOpen && (participantSuggestions.length ? (
                    <div className="participant-suggestions" id="workshop-participant-suggestions" role="listbox" aria-label="Participantes ativos disponíveis" aria-multiselectable="true">
                      {participantSuggestions.map((participant) => (
                        <button
                          className="participant-suggestion"
                          id={`workshop-participant-option-${participant.detail}`}
                          key={participant.detail}
                          type="button"
                          role="option"
                          aria-selected={selectedParticipantCodes.includes(participant.detail)}
                          onClick={() => {
                            if (selectedParticipantCodes.length >= availableSeats) {
                              setEnrollmentError('A quantidade selecionada ultrapassa as vagas disponíveis.');
                              return;
                            }
                            const conflictingWorkshop = findParticipantScheduleConflict(
                              participant.name,
                              workshop,
                              workshops,
                              enrollments,
                            );
                            if (conflictingWorkshop) {
                              setEnrollmentError(`${participant.name} já está inscrito em "${conflictingWorkshop.name}" em um horário coincidente.`);
                              return;
                            }
                            setSelectedParticipantCodes((codes) => [...codes, participant.detail]);
                            setParticipantQuery('');
                            setEnrollmentError('');
                            setParticipantSuggestionsOpen(selectedParticipantCodes.length + 1 < availableSeats);
                          }}
                        >
                          <span>{participant.name}</span><small>{participant.detail} · {participant.secondary}</small>
                        </button>
                      ))}
                    </div>
                  ) : <div className="participant-suggestions-empty">Nenhum participante ativo disponível encontrado.</div>)}
                </div>
                <small className="autocomplete-help" id="workshop-participant-help">
                  Digite e selecione participantes ativos cadastrados. {Number.isFinite(availableSeats) && `${availableSeats - selectedParticipantCodes.length} vagas restantes.`}
                </small>
                {selectedParticipants.length > 0 && (
                  <div className="workshop-selected-participants" aria-label="Participantes selecionados">
                    {selectedParticipants.map((participant) => (
                      <span className="workshop-participant-chip" key={participant.detail}>
                        {participant.name}
                        <button
                          type="button"
                          aria-label={`Remover ${participant.name}`}
                          onClick={() => {
                            setSelectedParticipantCodes((codes) => codes.filter((code) => code !== participant.detail));
                            setEnrollmentError('');
                          }}
                        >×</button>
                      </span>
                    ))}
                  </div>
                )}
                {selectedParticipantCodes.length >= availableSeats && selectedParticipantCodes.length > 0 && (
                  <small className="workshop-enrollment-help">Limite de vagas selecionado.</small>
                )}
                {!availableParticipants.length && <small className="workshop-enrollment-help">Todos os participantes cadastrados já estão inscritos.</small>}
                {enrollmentError && <small className="autocomplete-error" id="workshop-participant-error" role="alert">{enrollmentError}</small>}
              </div>
              <div className="workshop-enrollment-actions">
                <button className="secondary-button" type="button" onClick={() => {
                  setEnrollmentOpen(false);
                  setParticipantQuery('');
                  setSelectedParticipantCodes([]);
                  setParticipantSuggestionsOpen(false);
                  setEnrollmentError('');
                }}>Cancelar</button>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={!selectedParticipants.length || Boolean(participantQuery.trim())}
                >
                  Confirmar inscrição
                </button>
              </div>
            </form>
          )}
          {participants.length ? participants.map((participant) => (
            <div className="history-item" key={participant}>
              <span className="row-avatar">{initials(participant)}</span>
              <div><strong>{participant}</strong><small>Inscrição confirmada</small></div>
              {canEnroll && workshop.status !== 'Concluída' && (
                <button
                  className="history-link"
                  type="button"
                  onClick={() => onCancelEnrollment(workshop, participant)}
                >
                  Cancelar inscrição
                </button>
              )}
            </div>
          )) : <p className="workshop-empty">Nenhum participante inscrito até o momento.</p>}
          {enrollments
            .filter((enrollment) => enrollment.detail === workshop.name && enrollment.status === 'Cancelada')
            .map((enrollment) => (
              <div className="history-item" key={`cancelada-${enrollment.name}`}>
                <span className="row-avatar">{initials(enrollment.name)}</span>
                <div>
                  <strong>{enrollment.name}</strong>
                  <small>Inscrição cancelada · {enrollment.cancellationDate ?? enrollment.secondary}</small>
                </div>
              </div>
            ))}
        </section>
      </div>
      <div className="modal-actions">
        {canEdit && <button className="secondary-button" onClick={onEdit}>Editar oficina</button>}
        <button className="primary-button" onClick={onClose}>Fechar ficha</button>
      </div>
    </section>
  );
}

function Dashboard({
  onNavigate,
  workshops,
  enrollments,
  summary,
  attendanceRecords,
  events,
  absenceThreshold,
  onConfigureAbsences,
}) {
  const today = new Date();
  const todayValue = localDateValue(today);
  const todayWeekday = ((today.getDay() + 6) % 7) + 1;
  const activeAttendance = attendanceRecords.filter((record) => record.status === 'Presente');
  const weeklyDays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((label, index) => {
    const date = dateOffset(todayValue, index - ((today.getDay() + 6) % 7));
    const dailyRecords = attendanceRecords.filter((record) => record.attendanceDate === date);
    const present = dailyRecords.filter((record) => record.status === 'Presente').length;
    return { label, date, total: dailyRecords.length, present, height: dailyRecords.length ? Math.round((present / dailyRecords.length) * 100) : 0 };
  });
  const weeklyTotal = weeklyDays.reduce((total, day) => total + day.total, 0);
  const weeklyPresent = weeklyDays.reduce((total, day) => total + day.present, 0);
  const weeklyAttendanceRate = weeklyTotal ? Math.round((weeklyPresent / weeklyTotal) * 100) : 0;
  const [thresholdDraft, setThresholdDraft] = useState(String(absenceThreshold));
  useEffect(() => setThresholdDraft(String(absenceThreshold)), [absenceThreshold]);
  const todayEvents = [
    ...workshops
      .filter((workshop) => workshop.days?.includes(todayWeekday) && !['Cancelada', 'Concluída'].includes(workshop.status))
      .map((workshop) => ({ name: workshop.name, time: workshop.startTime, detail: `Oficina · ${workshop.secondary}` })),
    ...events.filter((event) => event.date === todayValue)
      .map((event) => ({ name: event.name, time: event.startTime, detail: 'Evento do centro' })),
  ].sort((first, second) => (first.time || '').localeCompare(second.time || ''));
  const metrics = [
    { title: 'Participantes ativos', value: summary?.participantes ?? 0, change: 'Cadastros ativos', icon: '♙', tone: 'green' },
    { title: 'Oficinas abertas', value: summary?.oficinas ?? 0, change: 'Planejadas ou em andamento', icon: '▦', tone: 'blue' },
    { title: 'Frequência registrada', value: `${summary?.frequencia ?? 0}%`, change: `${activeAttendance.length} presenças carregadas`, icon: '✓', tone: 'orange' },
    { title: 'Equipe ativa', value: summary?.equipe ?? 0, change: 'Contas ativas', icon: '♧', tone: 'purple' },
  ];
  const featuredWorkshops = workshops
    .filter((workshop) => !['Cancelada', 'Concluída'].includes(workshop.status))
    .filter((workshop) => Number(workshop.capacity) > getWorkshopParticipantNames(workshop, enrollments).size)
    .slice(0, 2);
  return (
    <>
      <div className="metric-grid">
        {metrics.map((metric) => <article className="metric-card" key={metric.title}><div className={`metric-icon ${metric.tone}`}>{metric.icon}</div><span>{metric.title}</span><strong>{metric.value}</strong><small>{metric.change}</small></article>)}
      </div>
      <div className="dashboard-grid">
        <section className="content-card attendance-card">
          <div className="section-heading"><div><h2>Frequência das oficinas</h2><p>Presenças registradas nesta semana</p></div><span className="select-button">Esta semana</span></div>
          <div className="chart-summary"><strong>{weeklyAttendanceRate}%</strong><small>Presenças em relação aos registros da semana</small></div>
          <div className="bar-chart" aria-label="Gráfico de frequência semanal">
            {weeklyDays.map((day) => <div className="bar-column" key={day.date}><div className="bar-track"><span style={{ height: `${day.height}%` }} /></div><small>{day.label}</small></div>)}
          </div>
        </section>
        <section className="content-card today-card">
          <div className="section-heading"><div><h2>Agenda de hoje</h2><p>{today.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><button className="plain-link" onClick={() => onNavigate('calend_rio_e_agenda_de_eventos')}>Ver agenda →</button></div>
          <div className="agenda-list">
            {todayEvents.length ? todayEvents.map((event) => <div className="agenda-item" key={`${event.name}-${event.time}`}><time>{event.time || '—'}</time><span className="agenda-dot mint" /><div><strong>{event.name}</strong><small>{event.detail}</small></div></div>) : <p className="workshop-empty">Nenhuma atividade agendada para hoje.</p>}
          </div>
        </section>
        <section className="content-card workshop-card">
          <div className="section-heading"><div><h2>Oficinas em destaque</h2><p>Turmas aptas a receber inscrições</p></div><button className="plain-link" onClick={() => onNavigate('oficinas_e_atividades')}>Ver todas →</button></div>
          {featuredWorkshops.length ? featuredWorkshops.map((workshop) => {
            const capacity = Number(workshop.capacity ?? 0);
            const enrolled = getWorkshopParticipantNames(workshop, enrollments).size;
            return (
              <div className="workshop-row" key={workshop.name}>
                <span className="workshop-emoji" aria-hidden="true">✳</span>
                <div><strong>{workshop.name}</strong><small>{workshop.detail}</small></div>
                <span className="capacity"><b>{capacity ? Math.max(capacity - enrolled, 0) : '—'}</b> vagas</span>
              </div>
            );
          }) : <p className="workshop-empty">Não há oficinas abertas para novas inscrições.</p>}
        </section>
        <section className="content-card quick-links">
          <div className="section-heading"><div><h2>Acesso rápido</h2><p>Atalhos para tarefas frequentes</p></div></div>
          <button onClick={() => onNavigate('listagem_de_participantes')}><span>＋</span><div><strong>Novo participante</strong><small>Adicionar ao cadastro</small></div><b>→</b></button>
          <button onClick={() => onNavigate('registro_de_presen_a_chamada')}><span>✓</span><div><strong>Registrar presença</strong><small>Fazer chamada de oficina</small></div><b>→</b></button>
          <form className="dashboard-threshold" onSubmit={(event) => {
            event.preventDefault();
            onConfigureAbsences(thresholdDraft);
          }}>
            <label className="form-field">
              <span>Alertar após faltas consecutivas</span>
              <input type="number" min="1" max="30" required value={thresholdDraft} onChange={(event) => setThresholdDraft(event.target.value)} />
            </label>
            <button type="submit">Salvar configuração</button>
          </form>
        </section>
      </div>
    </>
  );
}

function CalendarView({ events, workshops, canAdd, onAdd, onWorkshopSelect, onEventSelect }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) + (weekOffset * 7));
  monday.setHours(0, 0, 0, 0);
  const days = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'].map((day, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return {
      day,
      date,
      today: date.toDateString() === today.toDateString(),
      events: workshops
          .filter((workshop) => workshop.days?.includes(index + 1) && !['Cancelada', 'Concluída'].includes(workshop.status))
          .map((workshop) => [formatTimeRange(workshop.startTime, workshop.endTime), workshop.name, workshop.tone ?? 'mint']),
      dateKey: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
    };
  });
  const friday = days[4].date;
  const rangeLabel = monday.getMonth() === friday.getMonth()
    ? `${monday.getDate()} – ${friday.getDate()} de ${monday.toLocaleDateString('pt-BR', { month: 'long' })}, ${friday.getFullYear()}`
    : `${monday.getDate()} ${monday.toLocaleDateString('pt-BR', { month: 'short' })} – ${friday.getDate()} ${friday.toLocaleDateString('pt-BR', { month: 'short' })}, ${friday.getFullYear()}`;
  const selectWorkshop = (name, time) => {
    const workshop = workshops.find((item) => item.name === name);
    if (workshop) onWorkshopSelect(workshop);
  };
  return (
    <section className="content-card calendar-card">
      <div className="calendar-toolbar">
        <div className="calendar-week-controls">
          <button className="secondary-button" onClick={() => setWeekOffset((offset) => offset - 1)}>← Anterior</button>
          <button className="secondary-button" onClick={() => setWeekOffset((offset) => offset + 1)}>Próxima →</button>
        </div>
        <strong>{rangeLabel}</strong>
        <div>
          <button className="secondary-button" onClick={() => setWeekOffset(0)}>Esta semana</button>
          {canAdd && <button className="primary-button" onClick={onAdd}>＋ Novo evento</button>}
        </div>
      </div>
      <div className="calendar-grid">
        {days.map((day) => (
          <div className="calendar-day" key={day.dateKey}>
            <div className={`calendar-date${day.today ? ' today' : ''}`}><span>{day.day}</span><strong>{day.date.getDate()}</strong></div>
            {day.events.map(([time, title, tone]) => {
              const isWorkshop = workshops.some((workshop) => workshop.name === title);
              const EventTag = isWorkshop ? 'button' : 'div';
              return (
                <EventTag
                  className={`calendar-event ${tone}${isWorkshop ? ' calendar-event-workshop' : ''}`}
                  key={time + title}
                  type={isWorkshop ? 'button' : undefined}
                  onClick={isWorkshop ? () => selectWorkshop(title, time) : undefined}
                >
                  <small className="calendar-event-kind">{isWorkshop ? 'Oficina' : 'Atividade'} · {time}</small>
                  <strong>{title}</strong>
                </EventTag>
              );
            })}
            {events.filter((event) => event.date === day.dateKey).map((event) => {
              const isCenterEvent = event.kind === 'event';
              const isWorkshop = !isCenterEvent && workshops.some((workshop) => workshop.name === event.name);
              const EventTag = isWorkshop || isCenterEvent ? 'button' : 'div';
              return (
                <EventTag
                  className={`calendar-event blue${isWorkshop ? ' calendar-event-workshop' : ''}${isCenterEvent ? ' calendar-event-center calendar-event-center-button' : ''}`}
                  key={`${event.name}-${event.date}-${event.secondary}`}
                  type={isWorkshop || isCenterEvent ? 'button' : undefined}
                  aria-label={isCenterEvent ? `Abrir ficha do evento ${event.name}` : undefined}
                  onClick={isWorkshop
                    ? () => selectWorkshop(event.name, event.secondary)
                    : isCenterEvent
                      ? () => onEventSelect(event)
                      : undefined}
                >
                  <small className="calendar-event-kind">{isCenterEvent ? 'Evento do centro' : isWorkshop ? 'Oficina' : 'Atividade'}</small>
                  <strong>{event.name}</strong>
                </EventTag>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function ProfessionalProfileView({
  professional,
  canEdit,
  deleteConfirmation,
  onBack,
  onEdit,
  onRequestRemoveAccess,
  onCancelRemoveAccess,
  onConfirmRemoveAccess,
  onConfirmReactivateAccess,
}) {
  return (
    <>
      <button className="text-button" onClick={onBack}>← Gestão da equipe</button>
      <div className="profile-layout">
        <section className="content-card profile-card">
          <div className="profile-identity">
            <span className="profile-avatar">{initials(professional.name)}</span>
            <div><h2>{professional.name}</h2><p>{professional.detail}</p></div>
            <span className={`status-pill ${statusClass(professional.status)}`}><i />{professional.status}</span>
            {canEdit && <button className="secondary-button" onClick={onEdit}>Editar ficha</button>}
          </div>
          <div className="profile-facts">
            <div><span>CARGO</span><strong>{professional.detail || 'Não informado'}</strong></div>
            <div><span>ÁREA</span><strong>{professional.secondary || 'Não informada'}</strong></div>
            <div><span>SITUAÇÃO</span><strong>{professional.status || 'Não informada'}</strong></div>
            <div><span>PERFIL DE ACESSO</span><strong>{professional.profile || 'Sem acesso'}</strong></div>
            <div><span>SITUAÇÃO DA CONTA</span><strong>{professional.accountStatus || 'Sem acesso'}</strong></div>
            <div><span>E-MAIL</span><strong>{professional.email || 'Não informado'}</strong></div>
            <div><span>TELEFONE</span><strong>{professional.phone || 'Não informado'}</strong></div>
            <div><span>ÚLTIMO ACESSO</span><strong>{professional.lastAccess || 'Sem acessos registrados'}</strong></div>
            {professional.deletionAt && (
              <div><span>EXCLUSÃO DEFINITIVA PREVISTA</span><strong>{new Date(professional.deletionAt).toLocaleDateString('pt-BR')}</strong></div>
            )}
          </div>
          {professional.status === 'Inativo' && professional.deletionAt && (
            <section className="account-removal-notice" role="status">
              <strong>Conta inativa — exclusão agendada</strong>
              <p>A conta não pode acessar o sistema. Os registros profissionais serão preservados até a exclusão definitiva em {new Date(professional.deletionAt).toLocaleDateString('pt-BR')}.</p>
            </section>
          )}
          {canEdit && professional.profile && (
            <div className="modal-actions">
              {professional.status === 'Inativo'
                ? <button
                    className="secondary-button"
                    disabled={professional.isCurrentUser}
                    onClick={onConfirmReactivateAccess}
                  >
                    Reativar conta
                  </button>
                : <button
                    className="secondary-button"
                    disabled={professional.isCurrentUser}
                    title={professional.isCurrentUser ? 'Não é possível remover o próprio acesso.' : undefined}
                    onClick={onRequestRemoveAccess}
                  >
                    {professional.isCurrentUser ? 'Seu acesso está protegido' : 'Remover acesso'}
                  </button>
              }
            </div>
          )}
          {deleteConfirmation && (
            <section className="account-delete-confirmation" role="alertdialog" aria-labelledby="delete-account-title">
              <h3 id="delete-account-title">Remover acesso ao sistema?</h3>
              <p>A conta ficará inativa imediatamente. Os dados pessoais poderão ser excluídos definitivamente após 60 dias e os registros profissionais serão preservados.</p>
              <div className="modal-actions">
                <button className="secondary-button" onClick={onCancelRemoveAccess}>Cancelar</button>
                <button className="primary-button" onClick={onConfirmRemoveAccess}>Confirmar remoção</button>
              </div>
            </section>
          )}
        </section>
        <section className="content-card history-card">
          <div className="section-heading">
            <div><h2>Histórico de acessos</h2><p>Registros recentes de entrada no sistema</p></div>
          </div>
          {professional.accessHistory?.length ? professional.accessHistory.map((access, index) => (
            <div className="history-item" key={`${access.date}-${access.time}-${index}`}>
              <span className="history-icon" aria-hidden="true">↗</span>
              <div><strong>Acesso realizado</strong><small>{access.date} · {access.time}</small></div>
            </div>
          )) : <p className="workshop-empty">Nenhum acesso registrado para este profissional.</p>}
        </section>
      </div>
    </>
  );
}

function ProfileView({
  participant,
  onNavigate,
  canViewCare,
  allowedIds,
  canEdit,
  onEdit,
  attendanceRecords,
  enrollments,
  workshops,
  occurrences,
  absenceThreshold,
}) {
  const canViewWorkshops = allowedIds.includes('oficinas_e_atividades');
  const canViewAttendance = allowedIds.includes('registro_de_presen_a_chamada');
  const canViewEnrollments = allowedIds.includes('modal_de_inscri_o_em_oficina');
  if (!participant) {
    return (
      <section className="content-card">
        <div className="empty-state">
          <strong>Selecione um participante</strong>
          <p>Abra a ficha de uma pessoa cadastrada para consultar o perfil e o histórico.</p>
          <button className="secondary-button" onClick={() => onNavigate('listagem_de_participantes')}>Ver participantes</button>
        </div>
      </section>
    );
  }
  const currentParticipant = participant;
  const consecutiveAbsences = getParticipantConsecutiveAbsences(
    currentParticipant.name,
    attendanceRecords ?? [],
    workshops ?? [],
    enrollments ?? [],
    undefined,
    getParticipantAbsenceAlertResetDate(currentParticipant.name, occurrences),
  );
  const needsResponsibleContact = consecutiveAbsences >= absenceThreshold;
  const participantEnrollments = (enrollments ?? []).filter((enrollment) => enrollment.name === currentParticipant.name);
  const participantAttendances = (attendanceRecords ?? []).filter((record) => record.name === currentParticipant.name);
  const participantOccurrences = (occurrences ?? []).filter((record) => record.detail === currentParticipant.name);
  const hasHistory = participantEnrollments.length || participantAttendances.length || participantOccurrences.length;
  return (
    <div className="profile-layout">
      <section className="content-card profile-card">
        <div className="profile-identity">
          <span className="profile-avatar">{initials(currentParticipant.name)}</span>
          <div><h2>{currentParticipant.name}</h2><p>Ficha do participante</p></div>
          <span className={`status-pill ${statusClass(currentParticipant.status)}`}><i />{currentParticipant.status}</span>
          {canEdit && <button className="secondary-button" onClick={() => onEdit(currentParticipant)}>Editar ficha</button>}
        </div>
        <div className="profile-facts">
          <div><span>CÓDIGO</span><strong>{currentParticipant.detail}</strong></div><div><span>IDADE</span><strong>{currentParticipant.secondary}</strong></div>
          <div><span>TELEFONE</span><strong>{currentParticipant.phone ?? 'Não informado'}</strong></div><div><span>REFERÊNCIA</span><strong>{currentParticipant.reference ?? 'Não informado'}</strong></div>
          <div><span>CONTATO DE EMERGÊNCIA</span><strong>{currentParticipant.emergencyName ?? 'Não informado'}</strong></div>
          <div><span>TELEFONE DE EMERGÊNCIA</span><strong>{currentParticipant.emergencyPhone ?? 'Não informado'}</strong></div>
        </div>
        {currentParticipant.status === 'Desligado' && (
          <div className="profile-contact-alert" role="alert">
            <strong>Participante desligado</strong>
            <p>Motivo: {currentParticipant.exitReason || 'Motivo não informado'}.</p>
          </div>
        )}
        {needsResponsibleContact && (
          <div className="profile-contact-alert" role="alert">
            <strong>Contato com responsável sinalizado</strong>
            <p>{consecutiveAbsences} faltas consecutivas. Responsável: {currentParticipant.reference ?? 'Não informado'}.</p>
          </div>
        )}
      </section>
      <section className="content-card history-card">
        <div className="section-heading">
          <div><h2>Histórico consolidado</h2><p>Inscrições, presenças, faltas e ocorrências</p></div>
          {canViewCare && <button className="plain-link" onClick={() => onNavigate('ocorr_ncias_e_atendimentos_de_sa_de')}>Ver atendimentos →</button>}
        </div>
        {hasHistory ? (
          <>
            {participantEnrollments.map((enrollment, index) => (
              <div className="history-item" key={`enrollment-${enrollment.detail}-${index}`}>
                <span className="history-icon">✳</span>
                <div>
                  <strong>{enrollment.detail}</strong>
                  <small>{enrollment.status === 'Cancelada' ? 'Inscrição cancelada' : 'Inscrição confirmada'} · {enrollment.secondary}</small>
                  {canViewEnrollments && <button className="history-link" onClick={() => onNavigate('modal_de_inscri_o_em_oficina')}>Ver histórico de inscrições →</button>}
                </div>
              </div>
            ))}
            {participantAttendances.map((record, index) => (
              <div className="history-item" key={`attendance-${record.secondary}-${index}`}>
                <span className="history-icon">✓</span>
                <div>
                  <strong>{record.secondary}</strong>
                  <small>{record.status}{record.status === 'Falta' ? ' registrada' : ' registrado'} · {record.attendanceDate ? formatDateValue(record.attendanceDate) : record.date ?? 'Data não informada'}</small>
                  {canViewAttendance && <button className="history-link" onClick={() => onNavigate('registro_de_presen_a_chamada')}>Ver registro de presença →</button>}
                </div>
              </div>
            ))}
            {participantOccurrences.map((record, index) => (
              <div className="history-item" key={`occurrence-${record.name}-${index}`}>
                <span className="history-icon">♡</span>
                <div>
                  <strong>{record.name}</strong>
                  <small>
                    {record.status} · {record.secondary}
                  </small>
                  {canViewCare && <button className="history-link" onClick={() => onNavigate('ocorr_ncias_e_atendimentos_de_sa_de')}>Ver ocorrência →</button>}
                </div>
              </div>
            ))}
          </>
        ) : (
          <div className="empty-state"><strong>Sem atividades registradas</strong><p>O histórico deste participante ainda não tem registros.</p></div>
        )}
      </section>
    </div>
  );
}

function iconFor(id) {
  if (id === defaultScreen.id) return '⌂';
  if (id.includes('autentica')) return '◉';
  if (id.includes('participante') || id.includes('perfil')) return '♙';
  if (id.includes('ocorr')) return '♡';
  if (id.includes('equipe') || id.includes('profissional')) return '♧';
  if (id.includes('calend') || id.includes('presen')) return '▦';
  return '✳';
}

function normalizeSearchText(value = '') {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function getRowValues(row, screenId, absenceThreshold = DEFAULT_ABSENCE_ALERT_THRESHOLD) {
  if (screenId === 'listagem_de_participantes') {
    const alert = row.consecutiveAbsences >= absenceThreshold
      ? 'Contatar responsável'
      : row.consecutiveAbsences > 0
        ? `${row.consecutiveAbsences} de ${absenceThreshold} faltas consecutivas`
        : '—';
    return [row.name, row.detail, row.secondary, row.status, alert];
  }
  if (screenId === 'registro_de_presen_a_chamada' && row.total !== undefined) {
    return [row.name, row.total, row.presentCount, row.absentCount, row.justifiedCount];
  }
  if (screenId === 'registro_de_presen_a_chamada') {
    return [row.name, row.detail, row.secondary, row.status, row.consecutiveAbsences];
  }
  if (screenId === 'gest_o_da_equipe') {
    return [row.name, row.detail, row.secondary, row.accountStatus ?? 'Sem acesso'];
  }
  if (screenId === 'oficinas_e_atividades') {
    const capacity = row.capacity;
    return [row.name, row.detail, row.secondary, capacity ? `${capacity} vagas` : 'Não informado', row.status];
  }
  return [row.name, row.detail, row.secondary, row.status];
}

function getEditFieldValue(record, field) {
  const values = {
    'Nome completo': record.name,
    'Data de nascimento': record.birthDate,
    Telefone: record.phone,
    Endereço: record.address,
    'Nome do contato de emergência': record.emergencyName,
    'Telefone do contato de emergência': record.emergencyPhone,
    'Situação do participante': record.status,
    'Motivo do desligamento': record.exitReason,
    Cargo: record.detail,
    Área: record.secondary,
    'E-mail': record.email,
    'Nome da oficina': record.name,
    Vagas: record.capacity,
    'Horário de início': record.startTime,
    'Horário de término': record.endTime,
    'Nome do evento': record.name,
    Descrição: record.description,
    'Data de realização': record.date,
  };
  return values[field] ?? '';
}

function formatTimeRange(startTime, endTime) {
  return `${startTime}–${endTime}`;
}

function timeToMinutes(value) {
  const parts = String(value ?? '').split(':').map(Number);
  if (parts.length !== 2 || parts.some((part) => !Number.isFinite(part))) return null;
  return (parts[0] * 60) + parts[1];
}

function validateTimeRange(startTime, endTime, maxMinutes = 120) {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);

  if (start === null || end === null) return 'Informe os horários de início e término.';
  if (end <= start) return 'O horário de término deve ser posterior ao início.';
  if (end - start > maxMinutes) {
    return maxMinutes === 240
      ? 'A duração máxima é de 4 horas.'
      : 'A duração máxima é de 2 horas.';
  }
  return '';
}

function formatWorkshopSchedule(days, startTime, endTime) {
  const dayLabels = weekdays.filter((day) => days.includes(day.value)).map((day) => day.plural);
  const daysLabel = dayLabels.length > 1
    ? `${dayLabels.slice(0, -1).map((label, index) => index ? label.toLocaleLowerCase('pt-BR') : label).join(', ')} e ${dayLabels[dayLabels.length - 1].toLocaleLowerCase('pt-BR')}`
    : dayLabels[0] ?? '';
  return [daysLabel, formatTimeRange(startTime, endTime)].filter(Boolean).join(' · ');
}

function initials(name = '') {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toLocaleUpperCase('pt-BR');
}

function statusClass(status = '') {
  if (/desligado/i.test(status)) return 'status-disconnected';
  if (/^falta$|ausente|cancelada|muitas faltas ao centro/i.test(status)) return 'status-red';
  if (/justificada/i.test(status)) return 'status-blue';
  if (/inativ[oa]|espera|pendente/i.test(status)) return 'status-orange';
  if (/andamento|acompanhamento|férias/i.test(status)) return 'status-blue';
  if (/abertas|agendada|planejada/i.test(status)) return 'status-purple';
  return 'status-green';
}

export default Home;