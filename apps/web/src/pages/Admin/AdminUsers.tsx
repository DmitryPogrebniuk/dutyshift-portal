import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const AdminUsers: React.FC = () => {
  const qc = useQueryClient();
  const [inviteEmail, setInviteEmail] = useState('');
  const [showInvite, setShowInvite] = useState(false);

  const { data: users, isLoading } = useQuery({
    queryKey: ['users-all'],
    queryFn: () => api.get('/users/all').then(r => r.data.data),
  });

  const inviteMutation = useMutation({
    mutationFn: (email: string) => api.post('/users/invite', { email }),
    onSuccess: () => {
      toast.success('Запрошення надіслано');
      setInviteEmail('');
      setShowInvite(false);
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Помилка'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.post(`/users/${id}/${active ? 'activate' : 'deactivate'}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['users-all'] }); toast.success('Оновлено'); },
  });

  const resetPwdMutation = useMutation({
    mutationFn: (id: string) => api.post(`/users/${id}/reset-password`),
    onSuccess: () => toast.success('Лист надіслано'),
  });

  const ROLE_LABELS: Record<string, string> = {
    SUPERADMIN: 'Суперадмін',
    ADMIN: 'Адміністратор',
    DUTY: 'Черговий',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Користувачі</h1>
        <button onClick={() => setShowInvite(!showInvite)} className="btn-primary">
          + Запросити
        </button>
      </div>

      {showInvite && (
        <div className="card">
          <h3 className="font-semibold text-gray-700 mb-3">Запросити нового чергового</h3>
          <div className="flex gap-3">
            <input
              type="email"
              className="input flex-1"
              placeholder="email@uniqa.ua"
              value={inviteEmail}
              onChange={e => setInviteEmail(e.target.value)}
            />
            <button
              onClick={() => inviteMutation.mutate(inviteEmail)}
              disabled={inviteMutation.isPending || !inviteEmail}
              className="btn-primary"
            >
              {inviteMutation.isPending ? '...' : 'Надіслати'}
            </button>
          </div>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">ПІБ</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600 hidden md:table-cell">Email</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600 hidden lg:table-cell">Телефон</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">Роль</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">Статус</th>
                <th className="px-4 py-3 text-right font-semibold text-gray-600">Дії</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading && (
                <tr><td colSpan={6} className="text-center py-8 text-gray-400">Завантаження...</td></tr>
              )}
              {users?.map((u: any) => (
                <tr key={u.id} className={`hover:bg-gray-50 ${!u.isActive ? 'opacity-50' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                        style={{ backgroundColor: u.color }}>
                        {u.lastName?.[0] || '?'}
                      </div>
                      <div>
                        <div className="font-medium text-gray-900">{u.fullName || u.email}</div>
                        <div className="text-xs text-gray-400">{u.position}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-gray-600 hidden md:table-cell">{u.email}</td>
                  <td className="px-4 py-3 text-gray-600 hidden lg:table-cell">{u.phone}</td>
                  <td className="px-4 py-3">
                    <span className={`badge ${
                      u.role === 'SUPERADMIN' ? 'bg-purple-100 text-purple-700' :
                      u.role === 'ADMIN' ? 'bg-blue-100 text-blue-700' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`badge ${u.isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {u.isActive ? 'Активний' : 'Деактивований'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex gap-1 justify-end">
                      <button
                        onClick={() => toggleMutation.mutate({ id: u.id, active: !u.isActive })}
                        className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50"
                      >
                        {u.isActive ? 'Деактивувати' : 'Активувати'}
                      </button>
                      <button
                        onClick={() => resetPwdMutation.mutate(u.id)}
                        className="text-xs px-2 py-1 rounded border border-gray-300 hover:bg-gray-50"
                      >
                        Пароль
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default AdminUsers;
