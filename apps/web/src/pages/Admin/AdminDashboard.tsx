import React from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../utils/api';
import { format } from 'date-fns';

const AdminDashboard: React.FC = () => {
  const { data } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => api.get('/admin/dashboard').then(r => r.data.data),
    refetchInterval: 30000,
  });

  const { data: dutyData } = useQuery({
    queryKey: ['current-duty'],
    queryFn: () => api.get('/duty/current').then(r => r.data.data),
    refetchInterval: 60000,
  });

  const stats = [
    { label: 'Дзвінків сьогодні', value: data?.callsToday ?? '—', icon: '📞' },
    { label: 'Дзвінків за тиждень', value: data?.callsWeek ?? '—', icon: '📊' },
    { label: 'Активних чергових', value: data?.activeUsers ?? '—', icon: '👥' },
    { label: 'Всього користувачів', value: data?.totalUsers ?? '—', icon: '👤' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Дашборд</h1>

      {/* Current duty card */}
      {dutyData?.primary && (
        <div className="card bg-gradient-to-r from-uniqa-500 to-uniqa-600 text-white p-6">
          <p className="text-blue-200 text-sm mb-1">Зараз чергує</p>
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-lg border-2 border-white"
              style={{ backgroundColor: dutyData.primary.user?.color || '#ffffff33' }}
            >
              {dutyData.primary.user?.lastName?.[0]}
            </div>
            <div>
              <div className="text-xl font-bold">{dutyData.primary.user?.fullName}</div>
              <div className="text-blue-200">{dutyData.primary.user?.phone} · {dutyData.primary.user?.position}</div>
            </div>
          </div>
          {dutyData.backup && (
            <div className="mt-3 pt-3 border-t border-uniqa-400 text-sm text-blue-200">
              Резерв: <span className="text-white font-medium">{dutyData.backup.user?.fullName}</span>
            </div>
          )}
        </div>
      )}

      {/* Stats grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="card text-center">
            <div className="text-3xl mb-1">{s.icon}</div>
            <div className="text-2xl font-bold text-uniqa-500">{s.value}</div>
            <div className="text-sm text-gray-500 mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Recent events */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-800 mb-4">Останні події</h2>
        <div className="space-y-2">
          {data?.recentEvents?.map((e: any) => (
            <div key={e.id} className="flex items-start gap-3 py-2 border-b border-gray-50 last:border-0">
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 mt-0.5 ${
                e.level === 'ERROR' ? 'bg-red-100 text-red-700' :
                e.level === 'WARNING' ? 'bg-yellow-100 text-yellow-700' :
                'bg-green-100 text-green-700'
              }`}>
                {e.level}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-700 truncate">{e.description}</p>
                <p className="text-xs text-gray-400">{format(new Date(e.createdAt), 'dd.MM.yyyy HH:mm')}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
