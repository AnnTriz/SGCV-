import React, { useEffect, useState } from 'react';
import { getWorkshopParticipantNames } from '../homeUtils';

export default function Dashboard({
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
  const todayDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const todayWeekday = ((today.getDay() + 6) % 7) + 1;
  const [thresholdDraft, setThresholdDraft] = useState(String(absenceThreshold));
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const weekDays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((label, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const dateValue = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const records = attendanceRecords.filter((record) => record.attendanceDate === dateValue);
    const presentCount = records.filter((record) => record.status === 'Presente').length;
    return { label, dateValue, total: records.length, present: presentCount };
  });
  const maxDailyRecords = Math.max(...weekDays.map((day) => day.total), 1);
  const present = attendanceRecords.filter((record) => record.status === 'Presente');
  useEffect(() => setThresholdDraft(String(absenceThreshold)), [absenceThreshold]);
  const todayItems = [
    ...workshops.filter((workshop) => workshop.days?.includes(todayWeekday) && !['Cancelada', 'Concluída'].includes(workshop.status))
      .map((workshop) => ({ time: workshop.startTime, name: workshop.name, detail: `Oficina · ${workshop.secondary}` })),
    ...events.filter((event) => event.date === todayDate)
      .map((event) => ({ time: event.startTime, name: event.name, detail: 'Evento do centro' })),
  ].sort((first, second) => (first.time || '').localeCompare(second.time || ''));
  const metrics = [
    { title: 'Participantes ativos', value: summary?.participantes ?? 0, change: 'Cadastros ativos', icon: '♙', tone: 'green' },
    { title: 'Oficinas abertas', value: summary?.oficinas ?? 0, change: 'Planejadas ou em andamento', icon: '▦', tone: 'blue' },
    { title: 'Frequência registrada', value: `${summary?.frequencia ?? 0}%`, change: `${present.length} presenças carregadas`, icon: '✓', tone: 'orange' },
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
          <div className="chart-summary"><strong>{summary?.frequencia ?? 0}%</strong><small>Presenças em relação aos registros</small></div>
          <div className="bar-chart" aria-label="Gráfico de frequência semanal">
            {weekDays.map((day) => <div className="bar-column" key={day.dateValue} title={`${day.present} presenças em ${day.total} registros`}><div className="bar-track"><span style={{ height: `${(day.present / maxDailyRecords) * 100}%` }} /></div><small>{day.label}</small></div>)}
          </div>
        </section>
        <section className="content-card today-card">
          <div className="section-heading"><div><h2>Agenda de hoje</h2><p>{today.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div><button className="plain-link" onClick={() => onNavigate('calend_rio_e_agenda_de_eventos')}>Ver agenda →</button></div>
          <div className="agenda-list">
            {todayItems.length ? todayItems.map((item) => <div className="agenda-item" key={`${item.name}-${item.time}`}><time>{item.time || '—'}</time><span className="agenda-dot mint" /><div><strong>{item.name}</strong><small>{item.detail}</small></div></div>) : <p className="workshop-empty">Nenhuma atividade agendada para hoje.</p>}
          </div>
        </section>
        <section className="content-card workshop-card">
          <div className="section-heading"><div><h2>Oficinas em destaque</h2><p>Turmas aptas a receber inscrições</p></div><button className="plain-link" onClick={() => onNavigate('oficinas_e_atividades')}>Ver todas →</button></div>
          {featuredWorkshops.length ? featuredWorkshops.map((workshop) => {
            const capacity = Number(workshop.capacity ?? 0);
            const enrolled = getWorkshopParticipantNames(workshop, enrollments).size;
            return <div className="workshop-row" key={workshop.name}><span className="workshop-emoji" aria-hidden="true">✳</span><div><strong>{workshop.name}</strong><small>{workshop.detail}</small></div><span className="capacity"><b>{capacity ? Math.max(capacity - enrolled, 0) : '—'}</b> vagas</span></div>;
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
