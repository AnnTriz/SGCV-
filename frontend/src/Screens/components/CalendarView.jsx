import React, { useState } from 'react';
import { formatTimeRange } from '../homeUtils';

export default function CalendarView({ events, workshops, canAdd, onAdd, onWorkshopSelect, onEventSelect }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7) + (weekOffset * 7));
  monday.setHours(0, 0, 0, 0);
  const days = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'].map((day, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return {
      day, date, today: date.toDateString() === today.toDateString(),
      events: workshops.filter((workshop) => workshop.days?.includes(index + 1)).map((workshop) => [formatTimeRange(workshop.startTime, workshop.endTime), workshop.name, workshop.tone ?? 'mint']),
      dateKey: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
    };
  });
  const friday = days[4].date;
  const rangeLabel = monday.getMonth() === friday.getMonth()
    ? `${monday.getDate()} – ${friday.getDate()} de ${monday.toLocaleDateString('pt-BR', { month: 'long' })}, ${friday.getFullYear()}`
    : `${monday.getDate()} ${monday.toLocaleDateString('pt-BR', { month: 'short' })} – ${friday.getDate()} ${friday.toLocaleDateString('pt-BR', { month: 'short' })}, ${friday.getFullYear()}`;
  const selectWorkshop = (name) => {
    const workshop = workshops.find((item) => item.name === name);
    if (workshop) onWorkshopSelect(workshop);
  };
  return (
    <section className="content-card calendar-card">
      <div className="calendar-toolbar">
        <div className="calendar-week-controls"><button className="secondary-button" onClick={() => setWeekOffset((offset) => offset - 1)}>← Anterior</button><button className="secondary-button" onClick={() => setWeekOffset((offset) => offset + 1)}>Próxima →</button></div>
        <strong>{rangeLabel}</strong>
        <div><button className="secondary-button" onClick={() => setWeekOffset(0)}>Esta semana</button>{canAdd && <button className="primary-button" onClick={onAdd}>＋ Novo evento</button>}</div>
      </div>
      <div className="calendar-grid">
        {days.map((day) => (
          <div className="calendar-day" key={day.dateKey}>
            <div className={`calendar-date${day.today ? ' today' : ''}`}><span>{day.day}</span><strong>{day.date.getDate()}</strong></div>
            {day.events.map(([time, title, tone]) => {
              const isWorkshop = workshops.some((workshop) => workshop.name === title);
              const EventTag = isWorkshop ? 'button' : 'div';
              return <EventTag className={`calendar-event ${tone}${isWorkshop ? ' calendar-event-workshop' : ''}`} key={time + title} type={isWorkshop ? 'button' : undefined} onClick={isWorkshop ? () => selectWorkshop(title, time) : undefined}><small className="calendar-event-kind">{isWorkshop ? 'Oficina' : 'Atividade'} · {time}</small><strong>{title}</strong></EventTag>;
            })}
            {events.filter((event) => event.date === day.dateKey).map((event) => {
              const isCenterEvent = event.kind === 'event';
              const isWorkshop = !isCenterEvent && workshops.some((workshop) => workshop.name === event.name);
              const EventTag = isWorkshop || isCenterEvent ? 'button' : 'div';
              const dateLabel = event.date ? new Date(`${event.date}T00:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : event.secondary;
              return <EventTag className={`calendar-event blue${isWorkshop ? ' calendar-event-workshop' : ''}${isCenterEvent ? ' calendar-event-center calendar-event-center-button' : ''}`} key={`${event.name}-${event.date}-${event.secondary}`} type={isWorkshop || isCenterEvent ? 'button' : undefined} aria-label={isCenterEvent ? `Abrir ficha do evento ${event.name}` : undefined} onClick={isWorkshop ? () => selectWorkshop(event.name, event.secondary) : isCenterEvent ? () => onEventSelect(event) : undefined}><small className="calendar-event-kind">{isCenterEvent ? 'Evento do centro' : isWorkshop ? 'Oficina' : 'Atividade'}</small>{dateLabel && <small>{dateLabel}</small>}<strong>{event.name}</strong>{event.description && <small className="calendar-event-description">{event.description}</small>}</EventTag>;
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
