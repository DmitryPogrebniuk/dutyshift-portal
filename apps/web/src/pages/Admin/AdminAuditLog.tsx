import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../utils/api';
import { format } from 'date-fns';

const LEVELS = ['', 'INFO', 'WARNING', 'ERROR', 'CRITICAL'];
const CATEGORIES = ['', 'AUTH', 'USERS', 'SCHEDULE', 'CALLS', 'TELEGRAM', 'EMAIL', 'SYSTEM', 'API'];

const AdminAuditLog: React.FC = () => {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ level: '', category: '', search: '', from: '', to: '' });

  const { data, isLoading } = useQuery({
    queryKey: ['audit-log', page, filters],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: '50' });
      if (filters.level) params.set('level', filters.level);
      if (filters.category) params.set('category', filters.category);
      if (filters.search) params.set('search', filters.search);
      if (filters.from) params.set('from', filters.from);
      if (filters.to) params.set('to', filters.to);
      return api.get(`/audit?${params}`).then(r => r.data);
    },
  });

  const LEVEL_COLORS: Record<string, string> = {
    INFO: 'bg-blue-100 text-blue-700',
    WARNING: 'bg-yellow-100 text-yellow-700',
    ERROR: 'bg-red-100 text-red-700',
    CRITICAL: 'bg-red-200 text-red-800',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Журнал подій</h1>
        <div className="flex gap-2">
          <a href="/api/v1/audit/export?format=csv" className="btn-secondary text-sm">CSV</a>
          <a href="/api/v1/audit/export?format=json" className="btn-secondary text-sm">JSON</a>
        </div>
      </div>

      {/* Filters */}
      <div className="card py-3">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <select className="input" value={filters.level} onChange={e => { setFilters({...filters, level: e.target.value}); setPage(1); }}>
            {LEVELS.map(l => <option key={l} value={l}>{l || 'Всі рівні'}</option>)}
          </select>
          <select className="input" value={filters.category} onChange={e => { setFilters({...filters, category: e.target.value}); setPage(1); }}>
            {CATEGORIES.map(c => <option key={c} value={c}>{c || 'Всі категорії'}</option>)}
          </select>
          <input className="input" placeholder="Пошук..." value={filters.search} onChange={e => { setFilters({...filters, search: e.target.value}); setPage(1); }} />
          <input className="input" type="date" value={filters.from} onChange={e => setFilters({...filters, from: e.target.value})} />
          <input className="input" type="date" value={filters.to} onChange={e => setFilters({...filters, to: e.target.value})} />
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Час</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Рівень</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600 hidden md:table-cell">Категорія</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600 hidden lg:table-cell">Подія</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600">Опис</th>
                <th className="px-3 py-2 text-left font-semibold text-gray-600 hidden xl:table-cell">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {isLoading && <tr><td colSpan={6} className="text-center py-8 text-gray-400">Завантаження...</td></tr>}
              {data?.data?.map((e: any) => (
                <tr key={e.id} className="hover:bg-gray-50">
                  <td className="px-3 py-2 text-gray-500 whitespace-nowrap">{format(new Date(e.createdAt), 'dd.MM.yy HH:mm')}</td>
                  <td className="px-3 py-2">
                    <span className={`badge text-xs ${LEVEL_COLORS[e.level] || 'bg-gray-100 text-gray-600'}`}>{e.level}</span>
                  </td>
                  <td className="px-3 py-2 text-gray-500 hidden md:table-cell">{e.category}</td>
                  <td className="px-3 py-2 text-gray-500 hidden lg:table-cell font-mono">{e.event}</td>
                  <td className="px-3 py-2 text-gray-700 max-w-xs truncate" title={e.description}>{e.description}</td>
                  <td className="px-3 py-2 text-gray-400 hidden xl:table-cell font-mono">{e.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t bg-gray-50 text-sm">
            <span className="text-gray-500">Всього: {data.total}</span>
            <div className="flex gap-2">
              <button onClick={() => setPage(p => Math.max(1, p-1))} disabled={page === 1} className="btn-secondary py-1 px-3 text-xs">‹</button>
              <span className="px-3 py-1 text-gray-600">{page} / {data.totalPages}</span>
              <button onClick={() => setPage(p => Math.min(data.totalPages, p+1))} disabled={page === data.totalPages} className="btn-secondary py-1 px-3 text-xs">›</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminAuditLog;
