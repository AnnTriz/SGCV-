export const ABSENCE_ALERT_THRESHOLD = 3;

export const weekdays = [
  { value: 1, label: 'Segunda-feira', plural: 'Segundas' },
  { value: 2, label: 'Terça-feira', plural: 'Terças' },
  { value: 3, label: 'Quarta-feira', plural: 'Quartas' },
  { value: 4, label: 'Quinta-feira', plural: 'Quintas' },
  { value: 5, label: 'Sexta-feira', plural: 'Sextas' },
];

export function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dateOffset(dateValue, offset) {
  const date = new Date(`${dateValue}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return localDateValue(date);
}

export function formatDateValue(dateValue) {
  return new Date(`${dateValue}T00:00:00`).toLocaleDateString('pt-BR');
}

export function formatTimeRange(startTime, endTime) {
  return `${startTime}–${endTime}`;
}

export function normalizeSearchText(value = '') {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

export function initials(name = '') {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0] ?? '').join('').toLocaleUpperCase('pt-BR');
}

export function statusClass(status = '') {
  if (/^falta$|ausente|cancelada|muitas faltas ao centro/i.test(status)) return 'status-red';
  if (/justificada/i.test(status)) return 'status-blue';
  if (/inativ[oa]|espera|pendente/i.test(status)) return 'status-orange';
  if (/andamento|acompanhamento|férias/i.test(status)) return 'status-blue';
  if (/abertas|agendada|planejada/i.test(status)) return 'status-purple';
  return 'status-green';
}

export function isValidBrazilianPhone(value) {
  return /^\d{10,11}$/.test(String(value ?? '').replace(/\D/g, ''));
}

export function formatBrazilianPhone(value) {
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

export function timeToMinutes(value) {
  const parts = String(value ?? '').split(':').map(Number);
  if (parts.length !== 2 || parts.some((part) => !Number.isFinite(part))) return null;
  return (parts[0] * 60) + parts[1];
}

export function schedulesOverlap(first, second) {
  const firstDays = new Set(first.days ?? []);
  if (!(second.days ?? []).some((day) => firstDays.has(day))) return false;
  const firstStart = timeToMinutes(first.startTime);
  const firstEnd = timeToMinutes(first.endTime);
  const secondStart = timeToMinutes(second.startTime);
  const secondEnd = timeToMinutes(second.endTime);
  if ([firstStart, firstEnd, secondStart, secondEnd].some((time) => time === null)) return false;
  return firstStart < secondEnd && secondStart < firstEnd;
}

export function getWorkshopParticipantNames(workshop, enrollments) {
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

export function findParticipantScheduleConflict(participantName, targetWorkshop, workshops, enrollments) {
  const targetRecord = targetWorkshop.source ?? targetWorkshop;
  return workshops.find((workshop) => (
    workshop !== targetRecord
    && workshop.status !== 'Cancelada'
    && getWorkshopParticipantNames(workshop, enrollments).has(participantName)
    && schedulesOverlap(targetWorkshop, workshop)
 ));
}

export function getParticipantDailyAttendance(participantName, attendanceRecords, workshops, enrollments, throughDate) {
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
  const startDate = participantRecords.reduce((earliest, record) => record.attendanceDate < earliest ? record.attendanceDate : earliest, participantRecords[0].attendanceDate);
  const endDate = throughDate ?? participantRecords.reduce((latest, record) => record.attendanceDate > latest ? record.attendanceDate : latest, participantRecords[0].attendanceDate);
  const participantWorkshops = workshops.filter((workshop) => !['Cancelada', 'Concluída'].includes(workshop.status) && getWorkshopParticipantNames(workshop, enrollments).has(participantName));
  const dailyAttendance = [];
  for (let dateValue = startDate; dateValue <= endDate; dateValue = dateOffset(dateValue, 1)) {
    const date = new Date(`${dateValue}T12:00:00`);
    const weekday = ((date.getDay() + 6) % 7) + 1;
    const recordsForDate = recordsByDate.get(dateValue) ?? new Map();
    const expectedWorkshopNames = new Set(participantWorkshops.filter((workshop) => workshop.days?.includes(weekday)).map((workshop) => workshop.name));
    recordsForDate.forEach((record, workshopName) => expectedWorkshopNames.add(workshopName));
    if (!expectedWorkshopNames.size) continue;
    const expectedRecords = [...expectedWorkshopNames].map((workshopName) => recordsForDate.get(workshopName));
    const recordedStatuses = expectedRecords.filter(Boolean).map((record) => record.status);
    let status = 'Pendente';
    if (recordedStatuses.includes('Presente')) status = 'Presente';
    else if (recordedStatuses.includes('Ausência justificada')) status = 'Ausência justificada';
    else if (expectedRecords.every((record) => record && ['Ausente', 'Falta'].includes(record.status))) status = 'Ausente';
    dailyAttendance.push({ date: dateValue, status });
  }
  return dailyAttendance;
}

export function getParticipantAbsenceStreak(participantName, attendanceRecords, workshops, enrollments, throughDate, afterDate) {
  const dailyAttendance = getParticipantDailyAttendance(participantName, attendanceRecords, workshops, enrollments, throughDate).filter((day) => !afterDate || day.date > afterDate);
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

export function getParticipantConsecutiveAbsences(participantName, attendanceRecords, workshops, enrollments, throughDate, afterDate) {
  return getParticipantAbsenceStreak(participantName, attendanceRecords, workshops, enrollments, throughDate, afterDate).length;
}

export function getParticipantAbsenceAlertResetDate(participantName, occurrences) {
  return (occurrences ?? []).filter((occurrence) => occurrence.detail === participantName && occurrence.status === 'Encerrada' && occurrence.closedAt).reduce((latestDate, occurrence) => occurrence.closedAt > latestDate ? occurrence.closedAt : latestDate, '');
}
