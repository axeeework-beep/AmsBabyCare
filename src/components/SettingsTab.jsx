import React, { useState } from 'react';
import { Key, Bell, Database, Trash2, Check, Sparkles, Sun, Moon, RefreshCw, LogOut, UserCheck } from 'lucide-react';
import {
  isNotificationSupported,
  requestNotificationPermission,
  sendLocalNotification,
} from '../utils/notifications.js';
import { isNativeApp, getSavedGoogleClientId } from '../utils/googleSync.js';

export default function SettingsTab({
  settings,
  theme,
  onToggleTheme,
  googleUser,
  syncStatus,
  onGoogleSignIn,
  onGoogleSignOut,
  onManualSync,
  onSaveSettings,
  onLoadDemo,
  onClearAll,
}) {
  const [apiKey, setApiKey] = useState('');
  const [babyName, setBabyName] = useState(settings?.babyName || 'Малыш');
  const [windowHours, setWindowHours] = useState(settings?.reactionWindowHours || 48);
  const [androidClientId, setAndroidClientId] = useState(() => (isNativeApp() ? getSavedGoogleClientId() : ''));
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [notifStatus, setNotifStatus] = useState(
    isNotificationSupported() ? Notification.permission : 'unsupported'
  );

  const handleSave = async (e) => {
    e.preventDefault();
    await onSaveSettings({
      geminiApiKey: apiKey.trim() || undefined,
      babyName,
      reactionWindowHours: Number(windowHours),
    });
    setApiKey('');
    setSavedMsg('Настройки сохранены!');
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      await onGoogleSignIn(isNativeApp() ? androidClientId : undefined);
    } catch (err) {
      setAuthError(err.message || 'Не удалось войти через Google.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      await onManualSync();
    } catch (err) {
      setAuthError(err.message || 'Ошибка синхронизации.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEnableNotifications = async () => {
    const res = await requestNotificationPermission();
    setNotifStatus(res);
    if (res === 'granted') {
      sendLocalNotification(
        'AmsBabyCare: уведомления включены',
        'Теперь мы будем напоминать, если нужно уточнить состав блюда.'
      );
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Google Account & Cloud Sync */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <UserCheck size={19} color="var(--sage)" />
          <h3 style={{ fontSize: 16, fontWeight: 800 }}>Аккаунт Google и синхронизация</h3>
        </div>

        {googleUser ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, background: 'var(--glass-muted)' }}>
              {googleUser.picture && (
                <img
                  src={googleUser.picture}
                  alt={googleUser.name}
                  style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover' }}
                />
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {googleUser.name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {googleUser.email}
                </div>
              </div>
            </div>

            {syncStatus && (
              <div style={{ fontSize: 12, color: 'var(--green)', fontWeight: 600 }}>{syncStatus}</div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={authBusy}
                onClick={handleSyncNow}
              >
                <RefreshCw size={16} className={authBusy ? 'spin' : ''} />
                Синхронизировать
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={onGoogleSignOut}
                title="Выйти из Google"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Войдите через Google (Gmail), чтобы сохранять почту, настройки, Gemini-ключ и весь дневник в вашем Google Drive для синхронизации между сайтом и телефоном.
            </div>
            {isNativeApp() && !getSavedGoogleClientId() && (
              <input
                className="input-field"
                value={androidClientId}
                onChange={(e) => setAndroidClientId(e.target.value)}
                placeholder="Android OAuth Client ID (...apps.googleusercontent.com)"
              />
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={authBusy}
              onClick={handleGoogleLogin}
            >
              <UserCheck size={17} />
              {authBusy ? 'Вход...' : 'Войти через Google'}
            </button>
          </div>
        )}

        {authError && (
          <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', padding: '8px 11px', borderRadius: 10 }}>
            {authError}
          </div>
        )}
      </div>

      {/* Theme switcher */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {theme === 'dark' ? <Moon size={19} color="var(--sage)" /> : <Sun size={19} color="var(--sage)" />}
          <h3 style={{ fontSize: 16, fontWeight: 800 }}>Тема оформления</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className={`btn ${theme === 'light' ? 'btn-primary' : 'btn-soft'}`}
            onClick={() => onToggleTheme('light')}
          >
            <Sun size={16} />
            Светлая
          </button>
          <button
            type="button"
            className={`btn ${theme === 'dark' ? 'btn-primary' : 'btn-soft'}`}
            onClick={() => onToggleTheme('dark')}
          >
            <Moon size={16} />
            Тёмная
          </button>
        </div>
      </div>

      <form className="card" onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Key size={19} color="var(--sage)" />
          <h3 style={{ fontSize: 16, fontWeight: 800 }}>Подключение Gemini ИИ</h3>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          Статус:{' '}
          <strong style={{ color: 'var(--green)' }}>
            {settings?.hasCustomGeminiKey
              ? 'Подключён (ваш личный ключ)'
              : 'Подключён автоматически (Gemini 3.5 Flash-Lite)'}
          </strong>
        </div>

        <div>
          <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>
            Свой Gemini API Key (необязательно)
          </label>
          <input
            type="password"
            className="input-field"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={settings?.hasCustomGeminiKey ? '•••••••• (используется ваш ключ)' : 'Работает автоматически (можно указать свой)'}
          />
        </div>

        <div>
          <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>
            Имя малыша
          </label>
          <input
            className="input-field"
            value={babyName}
            onChange={(e) => setBabyName(e.target.value)}
          />
        </div>

        <div>
          <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>
            Окно поиска связи с аллергией: {windowHours} ч.
          </label>
          <input
            type="range"
            min="24"
            max="72"
            step="12"
            value={windowHours}
            onChange={(e) => setWindowHours(Number(e.target.value))}
            style={{ width: '100%' }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)' }}>
            <span>24 часа</span>
            <span>48 часов (реком.)</span>
            <span>72 часа</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
            <Check size={17} />
            Сохранить настройки
          </button>
          {settings?.hasCustomGeminiKey && (
            <button
              type="button"
              className="btn"
              style={{ background: 'var(--red-light)', color: 'var(--red)', padding: '11px 12px' }}
              onClick={async () => {
                await onSaveSettings({ clearGeminiKey: true });
                setSavedMsg('API-ключ удалён с устройства');
                setTimeout(() => setSavedMsg(''), 3000);
              }}
              title="Удалить API-ключ с устройства"
            >
              <Trash2 size={17} />
            </button>
          )}
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
          Ключ хранится на вашем устройстве (и в вашем закрытом Google Drive при входе) и отправляется напрямую на HTTPS-сервер Google Gemini.
        </div>

        {savedMsg && (
          <div style={{ fontSize: 13, color: 'var(--green)', fontWeight: 600 }}>{savedMsg}</div>
        )}
      </form>

      {/* Notifications */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Bell size={19} color="var(--coral)" />
          <h3 style={{ fontSize: 16, fontWeight: 800 }}>Уведомления об уточнениях</h3>
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
          Если ИИ не уверен в составе на фото или в диктовке, приложение пришлёт уведомление на телефон, чтобы вы уточнили ингредиент.
        </div>
        <button
          type="button"
          className="btn btn-soft"
          onClick={handleEnableNotifications}
        >
          <Bell size={17} />
          {notifStatus === 'granted'
            ? 'Отправить тестовое уведомление'
            : notifStatus === 'denied'
            ? 'Уведомления заблокированы в браузере'
            : 'Включить уведомления'}
        </button>
      </div>

      {/* Demo & Reset */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Database size={19} color="var(--text-muted)" />
          <h3 style={{ fontSize: 16, fontWeight: 800 }}>Данные дневника</h3>
        </div>
        <button type="button" className="btn btn-soft" onClick={onLoadDemo}>
          <Sparkles size={17} />
          Загрузить пример дневника (демо)
        </button>
        <button
          type="button"
          className="btn"
          style={{ background: 'var(--red-light)', color: 'var(--red)' }}
          onClick={() => {
            if (window.confirm('Удалить все записи из дневника?')) {
              onClearAll();
            }
          }}
        >
          <Trash2 size={17} />
          Очистить весь дневник
        </button>
      </div>
    </div>
  );
}
