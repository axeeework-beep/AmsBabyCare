import React, { useState } from 'react';
import { Sparkles, ShieldCheck, AlertTriangle, XOctagon, Loader2, Info } from 'lucide-react';

export default function RecommendationsTab({ summary, geminiConfigured, onRequestAiAdvice }) {
  const [aiAdvice, setAiAdvice] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGenerate = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await onRequestAiAdvice();
      if (res.advice) {
        setAiAdvice(res.advice);
      } else if (res.message) {
        setError(res.message);
      }
    } catch (err) {
      setError(err.message || 'Не удалось получить рекомендации.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ background: 'linear-gradient(135deg, #E6F2EE 0%, #FFFFFF 100%)' }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 6 }}>Сводка по рациону</div>
        <div style={{ fontSize: 13.5, color: 'var(--text)' }}>{summary?.overview}</div>
      </div>

      {/* Avoid Now */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, color: '#D64545' }}>
          <XOctagon size={19} />
          <h3 style={{ fontSize: 15.5, fontWeight: 800 }}>Временно исключить</h3>
        </div>
        {summary?.avoidNow?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {summary.avoidNow.map((item) => (
              <div key={item.name} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--red-light)' }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#A72929' }}>{item.name}</div>
                <div style={{ fontSize: 12.5, color: '#7D2424', marginTop: 2 }}>{item.reason}</div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Пока нет продуктов с устойчивой связью с аллергией.
          </div>
        )}
      </div>

      {/* Be Careful */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, color: '#D99226' }}>
          <AlertTriangle size={19} />
          <h3 style={{ fontSize: 15.5, fontWeight: 800 }}>Быть осторожнее</h3>
        </div>
        {summary?.beCareful?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {summary.beCareful.map((item) => (
              <div key={item.name} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--amber-light)' }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: '#9A6008' }}>{item.name}</div>
                <div style={{ fontSize: 12.5, color: '#7A4D08', marginTop: 2 }}>{item.reason}</div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Нет сомнительных продуктов под наблюдением.
          </div>
        )}
      </div>

      {/* Safe to Eat */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, color: '#2E8B57' }}>
          <ShieldCheck size={19} />
          <h3 style={{ fontSize: 15.5, fontWeight: 800 }}>Можно смело употреблять</h3>
        </div>
        {summary?.safeToEat?.length ? (
          <div className="chip-list">
            {summary.safeToEat.map((item) => (
              <span key={item.name} className="chip safe" style={{ fontSize: 13, padding: '6px 12px' }}>
                ✓ {item.name}
              </span>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Продукт переходит в зелёный список после 3 и более приёмов без реакций у малыша.
          </div>
        )}
      </div>

      {/* Gemini AI Personalized Advice */}
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={19} color="var(--sage)" />
            <h3 style={{ fontSize: 15.5, fontWeight: 800 }}>Персональный совет Gemini</h3>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={loading}
          onClick={handleGenerate}
        >
          {loading ? <Loader2 size={18} className="spin" /> : <Sparkles size={18} />}
          {loading ? 'Анализирую дневник...' : 'Сформировать рекомендации на сегодня'}
        </button>

        {!geminiConfigured && (
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
            Требуется Gemini API ключ в «Настройках».
          </div>
        )}

        {error && (
          <div style={{ fontSize: 12.5, color: 'var(--red)', marginTop: 10 }}>{error}</div>
        )}

        {aiAdvice && (
          <div
            style={{
              marginTop: 12,
              padding: 14,
              borderRadius: 14,
              background: 'var(--bg)',
              fontSize: 13.5,
              whiteSpace: 'pre-wrap',
              lineHeight: 1.55,
            }}
          >
            {aiAdvice}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, padding: '4px 6px', fontSize: 11.5, color: 'var(--text-muted)' }}>
        <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>
          Памятка: пищевая реакция через грудное молоко обычно проявляется в течение 2–48 часов. При сильной сыпи, отёках или затруднении дыхания обязательно обратитесь к врачу.
        </span>
      </div>
    </div>
  );
}
