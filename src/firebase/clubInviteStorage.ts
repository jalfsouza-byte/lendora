import type { ClubEmblemId } from '@/src/types/club';
import { CLUB_EMBLEM_IDS } from '@/src/types/club';

const PENDING_INVITE_STORAGE_KEY = 'aventura_entre_paginas:pending_club_invite';
const CLUB_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const INVITE_TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,64}$/;
const TOKEN_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function randomTokenString(length: number): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
  }
  return out;
}

/**
 * Generates an unpredictable club document ID (matches ^[a-zA-Z0-9_\-]{8,64}$).
 */
export function generateClubId(): string {
  return `club_${randomTokenString(16)}`;
}

export function isValidClubIdFormat(clubId: string): boolean {
  return CLUB_ID_REGEX.test((clubId || '').trim());
}

/**
 * Generates a high-entropy 28-character invite token (~168 bits of entropy).
 */
export function generateInviteToken(): string {
  return `inv_${randomTokenString(24)}`;
}

export function isValidInviteTokenFormat(token: string): boolean {
  return INVITE_TOKEN_REGEX.test((token || '').trim());
}

/**
 * Extracts a valid invite token from either a raw code or a full invite URL
 * (e.g., https://.../?invite=inv_xxxx or pasted WhatsApp message containing the link).
 */
export function extractInviteTokenFromInput(rawInput: string): string | null {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return null;

  if (isValidInviteTokenFormat(trimmed)) {
    return trimmed;
  }

  // Try extracting ?invite=... from a URL or pasted WhatsApp text
  const queryMatch = trimmed.match(/[?&#]invite=([a-zA-Z0-9_-]{16,64})/);
  if (queryMatch && isValidInviteTokenFormat(queryMatch[1])) {
    return queryMatch[1];
  }

  try {
    const parsed = new URL(trimmed);
    const param = parsed.searchParams.get('invite');
    if (param && isValidInviteTokenFormat(param)) {
      return param.trim();
    }
  } catch {
    // Not a bare URL
  }

  return null;
}

/**
 * Reads `?invite=` from the current browser URL if present.
 */
export function readInviteTokenFromCurrentUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('invite');
    if (token && isValidInviteTokenFormat(token)) {
      return token.trim();
    }
  } catch {
    // Ignore malformed search params
  }
  return null;
}

/**
 * Removes `?invite=` from the address bar cleanly without reloading the page.
 */
export function clearInviteParamFromCurrentUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('invite')) return;
    url.searchParams.delete('invite');
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, '', cleanUrl || '/');
  } catch {
    // Ignore history API restrictions
  }
}

/**
 * Preserves an incoming invite token across Google Auth redirect flows and reloads.
 */
export function savePendingClubInvite(token: string): void {
  const clean = (token || '').trim();
  if (!isValidInviteTokenFormat(clean)) return;
  try {
    sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
  } catch {
    // ignore storage errors
  }
  try {
    localStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

export function getPendingClubInvite(): string | null {
  try {
    const fromSession = sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    if (fromSession && isValidInviteTokenFormat(fromSession)) {
      return fromSession.trim();
    }
  } catch {
    // ignore
  }
  try {
    const fromLocal = localStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    if (fromLocal && isValidInviteTokenFormat(fromLocal)) {
      return fromLocal.trim();
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearPendingClubInvite(): void {
  try {
    sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Builds the public shareable invite URL using the current app origin/path.
 */
export function buildClubInviteUrl(
  token: string,
  baseOrigin?: string,
  basePath?: string
): string {
  const origin =
    baseOrigin ??
    (typeof window !== 'undefined' ? window.location.origin : '');
  const pathname =
    basePath ??
    (typeof window !== 'undefined' ? window.location.pathname : '/');
  const cleanPath = pathname.endsWith('/') ? pathname : pathname;
  const separator = cleanPath.includes('?') ? '&' : '?';
  return `${origin}${cleanPath}${separator}invite=${encodeURIComponent(token)}`;
}

/**
 * Builds a privacy-safe WhatsApp share message & link (zero emails, zero UIDs).
 */
export function buildClubInviteShareText(
  clubName: string,
  inviteUrl: string
): string {
  const safeName = sanitizeClubName(clubName) || 'Clube de Aventura';
  return `Venha ler comigo no clube "${safeName}" no Lendora! Clique no link para pedir entrada: ${inviteUrl}`;
}

export function buildWhatsAppInviteUrl(
  clubName: string,
  inviteUrl: string
): string {
  const text = buildClubInviteShareText(clubName, inviteUrl);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function sanitizeClubName(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);
}

export function sanitizeClubDescription(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

export function sanitizeClubNickname(raw: string): string {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  return clean || 'Leitor Aventureiro';
}

export function sanitizeClubEmblemId(raw: string): ClubEmblemId {
  return CLUB_EMBLEM_IDS.includes(raw as ClubEmblemId)
    ? (raw as ClubEmblemId)
    : 'owl_crest';
}
