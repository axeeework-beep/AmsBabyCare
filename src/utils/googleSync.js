import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';

const SYNC_FILE_NAME = 'amsbabycare_sync_v1.json';
const GOOGLE_USER_KEY = 'mamazabota_google_user';
const GOOGLE_TOKEN_KEY = 'mamazabota_google_token';
const ANDROID_CLIENT_ID_KEY = 'mamazabota_android_google_client_id';

const DEFAULT_WEB_CLIENT_ID = '600561694810-2rmm5djdb1tj402o3me9oagdg7hii4m7.apps.googleusercontent.com';
const DEFAULT_ANDROID_CLIENT_ID = '600561694810-f7qsqr4nr8o4up2953ma59i821llgt0f.apps.googleusercontent.com';
const ANDROID_REDIRECT_URI = 'com.mamazabota.app:/oauth2redirect';

const SCOPES = 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/drive.appdata';

export function isNativeApp() {
  return Capacitor.isNativePlatform();
}

export function getSavedGoogleClientId() {
  if (isNativeApp()) {
    return (
      localStorage.getItem(ANDROID_CLIENT_ID_KEY) ||
      import.meta.env.VITE_GOOGLE_ANDROID_CLIENT_ID ||
      DEFAULT_ANDROID_CLIENT_ID
    );
  }
  return import.meta.env.VITE_GOOGLE_CLIENT_ID || DEFAULT_WEB_CLIENT_ID;
}

export function saveAndroidGoogleClientId(clientId) {
  if (clientId && clientId.trim()) {
    localStorage.setItem(ANDROID_CLIENT_ID_KEY, clientId.trim());
  }
}

export function getSavedGoogleUser() {
  try {
    const raw = localStorage.getItem(GOOGLE_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getSavedGoogleToken() {
  try {
    const raw = localStorage.getItem(GOOGLE_TOKEN_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
      localStorage.removeItem(GOOGLE_TOKEN_KEY);
      return '';
    }
    return parsed.accessToken || '';
  } catch {
    return '';
  }
}

export function signOutGoogle() {
  localStorage.removeItem(GOOGLE_USER_KEY);
  localStorage.removeItem(GOOGLE_TOKEN_KEY);
}

function base64UrlEncode(bytes) {
  let str = '';
  for (let i = 0; i < bytes.length; i += 1) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkcePair() {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = base64UrlEncode(randomBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(new Uint8Array(digest));
  return { verifier, challenge };
}

function loadGsiScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Не удалось загрузить Google Sign-In.')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Не удалось загрузить Google Sign-In (проверьте сеть).'));
    document.head.appendChild(script);
  });
}

async function signInNativeAndroid(clientId) {
  if (!clientId) {
    throw new Error('Для APK укажите Android OAuth Client ID (тип Android, пакет com.mamazabota.app) в Google Cloud Console.');
  }
  saveAndroidGoogleClientId(clientId);

  const { verifier, challenge } = await createPkcePair();
  const authUrl =
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({
      client_id: clientId,
      redirect_uri: ANDROID_REDIRECT_URI,
      response_type: 'code',
      scope: SCOPES,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'consent',
    }).toString();

  const code = await new Promise((resolve, reject) => {
    let settled = false;
    let urlListener = null;
    let closeListener = null;

    const cleanup = () => {
      urlListener?.remove?.();
      closeListener?.remove?.();
    };

    CapApp.addListener('appUrlOpen', async ({ url }) => {
      if (!url || !url.startsWith('com.mamazabota.app:')) return;
      settled = true;
      cleanup();
      try {
        await Browser.close();
      } catch {
        // ignore if already closed
      }
      const query = url.split('?')[1] || '';
      const params = new URLSearchParams(query);
      const err = params.get('error');
      const authCode = params.get('code');
      if (err) {
        reject(new Error(`Ошибка входа Google: ${err}`));
      } else if (authCode) {
        resolve(authCode);
      } else {
        reject(new Error('Не получен код авторизации от Google.'));
      }
    }).then((handle) => {
      urlListener = handle;
    });

    Browser.addListener('browserFinished', () => {
      setTimeout(() => {
        if (!settled) {
          cleanup();
          reject(new Error('Вход через Google отменён.'));
        }
      }, 600);
    }).then((handle) => {
      closeListener = handle;
    });

    Browser.open({ url: authUrl }).catch((e) => {
      cleanup();
      reject(e);
    });
  });

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: ANDROID_REDIRECT_URI,
    }).toString(),
  });
  const tokenResp = await tokenRes.json();
  if (!tokenRes.ok || !tokenResp.access_token) {
    throw new Error(tokenResp.error_description || tokenResp.error || 'Не удалось обменять код на токен Google.');
  }
  return tokenResp;
}

