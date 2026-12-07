import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LENDORA_SUPPORT_WHATSAPP_URL } from '../PrivacyBetaModal';

describe('Privacidade & Beta — Modal e pontos de acesso', () => {
  const modalSource = readFileSync(
    resolve(process.cwd(), 'src/components/PrivacyBetaModal.tsx'),
    'utf8'
  );
  const onboardingSource = readFileSync(
    resolve(process.cwd(), 'src/components/OnboardingView.tsx'),
    'utf8'
  );
  const profileSource = readFileSync(
    resolve(process.cwd(), 'src/components/ProfileView.tsx'),
    'utf8'
  );

  it('exposes the exact WhatsApp support channel with safe external link attributes', () => {
    assert.equal(LENDORA_SUPPORT_WHATSAPP_URL, 'https://wa.me/5531992026435');
    assert.equal(modalSource.includes('5531994403707'), false);
    assert.match(modalSource, /href=\{LENDORA_SUPPORT_WHATSAPP_URL\}/);
    assert.match(modalSource, /rel="noopener noreferrer"/);
    assert.doesNotMatch(modalSource, /window\.open/);
  });

  it('covers Beta notice, LGPD privacy/terms, local vs Google sync, opt-in club privacy and user rights', () => {
    assert.match(modalSource, /Aviso de Versão Beta/);
    assert.match(modalSource, /Privacidade &amp; LGPD/);
    assert.match(modalSource, /Uso local no navegador \(sem login\)/);
    assert.match(modalSource, /Firebase Authentication/);
    assert.match(modalSource, /Cloud Firestore/);
    assert.match(modalSource, /opt-in/);
    assert.match(modalSource, /Exportar seu backup em JSON/);
    assert.match(modalSource, /sair de qualquer Clube/);
    assert.match(modalSource, /solicitar exclusão completa dos dados na nuvem/);
    assert.match(modalSource, /13\.709\/2018/);
    assert.match(modalSource, /role="dialog"/);
    assert.match(modalSource, /aria-modal="true"/);
  });

  it('wires discreet Privacidade & Beta entry points in OnboardingView and ProfileView', () => {
    assert.match(onboardingSource, /PrivacyBetaModal/);
    assert.match(onboardingSource, /Privacidade &amp; Beta/);
    assert.match(onboardingSource, /<footer[\s\S]*Privacidade &amp; Beta[\s\S]*<\/footer>/);

    assert.match(profileSource, /PrivacyBetaModal/);
    assert.match(profileSource, /Privacidade &amp; Beta/);
    assert.match(
      profileSource,
      /aria-label="Conta Google e Salvamento na Nuvem"[\s\S]*Privacidade &amp; Beta[\s\S]*<\/section>/
    );
  });
});
