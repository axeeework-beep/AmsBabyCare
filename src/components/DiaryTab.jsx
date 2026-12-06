import React, { useState, useRef } from 'react';
import {
  Mic,
  MicOff,
  Camera,
  Image as ImageIcon,
  Send,
  AlertCircle,
  ChevronRight,
  Trash2,
  Loader2,
  Sparkles,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { startRussianVoiceRecognition } from '../utils/voice.js';
import { compressImageFile } from '../utils/image.js';

function formatTime(iso) {
  const d = new Date(iso);
  return d.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DiaryTab({
  meals,
  reactions,
  pendingClarifications,
  onAnalyzeMeal,
  onDeleteMeal,
  onDeleteReaction,
  onOpenClarifications,
  onOpenReactionModal,
  geminiConfigured,
}) {
  const [text, setText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const recognitionRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const toggleVoice = () => {
    setError('');
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      return;
    }

    setIsRecording(true);
    recognitionRef.current = startRussianVoiceRecognition({
      onResult: (transcript) => setText(transcript),
      onEnd: () => setIsRecording(false),
      onError: (msg) => {
        setError(msg);
        setIsRecording(false);
      },
    });
  };

  const handlePhotoSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const { dataUrl } = await compressImageFile(file);
      setPhotoDataUrl(dataUrl);
    } catch (err) {
      setError(err.message);
    } finally {
      e.target.value = '';
    }
  };

  const handleSend = async () => {
    if (!text.trim() && !photoDataUrl) return;
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
    }
    setError('');
    setSubmitting(true);
    try {
      const inputType = photoDataUrl ? 'photo' : 'voice';
      await onAnalyzeMeal({
        text: text.trim(),
        imageBase64: photoDataUrl,
        mimeType: 'image/jpeg',
        inputType,
      });
      setText('');
      setPhotoDataUrl('');
    } catch (err) {
      setError(err.message || 'Ошибка при сохранении приёма пищи');
    } finally {
      setSubmitting(false);
    }
  };

  // Merge meals and reactions into unified timeline
  const timeline = [
    ...meals.map((m) => ({ kind: 'meal', ...m })),
    ...reactions.map((r) => ({ kind: 'reaction', ...r })),
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  const todayKey = new Date().toDateString();
  const todayMealsCount = meals.filter((m) => new Date(m.timestamp).toDateString() === todayKey).length;
  const recentReactionsCount = reactions.filter(
    (r) => Date.now() - new Date(r.timestamp).getTime() <= 48 * 3600 * 1000
  ).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
      {/* Compact Today Summary Strip */}
      <div className="stats-strip">
        <div className="stat-pill">
          <span className="stat-value" style={{ color: 'var(--sage)' }}>{todayMealsCount}</span>
          <span className="stat-label">Сегодня еды</span>
        </div>
        <div className="stat-pill">
          <span className="stat-value" style={{ color: recentReactionsCount > 0 ? 'var(--coral)' : 'var(--green)' }}>
            {recentReactionsCount}
          </span>
          <span className="stat-label">Реакций (48ч)</span>
        </div>
        <div className="stat-pill">
          <span className="stat-value" style={{ color: pendingClarifications.length > 0 ? 'var(--amber)' : 'var(--text)' }}>
            {pendingClarifications.length}
          </span>
          <span className="stat-label">Уточнений</span>
        </div>
      </div>
      {pendingClarifications.length > 0 && (
        <div className="clarification-banner" onClick={onOpenClarifications}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={22} color="#E06D53" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#9E3B25' }}>
                Нужно уточнить {pendingClarifications.length}{' '}
                {pendingClarifications.length === 1 ? 'ингредиент' : 'ингредиента'}
              </div>
              <div style={{ fontSize: 12, color: '#8C4E3E' }}>
                Нажмите, чтобы ответить или надиктовать голосом
              </div>
            </div>
          </div>
          <ChevronRight size={20} color="#9E3B25" />
        </div>
      )}

      {/* Hidden file inputs for Camera and Gallery */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handlePhotoSelected}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePhotoSelected}
      />

      {/* Hero Action Tiles */}
      <div className="hero-actions">
        <button
          type="button"
          className={`action-tile voice ${isRecording ? 'recording' : ''}`}
          onClick={toggleVoice}
        >
          <div className="tile-icon">
            {isRecording ? <MicOff size={24} /> : <Mic size={24} />}
          </div>
          <div>
            <div className="tile-title">
              {isRecording ? 'Слушаю... Стоп' : 'Надиктовать еду'}
            </div>
            <div className="tile-desc">
              {isRecording ? 'Говорите, что вы съели' : 'Голосом на русском'}
            </div>
          </div>
        </button>

        <button
          type="button"
          className="action-tile camera"
          onClick={() => cameraInputRef.current?.click()}
        >
          <div className="tile-icon">
            <Camera size={24} />
          </div>
          <div>
            <div className="tile-title">Фото блюда</div>
            <div className="tile-desc">Камера распознает состав</div>
          </div>
        </button>
      </div>

      {/* Composer Box */}
      <div className="card composer-box">
        {photoDataUrl && (
          <div style={{ position: 'relative' }}>
            <img src={photoDataUrl} alt="Предпросмотр блюда" className="photo-preview" />
            <button
              type="button"
              onClick={() => setPhotoDataUrl('')}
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

        <div className="text-input-row">
          <input
            className="input-field"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              photoDataUrl
                ? 'Добавьте комментарий к фото (необязательно)...'
                : 'Например: овсянка на молоке и зелёное яблоко...'
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
            }}
          />
          <button
            type="button"
            className="btn btn-soft"
            style={{ padding: '11px 11px', flexShrink: 0 }}
            onClick={() => galleryInputRef.current?.click()}
            title="Выбрать фото из галереи"
          >
            <ImageIcon size={18} />
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '11px 14px', flexShrink: 0 }}
            disabled={submitting || (!text.trim() && !photoDataUrl)}
            onClick={handleSend}
          >
            {submitting ? <Loader2 size={18} className="spin" /> : <Send size={18} />}
          </button>
        </div>

        {!geminiConfigured && (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Работает локальный разбор текста. Для распознавания фото и умных уточнений добавьте Gemini API ключ в «Настройках».
          </div>
        )}

        {error && (
          <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', padding: '8px 12px', borderRadius: 10 }}>
            {error}
          </div>
        )}
      </div>

      {/* Baby Reaction Button */}
      <button type="button" className="reaction-trigger" onClick={onOpenReactionModal}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={18} />
          Отметить реакцию малыша (сыпь, колики)
        </span>
        <ChevronRight size={18} />
      </button>

      {/* Timeline */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
        <h3 style={{ fontSize: 16, fontWeight: 800 }}>Лента дневника</h3>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Записей: {timeline.length}
        </span>
      </div>

      {timeline.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '28px 18px', color: 'var(--text-muted)' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
            Дневник пока пуст
          </div>
          <div style={{ fontSize: 13 }}>
            Нажмите «Надиктовать еду» или «Фото блюда», чтобы сделать первую запись, либо загрузите демо-данные в Настройках.
          </div>
        </div>
      ) : (
        timeline.map((item) => {
          if (item.kind === 'reaction') {
            return (
              <div
                key={item.id}
                className="card timeline-item"
                style={{
                  borderColor: '#F3C4B8',
                  background: '#FFF9F7',
                }}
              >
                <div className="timeline-header">
                  <div>
                    <div className="timeline-meta" style={{ color: '#9E3B25' }}>
                      <AlertCircle size={14} />
                      <span>Реакция малыша • {formatTime(item.timestamp)}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 15, marginTop: 3 }}>
                      {item.label}
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    onClick={() => onDeleteReaction(item.id)}
                    title="Удалить запись"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                <div className="chip-list">
                  <span className="chip danger">
                    {item.severity === 'severe' ? 'Сильная' : item.severity === 'moderate' ? 'Средняя' : 'Лёгкая'}
                  </span>
                  {item.bodyArea && <span className="chip">{item.bodyArea}</span>}
                </div>
                {item.notes && (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{item.notes}</div>
                )}
              </div>
            );
          }

          const hasPending = (item.uncertainItems || []).some((u) => !u.resolved);

          return (
            <div key={item.id} className="card timeline-item">
              <div className="timeline-header">
                <div>
                  <div className="timeline-meta">
                    <Clock size={13} />
                    <span>{formatTime(item.timestamp)}</span>
                    <span>•</span>
                    <span>{item.inputType === 'photo' ? 'Фото' : 'Голос/Текст'}</span>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15.5, marginTop: 3 }}>
                    {item.dishName}
                  </div>
                </div>
                <button
                  className="icon-btn"
                  onClick={() => onDeleteMeal(item.id)}
                  title="Удалить приём пищи"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              {item.photoThumbnail && (
                <img
                  src={item.photoThumbnail}
                  alt={item.dishName}
                  className="photo-preview"
                  style={{ maxHeight: 150 }}
                />
              )}

              <div className="chip-list">
                {(item.ingredients || []).map((ing) => (
                  <span
                    key={ing.id}
                    className={`chip ${ing.commonAllergen ? 'allergen' : ''}`}
                  >
                    {ing.confirmed && <CheckCircle2 size={12} />}
                    {ing.name}
                  </span>
                ))}
              </div>

              {hasPending && (
                <button
                  type="button"
                  onClick={onOpenClarifications}
                  className="btn"
                  style={{
                    background: 'var(--coral-light)',
                    color: '#9E3B25',
                    fontSize: 12.5,
                    padding: '8px 12px',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>Есть неуточнённый ингредиент — ответить</span>
                  <ChevronRight size={16} />
                </button>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
