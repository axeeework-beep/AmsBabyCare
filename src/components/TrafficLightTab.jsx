import React, { useState } from 'react';
import { Search, ShieldCheck, AlertTriangle, XOctagon, HelpCircle } from 'lucide-react';

const STATUS_META = {
  danger: {
    label: 'Аллерген?',
    badgeClass: 'danger',
    icon: XOctagon,
    color: '#D64545',
  },
  caution: {
    label: 'Осторожнее',
    badgeClass: 'caution',
    icon: AlertTriangle,
    color: '#D99226',
  },
  safe: {
    label: 'Можно смело',
    badgeClass: 'safe',
    icon: ShieldCheck,
    color: '#2E8B57',
  },
  testing: {
    label: 'Мало данных',
    badgeClass: 'testing',
    icon: HelpCircle,
    color: '#66706B',
  },
};

export default function TrafficLightTab({ products }) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');

  const counts = {
    all: products.length,
    danger: products.filter((p) => p.status === 'danger').length,
    caution: products.filter((p) => p.status === 'caution').length,
    safe: products.filter((p) => p.status === 'safe').length,
    testing: products.filter((p) => p.status === 'testing').length,
  };

  const filtered = products.filter((p) => {
    if (filter !== 'all' && p.status !== filter) return false;
    if (query.trim() && !p.name.toLowerCase().includes(query.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {counts.all > 0 && (
        <div className="card" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 700 }}>
            <span>Профиль переносимости</span>
            <span style={{ color: 'var(--text-muted)' }}>Всего: {counts.all}</span>
          </div>
          <div className="traffic-bar">
            {counts.safe > 0 && (
              <div style={{ width: `${(counts.safe / counts.all) * 100}%`, background: 'var(--green)' }} />
            )}
            {counts.caution > 0 && (
              <div style={{ width: `${(counts.caution / counts.all) * 100}%`, background: 'var(--amber)' }} />
            )}
            {counts.danger > 0 && (
              <div style={{ width: `${(counts.danger / counts.all) * 100}%`, background: 'var(--red)' }} />
            )}
            {counts.testing > 0 && (
              <div style={{ width: `${(counts.testing / counts.all) * 100}%`, background: 'var(--text-muted)', opacity: 0.35 }} />
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)' }}>
            <span>🟢 {counts.safe} безоп.</span>
            <span>🟡 {counts.caution} остор.</span>
            <span>🔴 {counts.danger} аллерг.</span>
            <span>⚪ {counts.testing} тест</span>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 12 }}>
        <div className="text-input-row">
          <Search size={18} color="var(--text-muted)" />
          <input
            className="input-field"
            style={{ border: 'none', background: 'transparent', padding: '4px 6px' }}
            placeholder="Поиск продукта (например: молоко, яблоко)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="filter-pills">
        {[
          { id: 'all', label: `Все (${counts.all})` },
          { id: 'danger', label: `🔴 Опасные (${counts.danger})` },
          { id: 'caution', label: `🟡 Осторожнее (${counts.caution})` },
          { id: 'safe', label: `🟢 Можно смело (${counts.safe})` },
          { id: 'testing', label: `⚪ Мало данных (${counts.testing})` },
        ].map((pill) => (
          <button
            key={pill.id}
            type="button"
            className={`pill-btn ${filter === pill.id ? 'active' : ''}`}
            onClick={() => setFilter(pill.id)}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 26, color: 'var(--text-muted)' }}>
          Продукты не найдены. Добавьте приёмы пищи в Дневник.
        </div>
      ) : (
        filtered.map((p) => {
          const meta = STATUS_META[p.status] || STATUS_META.testing;
          const Icon = meta.icon;

          return (
            <div key={p.key} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Категория: {p.category} • Съедено: {p.totalExposures} раз(а) • Реакций: {p.reactionExposures}
                  </div>
                </div>
                <span className={`chip ${meta.badgeClass}`} style={{ flexShrink: 0 }}>
                  <Icon size={13} />
                  {meta.label}
                </span>
              </div>

              <div style={{ fontSize: 13, color: 'var(--text)', background: 'var(--glass-muted)', padding: '9px 12px', borderRadius: 12 }}>
                {p.recommendation}
              </div>

              {p.linkedReactions && p.linkedReactions.length > 0 && (
                <div className="reaction-meta" style={{ fontSize: 12 }}>
                  Связанные реакции: {p.linkedReactions.map((r) => r.label).join(', ')}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
