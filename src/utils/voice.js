export function isSpeechSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function startRussianVoiceRecognition({ onResult, onEnd, onError }) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    onError?.('Голосовой ввод не поддерживается этим браузером. Используйте Chrome/Safari или введите текст вручную.');
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.lang = 'ru-RU';
  recognition.continuous = true;
  recognition.interimResults = true;

  let finalTranscript = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const res = event.results[i];
      if (res.isFinal) {
        finalTranscript += (finalTranscript ? ' ' : '') + res[0].transcript.trim();
      } else {
        interim += res[0].transcript;
      }
    }
    onResult?.((finalTranscript + (interim ? ' ' + interim : '')).trim());
  };

  recognition.onerror = (event) => {
    if (event.error === 'no-speech') return;
    if (event.error === 'not-allowed') {
      onError?.('Нет доступа к микрофону. Разрешите микрофон в настройках браузера.');
    } else {
      onError?.(`Ошибка распознавания речи: ${event.error}`);
    }
  };

  recognition.onend = () => {
    onEnd?.(finalTranscript.trim());
  };

  recognition.start();
  return recognition;
}