async function signInWeb(clientId) {
  await loadGsiScript();
  return await new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      callback: (resp) => {
        if (resp?.error) {
          reject(new Error(resp.error_description || resp.error));
        } else if (resp?.access_token) {
          resolve(resp);
        } else {
          reject(new Error('Вход через Google отменён.'));
        }
      },
      error_callback: (err) => {
        reject(new Error(err?.message || 'Ошибка окна авторизации Google.'));
      },
    });
    client.requestAccessToken({ prompt: 'consent' });
  });
}

export async function signInWithGoogle(clientIdOverride) {
  const clientId = (clientIdOverride || getSavedGoogleClientId()).trim();

  const tokenResp = isNativeApp()
    ? await signInNativeAndroid(clientId)
    : await signInWeb(clientId);

  const expiresIn = Number(tokenResp.expires_in || 3600);
  localStorage.setItem(
    GOOGLE_TOKEN_KEY,
    JSON.stringify({
      accessToken: tokenResp.access_token,
      expiresAt: Date.now() + (expiresIn - 60) * 1000,
    })
  );

  const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokenResp.access_token}` },
  });
  if (!profileRes.ok) {
    throw new Error('Не удалось получить email профиля Google.');
  }
  const profile = await profileRes.json();
  const user = {
    email: profile.email || '',
    name: profile.name || profile.email || 'Пользователь Google',
    picture: profile.picture || '',
  };
  localStorage.setItem(GOOGLE_USER_KEY, JSON.stringify(user));

  return { user, accessToken: tokenResp.access_token };
}

async function findSyncFileId(accessToken) {
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(`name='${SYNC_FILE_NAME}'`)}&fields=files(id,name,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    if (res.status === 401) {
      localStorage.removeItem(GOOGLE_TOKEN_KEY);
      throw new Error('Сессия Google истекла. Нажмите «Войти через Google» снова.');
    }
    throw new Error('Ошибка чтения Google Drive.');
  }
  const data = await res.json();
  return data.files?.[0]?.id || null;
}

export async function pullFromGoogleDrive(accessTokenOverride) {
  const accessToken = accessTokenOverride || getSavedGoogleToken();
  if (!accessToken) return null;

  const fileId = await findSyncFileId(accessToken);
  if (!fileId) return null;

  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  return await res.json();
}

export async function pushToGoogleDrive(payload, accessTokenOverride) {
  const accessToken = accessTokenOverride || getSavedGoogleToken();
  if (!accessToken) return false;

  const fileId = await findSyncFileId(accessToken);
  const metadata = fileId
    ? { name: SYNC_FILE_NAME }
    : { name: SYNC_FILE_NAME, parents: ['appDataFolder'] };

  const boundary = '-------amsbabycare_sync_boundary';
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const uploadUrl = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

  const res = await fetch(uploadUrl, {
    method: fileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (!res.ok) {
    if (res.status === 401) {
      localStorage.removeItem(GOOGLE_TOKEN_KEY);
    }
    throw new Error('Не удалось сохранить резервную копию в Google Drive.');
  }
  return true;
}
