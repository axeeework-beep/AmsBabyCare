import React, { useState } from 'react';
import { X, AlertCircle, Check } from 'lucide-react';

const REACTION_TYPES = [
  { type: 'rash', label: 'Сыпь / прыщики' },
  { type: 'redness', label: 'Покраснение / сухость' },
  { type: 'colic', label: 'Колики / газики' },
  { type: 'stool', label: 'Изменение стула' },
  { type: 'other', label: 'Другое' },
];

const SEVERITIES = [
  { value: 'mild', label: 'Лёгкая' },
  { value: 'moderate', label: 'Средняя' },
  { value: 'severe', label: 'Сильная' },
];

export default function ReactionModal({ onSave, onClose }) {
  const [type, setType] = useState('rash');
  const [label, setLabel] = useState('Мелкая сыпь на щёчках');
  const [severity, setSeverity] = useState('moderate');
  const [bodyArea, setBodyArea] = useState('Щёки');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const handleTypeSelect = (t) => {
    setType(t.type);
    setLabel(t.label);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    try {
      await onSave({ type, label, severity, bodyArea, notes });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal-sheet" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={20} color="#E06D53" />
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>Отметить реакцию малыша</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
            Что проявилось?
          </div>
          <div className="chip-list">
            {REACTION_TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                className={`pill-btn ${type === t.type ? 'active' : ''}`}
                onClick={() => handleTypeSelect(t)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
            Описание симптома
          </div>
          <input
            className="input-field"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Например: покраснение на щеках"
            required
          />
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
            Выраженность
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
            {SEVERITIES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setSeverity(s.value)}
                className="btn"
                style={{
                  background: severity === s.value ? 'var(--coral)' : 'var(--surface-muted)',
                  color: severity === s.value ? '#fff' : 'var(--text)',
                  padding: '9px 10px',
                  fontSize: 13,
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
            Локализация (если есть сыпь)
          </div>
          <input
            className="input-field"
            value={bodyArea}
            onChange={(e) => setBodyArea(e.target.value)}
            placeholder="Щёки, животик, сгибы локтей..."
          />
        </div>

        <div>
          <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>
            Заметка (необязательно)
          </div>
          <input
            className="input-field"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Когда заметили, усиливается ли..."
          />
        </div>

        <button type="submit" className="btn btn-coral" disabled={saving || !label.trim()}>
          <Check size={18} />
          {saving ? 'Сохраняю...' : 'Сохранить реакцию'}
        </button>
      </form>
    </div>
  );
}
