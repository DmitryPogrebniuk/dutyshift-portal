import React, { useState, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  useDraggable,
  useDroppable,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  getDay,
  isToday,
  isSameMonth,
  addMonths,
  subMonths,
} from 'date-fns';
import { uk } from 'date-fns/locale';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { useAuthStore } from '../../store/auth.store';

interface ScheduleEntry {
  id: string;
  userId: string;
  date: string;
  isPrimary: boolean;
  status: string;
  notes?: string;
  user: {
    id: string;
    fullName: string;
    firstName: string;
    lastName: string;
    phone: string;
    color: string;
    position: string;
    availabilityStatus: string;
  };
}

interface UserItem {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  color: string;
  phone: string;
  position: string;
  availabilityStatus: string;
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const STATUS_COLORS: Record<string, string> = {
  CONFIRMED: 'ring-2 ring-green-400',
  REJECTED: 'ring-2 ring-red-400',
  PENDING: '',
};

const DraggableUser: React.FC<{ user: UserItem }> = ({ user }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `user-${user.id}`,
    data: { type: 'user', user },
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`flex items-center gap-2 px-3 py-2 rounded-lg cursor-grab active:cursor-grabbing select-none transition-all ${
        isDragging ? 'opacity-40' : 'hover:bg-gray-100'
      }`}
    >
      <div
        className="w-6 h-6 rounded-full flex-shrink-0 text-white text-xs font-bold flex items-center justify-center"
        style={{ backgroundColor: user.color }}
      >
        {user.lastName[0]}
      </div>
      <div className="overflow-hidden">
        <div className="text-sm font-medium text-gray-800 truncate leading-tight">
          {user.lastName} {user.firstName[0]}.
        </div>
        <div className={`text-xs mt-0.5 ${
          user.availabilityStatus === 'AVAILABLE' ? 'text-green-600' :
          user.availabilityStatus === 'BUSY' ? 'text-red-500' : 'text-orange-500'
        }`}>
          {user.availabilityStatus === 'AVAILABLE' ? '● На зв\'язку' :
           user.availabilityStatus === 'BUSY' ? '● Зайнятий' : '● Недоступний'}
        </div>
      </div>
    </div>
  );
};

const DraggableBadge: React.FC<{ entry: ScheduleEntry; dateStr: string }> = ({ entry, dateStr }) => {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `entry-${entry.id}`,
    data: { type: 'entry', entry, dateStr },
  });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      title={`${entry.user.fullName}\n${entry.user.phone}\n${entry.user.position}`}
      className={`text-white text-xs px-1.5 py-0.5 rounded flex items-center gap-1 cursor-grab active:cursor-grabbing select-none truncate ${
        isDragging ? 'opacity-40' : 'hover:brightness-90'
      } ${STATUS_COLORS[entry.status] || ''}`}
      style={{ backgroundColor: entry.user.color }}
    >
      <span className="truncate">{entry.user.lastName} {entry.user.firstName[0]}.</span>
      {entry.status === 'CONFIRMED' && <span className="text-green-200">✓</span>}
      {entry.status === 'REJECTED' && <span className="text-red-200">✗</span>}
      {!entry.isPrimary && <span className="opacity-70 text-xs">(р)</span>}
    </div>
  );
};

