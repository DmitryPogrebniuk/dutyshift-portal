import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const AdminSettings: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'email' | 'telegram' | 'cucm' | 'escalation'>('email');
  const [config, setConfig] = useState<Record<string, string>>({});
  const [testEmail, setTestEmail] = useState('');

  const { isLoading } = useQuery({
    queryKey: ['admin-config'],
    queryFn: () => api.get('/admin/config').then(r => { setConfig(r.data.data); return r.data.data; }),
  });

  const { data: tgStatus, refetch: refetchTgStatus } = useQuery({
    queryKey: ['telegram-status'],
    queryFn: () => api.get('/admin/telegram-status').then(r => r.data),
    enabled: activeTab === 'telegram',
    refetchInterval: activeTab === 'telegram' ? 10000 : false,
  });

  const saveMutation = useMutation({
    mutationFn: (updates: Record<string, string>) => api.put('/admin/config', updates),
    onSuccess: () => {
      toast.success('Налаштування збережено');
      queryClient.invalidateQueries({ queryKey: ['telegram-status'] });
      setTimeout(() => refetchTgStatus(), 1500);
    },
    onError: () => toast.error('Помилка збереження'),
  });

  const testEmailMutation = useMutation({
    mutationFn: () => api.post('/admin/test/email', {
      host: config['smtp.host'],
      port: config['smtp.port'],
      user: config['smtp.user'],
      pass: config['smtp.pass'],
      from: config['smtp.from'],
      secure: config['smtp.secure'] === 'true',
      to: testEmail || undefined,
    }),
    onSuccess: (res) => toast.success(res.data.message || 'Тестовий лист надіслано'),
    onError: (err: any) => toast.error(err.response?.data?.message || 'Помилка SMTP'),
  });

  const testTgMutation = useMutation({
    mutationFn: () => api.post('/admin/test/telegram'),
    onSuccess: (res) => {
      toast.success(res.data.message || 'Повідомлення надіслано');
      refetchTgStatus();
    },
    onError: (err: any) => toast.error(err.response?.data?.message || 'Помилка Telegram'),
  });

  const tabs = [
    { id: 'email', label: '📧 Email' },
    { id: 'telegram', label: '📱 Telegram' },
    { id: 'cucm', label: '☎️ CUCM' },
    { id: 'escalation', label: '⚠️ Ескалація' },
  ];

  if (isLoading) return <div className="flex items-center justify-center h-32"><div className="animate-spin h-6 w-6 border-4 border-uniqa-500 border-t-transparent rounded-full" /></div>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-gray-900">Налаштування</h1>

      <div className="flex gap-2 border-b border-gray-200">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              activeTab === t.id ? 'border-uniqa-500 text-uniqa-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="card">
        {activeTab === 'email' && (
          <div className="space-y-4">
            <h3 className="font-semibold text-gray-800">SMTP налаштування</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">SMTP Хост</label>
                <input className="input" value={config['smtp.host'] || ''} onChange={e => setConfig({...config, 'smtp.host': e.target.value})} placeholder="smtp.uniqa.ua" />
              </div>
              <div>
                <label className="label">Порт</label>
                <input className="input" type="number" value={config['smtp.port'] || '587'} onChange={e => setConfig({...config, 'smtp.port': e.target.value})} />
              </div>
              <div>
                <label className="label">Логін</label>
                <input className="input" value={config['smtp.user'] || ''} onChange={e => setConfig({...config, 'smtp.user': e.target.value})} />
              </div>
              <div>
                <label className="label">Пароль</label>
                <input className="input" type="password" value={config['smtp.pass'] || ''} onChange={e => setConfig({...config, 'smtp.pass': e.target.value})} placeholder="•••••••" />
              </div>
              <div className="col-span-2">
                <label className="label">Відправник</label>
                <input className="input" value={config['smtp.from'] || ''} onChange={e => setConfig({...config, 'smtp.from': e.target.value})} placeholder="DutyShift <noreply@uniqa.ua>" />
              </div>
            </div>
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <label className="label">Тестовий email (куди відправити)</label>
                <input
                  className="input"
                  type="email"
                  value={testEmail}
                  onChange={e => setTestEmail(e.target.value)}
                  placeholder="your.name@uniqa.ua"
                />
              </div>
              <button onClick={() => saveMutation.mutate(config)} className="btn-primary">Зберегти</button>
              <button
                onClick={() => testEmailMutation.mutate()}
                disabled={testEmailMutation.isPending || !testEmail}
                className="btn-secondary"
                title={!testEmail ? 'Введіть email для тесту' : ''}
              >
                {testEmailMutation.isPending ? '...' : 'Тест відправки'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'telegram' && (
          <div className="space-y-4">
            <h3 className="font-semibold text-gray-800">Telegram Bot</h3>

            {/* Bot status badge */}
            <div className={`flex items-center gap-3 rounded-lg p-3 text-sm border ${
              tgStatus?.running
                ? 'bg-green-50 border-green-200 text-green-800'
                : 'bg-gray-50 border-gray-200 text-gray-600'
            }`}>
              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${tgStatus?.running ? 'bg-green-500' : 'bg-gray-400'}`} />
              {tgStatus?.running
                ? <>Бот активний — <strong>@{tgStatus.botInfo?.username}</strong> ({tgStatus.botInfo?.first_name})</>
                : 'Бот не запущено. Збережіть токен та Chat ID нижче.'}
            </div>

            {/* How-to guide */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800 space-y-1">
              <p className="font-semibold">Як налаштувати:</p>
              <ol className="list-decimal list-inside space-y-1 text-blue-700">
                <li>Напишіть <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="underline">@BotFather</a> → <code>/newbot</code> → отримайте токен</li>
                <li>Додайте бота до вашої групи/каналу як адміністратора</li>
                <li>Отримайте Chat ID: напишіть у групу будь-яке повідомлення, потім перейдіть на<br />
                  <code className="bg-blue-100 px-1 rounded">https://api.telegram.org/bot{'<TOKEN>'}/getUpdates</code> і знайдіть <code>chat.id</code>
                </li>
                <li>Вставте токен і Chat ID нижче та натисніть <strong>Зберегти</strong></li>
                <li>Натисніть <strong>Тест</strong> — у групі має з'явитись повідомлення</li>
              </ol>
            </div>

            <div>
              <label className="label">Bot Token</label>
              <input
                className="input font-mono"
                value={config['telegram.bot_token'] || ''}
                onChange={e => setConfig({...config, 'telegram.bot_token': e.target.value})}
                placeholder="123456789:AAF..."
                autoComplete="off"
              />
            </div>
            <div>
              <label className="label">Chat ID групи / каналу</label>
              <input
                className="input font-mono"
                value={config['telegram.group_chat_id'] || ''}
                onChange={e => setConfig({...config, 'telegram.group_chat_id': e.target.value})}
                placeholder="-1001234567890"
              />
              <p className="text-xs text-gray-500 mt-1">
                Для приватної групи Chat ID буде від'ємним числом (починається з -100...)
              </p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => saveMutation.mutate(config)}
                disabled={saveMutation.isPending}
                className="btn-primary"
              >
                {saveMutation.isPending ? 'Зберігаю...' : 'Зберегти і застосувати'}
              </button>
              <button
                onClick={() => testTgMutation.mutate()}
                disabled={testTgMutation.isPending || !config['telegram.bot_token']}
                className="btn-secondary"
                title={!config['telegram.bot_token'] ? 'Спочатку збережіть токен' : ''}
              >
                {testTgMutation.isPending ? '...' : '📤 Тест повідомлення'}
              </button>
            </div>

            {/* Bot commands info */}
            {tgStatus?.running && (
              <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-sm text-gray-700">
                <p className="font-semibold mb-2">Команди бота (для чергових):</p>
                <ul className="space-y-1 font-mono text-xs">
                  <li><code>/start</code> — привітання</li>
                  <li><code>/link {'<email>'}</code> — прив'язати акаунт DutyShift до Telegram</li>
                  <li><code>/today</code> — хто чергує сьогодні</li>
                  <li><code>/schedule</code> — мої найближчі чергування</li>
                  <li><code>/status</code> — змінити статус доступності</li>
                </ul>
              </div>
            )}
          </div>
        )}

        {activeTab === 'cucm' && (
          <div className="space-y-4">
            <h3 className="font-semibold text-gray-800">Cisco CUCM CURRI</h3>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700 space-y-1">
              <div>
                <span className="font-semibold">CURRI URL (HTTP, для Cisco):</span>{' '}
                <code className="font-mono bg-blue-100 px-1 rounded">
                  http://{window.location.hostname}:8080/api/curri/route
                </code>
              </div>
              <div className="text-blue-600 text-xs">
                ⚠️ Доступ без HTTPS — захищено фільтрацією по IP нижче. Порт 8080 відкрито тільки для CURRI.
              </div>
            </div>
            <div>
              <label className="label">Дозволені IP Cisco CUCM (через кому)</label>
              <input
                className="input font-mono"
                value={config['cucm.allowed_ips'] || ''}
                onChange={e => setConfig({...config, 'cucm.allowed_ips': e.target.value})}
                placeholder="192.168.200.100,192.168.200.101"
              />
              <p className="text-xs text-gray-500 mt-1">Якщо порожньо — доступ дозволено з будь-якого IP (не рекомендовано)</p>
            </div>
            <div>
              <label className="label">Fallback номер (якщо немає чергового)</label>
              <input
                className="input font-mono"
                value={config['cucm.fallback_number'] || ''}
                onChange={e => setConfig({...config, 'cucm.fallback_number': e.target.value})}
                placeholder="+380441234567"
              />
            </div>
            <button onClick={() => saveMutation.mutate(config)} className="btn-primary">Зберегти</button>
          </div>
        )}

        {activeTab === 'escalation' && (
          <div className="space-y-4">
            <h3 className="font-semibold text-gray-800">Матриця ескалації</h3>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="label">Telegram сповіщення (хв)</label>
                <input className="input" type="number" value={config['escalation.telegram_delay_minutes'] || '3'} onChange={e => setConfig({...config, 'escalation.telegram_delay_minutes': e.target.value})} />
              </div>
              <div>
                <label className="label">Активація резерву (хв)</label>
                <input className="input" type="number" value={config['escalation.backup_delay_minutes'] || '5'} onChange={e => setConfig({...config, 'escalation.backup_delay_minutes': e.target.value})} />
              </div>
              <div>
                <label className="label">Сповіщення адміністратора (хв)</label>
                <input className="input" type="number" value={config['escalation.admin_delay_minutes'] || '10'} onChange={e => setConfig({...config, 'escalation.admin_delay_minutes': e.target.value})} />
              </div>
            </div>
            <button onClick={() => saveMutation.mutate(config)} className="btn-primary">Зберегти</button>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminSettings;
