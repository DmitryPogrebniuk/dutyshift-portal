import React, { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const CORPORATE_COLORS = [
  '#004990', '#1A73E8', '#0D47A1', '#1565C0',
  '#2E7D32', '#1B5E20', '#E65100', '#BF360C',
  '#4A148C', '#880E4F', '#006064', '#37474F',
];

const RegisterPage: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    lastName: '',
    firstName: '',
    middleName: '',
    position: '',
    phone: '+38',
    password: '',
    confirmPassword: '',
    color: CORPORATE_COLORS[0],
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password !== form.confirmPassword) {
      toast.error('Паролі не співпадають');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/register', { ...form, token });
      toast.success('Реєстрацію завершено! Тепер можна увійти.');
      navigate('/login');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Помилка реєстрації');
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="card text-center p-8">
          <p className="text-red-600 font-medium">Недійсне посилання запрошення</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-uniqa-500 to-uniqa-700 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-white rounded-xl shadow mb-3">
            <span className="text-uniqa-500 font-bold text-xl">DS</span>
          </div>
          <h1 className="text-xl font-bold text-white">Реєстрація</h1>
          <p className="text-blue-200 text-sm">DutyShift Portal — Уніка Україна</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <label className="label">Прізвище <span className="text-red-500">*</span></label>
                <input
                  className="input"
                  value={form.lastName}
                  onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                  pattern="^[А-ЯІЇЄҐа-яіїєґ'\-]+$"
                  title="Тільки кириличні символи"
                  required
                />
              </div>
              <div>
                <label className="label">Ім'я <span className="text-red-500">*</span></label>
                <input
                  className="input"
                  value={form.firstName}
                  onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                  pattern="^[А-ЯІЇЄҐа-яіїєґ'\-]+$"
                  required
                />
              </div>
              <div>
                <label className="label">По батькові</label>
                <input
                  className="input"
                  value={form.middleName}
                  onChange={(e) => setForm({ ...form, middleName: e.target.value })}
                  pattern="^[А-ЯІЇЄҐа-яіїєґ'\-]*$"
                />
              </div>
            </div>

            <div>
              <label className="label">Посада <span className="text-red-500">*</span></label>
              <input
                className="input"
                value={form.position}
                onChange={(e) => setForm({ ...form, position: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="label">Мобільний телефон <span className="text-red-500">*</span></label>
              <input
                className="input"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                pattern="^\+38\d{10}$"
                placeholder="+38XXXXXXXXXX"
                required
              />
            </div>

            <div>
              <label className="label">Пароль <span className="text-red-500">*</span></label>
              <input
                type="password"
                className="input"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                minLength={8}
                required
              />
              <p className="text-xs text-gray-400 mt-1">Мінімум 8 символів: великі та малі літери, цифра, спецсимвол</p>
            </div>

            <div>
              <label className="label">Підтвердження пароля <span className="text-red-500">*</span></label>
              <input
                type="password"
                className="input"
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="label">Колір у календарі</label>
              <div className="flex flex-wrap gap-2 mt-1">
                {CORPORATE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm({ ...form, color: c })}
                    className={`w-8 h-8 rounded-full transition-transform ${form.color === c ? 'scale-125 ring-2 ring-offset-1 ring-gray-400' : 'hover:scale-110'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 mt-2">
              {loading ? 'Реєстрація...' : 'Завершити реєстрацію'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
