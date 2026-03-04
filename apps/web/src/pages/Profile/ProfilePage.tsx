import React, { useState } from 'react';
import { useAuthStore } from '../../store/auth.store';
import { useMutation } from '@tanstack/react-query';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const STATUS_OPTIONS = [
  { value: 'AVAILABLE', label: '🟢 На зв\'язку' },
  { value: 'BUSY', label: '🔴 Зайнятий' },
  { value: 'TEMPORARILY_UNAVAILABLE', label: '⚠️ Тимчасово недоступний' },
];

const ProfilePage: React.FC = () => {
  const { user, fetchMe } = useAuthStore();
  const [editStatus, setEditStatus] = useState(false);

  const statusMutation = useMutation({
    mutationFn: (status: string) => api.patch(`/users/${user?.id}/availability`, { status }),
    onSuccess: () => { fetchMe(); toast.success('Статус оновлено'); setEditStatus(false); },
    onError: () => toast.error('Помилка'),
  });

  if (!user) return null;

  return (
    <div className="max-w-lg mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Профіль</h1>

      <div className="card">
        <div className="flex items-center gap-4 mb-6">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center text-white text-2xl font-bold"
            style={{ backgroundColor: user.color }}
          >
            {user.firstName[0]}
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">{user.fullName}</h2>
            <p className="text-gray-500">{user.email}</p>
            <span className={`badge mt-1 ${
              user.role === 'SUPERADMIN' ? 'bg-purple-100 text-purple-700' :
              user.role === 'ADMIN' ? 'bg-blue-100 text-blue-700' :
              'bg-gray-100 text-gray-700'
            }`}>
              {user.role === 'SUPERADMIN' ? 'Суперадмін' : user.role === 'ADMIN' ? 'Адміністратор' : 'Черговий'}
            </span>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex justify-between py-2 border-b border-gray-100">
            <span className="text-gray-500 text-sm">Телефон</span>
            <span className="text-gray-900 font-medium">{user.phone}</span>
          </div>
          <div className="flex justify-between items-center py-2 border-b border-gray-100">
            <span className="text-gray-500 text-sm">Статус доступності</span>
            {editStatus ? (
              <div className="flex gap-2">
                <select
                  className="input text-sm py-1"
                  defaultValue={user.availabilityStatus}
                  onChange={(e) => statusMutation.mutate(e.target.value)}
                >
                  {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
                <button onClick={() => setEditStatus(false)} className="text-gray-400 text-sm">✕</button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-sm">
                  {STATUS_OPTIONS.find(o => o.value === user.availabilityStatus)?.label || user.availabilityStatus}
                </span>
                <button onClick={() => setEditStatus(true)} className="text-uniqa-500 text-xs hover:underline">Змінити</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <h3 className="font-semibold text-gray-800 mb-3">Telegram бот</h3>
        <p className="text-sm text-gray-600 mb-3">
          Прив'яжіть Telegram для отримання сповіщень та управління через бот:
        </p>
        <div className="bg-gray-50 rounded-lg p-3 font-mono text-sm">
          1. Знайдіть бота в Telegram<br/>
          2. Відправте команду: <strong>/link {user.email}</strong>
        </div>
        {user.availabilityStatus && (
          <p className="text-xs text-gray-400 mt-2">
            Після прив'язки: /schedule, /today, /status
          </p>
        )}
      </div>
    </div>
  );
};

export default ProfilePage;
