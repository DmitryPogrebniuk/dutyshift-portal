import React from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';
import clsx from 'clsx';

const navItems = [
  { to: '/', label: 'Календар', icon: '📅', exact: true },
  { to: '/profile', label: 'Профіль', icon: '👤' },
];

const adminNavItems = [
  { to: '/admin', label: 'Дашборд', icon: '📊', exact: true },
  { to: '/admin/users', label: 'Користувачі', icon: '👥' },
  { to: '/admin/reports', label: 'Звіти', icon: '📈' },
  { to: '/admin/curri', label: 'CURRI', icon: '☎️' },
  { to: '/admin/audit', label: 'Журнал', icon: '🔍' },
  { to: '/admin/settings', label: 'Налаштування', icon: '⚙️' },
];

export const Layout: React.FC = () => {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPERADMIN';

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-uniqa-500 text-white shadow-md">
        <div className="max-w-screen-2xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-white rounded flex items-center justify-center">
              <span className="text-uniqa-500 font-bold text-sm">DS</span>
            </div>
            <span className="font-semibold text-lg hidden sm:block">DutyShift Portal</span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
                className={({ isActive }) =>
                  clsx(
                    'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                    isActive ? 'bg-uniqa-400 text-white' : 'text-blue-100 hover:bg-uniqa-400'
                  )
                }
              >
                <span className="mr-1">{item.icon}</span>
                {item.label}
              </NavLink>
            ))}
            {isAdmin &&
              adminNavItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.exact}
                  className={({ isActive }) =>
                    clsx(
                      'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                      isActive ? 'bg-uniqa-400 text-white' : 'text-blue-100 hover:bg-uniqa-400'
                    )
                  }
                >
                  <span className="mr-1">{item.icon}</span>
                  {item.label}
                </NavLink>
              ))}
          </nav>

          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-2">
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white"
                style={{ backgroundColor: user?.color || '#004990', border: '2px solid white' }}
              >
                {user?.firstName?.[0] || 'U'}
              </div>
              <span className="text-sm text-blue-100">{user?.firstName}</span>
            </div>
            <button
              onClick={() => logout()}
              className="text-blue-100 hover:text-white text-sm px-2 py-1 rounded"
            >
              Вихід
            </button>
          </div>
        </div>
      </header>

      {/* Mobile nav */}
      <nav className="md:hidden bg-uniqa-600 px-2 py-1 flex gap-1 overflow-x-auto">
        {[...navItems, ...(isAdmin ? adminNavItems : [])].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.exact}
            className={({ isActive }) =>
              clsx(
                'flex-shrink-0 px-3 py-1 rounded text-xs font-medium transition-colors',
                isActive ? 'bg-uniqa-400 text-white' : 'text-blue-200 hover:text-white'
              )
            }
          >
            {item.icon} {item.label}
          </NavLink>
        ))}
      </nav>

      {/* Content */}
      <main className="flex-1 max-w-screen-2xl w-full mx-auto px-2 sm:px-4 py-4">
        <Outlet />
      </main>

      <footer className="bg-white border-t text-center text-xs text-gray-400 py-2">
        DutyShift Portal © {new Date().getFullYear()} — Уніка Україна
      </footer>
    </div>
  );
};
