import React, { useState, useRef } from 'react';
import { Mic, MicOff, Send, X, Sparkles, Loader2 } from 'lucide-react';
import { startRussianVoiceRecognition } from '../utils/voice.js';

export default function ClarificationModal({ items, onResolve, onClose }) {
  const [answers, setAnswers] = useState({});
  const [recordingId, setRecordingId] = useState(null);
  const [submittingId, setSubmittingId] = useState(null);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef(null);

  if (!items || items.length === 0) return null;

  const toggleVoice = (itemId) => {
    setVoiceError('');
    if (recordingId === itemId) {
      recognitionRef.current?.stop();
      setRecordingId(null);
      return;
    }
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }

    setRecordingId(itemId);
    recognitionRef.current = startRussianVoiceRecognition({
      onResult: (text) => {
        setAnswers((prev) => ({ ...prev, [itemId]: text }));
      },
      onEnd: () => {
        setRecordingId(null);
      },
      onError: (msg) => {
        setVoiceError(msg);
        setRecordingId(null);
      },
    });
  };

  const handleSubmit = async (item, customAnswer) => {
    const text = (customAnswer ?? answers[item.id] ?? '').trim();
    if (!text) return;
    setSubmittingId(item.id);
    try {
      await onResolve(item.mealId, item.id, text);
      setAnswers((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={20} color="#E06D53" />
            <h2 style={{ fontSize: 18, fontWeight: 800 }}>Уточнение состава ({items.length})</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={20} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          Чтобы не ошибиться с аллергенами, подскажите, пожалуйста, что именно было в блюде. Можно выбрать вариант, написать или надиктовать голосом.
        </p>

        {voiceError && (
          <div style={{ padding: 10, borderRadius: 12, background: 'var(--red-light)', color: 'var(--red)', fontSize: 12.5 }}>
            {voiceError}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {items.map((item) => {
            const isRecording = recordingId === item.id;
            const isSubmitting = submittingId === item.id;
            const val = answers[item.id] || '';

            return (
              <div
                key={item.id}
                style={{
                  background: 'var(--glass-muted)',
                  borderRadius: 16,
                  padding: 14,
                  border: '1px solid var(--glass-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                  Блюдо: {item.dishName}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 700 }}>{item.question}</div>

                {item.options && item.options.length > 0 && (
                  <div className="chip-list">
                    {item.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleSubmit(item, opt)}
                        className="pill-btn"
                        style={{
                          background: 'var(--surface)',
                          color: 'var(--text)',
                          borderColor: 'var(--border)',
                        }}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                <div className="text-input-row">
                  <input
                    className="input-field"
                    placeholder="Напишите или надиктуйте..."
                    value={val}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSubmit(item);
                    }}
                  />
                  <button
                    type="button"
                    className={`btn ${isRecording ? 'btn-coral' : 'btn-soft'}`}
                    style={{ padding: '11px 12px', flexShrink: 0 }}
                    onClick={() => toggleVoice(item.id)}
                    title="Надиктовать ответ"
                  >
                    {isRecording ? <MicOff size={18} /> : <Mic size={18} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '11px 13px', flexShrink: 0 }}
                    disabled={!val.trim() || isSubmitting}
                    onClick={() => handleSubmit(item)}
                  >
                    {isSubmitting ? <Loader2 size={18} className="spin" /> : <Send size={18} />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
