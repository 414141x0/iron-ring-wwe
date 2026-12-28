import './style.css';
import * as THREE from 'three/webgpu';
import { createArenaRenderer } from './graphics/Renderer';
import { CombatEngine, CombatUISnapshot, Difficulty } from './game/CombatEngine';
import { OpponentId } from './entities/WrestlerBuilder';
import { SoundEngine } from './audio/SoundEngine';

function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const menuGpuStatus = document.getElementById('menu-gpu-status')!;
  const rendererBadge = document.getElementById('renderer-badge')!;
  const fpsBadge = document.getElementById('fps-badge')!;
  const matchTimer = document.getElementById('match-timer')!;

  const broadcastBug = document.getElementById('broadcast-bug')!;
  const oppHud = document.getElementById('opponent-hud')!;
  const playerHud = document.getElementById('player-hud')!;
  const centerPrompts = document.getElementById('center-prompts')!;
  const controlsBar = document.getElementById('controls-bar')!;
  const commentaryBox = document.getElementById('commentary-box')!;

  const oppNameEl = document.getElementById('opp-name')!;
  const oppStyleEl = document.getElementById('opp-style-tag')!;
  const oppHpFill = document.getElementById('opp-hp-fill') as HTMLElement;
  const oppHpLag = document.getElementById('opp-hp-lag') as HTMLElement;
  const oppStaminaFill = document.getElementById('opp-stamina-fill') as HTMLElement;
  const oppMomFill = document.getElementById('opp-momentum-fill') as HTMLElement;
  const oppStatePill = document.getElementById('opp-state-pill')!;

  const playerHpFill = document.getElementById('player-hp-fill') as HTMLElement;
  const playerHpLag = document.getElementById('player-hp-lag') as HTMLElement;
  const playerStaminaFill = document.getElementById('player-stamina-fill') as HTMLElement;
  const playerMomFill = document.getElementById('player-momentum-fill') as HTMLElement;
  const matchStarsEl = document.getElementById('match-stars')!;
  const finisherBanner = document.getElementById('finisher-ready-banner')!;

  const reversalPrompt = document.getElementById('reversal-prompt')!;
  const contextPrompt = document.getElementById('context-prompt')!;
  const contextKey = document.getElementById('context-key')!;
  const contextLabel = document.getElementById('context-label')!;
  const grappleWheel = document.getElementById('grapple-wheel')!;
  const moveCallout = document.getElementById('move-callout')!;
  const pinOverlay = document.getElementById('pin-overlay')!;
  const pinCountNum = document.getElementById('pin-count-num')!;
  const pinStatusText = document.getElementById('pin-status-text')!;
  const kickoutPanel = document.getElementById('kickout-panel')!;
  const kickoutZone = document.getElementById('kickout-zone') as HTMLElement;
  const kickoutCursor = document.getElementById('kickout-cursor') as HTMLElement;
  const commentaryText = document.getElementById('commentary-text')!;

  const damageFlash = document.getElementById('damage-flash') as HTMLElement;
  const reversalFlash = document.getElementById('reversal-flash') as HTMLElement;

  const startOverlay = document.getElementById('start-overlay')!;
  const resultOverlay = document.getElementById('result-overlay')!;
  const helpModal = document.getElementById('help-modal')!;

  const resultKicker = document.getElementById('result-kicker')!;
  const resultTitle = document.getElementById('result-title')!;
  const resultRating = document.getElementById('result-rating')!;
  const statTime = document.getElementById('stat-time')!;
  const statStrikes = document.getElementById('stat-strikes')!;
  const statSlams = document.getElementById('stat-slams')!;
  const statReversals = document.getElementById('stat-reversals')!;

  // 1. Setup Three.js WebGPU Scene & Camera
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.06, 120);

  const rendererCtx = await createArenaRenderer(canvas, scene, camera);
  menuGpuStatus.textContent = `ENGINE: THREE.JS ${rendererCtx.backendLabel}`;
  rendererBadge.textContent = rendererCtx.backendLabel;

  // 2. Setup Sound & Wrestling Combat Engine
  const sound = new SoundEngine();
  const engine = new CombatEngine(scene, camera, sound);
  engine.returnToMenu();

  let damageFlashTimer = 0;
  let reversalFlashTimer = 0;

  engine.onDamageFlash = (strength) => {
    damageFlashTimer = Math.max(damageFlashTimer, 0.28 * strength);
    damageFlash.style.opacity = String(Math.min(1, strength));
  };
  engine.onReversalFlash = () => {
    reversalFlashTimer = 0.32;
    reversalFlash.style.opacity = '0.95';
  };

  // 3. Roster & Difficulty Selection
  let selectedOpponent: OpponentId = 'titan';
  let selectedDifficulty: Difficulty = 'mainevent';

  document.querySelectorAll<HTMLButtonElement>('#opponent-roster .roster-card').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('#opponent-roster .roster-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      selectedOpponent = (card.dataset.opponent as OpponentId) || 'titan';
      engine.spawnOpponent(selectedOpponent);
      engine.opponent.setPose('taunt');
    });
  });

  document.querySelectorAll<HTMLButtonElement>('#difficulty-selector .diff-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#difficulty-selector .diff-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedDifficulty = (btn.dataset.diff as Difficulty) || 'mainevent';
      engine.setDifficulty(selectedDifficulty);
    });
  });

  let helpOpen = false;
  let resultShown = false;

  const setHudVisible = (visible: boolean) => {
    const els = [broadcastBug, oppHud, playerHud, centerPrompts, controlsBar, commentaryBox];
    for (const el of els) {
      el.classList.toggle('hud-hidden', !visible);
    }
  };

  const launchMatch = () => {
    resultShown = false;
    helpOpen = false;
    helpModal.classList.add('hidden');
    startOverlay.classList.add('hidden');
    resultOverlay.classList.add('hidden');
    setHudVisible(true);
    engine.startMatch(selectedOpponent, selectedDifficulty);
  };

  document.getElementById('btn-start-match')!.addEventListener('click', launchMatch);
  document.getElementById('btn-rematch')!.addEventListener('click', launchMatch);
  document.getElementById('btn-change-opp')!.addEventListener('click', () => {
    resultOverlay.classList.add('hidden');
    startOverlay.classList.remove('hidden');
    setHudVisible(false);
    engine.returnToMenu();
  });

  const toggleHelp = () => {
    if (engine.phase === 'menu' || engine.phase === 'victory' || engine.phase === 'defeat') return;
    helpOpen = !helpOpen;
    helpModal.classList.toggle('hidden', !helpOpen);
    if (helpOpen && document.pointerLockElement) {
      document.exitPointerLock();
    }
  };

  document.getElementById('btn-toggle-help')!.addEventListener('click', toggleHelp);
  document.getElementById('btn-close-help')!.addEventListener('click', toggleHelp);

  const muteBtn = document.getElementById('btn-toggle-mute')!;
  muteBtn.addEventListener('click', () => {
    sound.unlock();
    const nextMuted = !sound.isMuted();
    sound.setMuted(nextMuted);
    muteBtn.textContent = nextMuted ? 'Audio: OFF' : 'Audio: ON';
  });

  document.getElementById('btn-pause')!.addEventListener('click', () => {
    if (document.pointerLockElement) document.exitPointerLock();
    helpOpen = false;
    helpModal.classList.add('hidden');
    resultOverlay.classList.add('hidden');
    startOverlay.classList.remove('hidden');
    setHudVisible(false);
    engine.returnToMenu();
  });

  // 4. Keyboard & Mouse Bindings (Pointer Lock optional, never required!)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') {
      toggleHelp();
      return;
    }
    if (e.code === 'Escape' && helpOpen) {
      toggleHelp();
      return;
    }
    if (helpOpen) return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    engine.onKeyDown(e.code);
  });

  window.addEventListener('keyup', (e) => {
    engine.onKeyUp(e.code);
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (e) => {
    if (helpOpen) return;
    if (engine.phase === 'fighting' || engine.phase === 'player_pinned') {
      engine.onMouseDown(e.button);
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (helpOpen) return;
    if (document.pointerLockElement === canvas || e.buttons !== 0) {
      engine.onMouseMove(e.movementX, e.movementY);
    }
  });

  // Double-click canvas during match if player wants full FPS pointer lock freelook
  canvas.addEventListener('dblclick', () => {
    if (engine.phase === 'fighting' && !helpOpen && canvas.requestPointerLock) {
      try {
        canvas.requestPointerLock();
      } catch {
        // Optional pointer lock may be blocked in embedded iframes; game plays smoothly without it
      }
    }
  });

  window.addEventListener('resize', () => {
    rendererCtx.resize(window.innerWidth, window.innerHeight);
  });

  // 5. Render HUD Sync Function
  const updateHUD = (snap: CombatUISnapshot) => {
    if (snap.phase === 'menu') return;

    matchTimer.textContent = formatClock(snap.matchSeconds);
    oppNameEl.textContent = snap.oppName;
    oppStyleEl.textContent = snap.oppStyle;
    oppStatePill.textContent = snap.oppStateText;

    const oppPct = `${Math.max(0, (snap.oppHp / snap.oppMaxHp) * 100).toFixed(1)}%`;
    oppHpFill.style.width = oppPct;
    oppHpLag.style.width = oppPct;
    oppStaminaFill.style.width = `${snap.oppStamina.toFixed(0)}%`;
    oppMomFill.style.width = `${snap.oppMomentum.toFixed(0)}%`;

    const pPct = `${Math.max(0, (snap.playerHp / snap.playerMaxHp) * 100).toFixed(1)}%`;
    playerHpFill.style.width = pPct;
    playerHpLag.style.width = pPct;
    playerStaminaFill.style.width = `${snap.playerStamina.toFixed(0)}%`;
    playerMomFill.style.width = `${snap.playerMomentum.toFixed(0)}%`;

    matchStarsEl.textContent = `★ ${snap.starRating.toFixed(1)}`;
    finisherBanner.classList.toggle('hidden', !snap.finisherReady || snap.phase !== 'fighting');

    reversalPrompt.classList.toggle('hidden', !snap.showReversalPrompt);
    grappleWheel.classList.toggle('hidden', !snap.inGrapple);

    if (snap.contextPrompt) {
      contextPrompt.classList.remove('hidden');
      contextKey.textContent = snap.contextPrompt.key;
      contextLabel.textContent = snap.contextPrompt.label;
    } else {
      contextPrompt.classList.add('hidden');
    }

    if (snap.calloutText) {
      moveCallout.classList.remove('hidden', 'callout-gold', 'callout-red', 'callout-white');
      moveCallout.classList.add(`callout-${snap.calloutAccent}`);
      moveCallout.textContent = snap.calloutText;
    } else {
      moveCallout.classList.add('hidden');
    }

    if (snap.pinActive) {
      pinOverlay.classList.remove('hidden');
      pinCountNum.textContent = snap.pinCount > 0 ? String(snap.pinCount) : 'PIN';
      pinStatusText.textContent = snap.pinLabel;
    } else {
      pinOverlay.classList.add('hidden');
    }

    if (snap.kickoutActive) {
      kickoutPanel.classList.remove('hidden');
      kickoutZone.style.left = `${snap.kickoutZoneStart * 100}%`;
      kickoutZone.style.width = `${snap.kickoutZoneWidth * 100}%`;
      kickoutCursor.style.left = `${snap.kickoutCursor * 100}%`;
    } else {
      kickoutPanel.classList.add('hidden');
    }

    commentaryText.textContent = snap.commentaryText;

    // Show Victory / Defeat Match Rating Screen
    if ((snap.phase === 'victory' || snap.phase === 'defeat') && !resultShown) {
      resultShown = true;
      if (document.pointerLockElement) document.exitPointerLock();
      setHudVisible(false);
      resultOverlay.classList.remove('hidden');
      const isWin = snap.phase === 'victory';
      resultKicker.textContent = isWin ? 'OFFICIAL DECISION — WINNER BY PINFALL (1-2-3)' : 'OFFICIAL DECISION — PINNED AT 3';
      resultTitle.textContent = isWin ? 'NEW CHAMPION!' : `${snap.oppName} WINS`;

      const fullStars = Math.round(snap.stats.starRating);
      const starIcons = '★'.repeat(fullStars) + '☆'.repeat(Math.max(0, 5 - fullStars));
      resultRating.textContent = `${starIcons} ${snap.stats.starRating.toFixed(1)} MATCH RATING`;

      statTime.textContent = formatClock(snap.stats.elapsedSec);
      statStrikes.textContent = String(snap.stats.strikesLanded);
      statSlams.textContent = String(snap.stats.slamsAndWhips);
      statReversals.textContent = String(snap.stats.reversals);
    }
  };

  // 6. Main 60+ FPS Animation Loop
  let lastNow = performance.now();
  let elapsed = 0;
  let fpsAccum = 0;
  let fpsFrames = 0;

  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;

    if (!helpOpen) {
      elapsed += dt;
      const snap = engine.update(dt, elapsed, rendererCtx.postFX);
      updateHUD(snap);

      if (damageFlashTimer > 0) {
        damageFlashTimer -= dt;
        if (damageFlashTimer <= 0) damageFlash.style.opacity = '0';
      }
      if (reversalFlashTimer > 0) {
        reversalFlashTimer -= dt;
        if (reversalFlashTimer <= 0) reversalFlash.style.opacity = '0';
      }
    }

    rendererCtx.render();

    fpsAccum += dt;
    fpsFrames++;
    if (fpsAccum >= 0.45) {
      fpsBadge.textContent = `${Math.round(fpsFrames / fpsAccum)} FPS`;
      fpsAccum = 0;
      fpsFrames = 0;
    }
  };

  requestAnimationFrame(tick);
}

bootstrap().catch((err) => {
  console.error('Failed to bootstrap IRON RING:', err);
  const status = document.getElementById('menu-gpu-status');
  if (status) status.textContent = 'RENDER ERROR — CHECK CONSOLE';
});
