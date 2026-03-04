import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../utils/api';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

const AdminReports: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'shifts' | 'calls'>('shifts');
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const { data: shiftsData } = useQuery({
    queryKey: ['report-shifts', year, month],
    queryFn: () => api.get(`/reports/shifts?year=${year}&month=${month}`).then(r => r.data.data),
    enabled: activeTab === 'shifts',
  });

  const { data: callsData } = useQuery({
    queryKey: ['report-calls'],
    queryFn: () => api.get('/reports/calls').then(r => r.data.data),
    enabled: activeTab === 'calls',
  });

  const COLORS = ['#004990', '#1A73E8', '#0D47A1', '#2E7D32', '#E65100', '#4A148C'];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Звіти та статистика</h1>

      <div className="flex gap-2 border-b border-gray-200">
        {[['shifts', '📅 Чергування'], ['calls', '📞 Дзвінки']].map(([id, label]) => (
          <button key={id} onClick={() => setActiveTab(id as any)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === id ? 'border-uniqa-500 text-uniqa-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'shifts' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <select className="input w-32" value={year} onChange={e => setYear(+e.target.value)}>
              {[2024, 2025, 2026, 2027].map(y => <option key={y}>{y}</option>)}
            </select>
            <select className="input w-32" value={month} onChange={e => setMonth(+e.target.value)}>
              {Array.from({length: 12}, (_, i) => i + 1).map(m => (
                <option key={m} value={m}>{m.toString().padStart(2, '0')}</option>
              ))}
            </select>
            <div className="flex gap-2 ml-auto">
              <a href={`/api/v1/reports/shifts/export?year=${year}&month=${month}&format=xlsx`} className="btn-secondary text-sm">Excel</a>
              <a href={`/api/v1/reports/shifts/export?year=${year}&month=${month}&format=csv`} className="btn-secondary text-sm">CSV</a>
              <a href={`/api/v1/reports/shifts/export?year=${year}&month=${month}&format=pdf`} className="btn-secondary text-sm">PDF</a>
            </div>
          </div>

          {shiftsData && (
            <>
              <div className="card">
                <h3 className="font-semibold text-gray-800 mb-4">{shiftsData.month} — розподіл чергувань</h3>
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={shiftsData.byUser || []}>
                    <XAxis dataKey="user.lastName" tick={{ fontSize: 12 }} />
                    <YAxis />
                    <Tooltip formatter={(v) => [v, 'Змін']} labelFormatter={(l) => l} />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {(shiftsData.byUser || []).map((entry: any, i: number) => (
                        <Cell key={i} fill={entry.user.color || COLORS[i % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="card p-0 overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold text-gray-600">ПІБ</th>
                      <th className="px-4 py-3 text-center font-semibold text-gray-600">Змін</th>
                      <th className="px-4 py-3 text-center font-semibold text-gray-600">% від місяця</th>
                      <th className="px-4 py-3 text-left font-semibold text-gray-600 hidden lg:table-cell">Дати</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {shiftsData.byUser?.map((u: any, i: number) => (
                      <tr key={i}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full flex-shrink-0" style={{ backgroundColor: u.user.color }} />
                            {u.user.fullName}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-semibold">{u.count}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`badge ${u.count / shiftsData.totalDays > 0.3 ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                            {Math.round(u.count / shiftsData.totalDays * 100)}%
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-500 text-xs hidden lg:table-cell">{u.dates.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === 'calls' && callsData && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="card text-center">
              <div className="text-3xl font-bold text-uniqa-500">{callsData.total}</div>
              <div className="text-sm text-gray-500">Всього дзвінків</div>
            </div>
            <div className="card text-center">
              <div className="text-3xl font-bold text-orange-500">{callsData.fallbacks}</div>
              <div className="text-sm text-gray-500">Fallback переключень</div>
            </div>
            <div className="card text-center">
              <div className="text-3xl font-bold text-green-500">{callsData.total - callsData.fallbacks}</div>
              <div className="text-sm text-gray-500">Нормальних маршрутизацій</div>
            </div>
          </div>

          <div className="card">
            <h3 className="font-semibold text-gray-800 mb-4">Дзвінки по годинах доби</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={(callsData.byHour || []).map((v: number, h: number) => ({ hour: `${h}:00`, count: v }))}>
                <XAxis dataKey="hour" tick={{ fontSize: 10 }} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="count" fill="#004990" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {Object.keys(callsData.byUser || {}).length > 0 && (
            <div className="card">
              <h3 className="font-semibold text-gray-800 mb-3">Дзвінки по черговому</h3>
              <div className="space-y-2">
                {Object.entries(callsData.byUser).sort(([,a],[,b]) => (b as number) - (a as number)).map(([name, count]) => (
                  <div key={name} className="flex items-center gap-3">
                    <span className="text-sm text-gray-700 w-48 truncate">{name}</span>
                    <div className="flex-1 bg-gray-100 rounded-full h-4">
                      <div className="bg-uniqa-500 h-4 rounded-full" style={{ width: `${Math.min(100, (count as number) / callsData.total * 100)}%` }} />
                    </div>
                    <span className="text-sm font-medium text-gray-700 w-8 text-right">{count as number}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminReports;
