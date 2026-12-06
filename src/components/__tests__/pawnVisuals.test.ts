import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createDefaultSaveData } from '@/src/engine/gameEngine';
import type { ReadingStreakSummary } from '@/src/engine/readingStreak';
import type { JourneyPlayerMarker } from '@/src/types/game';
import {
  buildStickerSilhouetteFilters,
  CLUB_PLAYER_PALETTE,
  countActivePawnBadges,
  CURRENT_USER_PAWN_COLOR,
  deriveFriendPawnBadges,
  deriveOwnPawnBadges,
  formatPawnShortLabel,
  getPlayerPawnColor,
  PAWN_BADGE_LEGEND,
} from '@/src/components/pawnVisuals';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  getAccessoryBustCalibration,
  getAccessoryEyesCalibration,
  getAccessoryHeadCalibration,
  getAccessoryPlacement,
  getPawnFramePedestalStyle,
  MascotAccessoryGlyph,
  MascotBustAccessoryOverlay,
  resolveAccessoryPreviewMascot,
  resolveTrailPawnCosmetics,
} from '@/src/components/coins/CoinCollectorVisuals';

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Free-silhouette sticker pawns, club color differentiation & collectible pins', () => {
  it('generates multi-angle drop-shadow sticker contours with #231B15 ink outline and bottom depth shadow', () => {
    const { innerFilter, outerFilter } = buildStickerSilhouetteFilters(
      CURRENT_USER_PAWN_COLOR.contourHex,
      'md'
    );

    assert.match(innerFilter, /drop-shadow\(.*#F5CE52\)/);
    assert.equal(innerFilter.split('drop-shadow(').length - 1, 8);
    assert.match(outerFilter, /drop-shadow\(.*#231B15\)/);
    assert.match(outerFilter, /drop-shadow\(0 3px 0 #231B15\)/);
  });

  it('always assigns #F5CE52 golden contour to current user and distinct colors to club friends with same mascot', () => {
    const memberIds = ['uid-a', 'uid-b', 'uid-c', 'uid-d', 'uid-e', 'uid-f'];
    const selfColor = getPlayerPawnColor('uid-self', true, memberIds);
    assert.equal(selfColor.contourHex, '#F5CE52');

    const friendColors = memberIds.map(
      (uid) => getPlayerPawnColor(uid, false, memberIds).contourHex
    );
    const uniqueColors = new Set(friendColors);
    assert.equal(uniqueColors.size, memberIds.length);
    assert.equal(uniqueColors.has('#F5CE52'), false);
    assert.ok(CLUB_PLAYER_PALETTE.length >= 6);
  });

  it('formats clean short labels for base nameplates ("Você" for self, concise names for friends)', () => {
    assert.equal(formatPawnShortLabel('João Almeida', true), 'Você');
    assert.equal(formatPawnShortLabel('Marina Silva', false), 'Marina');
    assert.equal(formatPawnShortLabel('Alexandre Costa', false, false), 'Alexandre');
    assert.equal(formatPawnShortLabel('Alexandre Costa', false, true), 'Alexa.');
    assert.equal(formatPawnShortLabel('   ', false), 'Amigo');
  });

  it('derives collectible own pawn pins purely from existing GameSaveData + ReadingStreakSummary without schema changes', () => {
    const freshSave = createDefaultSaveData();

    const initialBadges = deriveOwnPawnBadges(freshSave);
    assert.equal(initialBadges.hasStreakPin, false);
    assert.equal(initialBadges.hasReadingPin, false);
    assert.equal(initialBadges.hasExpeditionPin, false);
    assert.equal(countActivePawnBadges(initialBadges), 0);

    const activeStreak: ReadingStreakSummary = {
      timeZone: 'America/Sao_Paulo',
      todayKey: '2026-11-26',
      currentStreak: 4,
      longestStreak: 4,
      totalCompletedDays: 4,
      todayEffectiveMs: 20 * 60_000,
      todayEffectiveMinutes: 20,
      todayGoalMet: true,
      todayRemainingMs: 0,
      todayRemainingMinutes: 0,
      todayProgressRatio: 1,
      streakState: 'completed_today',
      daysByKey: {},
      completedDateKeys: ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26'],
      earliestDateKey: '2026-11-23',
      hasLegacySessionsWithoutReliableTime: false,
      excludedFutureSessionsCount: 0,
      validSessionsCount: 4,
    };

    const progressedSave = {
      ...freshSave,
      board: {
        ...freshSave.board,
        currentTile: 45,
        totalSteps: 44,
      },
      books: [
        {
          id: 'b1',
          title: 'Duna',
          author: 'Frank Herbert',
          genre: 'Ficção Científica',
          totalPages: 680,
          currentPage: 680,
          status: 'completed' as const,
          personalReward: '',
          completionRewardClaimed: true,
          epicRewardClaimed: false,
          createdAt: '2026-11-20T10:00:00.000Z',
          updatedAt: '2026-11-26T10:00:00.000Z',
          completedAt: '2026-11-26T10:00:00.000Z',
        },
      ],
    };

    const activeBadges = deriveOwnPawnBadges(progressedSave, activeStreak);
    assert.equal(activeBadges.hasStreakPin, true);
    assert.equal(activeBadges.streakDays, 4);
    assert.equal(activeBadges.hasReadingPin, true);
    assert.equal(activeBadges.completedBooksCount, 1);
    assert.equal(activeBadges.hasExpeditionPin, true);
    assert.equal(countActivePawnBadges(activeBadges), 3);
    assert.equal(PAWN_BADGE_LEGEND.length, 3);
  });

  it('derives public-only pins for fellow club explorers safely', () => {
    const newFriend: JourneyPlayerMarker = {
      id: 'friend-1',
      name: 'Clara',
      pawnId: 'fox',
      tileIndex: 1,
      totalSteps: 0,
      lapsCompleted: 0,
      hasPublishedProgress: false,
    };
    const newBadges = deriveFriendPawnBadges(newFriend);
    assert.equal(newBadges.hasReadingPin, false);
    assert.equal(newBadges.hasExpeditionPin, false);
    assert.equal(newBadges.hasStreakPin, false);

    const veteranFriend: JourneyPlayerMarker = {
      id: 'friend-2',
      name: 'Lucas',
      pawnId: 'fox',
      tileIndex: 52,
      totalSteps: 51,
      lapsCompleted: 1,
      hasPublishedProgress: true,
    };
    const vetBadges = deriveFriendPawnBadges(veteranFriend);
    assert.equal(vetBadges.hasReadingPin, true);
    assert.equal(vetBadges.hasExpeditionPin, true);
    assert.equal(vetBadges.hasStreakPin, false);
  });

  it('renders clean free-silhouette stickers without automatic free pins or badge legend in CharacterMascots', () => {
    const mascotsSrc = readSrc('src/components/CharacterMascots.tsx');
    assert.match(mascotsSrc, /MascotStickerSilhouette/);
    assert.match(mascotsSrc, /buildStickerSilhouetteFilters/);
    assert.doesNotMatch(mascotsSrc, /data-testid="pawn-live-preview"/);
    assert.doesNotMatch(mascotsSrc, /\(#F5CE52\)/);
    assert.match(mascotsSrc, /data-testid="selected-pawn-trail-note"/);
    assert.doesNotMatch(mascotsSrc, /data-testid="pawn-badges-legend"/);
    assert.doesNotMatch(mascotsSrc, /data-testid="pawn-pin-streak"/);
    assert.doesNotMatch(mascotsSrc, /data-testid="pawn-pin-reading"/);
    assert.doesNotMatch(mascotsSrc, /data-testid="pawn-pin-expedition"/);
    assert.doesNotMatch(mascotsSrc, /PawnCollectiblePinsOverlay/);
  });

  it('resolves equipped frame pedestal and at most 1 equipped bust accessory for the trail with zero mechanical bonus and strict friend isolation', () => {
    // All 3 editorial frames produce distinct Lendora pedestal palettes
    const brass = getPawnFramePedestalStyle('frame_brass_ledger');
    const emerald = getPawnFramePedestalStyle('frame_emerald_folio');
    const royal = getPawnFramePedestalStyle('frame_royal_edition');
    assert.ok(brass && emerald && royal);
    assert.equal(brass.outerStroke, '#231B15');
    assert.equal(emerald.topFill, '#145338');
    assert.equal(royal.topFill, '#F5CE52');
    assert.equal(royal.hasDiamondEmblem, true);

    // Non-frame IDs never resolve to a pedestal
    assert.equal(getPawnFramePedestalStyle('acc_bowtie_emerald'), null);
    assert.equal(getPawnFramePedestalStyle('pawn_color_owl_gray'), null);
    assert.equal(getPawnFramePedestalStyle(null), null);

    // Current user inherits context frame & single bust accessory with zero step/point advantage
    const selfResolved = resolveTrailPawnCosmetics({
      isCurrentUser: true,
      contextFrameId: 'frame_emerald_folio',
      contextAccessoryId: 'acc_necklace_medallion',
    });
    assert.equal(selfResolved.frameId, 'frame_emerald_folio');
    assert.equal(selfResolved.accessoryId, 'acc_necklace_medallion');
    assert.equal(selfResolved.extraStepsBonus, 0);
    assert.equal(selfResolved.extraPointsBonus, 0);

    // Club friends NEVER inherit the local user's equipped frame or bust accessory
    const friendResolved = resolveTrailPawnCosmetics({
      isCurrentUser: false,
      contextFrameId: 'frame_royal_edition',
      contextAccessoryId: 'acc_bowtie_emerald',
    });
    assert.equal(friendResolved.frameId, null);
    assert.equal(friendResolved.accessoryId, null);
    assert.equal(friendResolved.extraStepsBonus, 0);
    assert.equal(friendResolved.extraPointsBonus, 0);

    // Cross-kind IDs are safely rejected
    const invalidKindResolved = resolveTrailPawnCosmetics({
      isCurrentUser: true,
      equippedFrameId: 'acc_bowtie_emerald',
      equippedAccessoryId: 'frame_brass_ledger',
    });
    assert.equal(invalidKindResolved.frameId, null);
    assert.equal(invalidKindResolved.accessoryId, null);

    // Every mascot (4 Free + 2 Premium) has calibrated neck/bust placement below the chin
    for (const id of ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'] as const) {
      const cal = getAccessoryBustCalibration(id);
      assert.ok(cal.offsetY > 0 && cal.offsetY < 10);
      assert.ok(cal.scale >= 0.8 && cal.scale <= 1.05);
    }

    // Wiring & markup safeguards: pedestal sits below mascot, bust accessory on mascot bust, App passes wallet cosmetics
    const mascotsSrc = readSrc('src/components/CharacterMascots.tsx');
    const visualsSrc = readSrc('src/components/coins/CoinCollectorVisuals.tsx');
    const appSrc = readSrc('src/App.tsx');
    const shopSrc = readSrc('src/components/coins/CoinShopModal.tsx');
    const profileSrc = readSrc('src/components/ProfileView.tsx');

    assert.match(mascotsSrc, /<PawnFramePedestal/);
    assert.match(mascotsSrc, /<MascotBustAccessoryOverlay/);
    assert.doesNotMatch(mascotsSrc, /PawnTrailSealMedallion/);
    assert.match(mascotsSrc, /resolveTrailPawnCosmetics/);
    assert.match(mascotsSrc, /data-testid="board-pawn-premium-base-glint"/);
    assert.match(mascotsSrc, /data-premium-edition=/);
    assert.match(visualsSrc, /data-testid="board-pawn-frame-pedestal"/);
    assert.match(visualsSrc, /data-testid="mascot-bust-accessory-overlay"/);
    assert.match(appSrc, /equippedFrameId=\{coinWallet\.equippedFrameId\}/);
    assert.match(
      appSrc,
      /equippedAccessoryId=\{getEquippedAccessoryForPlan\(\s*coinWallet,\s*planEntitlement\.tier\s*\)\}/
    );
    assert.match(shopSrc, /data-testid="coin-shop-trail-pawn-preview"/);
    assert.match(shopSrc, /Acessórios para Mascotes/);
    assert.doesNotMatch(shopSrc, /Selos de Colecionador/);
    assert.match(shopSrc, /<BoardPawnStandee/);
    assert.match(profileSrc, /data-testid="profile-accessory-picker"/);
  });

  it('switches accessory preview mascot independently in the Coin Shop without altering active profile pawn or gameplay progression', () => {
    // Default resolves to active mascot
    const initial = resolveAccessoryPreviewMascot({
      activePawnId: 'owl',
      selectedPreviewPawnId: null,
      planTier: 'free',
    });
    assert.equal(initial.previewPawnId, 'owl');
    assert.equal(initial.isDifferentFromActivePawn, false);
    assert.equal(initial.isPremiumPreviewLocked, false);
    assert.equal(initial.mutatesActivePawn, false);
    assert.equal(initial.extraStepsBonus, 0);
    assert.equal(initial.extraPointsBonus, 0);

    // Switching preview to another Free mascot stays independent from active pawn
    const switchedFree = resolveAccessoryPreviewMascot({
      activePawnId: 'owl',
      selectedPreviewPawnId: 'fox',
      planTier: 'free',
    });
    assert.equal(switchedFree.previewPawnId, 'fox');
    assert.equal(switchedFree.isDifferentFromActivePawn, true);
    assert.equal(switchedFree.isPremiumPreviewLocked, false);
    assert.equal(switchedFree.mutatesActivePawn, false);

    // Switching preview to Premium mascots works for both Free (flagged preview-only) and Premium plans
    for (const premiumId of ['wolf', 'turtle'] as const) {
      const freePreview = resolveAccessoryPreviewMascot({
        activePawnId: 'cat',
        selectedPreviewPawnId: premiumId,
        planTier: 'free',
      });
      assert.equal(freePreview.previewPawnId, premiumId);
      assert.equal(freePreview.isDifferentFromActivePawn, true);
      assert.equal(freePreview.isPremiumPreviewLocked, true);
      assert.equal(freePreview.mutatesActivePawn, false);

      const premiumPreview = resolveAccessoryPreviewMascot({
        activePawnId: 'cat',
        selectedPreviewPawnId: premiumId,
        planTier: 'premium',
      });
      assert.equal(premiumPreview.previewPawnId, premiumId);
      assert.equal(premiumPreview.isPremiumPreviewLocked, false);
      assert.equal(premiumPreview.extraStepsBonus, 0);
      assert.equal(premiumPreview.extraPointsBonus, 0);
    }

    // CoinShopModal wiring guarantees independent preview selector and card/standee binding
    const shopSrc = readSrc('src/components/coins/CoinShopModal.tsx');
    assert.match(shopSrc, /resolveAccessoryPreviewMascot/);
    assert.match(shopSrc, /data-testid="coin-accessory-pawn-selector"/);
    assert.match(shopSrc, /data-testid=\{`coin-accessory-pawn-tab-\$\{pawn\.id\}`\}/);
    assert.match(shopSrc, /data-testid="coin-accessory-pawn-reset"/);
    assert.match(shopSrc, /data-preview-pawn-id=\{accessoryPreview\.previewPawnId\}/);
    assert.match(shopSrc, /pawnId=\{accessoryPreview\.previewPawnId\}/);
  });

  it('ships valid non-empty PNG illustrations for all Free and Premium mascots (including lobo.png and tartaruga.png) and maps them cleanly', () => {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const expectedFiles = [
      'public/images/sapo.png',
      'public/images/coruja.png',
      'public/images/raposa.png',
      'public/images/gato.png',
      'public/images/lobo.png',
      'public/images/tartaruga.png',
    ];

    for (const relPath of expectedFiles) {
      const absPath = path.resolve(process.cwd(), relPath);
      assert.equal(fs.existsSync(absPath), true, `${relPath} must exist on disk`);
      const bytes = fs.readFileSync(absPath);
      assert.ok(bytes.length > 1024, `${relPath} must be a non-empty PNG`);
      assert.equal(
        bytes.subarray(0, 8).equals(pngSignature),
        true,
        `${relPath} must have a valid PNG header`
      );
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      const colorType = bytes.readUInt8(25);
      assert.equal(width, 1200, `${relPath} width must be 1200`);
      assert.equal(height, 1200, `${relPath} height must be 1200`);
      assert.equal(colorType, 6, `${relPath} must be RGBA transparent PNG`);
    }

    const mascotsSrc = readSrc('src/components/CharacterMascots.tsx');
    const configSrc = readSrc('src/config/gameConfig.ts');

    assert.match(mascotsSrc, /wolf:\s*\{[\s\S]*?imageSrc:\s*'\/images\/lobo\.png'/);
    assert.match(mascotsSrc, /turtle:\s*\{[\s\S]*?imageSrc:\s*'\/images\/tartaruga\.png'/);
    assert.match(configSrc, /id:\s*'wolf'[\s\S]*?imagePath:\s*'\/images\/lobo\.png'/);
    assert.match(configSrc, /id:\s*'turtle'[\s\S]*?imagePath:\s*'\/images\/tartaruga\.png'/);
    assert.match(mascotsSrc, /resolveMascotImageSrc/);
    assert.match(mascotsSrc, /naturalWidth === 0/);
    assert.match(mascotsSrc, /data-mascot-framing="bust"/);
    assert.match(mascotsSrc, /object-contain object-bottom/);
  });

  it('keeps PawnFramePedestal clearly visible under larger pawns without nameplate overlap or gameplay bonus', () => {
    const visualsSrc = readSrc('src/components/coins/CoinCollectorVisuals.tsx');
    const mascotsSrc = readSrc('src/components/CharacterMascots.tsx');
    const journeySrc = readSrc('src/components/JourneyView.tsx');

    // Pedestal uses wider/taller dimensions and gentle -mt-1 seating (never buried by -mt-2.5)
    assert.match(visualsSrc, /className = '-mt-1'/);
    assert.doesNotMatch(visualsSrc, /className = '-mt-2\.5'/);
    assert.match(visualsSrc, /w-\[46px\] h-\[16px\]/);
    assert.match(visualsSrc, /w-\[54px\] h-\[18px\]/);
    assert.match(visualsSrc, /w-\[64px\] h-\[22px\]/);
    assert.match(visualsSrc, /z-\[15\]/);

    // Nameplate clears the pedestal front bevel instead of overlapping upward with -mt-1
    assert.match(mascotsSrc, /trailCosmetics\.frameId \? 'mt-0\.5' : '-mt-0\.5'/);

    // Current tile uses compact reduced themed tile (42px hit / 40px visual) and lifts the pawn+pedestal stack so both mascot and tile number stay prominent and readable
    const tileShapesSrc = readSrc('src/components/journey/territoryTileShapes.ts');
    assert.match(journeySrc, /<TerritoryTileBackdrop/);
    assert.match(tileShapesSrc, /current:\s*\{[\s\S]*?hitPx:\s*42[\s\S]*?visualPx:\s*40/);
    assert.match(journeySrc, /coinWallet\?\.equippedFrameId\s*\?\s*'-top-\[84px\]'\s*:\s*'-top-\[68px\]'/);

    // Purely cosmetic: zero step or point advantage for every frame
    for (const frameId of [
      'frame_brass_ledger',
      'frame_emerald_folio',
      'frame_royal_edition',
    ] as const) {
      const resolved = resolveTrailPawnCosmetics({
        isCurrentUser: true,
        contextFrameId: frameId,
      });
      assert.equal(resolved.frameId, frameId);
      assert.equal(resolved.extraStepsBonus, 0);
      assert.equal(resolved.extraPointsBonus, 0);
    }
  });

  it('renders all 7 magic-school inspired accessories with crisp #231B15 outlines and calibrated placement across all 6 mascots', () => {
    const pawns = ['owl', 'fox', 'cat', 'frog', 'wolf', 'turtle'] as const;
    const magicAccessories = [
      { id: 'acc_glasses_round_scholar', placement: 'eyes' },
      { id: 'acc_tie_house_burgundy_gold', placement: 'bust' },
      { id: 'acc_tie_house_emerald_silver', placement: 'bust' },
      { id: 'acc_tie_house_sapphire_bronze', placement: 'bust' },
      { id: 'acc_tie_house_amber_obsidian', placement: 'bust' },
      { id: 'acc_scarf_academy_striped', placement: 'bust' },
      { id: 'acc_hat_apprentice', placement: 'head' },
    ] as const;

    // Every mascot has valid non-overlapping eye and crown calibrations
    for (const pawnId of pawns) {
      const eyeCal = getAccessoryEyesCalibration(pawnId);
      assert.ok(eyeCal.leftCx < 50 && eyeCal.rightCx > 50);
      assert.ok(eyeCal.leftCx + eyeCal.radius < eyeCal.rightCx - eyeCal.radius);
      assert.ok(eyeCal.radius >= 5 && eyeCal.radius <= 9);

      const headCal = getAccessoryHeadCalibration(pawnId);
      assert.equal(headCal.cx, 50);
      assert.ok(headCal.brimY >= 15 && headCal.brimY <= 25);
      assert.ok(headCal.scale >= 0.5 && headCal.scale <= 0.85);
    }

    for (const acc of magicAccessories) {
      assert.equal(getAccessoryPlacement(acc.id), acc.placement);

      // Standalone 32x32 glyph renders cleanly with #231B15 outline
      const glyphHtml = renderToStaticMarkup(
        React.createElement(MascotAccessoryGlyph, { accessoryId: acc.id })
      );
      assert.match(glyphHtml, /viewBox="0 0 32 32"/);
      assert.match(glyphHtml, /stroke="#231B15"/);

      // Trail resolution grants strictly zero steps and zero points
      const trailResolved = resolveTrailPawnCosmetics({
        isCurrentUser: true,
        contextAccessoryId: acc.id,
      });
      assert.equal(trailResolved.accessoryId, acc.id);
      assert.equal(trailResolved.extraStepsBonus, 0);
      assert.equal(trailResolved.extraPointsBonus, 0);

      // Overlay renders cleanly on every mascot without clipPath ID collisions
      for (const pawnId of pawns) {
        const html = renderToStaticMarkup(
          React.createElement(MascotBustAccessoryOverlay, {
            pawnId,
            accessoryId: acc.id,
            compact: true,
          })
        );
        assert.match(html, /data-testid="mascot-bust-accessory-overlay"/);
        assert.match(html, new RegExp(`data-accessory-id="${acc.id}"`));
        assert.match(html, new RegExp(`data-accessory-placement="${acc.placement}"`));
        assert.match(html, /stroke="#231B15"/);
        assert.equal(html.includes('<clipPath'), false);
      }
    }

    // Current-user avatars in Friends feed and Club creation/invite previews propagate isCurrentUser
    const friendFeedSrc = readSrc('src/components/friends/FriendFeedCard.tsx');
    const clubSrc = readSrc('src/components/ClubView.tsx');
    assert.match(friendFeedSrc, /isCurrentUser=\{isOwnEvent\}/);
    assert.match(clubSrc, /<PawnAvatar pawnId=\{profile\.pawnId\} size="sm" isCurrentUser=\{true\} \/>/);
  });
});
