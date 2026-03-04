import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../utils/api';
import { format } from 'date-fns';
import { uk } from 'date-fns/locale';

interface CurriEvent {
  timestamp: string;
  callingParty: string;
  calledParty: string;
  routedTo: string;
  routedUserName: string;
  isFallback: boolean;
  responseTimeMs: number;
  clientIp: string;
  status: 'ok' | 'error';
  error?: string;
  historic?: boolean;
}

interface CallLogEntry {
  id: string;
  callingParty: string;
  calledParty: string;
  routedTo: string;
  isFallback: boolean;
  responseTimeMs: number;
  timestamp: string;
  routedUser?: { fullName: string; phone: string };
}

const MAX_LIVE_EVENTS = 100;

const AdminCurriLog: React.FC = () => {
  const [liveEvents, setLiveEvents] = useState<CurriEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [activeTab, setActiveTab] = useState<'live' | 'history'>('live');
  const listRef = useRef<HTMLDivElement>(null);
  const esRef = useRef<EventSource | null>(null);

  // History from DB
  const { data: history, isLoading } = useQuery({
    queryKey: ['curri-calls'],
    queryFn: () => api.get('/admin/calls?limit=100').then(r => r.data.data as CallLogEntry[]),
    refetchInterval: activeTab === 'history' ? 10000 : false,
  });

  // SSE connection — EventSource does not support Authorization header,
  // so we pass the token as a query parameter
  useEffect(() => {
    // Get access token from axios defaults or sessionStorage (restored after reload)
    const axiosAuth = (api.defaults.headers.common?.['Authorization'] as string) || '';
    const token = axiosAuth.replace('Bearer ', '') || sessionStorage.getItem('__access_token__') || '';

    const url = `${window.location.origin}/api/v1/admin/curri-stream${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    const es = new EventSource(url);
    esRef.current = es;

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);

    es.onmessage = (e) => {
      try {
        const event: CurriEvent = JSON.parse(e.data);
        setLiveEvents(prev => [event, ...prev].slice(0, MAX_LIVE_EVENTS));
        listRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
    };

    return () => {
      es.close();
      setConnected(false);
    };
  }, []);

  const formatTime = (ts: string) =>
    format(new Date(ts), 'HH:mm:ss', { locale: uk });

  const formatDate = (ts: string) =>
    format(new Date(ts), 'dd.MM HH:mm:ss', { locale: uk });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">CURRI — Лог дзвінків Cisco</h1>
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${connected ? 'bg-green-500 animate-pulse' : 'bg-gray-400'}`} />
          <span className="text-sm text-gray-600">{connected ? 'Підключено live' : 'Відключено'}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200">
        {[{ id: 'live', label: '🔴 Live' }, { id: 'history', label: '📋 Історія' }].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === t.id
                ? 'border-uniqa-500 text-uniqa-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
            {t.id === 'live' && liveEvents.length > 0 && (
              <span className="ml-1.5 bg-red-500 text-white text-xs rounded-full px-1.5 py-0.5">
                {liveEvents.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'live' && (
        <div>
          {!connected && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm text-yellow-700 mb-3">
              ⚠️ SSE з'єднання не встановлено. Перезавантаж сторінку або перевір підключення.
            </div>
          )}
          {liveEvents.length === 0 && connected && (
            <div className="text-center py-16 text-gray-400">
              <div className="text-4xl mb-3">📡</div>
              <p className="text-lg">Очікуємо дзвінків від Cisco CUCM...</p>
              <p className="text-sm mt-1">Запити з'являться тут в реальному часі</p>
            </div>
          )}
          <div ref={listRef} className="space-y-2 max-h-[calc(100vh-280px)] overflow-y-auto">
            {liveEvents.map((e, i) => (
              <div
                key={i}
                className={`rounded-lg border p-3 font-mono text-sm ${
                  e.status === 'error'
                    ? 'bg-red-50 border-red-200'
                    : e.isFallback
                    ? 'bg-yellow-50 border-yellow-200'
                    : e.historic
                    ? 'bg-gray-50 border-gray-200 opacity-70'
                    : 'bg-green-50 border-green-200'
                } ${i === 0 && !e.historic ? 'ring-2 ring-blue-300' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-gray-500 text-xs">{formatTime(e.timestamp)}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded-full font-sans ${
                        e.status === 'error' ? 'bg-red-100 text-red-700' :
                        e.isFallback ? 'bg-yellow-100 text-yellow-700' :
                        'bg-green-100 text-green-700'
                      }`}>
                        {e.status === 'error' ? '❌ error' : e.isFallback ? '⚠️ fallback' : '✅ ok'}
                      </span>
                      <span className="text-xs text-gray-400 font-sans">з {e.clientIp}</span>
                    </div>
                    <div className="text-gray-800">
                      <span className="text-gray-500">від:</span> <span className="font-semibold">{e.callingParty}</span>
                      {' → '}
                      <span className="text-gray-500">на:</span> <span className="font-semibold">{e.calledParty}</span>
                    </div>
                    <div className="text-gray-700">
                      <span className="text-gray-500">маршрут:</span>{' '}
                      <span className="text-blue-700 font-bold">{e.routedTo}</span>
                      {' '}
                      <span className="text-gray-500 font-sans text-xs">({e.routedUserName})</span>
                    </div>
                    {e.error && (
                      <div className="text-red-600 text-xs mt-1">Помилка: {e.error}</div>
                    )}
                  </div>
                  <div className="text-right flex-shrink-0">
                    <span className={`text-xs font-sans ${e.responseTimeMs > 500 ? 'text-orange-500' : 'text-gray-400'}`}>
                      {e.responseTimeMs}ms
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin h-6 w-6 border-4 border-uniqa-500 border-t-transparent rounded-full" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left">
                    <th className="py-2 pr-4 font-medium text-gray-600">Час</th>
                    <th className="py-2 pr-4 font-medium text-gray-600">Від кого</th>
                    <th className="py-2 pr-4 font-medium text-gray-600">На який</th>
                    <th className="py-2 pr-4 font-medium text-gray-600">Маршрут</th>
                    <th className="py-2 pr-4 font-medium text-gray-600">Черговий</th>
                    <th className="py-2 pr-4 font-medium text-gray-600">Статус</th>
                    <th className="py-2 font-medium text-gray-600">мс</th>
                  </tr>
                </thead>
                <tbody>
                  {history?.map(entry => (
                    <tr key={entry.id} className="border-b border-gray-50 hover:bg-gray-50">
                      <td className="py-2 pr-4 font-mono text-xs text-gray-500">{formatDate(entry.timestamp)}</td>
                      <td className="py-2 pr-4 font-mono">{entry.callingParty}</td>
                      <td className="py-2 pr-4 font-mono">{entry.calledParty}</td>
                      <td className="py-2 pr-4 font-mono font-bold text-blue-700">{entry.routedTo}</td>
                      <td className="py-2 pr-4 text-gray-600">{entry.routedUser?.fullName || '—'}</td>
                      <td className="py-2 pr-4">
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${
                          entry.isFallback ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                        }`}>
                          {entry.isFallback ? 'fallback' : 'ok'}
                        </span>
                      </td>
                      <td className={`py-2 text-xs ${entry.responseTimeMs > 500 ? 'text-orange-500' : 'text-gray-400'}`}>
                        {entry.responseTimeMs}
                      </td>
                    </tr>
                  ))}
                  {(!history || history.length === 0) && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-gray-400">Дзвінків ще немає</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AdminCurriLog;