const DroppableDay: React.FC<{
  date: Date;
  entries: ScheduleEntry[];
  isCurrentMonth: boolean;
  onConfirm: (id: string) => void;
  onReject: (id: string) => void;
  currentUserId: string;
  isAdmin: boolean;
}> = ({ date, entries, isCurrentMonth, onConfirm, onReject, currentUserId, isAdmin }) => {
  const dateStr = format(date, 'yyyy-MM-dd');
  const { setNodeRef, isOver } = useDroppable({ id: dateStr });
  const todayDay = isToday(date);

  const primary = entries.find((e) => e.isPrimary);
  const backup = entries.find((e) => !e.isPrimary);

  return (
    <div
      ref={setNodeRef}
      className={`relative min-h-[80px] sm:min-h-[100px] p-1 border-b border-r border-gray-100 transition-colors ${
        isOver ? 'bg-uniqa-50 ring-2 ring-inset ring-uniqa-300' : ''
      } ${!isCurrentMonth ? 'bg-gray-50 opacity-50' : ''}`}
    >
      <div className={`text-xs font-medium mb-1 w-6 h-6 flex items-center justify-center rounded-full ${
        todayDay ? 'bg-uniqa-500 text-white' : 'text-gray-600'
      }`}>
        {format(date, 'd')}
      </div>

      <div className="space-y-0.5">
        {primary && (
          <DraggableBadge entry={primary} dateStr={dateStr} />
        )}
        {backup && (
          <div className="opacity-70">
            <DraggableBadge entry={backup} dateStr={dateStr} />
          </div>
        )}
      </div>

      {/* Quick action for current user */}
      {primary?.userId === currentUserId && primary.status === 'PENDING' && (
        <div className="absolute top-0 right-0 flex gap-0.5 p-0.5">
          <button
            onClick={() => onConfirm(primary.id)}
            className="w-4 h-4 bg-green-500 text-white text-xs rounded flex items-center justify-center hover:bg-green-600"
            title="Підтвердити"
          >✓</button>
          <button
            onClick={() => onReject(primary.id)}
            className="w-4 h-4 bg-red-500 text-white text-xs rounded flex items-center justify-center hover:bg-red-600"
            title="Відхилити"
          >✗</button>
        </div>
      )}
    </div>
  );
};

