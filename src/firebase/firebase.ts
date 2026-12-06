import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { CloudSyncDiagnosticReport } from './cloudSyncDiagnostics';

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Explicitly persist Google login sessions across browser restarts/reloads
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback silently to default Firebase persistence if restricted by browser privacy mode
  });
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  errorCode?: string;
  sourceFunction?: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
  diagnostic?: CloudSyncDiagnosticReport;
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const rawCode = (error as { code?: unknown }).code;
    if (typeof rawCode === 'string' && rawCode.trim()) {
      return rawCode.trim();
    }
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(msg) as { errorCode?: string; error?: string };
    if (parsed?.errorCode) return parsed.errorCode;
    if (parsed?.error) {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('missing or insufficient permissions')) return 'permission-denied';
      if (lower.includes('client is offline')) return 'unavailable';
    }
  } catch {
    // Plain error message
  }
  const lower = msg.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'permission-denied';
  }
  if (lower.includes('failed-precondition')) return 'failed-precondition';
  if (lower.includes('aborted')) return 'aborted';
  if (lower.includes('invalid-argument')) return 'invalid-argument';
  if (lower.includes('resource-exhausted') || lower.includes('quota exceeded')) {
    return 'resource-exhausted';
  }
  if (lower.includes('unavailable') || lower.includes('client is offline')) {
    return 'unavailable';
  }
  return 'unknown';
}

export function extractCloudDiagnostic(
  error: unknown
): CloudSyncDiagnosticReport | null {
  if (!error) return null;
  if (
    typeof error === 'object' &&
    error !== null &&
    'diagnostic' in error &&
    (error as { diagnostic?: unknown }).diagnostic
  ) {
    return (error as { diagnostic: CloudSyncDiagnosticReport }).diagnostic;
  }
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as { diagnostic?: CloudSyncDiagnosticReport };
    return parsed?.diagnostic ?? null;
  } catch {
    return null;
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  meta?: {
    sourceFunction?: string;
    diagnostic?: CloudSyncDiagnosticReport;
  }
): never {
  const errorCode = extractFirebaseErrorCode(error);
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    errorCode,
    ...(meta?.sourceFunction ? { sourceFunction: meta.sourceFunction } : {}),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
    ...(meta?.diagnostic ? { diagnostic: meta.diagnostic } : {}),
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const thrown = new Error(JSON.stringify(errInfo)) as Error & {
    code?: string;
    diagnostic?: CloudSyncDiagnosticReport;
  };
  thrown.code = errorCode;
  if (meta?.diagnostic) {
    thrown.diagnostic = meta.diagnostic;
  }
  throw thrown;
}

/**
 * Translates structured Firestore / Auth errors into clear Portuguese messages for players.
 */
export function formatCloudErrorForUser(error: unknown): string {
  const rawMessage =
    error instanceof Error ? error.message : String(error ?? '');
  const code = extractFirebaseErrorCode(error);

  // Unwrap structured FirestoreErrorInfo JSON if present
  let innerMessage = rawMessage;
  let opType = '';
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: string;
      operationType?: string;
    };
    if (parsed && typeof parsed.error === 'string') {
      innerMessage = parsed.error;
    }
    if (parsed && typeof parsed.operationType === 'string') {
      opType = parsed.operationType;
    }
  } catch {
    // Plain message
  }

  const lower = innerMessage.toLowerCase();

  if (code === 'resource-exhausted' || lower.includes('quota exceeded')) {
    return 'Limite diário gratuito do banco na nuvem atingido (resource-exhausted). Seu progresso continua salvo localmente e a cota reinicia amanhã.';
  }
  if (
    code === 'unavailable' ||
    lower.includes('client is offline') ||
    lower.includes('unavailable') ||
    lower.includes('network-request-failed') ||
    lower.includes('failed to fetch')
  ) {
    return 'Sem conexão com a nuvem no momento (unavailable). Seu progresso segue salvo neste dispositivo e sincronizará assim que a conexão voltar.';
  }
  if (
    code === 'permission-denied' ||
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    const opSuffix = opType ? ` em ${opType}` : '';
    return `O Firestore recusou a operação${opSuffix} (permission-denied). Seu progresso local foi preservado — veja os detalhes técnicos abaixo ou tente recarregar da nuvem.`;
  }
  if (
    code === 'aborted' ||
    code === 'failed-precondition' ||
    lower.includes('aborted') ||
    lower.includes('failed-precondition')
  ) {
    return `Conflito temporário de transação na nuvem (${code}). Clique em tentar novamente ou recarregar da nuvem.`;
  }
  if (code === 'invalid-argument' || lower.includes('invalid-argument')) {
    return 'Formato de dados recusado pelo Firestore (invalid-argument). Seu progresso local continua intacto — veja o diagnóstico abaixo.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Login cancelado antes da conclusão.';
  }
  if (lower.includes('popup-blocked')) {
    return 'O navegador bloqueou a janela de login do Google. Permita popups ou use a opção de login por redirecionamento.';
  }
  if (lower.includes('unauthorized-domain')) {
    return 'Este domínio ainda não está autorizado no Firebase Authentication para login com Google.';
  }

  return innerMessage.length > 0 && innerMessage.length <= 220
    ? innerMessage
    : 'Não foi possível sincronizar com a nuvem agora. Seu progresso continua salvo localmente.';
}

let connectionTested = false;

export async function testConnection(): Promise<boolean> {
  if (connectionTested) return true;
  connectionTested = true;
  if (typeof window === 'undefined') return true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

void testConnection();
