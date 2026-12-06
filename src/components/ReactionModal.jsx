import React, { useState, useRef } from 'react';
import { X, AlertCircle, Check, Camera, Image as ImageIcon, Loader2, Sparkles } from 'lucide-react';
import { compressImageFile } from '../utils/image.js';
import { analyzeReactionPhotoClient } from '../utils/aiClient.js';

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
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [clarification, setClarification] = useState(null);
  const [saving, setSaving] = useState(false);

  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  const handleTypeSelect = (t) => {
    setType(t.type);
    setLabel(t.label);
  };

  const handlePhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAiError('');
    setClarification(null);
    try {
      const { dataUrl, mimeType } = await compressImageFile(file);
      setPhotoDataUrl(dataUrl);
      setAnalyzing(true);
      const result = await analyzeReactionPhotoClient({
        imageBase64: dataUrl,
        mimeType,
        notes,
      });
      if (result.type) setType(result.type);
      if (result.label) setLabel(result.label);
      if (result.severity) setSeverity(result.severity);
      if (result.bodyArea !== undefined) setBodyArea(result.bodyArea);

      if (result.needsClarification && result.clarificationQuestion) {
        setClarification({
          question: result.clarificationQuestion,
          options: Array.isArray(result.clarificationOptions) ? result.clarificationOptions : [],
        });
      }
    } catch (err) {
      setAiError(err.message || 'Не удалось распознать фото. Вы можете заполнить поля вручную.');
    } finally {
      setAnalyzing(false);
      e.target.value = '';
    }
  };

  const handleClarificationPick = (option) => {
    setNotes((prev) => (prev.trim() ? `${prev.trim()}; ${option}` : option));
    setClarification(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    try {
      await onSave({
        type,
        label,
        severity,
        bodyArea,
        notes,
        photoThumbnail: photoDataUrl || null,
      });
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
            <AlertCircle size={20} color="var(--coral)" />
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>Отметить реакцию малыша</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={20} />
          </button>
        </div>

        {/* Hidden photo inputs */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: 'none' }}
          onChange={handlePhotoSelected}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handlePhotoSelected}
        />

        {/* Photo AI Recognition Row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            type="button"
            className="btn btn-soft"
            disabled={analyzing}
            onClick={() => cameraRef.current?.click()}
            style={{ fontSize: 13, padding: '10px 10px' }}
          >
            <Camera size={17} />
            Сделать фото
          </button>
          <button
            type="button"
            className="btn btn-soft"
            disabled={analyzing}
            onClick={() => galleryRef.current?.click()}
            style={{ fontSize: 13, padding: '10px 10px' }}
          >
            <ImageIcon size={17} />
            Из галереи
          </button>
        </div>

        {photoDataUrl && (
          <div style={{ position: 'relative' }}>
            <img src={photoDataUrl} alt="Фото реакции" className="photo-preview" style={{ maxHeight: 160 }} />
            <button
              type="button"
              onClick={() => {
                setPhotoDataUrl('');
                setClarification(null);
              }}
              style={{
                position: 'absolute',
                top: 8,
                right: 8,
                border: 'none',
                borderRadius: 99,
                background: 'rgba(0,0,0,0.6)',
                color: '#fff',
                padding: '4px 10px',
                fontSize: 12,
                cursor: 'pointer',
              }}
            >
              Удалить фото
            </button>
          </div>
        )}

        {analyzing && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'var(--sage-light)',
              color: 'var(--sage)',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <Loader2 size={17} className="spin" />
            ИИ определяет симптомы и степень по фото...
          </div>
        )}

        {aiError && (
          <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', padding: '8px 11px', borderRadius: 10 }}>
            {aiError}
          </div>
        )}

        {clarification && (
          <div className="clarification-banner" style={{ flexDirection: 'column', alignItems: 'flex-start', cursor: 'default' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Sparkles size={16} color="var(--coral)" />
              <span className="clarify-title" style={{ fontSize: 13 }}>{clarification.question}</span>
            </div>
            {clarification.options.length > 0 && (
              <div className="chip-list">
                {clarification.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className="pill-btn"
                    onClick={() => handleClarificationPick(opt)}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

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

        <button type="submit" className="btn btn-coral" disabled={saving || analyzing || !label.trim()}>
          <Check size={18} />
          {saving ? 'Сохраняю...' : 'Сохранить реакцию'}
        </button>
      </form>
    </div>
  );
}
