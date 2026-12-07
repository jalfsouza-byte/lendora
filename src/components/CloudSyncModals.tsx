import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FileJson,
  GitMerge,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { exportSaveAsJson } from '@/src/storage/persistence';
import type { CloudSyncDiagnosticReport } from '@/src/firebase/cloudSyncDiagnostics';
import {
  evaluateCloudImportRelationship,
  listAvailableLocalImportCandidates,
  parseAndValidateImportBackupJson,
  summarizeSaveProgress,
  type LocalImportCandidate,
  type SaveProgressSummary,
} from '@/src/firebase/cloudImport';
import type {
  CloudAuthUser,
  CloudLocalConflict,
  CloudSyncStatus,
  GameSaveData,
} from '@/src/types/game';

interface CloudSyncBadgeProps {
  status: CloudSyncStatus;
  errorCode?: string | null;
  compact?: boolean;
  iconOnly?: boolean;
  onClick?: () => void;
}

export const CloudSyncBadge: React.FC<CloudSyncBadgeProps> = ({
  status,
  errorCode = null,
  compact = false,
  iconOnly = false,
  onClick,
}) => {
  const meta = (() => {
    switch (status) {
      case 'connecting':
        return {
          label: 'Conectando...',
          shortLabel: 'Conectando',
          bg: 'bg-[#e4f2fb]',
          text: 'text-[#1f56d6]',
          Icon: Loader2,
          spin: true,
        };
      case 'syncing':
        return {
          label: 'Salvando...',
          shortLabel: 'Salvando',
          bg: 'bg-[#fdf2d0]',
          text: 'text-[#92400e]',
          Icon: Loader2,
          spin: true,
        };
      case 'synced':
        return {
          label: 'Sincronizado',
          shortLabel: 'Sincronizado',
          bg: 'bg-[#dcfce7]',
          text: 'text-[#166534]',
          Icon: CheckCircle2,
          spin: false,
        };
      case 'conflict':
        return {
          label: 'Resolver sincronização',
          shortLabel: 'Conflito',
          bg: 'bg-[#fef3c7]',
          text: 'text-[#92400e]',
          Icon: AlertTriangle,
          spin: false,
        };
      case 'error': {
        const isOffline = errorCode === 'unavailable';
        const isPermission = errorCode === 'permission-denied';
        const isQuota = errorCode === 'resource-exhausted';
        return {
          label: isOffline
            ? 'Sem conexão'
            : isPermission
            ? 'Recusado pelo Firestore'
            : isQuota
            ? 'Cota da nuvem atingida'
            : 'Erro ao sincronizar',
          shortLabel: isOffline
            ? 'Offline'
            : isPermission
            ? 'Permissão'
            : isQuota
            ? 'Cota'
            : 'Erro nuvem',
          bg: 'bg-[#fee2e2]',
          text: 'text-[#b91c1c]',
          Icon: CloudOff,
          spin: false,
        };
      }
      case 'signed_out':
      default:
        return {
          label: 'Modo local',
          shortLabel: 'Local',
          bg: 'bg-[#ebdcb9]',
          text: 'text-[#554238]',
          Icon: Cloud,
          spin: false,
        };
    }
  })();

  const Icon = meta.Icon;
  const content = iconOnly ? (
    <>
      <Icon
        className={`w-4 h-4 shrink-0 ${meta.spin ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span className="sr-only">{meta.label}</span>
    </>
  ) : (
    <>
      <Icon
        className={`w-3.5 h-3.5 shrink-0 ${meta.spin ? 'animate-spin' : ''}`}
        aria-hidden="true"
      />
      <span className="truncate">
        {compact ? meta.shortLabel : meta.label}
      </span>
    </>
  );

  const classes = iconOnly
    ? `inline-flex items-center justify-center w-9 h-9 rounded-xl border-2 border-[#231B15] shadow-[0_2px_0_#231B15] active:translate-y-0.5 shrink-0 ${meta.bg} ${meta.text}`
    : `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#231915]/40 text-[11px] font-bold leading-none whitespace-nowrap ${meta.bg} ${meta.text}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={iconOnly ? `Status da nuvem: ${meta.label}` : undefined}
        title={meta.label}
        data-testid={iconOnly ? 'cloud-sync-icon-button' : undefined}
        className={`${classes} cursor-pointer hover:border-[#231915] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#145338]`}
      >
        {content}
      </button>
    );
  }

  return (
    <span
      title={meta.label}
      aria-label={iconOnly ? `Status da nuvem: ${meta.label}` : undefined}
      className={classes}
    >
      {content}
    </span>
  );
};

function downloadSaveBackup(save: GameSaveData, prefix: string) {
  const json = exportSaveAsJson(save);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

const SaveSummaryCard: React.FC<{
  title: string;
  accentClass: string;
  bgClass: string;
  summary: SaveProgressSummary;
  subtitle?: string;
}> = ({ title, accentClass, bgClass, summary, subtitle }) => (
  <div
    className={`p-3.5 rounded-xl border-2 border-[#231915] dark:border-[#64766B] ${bgClass} space-y-2`}
  >
    <div>
      <p className={`text-[11px] font-bold uppercase tracking-wide ${accentClass}`}>
        {title}
      </p>
      <p className="font-display font-bold text-sm text-[#231915] truncate mt-0.5 dark:text-[#F5EFE1]">
        {summary.playerName}
      </p>
      {subtitle && (
        <p className="text-[11px] text-[#554238] truncate dark:text-[#C9C0AE]">{subtitle}</p>
      )}
    </div>

    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[#231915] tabular-nums dark:text-[#F5EFE1]">
      <div>
        <span className="text-[#554238] dark:text-[#C9C0AE]">Livros:</span>{' '}
        <strong>{summary.booksCount}</strong>
        {summary.completedBooksCount > 0 && (
          <span className="text-[#554238] dark:text-[#C9C0AE]"> ({summary.completedBooksCount} concl.)</span>
        )}
      </div>
      <div>
        <span className="text-[#554238] dark:text-[#C9C0AE]">Passos:</span>{' '}
        <strong>{summary.totalSteps}</strong>{' '}
        <span className="text-[#554238] dark:text-[#C9C0AE]">(Casa {summary.currentTile})</span>
      </div>
      <div>
        <span className="text-[#554238] dark:text-[#C9C0AE]">Missões:</span>{' '}
        <strong>{summary.completedMissionsCount}</strong>
      </div>
      <div>
        <span className="text-[#554238] dark:text-[#C9C0AE]">Carimbos:</span>{' '}
        <strong>{summary.stampsCount}</strong>
      </div>
      <div>
        <span className="text-[#554238] dark:text-[#C9C0AE]">Troféus:</span>{' '}
        <strong>{summary.trophiesCount}</strong>
        {summary.relicsCount > 0 && (
          <span className="text-[#554238] dark:text-[#C9C0AE]"> · {summary.relicsCount} rel.</span>
        )}
      </div>
      <div>
        <span className="text-[#554238] dark:text-[#C9C0AE]">Recompensas:</span>{' '}
        <strong>{summary.personalRewardsCount}</strong>
        {summary.unlockedPersonalRewardsCount > 0 && (
          <span className="text-[#554238] dark:text-[#C9C0AE]">
            {' '}
            ({summary.unlockedPersonalRewardsCount} lib.)
          </span>
        )}
      </div>
    </div>
  </div>
);

export const CloudDiagnosticPanel: React.FC<{
  diagnostic: CloudSyncDiagnosticReport;
}> = ({ diagnostic }) => {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const text = JSON.stringify(diagnostic, null, 2);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  return (
    <div className="mt-2 pt-2 border-t border-[#991b1b]/20 text-[11px] font-medium text-[#7f1d1d] dark:text-[#FF8A7A]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 font-bold underline cursor-pointer"
        >
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
          <span>Diagnóstico técnico (sem dados privados)</span>
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#991b1b]/35 bg-white/75 hover:bg-white font-bold cursor-pointer dark:bg-[#232C27]/75 dark:hover:bg-[#2B3630]"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-[#166534] dark:text-[#62D39A]" />
              <span className="text-[#166534] dark:text-[#62D39A]">Copiado</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copiar diagnóstico</span>
            </>
          )}
        </button>
      </div>

      {expanded && (
        <div className="mt-2 space-y-1.5 font-mono text-[10px] leading-relaxed bg-white/80 p-2.5 rounded-lg border border-[#991b1b]/25 overflow-x-auto dark:bg-[#232C27]/80">
          <div>
            <strong>Código:</strong> {diagnostic.firebaseCode} ·{' '}
            <strong>Operação:</strong> {diagnostic.operationType} ({diagnostic.branch}) ·{' '}
            <strong>Origem:</strong> {diagnostic.sourceFunction}
          </div>
          <div>
            <strong>Projeto:</strong> {diagnostic.projectId} ·{' '}
            <strong>Banco:</strong> {diagnostic.databaseId}
          </div>
          <div>
            <strong>Auth:</strong> uidValid={String(diagnostic.authUidValid)},
            emailVerified={String(diagnostic.authEmailVerified)}, docExisted=
            {String(diagnostic.docExisted)}
          </div>
          {diagnostic.existingSummary && (
            <div>
              <strong>Doc remoto:</strong> v={String(diagnostic.existingSummary.saveVersion)},
              rev={String(diagnostic.existingSummary.revision)}, migrated=
              {String(diagnostic.existingSummary.migratedFromLocal)}, tsCreatedAt=
              {String(diagnostic.existingSummary.hasTimestampCreatedAt)}, steps=
              {diagnostic.existingSummary.steps}, ledger=
              {diagnostic.existingSummary.ledgerCount}, ops=
              {diagnostic.existingSummary.opsCount}, keys=[
              {diagnostic.existingSummary.keys.join(', ')}]
            </div>
          )}
          {diagnostic.incomingSummary && (
            <div>
              <strong>Payload enviado:</strong> v=
              {String(diagnostic.incomingSummary.saveVersion)}, rev=
              {String(diagnostic.incomingSummary.revision)}, migrated=
              {String(diagnostic.incomingSummary.migratedFromLocal)}, steps=
              {diagnostic.incomingSummary.steps}, ledger=
              {diagnostic.incomingSummary.ledgerCount}, ops=
              {diagnostic.incomingSummary.opsCount}, bytes=
              {diagnostic.incomingSummary.payloadBytes ?? 0}
            </div>
          )}
          {diagnostic.failedRuleChecks.length > 0 && (
            <div className="text-[#b91c1c] font-bold dark:text-[#FF8A7A]">
              <strong>Regras recusadas (auditoria local):</strong>{' '}
              {diagnostic.failedRuleChecks.join(' | ')}
            </div>
          )}
          {diagnostic.probableCauseHint && (
            <div className="text-[#92400e] font-bold dark:text-[#F7D463]">
              <strong>Diagnóstico provável:</strong>{' '}
              {diagnostic.probableCauseHint}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface CloudConflictModalProps {
  conflict: CloudLocalConflict;
  busy: boolean;
  errorMsg: string | null;
  diagnostic?: CloudSyncDiagnosticReport | null;
  onImportOrMerge: () => void;
  onUseCloudOnly: () => void;
  onConfirmForceReset?: () => void;
  onCancelSignOut: () => void;
}

export const CloudConflictModal: React.FC<CloudConflictModalProps> = ({
  conflict,
  busy,
  errorMsg,
  diagnostic = null,
  onImportOrMerge,
  onUseCloudOnly,
  onConfirmForceReset,
  onCancelSignOut,
}) => {
  const localSummary = summarizeSaveProgress(conflict.localSave);
  const cloudSummary = summarizeSaveProgress(conflict.cloudSave);
  const isImportOffer = conflict.kind === 'import_offer';
  const isRemoteResetConflict = conflict.kind === 'remote_reset_conflict';

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#231915]/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-conflict-title"
    >
      <div className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_6px_0_#231B15] pb-safe dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_6px_0_#080B09]">
        <div className="px-5 py-4 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-center gap-3 dark:border-[#64766B]">
          <div className="w-10 h-10 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] flex items-center justify-center shrink-0 dark:border-[#231B15]">
            {isImportOffer ? (
              <Cloud className="w-5 h-5" />
            ) : (
              <GitMerge className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#F5CE52]">
              Conta Google · {conflict.user.email || conflict.user.displayName}
            </p>
            <h2
              id="cloud-conflict-title"
              className="font-display text-lg sm:text-xl font-bold leading-tight"
            >
              {isImportOffer
                ? 'Importar aventura deste dispositivo?'
                : isRemoteResetConflict
                ? 'Outro dispositivo atualizou sua aventura'
                : 'Encontramos progresso local e na nuvem'}
            </h2>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
            {isImportOffer
              ? 'Sua conta Google está com uma aventura inicial vazia na nuvem, mas existe progresso salvo neste navegador. Um backup local de segurança foi criado automaticamente antes de qualquer alteração.'
              : isRemoteResetConflict
              ? 'Enquanto você tentava reiniciar a aventura, outro dispositivo salvou uma revisão mais recente na nuvem. Escolha se prefere recuperar a aventura da nuvem ou confirmar o reinício.'
              : 'Detectamos progresso tanto na sua conta Google quanto salvo localmente neste navegador. Nenhum dado será apagado sem sua escolha, e backups automáticos serão gravados antes da alteração.'}
          </p>

          {/* Summary Comparison Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SaveSummaryCard
              title="Neste dispositivo (Local)"
              accentClass="text-[#1f56d6]"
              bgClass="bg-[#f9f1de]"
              summary={localSummary}
            />
            <SaveSummaryCard
              title={`Na conta Google (Nuvem${
                conflict.cloudRevision > 0 ? ` · rev. ${conflict.cloudRevision}` : ''
              })`}
              accentClass="text-[#187a4e]"
              bgClass="bg-[#eef7ee]"
              summary={cloudSummary}
              subtitle={
                isImportOffer ? 'Aventura inicial vazia na nuvem' : undefined
              }
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl border-2 border-[#d63628] bg-[#fee2e2] text-xs font-bold text-[#991b1b] dark:border-[#FF8A7A] dark:bg-[#381B1B] dark:text-[#FF8A7A]"
            >
              <div>{errorMsg}</div>
              {diagnostic && <CloudDiagnosticPanel diagnostic={diagnostic} />}
            </div>
          )}

          {/* Safe Resolution Buttons */}
          <div className="space-y-2.5 pt-1">
            {isRemoteResetConflict ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onUseCloudOnly}
                  className="w-full min-h-[46px] board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>Recuperar aventura mais recente da nuvem</span>
                </button>
                {onConfirmForceReset && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onConfirmForceReset}
                    className="w-full min-h-[44px] board-button bg-[#d63628] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    Confirmar reinício mesmo assim
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onImportOrMerge}
                  className="w-full min-h-[46px] board-button bg-[#187a4e] text-[#fdf9ef] px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <GitMerge className="w-4 h-4" />
                  )}
                  <span>
                    {isImportOffer
                      ? 'Importar meu progresso completo para a nuvem'
                      : 'Mesclar local + nuvem sem duplicar recompensas (Recomendado)'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={onUseCloudOnly}
                  className="w-full min-h-[44px] board-button bg-[#ebdcb9] text-[#231915] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
                >
                  {isImportOffer
                    ? 'Manter aventura limpa na conta Google (backup local preservado)'
                    : 'Usar apenas o progresso da nuvem (manter backup local)'}
                </button>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#231915]/15 dark:border-[#8FA396]/25">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  downloadSaveBackup(
                    conflict.localSave,
                    'lendora-backup-local'
                  )
                }
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1f56d6] hover:underline cursor-pointer dark:text-[#82B7FF]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar backup local (JSON)</span>
              </button>

              {!isRemoteResetConflict && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCancelSignOut}
                  className="text-xs font-bold text-[#554238] hover:text-[#231915] hover:underline cursor-pointer dark:text-[#C9C0AE] dark:hover:text-[#F5EFE1]"
                >
                  Cancelar e voltar ao modo local
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface CloudImportModalProps {
  user: CloudAuthUser;
  remoteSave: GameSaveData;
  remoteRevision: number;
  remoteMigratedFromLocal: boolean;
  initialJsonPayload?: { fileName: string; jsonText: string } | null;
  busy: boolean;
  errorMsg: string | null;
  diagnostic?: CloudSyncDiagnosticReport | null;
  onConfirmImport: (params: {
    candidate: LocalImportCandidate;
    allowConflictMerge: boolean;
  }) => Promise<void>;
  onCancel: () => void;
}

export const CloudImportModal: React.FC<CloudImportModalProps> = ({
  user,
  remoteSave,
  remoteRevision,
  remoteMigratedFromLocal,
  initialJsonPayload = null,
  busy,
  errorMsg,
  diagnostic = null,
  onConfirmImport,
  onCancel,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const localCandidates = useMemo(
    () => listAvailableLocalImportCandidates(user.uid),
    [user.uid]
  );

  const [uploadedCandidate, setUploadedCandidate] =
    useState<LocalImportCandidate | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => localCandidates[0]?.id ?? null
  );
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    if (!initialJsonPayload) return;
    const parsed = parseAndValidateImportBackupJson(
      initialJsonPayload.jsonText,
      user.uid
    );
    if (!parsed.ok) {
      setFileError(parsed.error);
      return;
    }
    const candidate: LocalImportCandidate = {
      id: 'uploaded_json_file',
      sourceKind: 'json_file',
      label: `Backup JSON: ${initialJsonPayload.fileName}`,
      description: `Schema v${parsed.sourceVersion}${
        parsed.sourceVersion < 5 ? ' → migrado para v5' : ''
      } · ${(parsed.payloadBytes / 1024).toFixed(1)} KB`,
      sourceVersion: parsed.sourceVersion,
      fingerprint: parsed.fingerprint,
      saveData: parsed.saveData,
      summary: parsed.summary,
    };
    setUploadedCandidate(candidate);
    setSelectedId(candidate.id);
    setFileError(null);
  }, [initialJsonPayload, user.uid]);

  const allCandidates = useMemo(
    () =>
      uploadedCandidate
        ? [uploadedCandidate, ...localCandidates]
        : localCandidates,
    [uploadedCandidate, localCandidates]
  );

  const selectedCandidate = useMemo(
    () => allCandidates.find((c) => c.id === selectedId) ?? null,
    [allCandidates, selectedId]
  );

  const remoteSummary = useMemo(
    () => summarizeSaveProgress(remoteSave),
    [remoteSave]
  );

  const relationship = useMemo(() => {
    if (!selectedCandidate) return null;
    return evaluateCloudImportRelationship(remoteSave, selectedCandidate.saveData);
  }, [remoteSave, selectedCandidate]);

  const handleJsonFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseAndValidateImportBackupJson(text, user.uid);
      if (!parsed.ok) {
        setFileError(parsed.error);
        return;
      }
      const candidate: LocalImportCandidate = {
        id: 'uploaded_json_file',
        sourceKind: 'json_file',
        label: `Backup JSON: ${file.name}`,
        description: `Schema v${parsed.sourceVersion}${
          parsed.sourceVersion < 5 ? ' → migrado para v5' : ''
        } · ${(parsed.payloadBytes / 1024).toFixed(1)} KB`,
        sourceVersion: parsed.sourceVersion,
        fingerprint: parsed.fingerprint,
        saveData: parsed.saveData,
        summary: parsed.summary,
      };
      setUploadedCandidate(candidate);
      setSelectedId(candidate.id);
      setFileError(null);
    } catch {
      setFileError('Não foi possível ler o arquivo selecionado.');
    }
  };

  const canConfirm =
    Boolean(selectedCandidate) &&
    relationship !== 'candidate_empty' &&
    relationship !== 'already_synced' &&
    !busy;

  return (
    <div
      className="fixed inset-0 z-[75] bg-[#231915]/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border-2 border-[#231B15] bg-[#FAF5E8] shadow-[0_6px_0_#231B15] pb-safe dark:border-[#64766B] dark:bg-[#1B221E] dark:shadow-[0_6px_0_#080B09]">
        <div className="sticky top-0 z-10 px-5 py-4 bg-[#145338] text-[#FAF5E8] border-b-2 border-[#231B15] flex items-center justify-between gap-3 dark:border-[#64766B]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border-2 border-[#231B15] bg-[#F5CE52] text-[#231B15] flex items-center justify-center shrink-0 dark:border-[#231B15]">
              <Upload className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#F5CE52] truncate">
                Conta Google · {user.email || user.displayName}
              </p>
              <h2
                id="cloud-import-modal-title"
                className="font-display text-lg sm:text-xl font-bold leading-tight"
              >
                Importar progresso existente para a nuvem
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Fechar janela de importação"
            className="min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#fdf9ef]/30 bg-white/10 hover:bg-white/20 text-[#fdf9ef] flex items-center justify-center cursor-pointer dark:bg-[#232C27]/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Step 1: Select Source */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-[#554238] dark:text-[#C9C0AE]">
                1. Escolha a origem do progresso
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="board-button bg-[#ebdcb9] text-[#231915] px-3 py-1.5 min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                <FileJson className="w-3.5 h-3.5 text-[#1f56d6] dark:text-[#82B7FF]" />
                <span>Escolher backup JSON (.json)</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleJsonFileSelected}
                className="hidden"
              />
            </div>

            {fileError && (
              <div
                role="alert"
                className="p-3 rounded-xl border-2 border-[#d63628] bg-[#fee2e2] text-xs font-bold text-[#991b1b] dark:border-[#FF8A7A] dark:bg-[#381B1B] dark:text-[#FF8A7A]"
              >
                {fileError}
              </div>
            )}

            {allCandidates.length === 0 ? (
              <div className="p-4 rounded-xl border-2 border-dashed border-[#231915]/35 bg-[#f9f1de] space-y-2 dark:border-[#8FA396]/35 dark:bg-[#212A25]">
                <p className="text-xs sm:text-sm font-bold text-[#231915] dark:text-[#F5EFE1]">
                  Nenhum progresso local encontrado nesta origem do navegador.
                </p>
                <p className="text-xs text-[#554238] leading-relaxed dark:text-[#C9C0AE]">
                  O armazenamento local (localStorage) é separado entre o Preview incorporado, a aba independente e outros navegadores. Se sua aventura original estiver em outra aba ou navegador, abra-a lá, vá em{' '}
                  <strong>Perfil e Configurações → Exportar JSON</strong> e selecione o arquivo aqui usando o botão acima.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {allCandidates.map((cand) => {
                  const isSelected = cand.id === selectedId;
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      disabled={busy}
                      onClick={() => setSelectedId(cand.id)}
                      className={`w-full text-left p-3.5 rounded-xl border-2 transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#1f56d6] bg-[#e4f2fb]/70 shadow-[0_2px_0_#1f56d6]'
                          : 'border-[#231915]/30 bg-[#f9f1de] hover:border-[#231915] dark:border-[#8FA396]/35 dark:bg-[#212A25]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {cand.sourceKind === 'json_file' ? (
                            <FileJson className="w-4 h-4 text-[#1f56d6] shrink-0 mt-0.5 dark:text-[#82B7FF]" />
                          ) : (
                            <HardDrive className="w-4 h-4 text-[#b45309] shrink-0 mt-0.5 dark:text-[#F7D463]" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-[#231915] truncate dark:text-[#F5EFE1]">
                              {cand.label}
                            </p>
                            <p className="text-[11px] text-[#554238] mt-0.5 dark:text-[#C9C0AE]">
                              {cand.description}
                            </p>
                            <p className="text-[11px] font-semibold text-[#231915] mt-1 tabular-nums dark:text-[#F5EFE1]">
                              {cand.summary.booksCount} livros ·{' '}
                              {cand.summary.totalSteps} passos ·{' '}
                              {cand.summary.completedMissionsCount} missões ·{' '}
                              {cand.summary.stampsCount} carimbos ·{' '}
                              {cand.summary.trophiesCount} troféus ·{' '}
                              {cand.summary.personalRewardsCount} recompensas
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 border ${
                            isSelected
                              ? 'bg-[#1f56d6] text-[#fdf9ef] border-[#231915] dark:border-[#64766B]'
                              : 'bg-[#fdf9ef] text-[#554238] border-[#231915]/30 dark:bg-[#1E2621] dark:text-[#C9C0AE] dark:border-[#8FA396]/35'
                          }`}
                        >
                          {isSelected ? 'Selecionado' : 'Usar'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Step 2: Side-by-side comparison */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wide text-[#554238] dark:text-[#C9C0AE]">
              2. Conferência antes de salvar na nuvem
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {selectedCandidate ? (
                <SaveSummaryCard
                  title={
                    selectedCandidate.sourceKind === 'json_file'
                      ? 'Backup JSON selecionado'
                      : 'Progresso local selecionado'
                  }
                  accentClass="text-[#1f56d6]"
                  bgClass="bg-[#f9f1de]"
                  summary={selectedCandidate.summary}
                  subtitle={`Schema v${selectedCandidate.sourceVersion} → v5 · UID vinculado à sua conta`}
                />
              ) : (
                <div className="p-3.5 rounded-xl border-2 border-dashed border-[#231915]/25 bg-[#f9f1de]/60 flex items-center justify-center text-xs text-[#554238] text-center dark:border-[#8FA396]/35 dark:bg-[#212A25]/60 dark:text-[#C9C0AE]">
                  Selecione um progresso local ou arquivo JSON acima para visualizar a comparação.
                </div>
              )}

              <SaveSummaryCard
                title={`Estado atual na nuvem (rev. ${remoteRevision || 0})`}
                accentClass="text-[#187a4e]"
                bgClass="bg-[#eef7ee]"
                summary={remoteSummary}
                subtitle={
                  remoteMigratedFromLocal
                    ? 'Migração local já registrada'
                    : 'Migração local ainda não realizada'
                }
              />
            </div>
          </div>

          {/* Relationship guidance banner */}
          {selectedCandidate && relationship && (
            <div
              className={`p-3.5 rounded-xl border-2 text-xs leading-relaxed flex items-start gap-2.5 ${
                relationship === 'cloud_effectively_empty'
                  ? 'border-[#187a4e] bg-[#dcfce7] text-[#14532d] dark:border-[#62D39A]'
                  : relationship === 'conflict'
                  ? 'border-[#b45309] bg-[#fef3c7] text-[#78350f]'
                  : 'border-[#231915]/30 bg-[#f9f1de] text-[#554238] dark:border-[#8FA396]/35 dark:bg-[#212A25] dark:text-[#C9C0AE]'
              }`}
            >
              {relationship === 'cloud_effectively_empty' ? (
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#187a4e] dark:text-[#62D39A]" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#b45309] dark:text-[#F7D463]" />
              )}
              <div>
                {relationship === 'cloud_effectively_empty' && (
                  <>
                    <strong>Nuvem inicial vazia detectada:</strong> o progresso selecionado é mais completo e será importado integralmente (livros, passos, missões, Bingo, carimbos, relíquias, troféus e recompensas) sem duplicar histórico. Backups dos estados local e remoto serão gravados automaticamente antes do envio.
                  </>
                )}
                {relationship === 'conflict' && (
                  <>
                    <strong>Conflito entre progresso local e nuvem:</strong> ambos os salvamentos possuem progresso real. Para preservar seus dados, a importação fará uma <strong>mesclagem idempotente</strong> sem apagar itens da nuvem e sem duplicar recompensas ou operações. Backups dos dois estados serão mantidos neste navegador.
                  </>
                )}
                {relationship === 'already_synced' && (
                  <>
                    <strong>Progresso já presente na nuvem:</strong> todos os livros, passos, missões e conquistas desta origem já constam na sua conta Google. Nenhuma gravação é necessária.
                  </>
                )}
                {relationship === 'candidate_empty' && (
                  <>
                    <strong>Origem sem progresso:</strong> o arquivo ou salvamento escolhido está vazio e não será enviado para evitar sobrescrita acidental.
                  </>
                )}
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl border-2 border-[#d63628] bg-[#fee2e2] text-xs font-bold text-[#991b1b] dark:border-[#FF8A7A] dark:bg-[#381B1B] dark:text-[#FF8A7A]"
            >
              <div>{errorMsg}</div>
              {diagnostic && <CloudDiagnosticPanel diagnostic={diagnostic} />}
            </div>
          )}

          {/* Action buttons */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="board-button bg-[#ebdcb9] text-[#231915] px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold cursor-pointer dark:bg-[#2B3630] dark:text-[#F5EFE1]"
              >
                Cancelar
              </button>

              <button
                type="button"
                disabled={!canConfirm}
                onClick={() => {
                  if (!selectedCandidate || !canConfirm) return;
                  void onConfirmImport({
                    candidate: selectedCandidate,
                    allowConflictMerge: relationship === 'conflict',
                  });
                }}
                className="board-button bg-[#187a4e] disabled:opacity-50 disabled:cursor-not-allowed text-[#fdf9ef] px-5 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : relationship === 'conflict' ? (
                  <GitMerge className="w-4 h-4" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>
                  {busy
                    ? 'Gravando e confirmando no servidor...'
                    : relationship === 'conflict'
                    ? 'Confirmar mesclagem segura na nuvem'
                    : 'Confirmar importação na nuvem'}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#231915]/15 dark:border-[#8FA396]/25">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  downloadSaveBackup(remoteSave, 'lendora-backup-nuvem-atual')
                }
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1f56d6] hover:underline cursor-pointer dark:text-[#82B7FF]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar backup da nuvem atual (JSON)</span>
              </button>
              <span className="text-[11px] text-[#554238] dark:text-[#C9C0AE]">
                Cancelar não altera seus dados locais nem a nuvem.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