const CalendarPage: React.FC = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [activeItem, setActiveItem] = useState<any>(null);
  const { user } = useAuthStore();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPERADMIN';

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } })
  );

  const { data: scheduleData, isLoading: schedLoading } = useQuery({
    queryKey: ['schedule', year, month],
    queryFn: () => api.get(`/schedule?year=${year}&month=${month}`).then((r) => r.data.data as ScheduleEntry[]),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get('/users').then((r) => r.data.data as UserItem[]),
  });

  const assignMutation = useMutation({
    mutationFn: (data: { userId: string; date: string; isPrimary: boolean }) =>
      api.post('/schedule/assign', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedule', year, month] });
      toast.success('Чергування призначено');
    },
    onError: () => toast.error('Помилка призначення'),
  });

  const swapMutation = useMutation({
    mutationFn: (data: { date1: string; date2: string }) => api.post('/schedule/swap', data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedule', year, month] });
      toast.success('Обмін виконано');
    },
    onError: () => toast.error('Помилка обміну'),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => api.post(`/schedule/${id}/confirm`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedule', year, month] });
      toast.success('Підтверджено');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => api.post(`/schedule/${id}/reject`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedule', year, month] });
      toast.success('Відхилено');
    },
  });

  const generateMutation = useMutation({
    mutationFn: () => api.post('/schedule/generate', { year, month }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedule', year, month] });
      toast.success('Розклад згенеровано');
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Помилка генерації'),
  });

  // Build calendar grid
  const start = startOfMonth(currentDate);
  const end = endOfMonth(currentDate);
  const days = eachDayOfInterval({ start, end });

  // Padding before first day (Monday = 0)
  const startPad = (getDay(start) + 6) % 7;
  const paddedDays: (Date | null)[] = [
    ...Array(startPad).fill(null),
    ...days,
  ];

  const scheduleByDate: Record<string, ScheduleEntry[]> = {};
  for (const e of scheduleData || []) {
    const d = e.date.slice(0, 10);
    if (!scheduleByDate[d]) scheduleByDate[d] = [];
    scheduleByDate[d].push(e);
  }

  const handleDragStart = (event: DragStartEvent) => {
    setActiveItem(event.active.data.current);
  };

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    setActiveItem(null);
    const { active, over } = event;
    if (!over || !isAdmin) return;

    const activeData = active.data.current;
    const targetDate = over.id as string;

    if (activeData?.type === 'user') {
      assignMutation.mutate({
        userId: activeData.user.id,
        date: targetDate,
        isPrimary: true,
      });
    } else if (activeData?.type === 'entry') {
      const fromDate = activeData.dateStr;
      if (fromDate !== targetDate) {
        swapMutation.mutate({ date1: fromDate, date2: targetDate });
      }
    }
  }, [isAdmin, assignMutation, swapMutation]);

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex gap-4 h-full">
        {/* Calendar */}
        <div className="flex-1 card p-3">
          {/* Header */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentDate(subMonths(currentDate, 1))}
                className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
              >‹</button>
              <h2 className="text-lg font-semibold text-gray-900 capitalize min-w-[180px] text-center">
                {format(currentDate, 'LLLL yyyy', { locale: uk })}
              </h2>
              <button
                onClick={() => setCurrentDate(addMonths(currentDate, 1))}
                className="p-1.5 rounded hover:bg-gray-100 text-gray-600"
              >›</button>
              <button
                onClick={() => setCurrentDate(new Date())}
                className="ml-1 px-2 py-1 text-xs rounded border border-gray-300 hover:bg-gray-50"
              >
                Сьогодні
              </button>
            </div>

            {isAdmin && (
              <button
                onClick={() => generateMutation.mutate()}
                disabled={generateMutation.isPending}
                className="btn-primary text-sm py-1.5"
              >
                {generateMutation.isPending ? '...' : '⚡ Згенерувати розклад'}
              </button>
            )}
          </div>

          {/* Weekday headers */}
          <div className="grid grid-cols-7 border-l border-t border-gray-100">
            {WEEKDAYS.map((d, i) => (
              <div
                key={d}
                className={`text-center text-xs font-semibold py-2 border-b border-r border-gray-100 ${
                  i >= 5 ? 'text-red-400' : 'text-gray-500'
                }`}
              >
                {d}
              </div>
            ))}
          </div>

          {/* Days grid */}
          {schedLoading ? (
            <div className="flex items-center justify-center h-64">
              <div className="animate-spin h-8 w-8 border-4 border-uniqa-500 border-t-transparent rounded-full" />
            </div>
          ) : (
            <div className="grid grid-cols-7 border-l border-t border-gray-100">
              {paddedDays.map((day, idx) => {
                if (!day) {
                  return (
                    <div key={`pad-${idx}`} className="min-h-[80px] sm:min-h-[100px] border-b border-r border-gray-100 bg-gray-50" />
                  );
                }
                const dateStr = format(day, 'yyyy-MM-dd');
                const entries = scheduleByDate[dateStr] || [];
                return (
                  <DroppableDay
                    key={dateStr}
                    date={day}
                    entries={entries}
                    isCurrentMonth={isSameMonth(day, currentDate)}
                    onConfirm={(id) => confirmMutation.mutate(id)}
                    onReject={(id) => rejectMutation.mutate(id)}
                    currentUserId={user?.id || ''}
                    isAdmin={isAdmin}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Right panel — users */}
        <div className="w-48 xl:w-56 flex-shrink-0">
          <div className="card p-3 sticky top-4">
            <h3 className="text-sm font-semibold text-gray-700 mb-3 uppercase tracking-wide">
              Чергові
            </h3>
            <div className="space-y-1">
              {usersData?.map((u) => (
                <DraggableUser key={u.id} user={u} />
              ))}
            </div>
            {!isAdmin && (
              <p className="text-xs text-gray-400 mt-3 text-center">
                Drag & Drop доступний адміністраторам
              </p>
            )}
          </div>

          {/* Legend */}
          <div className="card p-3 mt-3">
            <h3 className="text-xs font-semibold text-gray-500 mb-2 uppercase">Легенда</h3>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded border-2 border-green-400 bg-green-50 inline-block" />
                Підтверджено
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded border-2 border-red-400 bg-red-50 inline-block" />
                Відхилено
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-gray-200 inline-block" />
                Очікується
              </div>
              <div className="flex items-center gap-2">
                <span className="text-gray-400">(р)</span> Резерв
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeItem && (
          <div className="bg-uniqa-500 text-white text-sm px-3 py-2 rounded-lg shadow-xl opacity-90">
            {activeItem.user?.fullName || activeItem.entry?.user?.fullName}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
};

export default CalendarPage;
