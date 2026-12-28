import * as THREE from 'three/webgpu';
import { ArenaScene, RING_INNER_HALF } from '../graphics/ArenaBuilder';
import { PostFXUniforms } from '../graphics/Renderer';
import {
  OPPONENT_PROFILES,
  OpponentId,
  WrestlerCharacter,
} from '../entities/WrestlerBuilder';
import { FirstPersonRig } from '../entities/FirstPersonRig';
import { SoundEngine } from '../audio/SoundEngine';

export type Difficulty = 'rookie' | 'mainevent' | 'legend';
export type MatchPhase = 'menu' | 'fighting' | 'finisher_cinematic' | 'pinning_opp' | 'player_pinned' | 'victory' | 'defeat';

export interface MatchStats {
  elapsedSec: number;
  strikesLanded: number;
  slamsAndWhips: number;
  reversals: number;
  nearFalls: number;
  starRating: number;
}

export interface CombatUISnapshot {
  phase: MatchPhase;
  playerHp: number;
  playerMaxHp: number;
  playerStamina: number;
  playerMomentum: number;
  oppName: string;
  oppStyle: string;
  oppHp: number;
  oppMaxHp: number;
  oppStamina: number;
  oppMomentum: number;
  oppStateText: string;
  matchSeconds: number;
  starRating: number;
  finisherReady: boolean;
  showReversalPrompt: boolean;
  contextPrompt: { key: string; label: string } | null;
  inGrapple: boolean;
  pinActive: boolean;
  pinCount: number;
  pinLabel: string;
  kickoutActive: boolean;
  kickoutCursor: number; // 0..1
  kickoutZoneStart: number; // 0..1
  kickoutZoneWidth: number; // 0..1
  calloutText: string;
  calloutAccent: 'gold' | 'red' | 'white';
  commentaryText: string;
  stats: MatchStats;
}

interface SweatParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  isSpark: boolean;
}

type OppAIState =
  | 'approach'
  | 'circle'
  | 'block'
  | 'windup_jab'
  | 'strike_jab'
  | 'windup_heavy'
  | 'strike_heavy'
  | 'windup_grapple'
  | 'recover'
  | 'hitstun'
  | 'stunned'
  | 'grappled'
  | 'whipped_to_rope'
  | 'whip_rebound'
  | 'slammed_air'
  | 'downed'
  | 'pinned'
  | 'pinning_player'
  | 'victory';

const EYE_HEIGHT = 1.66;

export class CombatEngine {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly arena: ArenaScene;
  public readonly fpRig: FirstPersonRig;
  public readonly sound: SoundEngine;

  public opponent!: WrestlerCharacter;
  private opponentId: OpponentId = 'titan';
  private difficulty: Difficulty = 'mainevent';

  public phase: MatchPhase = 'menu';

  // Player state
  private playerPos = new THREE.Vector3(0, 0, 1.85);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0; // 0 faces -Z (toward opponent & Titantron)
  private playerPitch = -0.05;
  private lookOffsetYaw = 0;
  private lookOffsetPitch = 0;
  private playerHp = 100;
  private readonly playerMaxHp = 100;
  private playerStamina = 100;
  private playerMomentum = 0; // 0..100
  private playerBlocking = false;
  private playerAttackLock = 0;
  private playerDodgeTimer = 0;
  private playerDodgeDir = new THREE.Vector3();
  private comboStep = 0;
  private comboWindow = 0;
  private pendingStrike: {
    timer: number;
    type: 'jab' | 'cross' | 'chop' | 'heavy' | 'running_lariat';
  } | null = null;
  private inGrapple = false;
  private grappleTimer = 0;
  private grappleGrace = 0;

  // Opponent state
  private oppPos = new THREE.Vector3(0, 0, -1.65);
  private oppVel = new THREE.Vector3();
  private oppYaw = 0;
  private oppHp = 125;
  private oppMaxHp = 125;
  private oppStamina = 100;
  private oppMomentum = 0;
  private oppState: OppAIState = 'approach';
  private oppStateTimer = 0;
  private oppAttackHitApplied = false;
  private oppCircleDir = 1;
  private whipDir = new THREE.Vector3();
  private whipRopeSide: 'north' | 'south' | 'east' | 'west' = 'north';

  // Reversal window
  private reversalWindowTimer = 0;
  private reversalCooldown = 0;

  // Finisher & Slam cinematics
  private finisherTimer = 0;
  private finisherSlamDone = false;
  private slamCinematicTimer = 0;
  private slamImpactDone = false;

  // Pinfall & Kickout minigame state
  private pinTimer = 0;
  private pinLastCount = 0;
  private oppKickoutTarget = 3.2; // > 3.0 means opponent stays down for 3-count!
  private kickoutCursor = 0;
  private kickoutDir = 1;
  private kickoutZoneStart = 0.36;
  private kickoutZoneWidth = 0.24;

  // Camera juice & hit-stop
  private hitStopTimer = 0;
  private slowMoTimer = 0;
  private shakeIntensity = 0;
  private camRoll = 0;
  private camKickPitch = 0;
  private camKickYaw = 0;
  private targetFov = 68;
  private menuOrbitAngle = 0.45;

  // TSL PostFX intensities (synced to renderer uniforms)
  private fxAberration = 0;
  private fxDamage = 0;
  private fxAdrenaline = 0;
  private fxStun = 0;

  // Input states
  private keys = new Set<string>();
  private commentaryText = 'The bell rings! First-person championship action is underway!';
  private calloutText = '';
  private calloutAccent: 'gold' | 'red' | 'white' = 'gold';
  private calloutTimer = 0;

  // Match analytics & Star Rating
  private matchSeconds = 0;
  private strikesLanded = 0;
  private slamsAndWhips = 0;
  private reversalsCount = 0;
  private nearFallsCount = 0;
  private starPoints = 15; // maps to 1.0..5.0 stars

  // Sweat & Spark 3D Impact Particles
  private sweatMesh!: THREE.InstancedMesh;
  private sparkMesh!: THREE.InstancedMesh;
  private particles: SweatParticle[] = [];
  private readonly maxParticles = 140;
  private readonly dummy = new THREE.Object3D();

  // Callbacks to trigger CSS flashes cleanly
  public onDamageFlash?: (strength: number) => void;
  public onReversalFlash?: () => void;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sound: SoundEngine) {
    this.scene = scene;
    this.camera = camera;
    this.sound = sound;

    this.arena = new ArenaScene(scene);
    this.scene.add(this.camera);
    this.fpRig = new FirstPersonRig(this.camera);

    this.initImpactParticles();
    this.spawnOpponent('titan');
  }

  private initImpactParticles(): void {
    const sweatGeo = new THREE.SphereGeometry(0.015, 6, 5);
    const sweatMat = new THREE.MeshStandardNodeMaterial({
      color: '#e2f1ff',
      roughness: 0.1,
      metalness: 0.2,
      emissive: new THREE.Color('#b8dcff'),
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.88,
    });
    this.sweatMesh = new THREE.InstancedMesh(sweatGeo, sweatMat, this.maxParticles);

    const sparkGeo = new THREE.OctahedronGeometry(0.025, 0);
    const sparkMat = new THREE.MeshBasicNodeMaterial({
      color: '#ffd166',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, this.maxParticles);

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
        isSpark: false,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.sweatMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.scene.add(this.sweatMesh);
    this.scene.add(this.sparkMesh);
  }

  public spawnImpactBurst(origin: THREE.Vector3, count: number, withSparks = false): void {
    let spawned = 0;
    for (let i = 0; i < this.maxParticles && spawned < count; i++) {
      const p = this.particles[i];
      if (p.life <= 0) {
        p.pos.copy(origin);
        p.pos.x += (Math.random() - 0.5) * 0.18;
        p.pos.y += (Math.random() - 0.5) * 0.18;
        p.pos.z += (Math.random() - 0.5) * 0.18;
        p.vel.set(
          (Math.random() - 0.5) * 4.4,
          1.2 + Math.random() * 2.8,
          (Math.random() - 0.5) * 4.4
        );
        p.maxLife = 0.28 + Math.random() * 0.35;
        p.life = p.maxLife;
        p.isSpark = withSparks && spawned % 2 === 0;
        spawned++;
      }
    }
  }

  public spawnOpponent(id: OpponentId): void {
    if (this.opponent) {
      this.scene.remove(this.opponent.root);
    }
    this.opponentId = id;
    const profile = OPPONENT_PROFILES[id];
    this.opponent = new WrestlerCharacter(profile);
    this.opponent.root.position.copy(this.oppPos);
    this.scene.add(this.opponent.root);
    this.arena.ledController.setBanner(
      profile.name,
      `${profile.alias} • ${profile.styleTag}`,
      profile.id === 'luchador' ? '#c81e1e' : '#dc2626',
      profile.accentColor
    );
  }

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
  }

  public startMatch(oppId?: OpponentId, diff?: Difficulty): void {
    if (oppId) this.spawnOpponent(oppId);
    if (diff) this.difficulty = diff;

    this.sound.unlock();
    const profile = this.opponent.profile;
    const diffMult = this.difficulty === 'rookie' ? 0.85 : this.difficulty === 'legend' ? 1.18 : 1.0;

    this.phase = 'fighting';
    this.fpRig.setVisible(true);
    this.fpRig.playAction('idle', 0.1);

    this.playerPos.set(0, 0, 1.85);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = 0;
    this.playerPitch = -0.05;
    this.lookOffsetYaw = 0;
    this.lookOffsetPitch = 0;
    this.playerHp = this.playerMaxHp;
    this.playerStamina = 100;
    this.playerMomentum = 15;
    this.playerBlocking = false;
    this.playerAttackLock = 0;
    this.pendingStrike = null;
    this.inGrapple = false;
    this.grappleTimer = 0;
    this.comboStep = 0;

    this.oppPos.set(0, 0, -1.75);
    this.oppVel.set(0, 0, 0);
    this.oppYaw = 0;
    this.oppMaxHp = Math.round(profile.maxHp * diffMult);
    this.oppHp = this.oppMaxHp;
    this.oppStamina = 100;
    this.oppMomentum = 0;
    this.oppState = 'approach';
    this.oppStateTimer = 0.9;
    this.oppAttackHitApplied = false;
    this.opponent.setPose('idle');
    this.opponent.setCondition(0.2, 0);

    this.reversalWindowTimer = 0;
    this.reversalCooldown = 0;
    this.finisherTimer = 0;
    this.slamCinematicTimer = 0;
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.shakeIntensity = 0;
    this.fxAberration = 0;
    this.fxDamage = 0;
    this.fxAdrenaline = 0;
    this.fxStun = 0;

    this.matchSeconds = 0;
    this.strikesLanded = 0;
    this.slamsAndWhips = 0;
    this.reversalsCount = 0;
    this.nearFallsCount = 0;
    this.starPoints = 15;

    this.arena.setLightingMood('normal');
    this.arena.ledController.setBanner('FIGHT!', `${profile.name} VS CHALLENGER`, '#dc2626', '#e5b84b');
    this.arena.triggerStagePyro(90);
    this.sound.playRingBell(1);
    this.sound.playPyroBoom();
    this.setCommentary(`DING! DING! ${profile.name} ${profile.alias} steps up — touch gloves or unload!`);
    this.triggerCallout('MAIN EVENT!', 'gold', 1.4);
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.inGrapple = false;
    this.pendingStrike = null;
    this.fpRig.setVisible(false);
    this.oppPos.set(0, 0, -0.4);
    this.opponent.root.position.copy(this.oppPos);
    this.opponent.root.rotation.set(0, 0, 0);
    this.opponent.setPose('taunt');
    this.arena.setLightingMood('normal');
  }

  // ---- Input Handlers ----

  public onKeyDown(code: string): void {
    this.keys.add(code);
    if (this.phase === 'menu' || this.phase === 'victory' || this.phase === 'defeat') return;

    this.sound.unlock();

    if (this.phase === 'player_pinned') {
      if (code === 'Space' || code === 'KeyJ') {
        this.attemptPlayerKickout();
      }
      return;
    }

    if (this.phase !== 'fighting') return;

    if (code === 'KeyJ') this.handleLightAttackInput();
    else if (code === 'KeyK') this.handleHeavyAttackInput();
    else if (code === 'KeyE') this.handleGrappleInput();
    else if (code === 'KeyF') this.handleReversalInput();
    else if (code === 'KeyR') this.handleFinisherInput();
    else if (code === 'KeyP') this.handlePinInput();
    else if (code === 'KeyC') this.handleDodgeInput();
    else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      if (this.keys.has('KeyA') || this.keys.has('KeyD')) {
        this.handleDodgeInput();
      }
    }
  }

  public onKeyUp(code: string): void {
    this.keys.delete(code);
  }

  public onMouseDown(button: number): void {
    if (this.phase === 'player_pinned' && button === 0) {
      this.attemptPlayerKickout();
      return;
    }
    if (this.phase !== 'fighting') return;
    this.sound.unlock();
    if (button === 0) this.handleLightAttackInput();
    else if (button === 2) this.handleHeavyAttackInput();
  }

  public onMouseMove(dx: number, dy: number): void {
    if (this.phase !== 'fighting') return;
    this.lookOffsetYaw = THREE.MathUtils.clamp(this.lookOffsetYaw - dx * 0.0022, -0.62, 0.62);
    this.lookOffsetPitch = THREE.MathUtils.clamp(this.lookOffsetPitch - dy * 0.0022, -0.35, 0.35);
  }

  // ---- Combat Actions ----

  private handleLightAttackInput(): void {
    if (this.inGrapple) {
      this.executeGrappleKnee();
      return;
    }
    if (this.playerAttackLock > 0 || this.playerBlocking || this.playerStamina < 8) return;

    this.playerStamina = Math.max(0, this.playerStamina - 9);
    if (this.comboWindow > 0) {
      this.comboStep = (this.comboStep + 1) % 3;
    } else {
      this.comboStep = 0;
    }
    this.comboWindow = 0.72;

    if (this.comboStep === 0) {
      this.playerAttackLock = 0.28;
      this.fpRig.playAction('jab_left', 0.28);
      this.pendingStrike = { timer: 0.09, type: 'jab' };
      this.sound.playWhoosh(1.15);
    } else if (this.comboStep === 1) {
      this.playerAttackLock = 0.32;
      this.fpRig.playAction('cross_right', 0.32);
      this.pendingStrike = { timer: 0.11, type: 'cross' };
      this.sound.playWhoosh(1.0);
    } else {
      // 3rd hit: Classic WWE Knife-Edge Chest Chop!
      this.playerAttackLock = 0.42;
      this.fpRig.playAction('chop_right', 0.42);
      this.pendingStrike = { timer: 0.16, type: 'chop' };
      this.sound.playWhoosh(0.88);
    }
  }

  private handleHeavyAttackInput(): void {
    if (this.inGrapple) {
      this.executeGrappleBodySlam();
      return;
    }
    if (this.playerAttackLock > 0 || this.playerBlocking || this.playerStamina < 16) return;

    const isSprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const isReboundIntercept = this.oppState === 'whip_rebound';

    this.playerStamina = Math.max(0, this.playerStamina - 18);
    this.playerAttackLock = 0.52;
    this.fpRig.playAction('heavy_lariat', 0.52);
    this.sound.playWhoosh(0.72);

    if (isSprinting || isReboundIntercept) {
      // Forward lunge velocity for Running Clothesline!
      const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
      this.playerVel.addScaledVector(fwd, 5.2);
      this.pendingStrike = { timer: 0.19, type: 'running_lariat' };
    } else {
      this.pendingStrike = { timer: 0.22, type: 'heavy' };
    }
  }

  private handleGrappleInput(): void {
    if (this.inGrapple) {
      this.executeIrishWhip();
      return;
    }
    if (this.playerAttackLock > 0 || this.playerStamina < 14) return;
    if (this.oppState === 'downed' || this.oppState === 'slammed_air' || this.oppState === 'whipped_to_rope') {
      return;
    }

    const dist = this.playerPos.distanceTo(this.oppPos);
    if (dist > 2.25) {
      this.triggerCallout('MOVE CLOSER TO GRAPPLE', 'white', 0.8);
      return;
    }

    // Lock into Collar-and-Elbow Tie-Up!
    this.inGrapple = true;
    this.grappleTimer = 2.6;
    this.grappleGrace = 0.18;
    this.playerStamina = Math.max(0, this.playerStamina - 10);
    this.oppState = 'grappled';
    this.oppStateTimer = 2.6;
    this.opponent.setPose('grapple_clinch');
    this.fpRig.playAction('grapple_hold', 2.6);
    this.sound.playBlock();
    this.setCommentary('Collar-and-elbow tie-up! Hit [J] Knee, [K] Power Slam, or [E] Irish Whip!');
  }

  private executeGrappleKnee(): void {
    if (this.grappleGrace > 0) return;
    this.inGrapple = false;
    this.playerAttackLock = 0.36;
    this.fpRig.playAction('grapple_knee', 0.36);
    this.sound.playPunch(true);
    this.applyDamageToOpponent(11, 14, 'hit_gut', 0.85, false);
    this.strikesLanded++;
    this.triggerCallout('CLINCH KNEE LIFT!', 'gold', 1.0);
    this.setCommentary('Brutal knee to the midsection breaks the clinch!');
  }

  private executeGrappleBodySlam(): void {
    if (this.grappleGrace > 0) return;
    this.inGrapple = false;
    this.playerAttackLock = 0.86;
    this.slamCinematicTimer = 0.82;
    this.slamImpactDone = false;
    this.oppState = 'slammed_air';
    this.oppStateTimer = 1.6;
    this.opponent.setPose('lifted');
    this.fpRig.playAction('slam_throw', 0.82);
    this.sound.playWhoosh(0.65);
    this.slamsAndWhips++;
    this.starPoints += 9;
    this.triggerCallout('POWER BODY SLAM!', 'gold', 1.35);
    this.setCommentary('OH! Hoisted high off the mat — WHAT A THUNDEROUS BODY SLAM!');
  }

  private executeIrishWhip(): void {
    if (this.grappleGrace > 0) return;
    this.inGrapple = false;
    this.playerAttackLock = 0.44;
    this.fpRig.playAction('irish_whip', 0.44);
    this.sound.playWhoosh(0.78);

    // Whip opponent straight away from player into the nearest ring rope wall!
    this.whipDir.subVectors(this.oppPos, this.playerPos).setY(0);
    if (this.whipDir.lengthSq() < 0.01) this.whipDir.set(0, 0, -1);
    this.whipDir.normalize();

    this.oppState = 'whipped_to_rope';
    this.oppStateTimer = 1.4;
    this.opponent.setPose('irish_whip_run');
    this.slamsAndWhips++;
    this.starPoints += 7;
    this.playerMomentum = Math.min(100, this.playerMomentum + 12);
    this.triggerCallout('IRISH WHIP!', 'gold', 1.2);
    this.setCommentary('Irish Whip sent hard into the ropes — get ready to hit [K] for a Rebound Clothesline!');
  }

  private handleReversalInput(): void {
    if (this.reversalCooldown > 0) return;

    if (this.reversalWindowTimer > 0) {
      // SUCCESSFUL WWE TIMED REVERSAL!
      this.reversalWindowTimer = 0;
      this.reversalCooldown = 0.85;
      this.playerAttackLock = 0.42;
      this.oppState = 'stunned';
      this.oppStateTimer = 2.4;
      this.oppAttackHitApplied = true;
      this.opponent.setPose('stunned');
      this.opponent.triggerHitFlash();
      this.fpRig.playAction('reversal', 0.42);

      this.reversalsCount++;
      this.starPoints += 12;
      this.playerMomentum = Math.min(100, this.playerMomentum + 28);
      this.playerStamina = Math.min(100, this.playerStamina + 20);
      this.oppHp = Math.max(1, this.oppHp - 8);

      this.hitStopTimer = 0.085;
      this.slowMoTimer = 0.45;
      this.shakeIntensity = 0.45;
      this.fxAberration = 0.85;
      this.spawnImpactBurst(this.getOppChestWorldPos(), 26, true);
      this.sound.playReversal();
      this.onReversalFlash?.();
      this.arena.ledController.setBanner('REVERSAL!', 'INCREDIBLE COUNTER!', '#e5b84b', '#ffffff');
      this.arena.pulseCrowdExcitement(0.95);
      this.triggerCallout('REVERSAL!', 'gold', 1.4);
      this.setCommentary('WHAT A COUNTER! Reversed out of nowhere — the opponent is completely stunned!');
    } else {
      // Missed reversal timing has brief cooldown so spamming F doesn't auto-parry
      this.reversalCooldown = 0.55;
      this.playerStamina = Math.max(0, this.playerStamina - 6);
    }
  }

  private handleFinisherInput(): void {
    if (this.playerMomentum < 100) return;
    if (this.oppState === 'downed') {
      this.triggerCallout('OPPONENT IS DOWN — PRESS [P] TO PIN!', 'white', 1.1);
      return;
    }
    const dist = this.playerPos.distanceTo(this.oppPos);
    if (dist > 2.65) {
      this.triggerCallout('CLOSE IN FOR CHOKESLAM!', 'gold', 0.9);
      return;
    }

    // UNLEASH FIRST-PERSON TITAN CHOKESLAM FINISHER!
    this.inGrapple = false;
    this.pendingStrike = null;
    this.phase = 'finisher_cinematic';
    this.finisherTimer = 0;
    this.finisherSlamDone = false;
    this.playerMomentum = 0;
    this.slamsAndWhips++;
    this.starPoints += 22;

    this.oppState = 'slammed_air';
    this.oppStateTimer = 4.0;
    this.opponent.setPose('grapple_clinch');
    this.fpRig.playAction('finisher_chokeslam', 1.42);
    this.arena.setLightingMood('finisher');
    this.arena.ledController.setBanner('TITAN CHOKESLAM!', 'SIGNATURE FINISHER!', '#f59e0b', '#dc2626');
    this.sound.swellCrowd(1.0, 2.8);
    this.triggerCallout('TITAN CHOKESLAM!', 'gold', 1.8);
    this.setCommentary('BY GOD! HAND AROUND THE THROAT — GOING UP FOR THE TITAN CHOKESLAM!');
  }

  private handlePinInput(): void {
    if (this.oppState !== 'downed') {
      this.triggerCallout('KNOCK OPPONENT DOWN FIRST!', 'white', 0.95);
      return;
    }
    const dist = this.playerPos.distanceTo(this.oppPos);
    if (dist > 2.35) {
      this.triggerCallout('MOVE CLOSER TO COVER!', 'white', 0.9);
      return;
    }

    // Initiate WWE 3-Count Pin Cover!
    this.phase = 'pinning_opp';
    this.pinTimer = 0;
    this.pinLastCount = 0;
    this.oppState = 'pinned';
    this.opponent.setPose('pinned');
    this.fpRig.playAction('pin_cover', 5.0);

    // Determine realistic WWE kickout point based on remaining HP
    const hpRatio = this.oppHp / this.oppMaxHp;
    if (hpRatio <= 0.14) {
      this.oppKickoutTarget = 99; // Clean 1-2-3 pinfall victory!
    } else if (hpRatio <= 0.27) {
      // Dramatic WWE tension: 75% victory, 25% heart-stopping 2.85 near-fall!
      this.oppKickoutTarget = Math.random() < 0.75 ? 99 : 2.78;
    } else if (hpRatio <= 0.45) {
      // Classic near-fall drama at 2.6s!
      this.oppKickoutTarget = 2.45 + Math.random() * 0.35;
    } else {
      // Too fresh — kicks out strongly after 1!
      this.oppKickoutTarget = 1.25 + Math.random() * 0.55;
    }

    this.arena.ledController.setBanner('COVER!', 'HOOKING THE LEG...', '#e5b84b', '#dc2626');
    this.setCommentary('Hooking the leg! Here comes the count from the referee!');
  }

  private handleDodgeInput(): void {
    if (this.playerDodgeTimer > 0 || this.playerStamina < 12 || this.inGrapple) return;
    this.playerStamina = Math.max(0, this.playerStamina - 12);
    this.playerDodgeTimer = 0.26;
    const right = new THREE.Vector3(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));
    const side = this.keys.has('KeyA') ? -1 : this.keys.has('KeyD') ? 1 : Math.random() < 0.5 ? -1 : 1;
    this.playerDodgeDir.copy(right).multiplyScalar(side * 6.4);
    this.camRoll = -side * 0.16;
    this.sound.playWhoosh(1.3);
  }

  private attemptPlayerKickout(): void {
    const inZone =
      this.kickoutCursor >= this.kickoutZoneStart &&
      this.kickoutCursor <= this.kickoutZoneStart + this.kickoutZoneWidth;

    if (inZone) {
      // DRAMATIC KICKOUT!
      this.phase = 'fighting';
      this.playerHp = Math.max(this.playerHp, 26);
      this.playerStamina = 70;
      this.playerMomentum = Math.min(100, this.playerMomentum + 25);
      this.nearFallsCount++;
      this.starPoints += 14;

      // Shove opponent back!
      const push = new THREE.Vector3().subVectors(this.oppPos, this.playerPos).setY(0).normalize();
      this.oppPos.addScaledVector(push, 1.35);
      this.clampToRing(this.oppPos);
      this.oppState = 'recover';
      this.oppStateTimer = 1.1;
      this.opponent.setPose('hit_gut');
      this.fpRig.playAction('reversal', 0.4);
      this.sound.playMatSlam(0.75);
      this.sound.swellCrowd(1.0, 2.2);
      this.shakeIntensity = 0.45;
      this.arena.ledController.setBanner('KICKOUT!', 'STILL ALIVE AT TWO!', '#e5b84b', '#ffffff');
      this.triggerCallout('KICKOUT AT TWO!', 'gold', 1.6);
      this.setCommentary('HE KICKED OUT!! THE CROWD IS ON ITS FEET — THIS MATCH CONTINUES!');
    } else {
      // Missed zone slightly speeds up pin tension
      this.shakeIntensity = 0.2;
      this.sound.playBlock();
    }
  }

  // ---- Main Simulation Tick ----

  public update(dtRaw: number, elapsed: number, postFX: PostFXUniforms): CombatUISnapshot {
    // 1. Hit-stop freeze frames & slow-motion drama
    let dt = Math.min(dtRaw, 0.05);
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      dt *= 0.05;
    } else if (this.slowMoTimer > 0) {
      this.slowMoTimer -= dt;
      dt *= 0.35;
    }

    // 2. Menu showcase camera orbit
    if (this.phase === 'menu') {
      this.menuOrbitAngle += dt * 0.22;
      const r = 4.6;
      this.camera.position.set(
        Math.sin(this.menuOrbitAngle) * r,
        2.15 + Math.sin(elapsed * 0.6) * 0.18,
        Math.cos(this.menuOrbitAngle) * r
      );
      this.camera.lookAt(0, 1.15, -0.4);
      this.opponent.updateAnimation(dt, elapsed, 0);
      this.arena.update(dt, elapsed, this.camera.position);
      this.syncPostFX(dt, postFX);
      return this.buildSnapshot();
    }

    // 3. Victory / Defeat celebration orbit
    if (this.phase === 'victory' || this.phase === 'defeat') {
      this.menuOrbitAngle += dt * 0.35;
      const center = this.phase === 'victory' ? this.playerPos : this.oppPos;
      this.camera.position.set(
        center.x + Math.sin(this.menuOrbitAngle) * 3.4,
        1.95,
        center.z + Math.cos(this.menuOrbitAngle) * 3.4
      );
      this.camera.lookAt(center.x, 1.1, center.z);
      this.opponent.updateAnimation(dt, elapsed, 0);
      this.arena.update(dt, elapsed, this.camera.position);
      this.updateParticles(dt);
      this.syncPostFX(dt, postFX);
      return this.buildSnapshot();
    }

    this.matchSeconds += dt;
    if (this.calloutTimer > 0) this.calloutTimer -= dt;
    if (this.reversalCooldown > 0) this.reversalCooldown -= dt;
    if (this.reversalWindowTimer > 0) this.reversalWindowTimer -= dt;

    // 4. Phase-specific updates
    if (this.phase === 'finisher_cinematic') {
      this.updateFinisherCinematic(dt, elapsed);
    } else if (this.phase === 'pinning_opp') {
      this.updatePinningOpponent(dt, elapsed);
    } else if (this.phase === 'player_pinned') {
      this.updatePlayerPinned(dt, elapsed);
    } else {
      this.updateFighting(dt, elapsed);
    }

    // 5. Update opponent skin sweat & damage flush based on battle progress
    const oppDamageFrac = 1 - this.oppHp / this.oppMaxHp;
    const matchHeat = Math.min(1, this.matchSeconds / 75);
    this.opponent.setCondition(0.22 + matchHeat * 0.5 + oppDamageFrac * 0.35, oppDamageFrac);
    this.fpRig.setSweat(0.25 + matchHeat * 0.45 + (1 - this.playerStamina / 100) * 0.3);

    // 6. Update Arena, Particles, and TSL PostFX
    this.arena.update(dt, elapsed, this.camera.position);
    this.updateParticles(dt);
    this.syncPostFX(dt, postFX);

    return this.buildSnapshot();
  }

  private updateFighting(dt: number, elapsed: number): void {
    // Cooldowns & Stamina recovery
    if (this.playerAttackLock > 0) this.playerAttackLock -= dt;
    if (this.comboWindow > 0) this.comboWindow -= dt;
    if (this.grappleGrace > 0) this.grappleGrace -= dt;

    this.playerBlocking =
      !this.inGrapple &&
      this.playerAttackLock <= 0 &&
      (this.keys.has('Space') || this.keys.has('KeyQ'));
    this.fpRig.setBlocking(this.playerBlocking);

    // Stamina regen
    const regenRate = this.playerBlocking ? 5 : 18;
    if (this.playerAttackLock <= 0) {
      this.playerStamina = Math.min(100, this.playerStamina + regenRate * dt);
    }
    this.oppStamina = Math.min(100, this.oppStamina + 15 * dt);

    // Pending Body Slam cinematic inside fight
    if (this.slamCinematicTimer > 0) {
      this.slamCinematicTimer -= dt;
      const p = 1 - this.slamCinematicTimer / 0.82;
      const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
      this.oppPos.copy(this.playerPos).addScaledVector(fwd, 1.05);
      this.clampToRing(this.oppPos);

      if (p < 0.55) {
        // Lifting opponent upward
        this.opponent.root.position.set(this.oppPos.x, THREE.MathUtils.lerp(0.1, 0.72, p / 0.55), this.oppPos.z);
        this.camKickPitch = THREE.MathUtils.lerp(this.camKickPitch, 0.24, dt * 10);
      } else {
        // Driving down onto the canvas!
        const slamT = (p - 0.55) / 0.45;
        this.opponent.root.position.set(this.oppPos.x, Math.max(0, THREE.MathUtils.lerp(0.72, 0, slamT * 1.4)), this.oppPos.z);
        this.camKickPitch = THREE.MathUtils.lerp(this.camKickPitch, -0.28, dt * 14);
        if (!this.slamImpactDone && slamT > 0.42) {
          this.slamImpactDone = true;
          this.oppState = 'downed';
          this.oppStateTimer = 3.6 + (1 - this.oppHp / this.oppMaxHp) * 2.2;
          this.opponent.setPose('downed');
          this.applyDamageToOpponent(20, 22, 'downed', 1.4, true);
          this.arena.triggerMatSlam(1.25);
          this.sound.playMatSlam(1.15);
          this.hitStopTimer = 0.08;
          this.shakeIntensity = 0.65;
          this.fxAberration = 0.9;
        }
      }
      if (this.slamCinematicTimer <= 0) {
        this.opponent.root.position.y = 0;
      }
    }

    // Active Grapple timer
    if (this.inGrapple) {
      this.grappleTimer -= dt;
      // Hold opponent locked cleanly directly in front of player
      const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
      this.oppPos.copy(this.playerPos).addScaledVector(fwd, 1.08);
      this.clampToRing(this.oppPos);
      if (this.grappleTimer <= 0) {
        // Opponent shoves out of stalemate clinch
        this.inGrapple = false;
        this.oppState = 'recover';
        this.oppStateTimer = 0.5;
        this.sound.playBlock();
        this.setCommentary('Opponent breaks free from the collar-and-elbow lock!');
      }
    }

    // Resolve Player Pending Strike hit detection
    if (this.pendingStrike) {
      this.pendingStrike.timer -= dt;
      if (this.pendingStrike.timer <= 0) {
        const strikeType = this.pendingStrike.type;
        this.pendingStrike = null;
        this.resolvePlayerStrike(strikeType);
      }
    }

    // Player Footwork Movement
    let moveMag = 0;
    if (!this.inGrapple && this.slamCinematicTimer <= 0) {
      const moveInput = new THREE.Vector3();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveInput.z -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveInput.z += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveInput.x -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveInput.x += 1;

      const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && this.playerStamina > 10;
      const baseSpeed = this.playerBlocking ? 1.55 : sprinting ? 4.35 : 2.95;

      if (moveInput.lengthSq() > 0) {
        moveInput.normalize();
        const sinY = Math.sin(this.playerYaw);
        const cosY = Math.cos(this.playerYaw);
        const worldMoveX = moveInput.x * cosY + moveInput.z * sinY;
        const worldMoveZ = -moveInput.x * sinY + moveInput.z * cosY;
        this.playerPos.x += worldMoveX * baseSpeed * dt;
        this.playerPos.z += worldMoveZ * baseSpeed * dt;
        moveMag = sprinting ? 1.35 : 1.0;
        if (sprinting) this.playerStamina = Math.max(0, this.playerStamina - 10 * dt);
      }

      if (this.playerDodgeTimer > 0) {
        this.playerDodgeTimer -= dt;
        this.playerPos.addScaledVector(this.playerDodgeDir, dt);
      }

      // Apply lunge / knockback velocity decay
      this.playerPos.addScaledVector(this.playerVel, dt);
      this.playerVel.multiplyScalar(Math.exp(-8.5 * dt));

      this.clampToRing(this.playerPos, true);
    }

    // Update Opponent AI & Physics
    if (this.slamCinematicTimer <= 0) {
      this.updateOpponentAI(dt, elapsed);
    }

    // Prevent fighter overlap collision
    if (!this.inGrapple && this.oppState !== 'downed' && this.oppState !== 'slammed_air') {
      const sep = new THREE.Vector3().subVectors(this.playerPos, this.oppPos).setY(0);
      const dist = sep.length();
      const minDist = 0.92;
      if (dist > 0.001 && dist < minDist) {
        sep.normalize().multiplyScalar((minDist - dist) * 0.5);
        this.playerPos.add(sep);
        this.oppPos.sub(sep);
        this.clampToRing(this.playerPos);
        this.clampToRing(this.oppPos);
      }
    }

    // Soft-lock camera tracking toward opponent + gentle mouse-look offset decay
    const toOpp = new THREE.Vector3().subVectors(this.oppPos, this.playerPos);
    const desiredYaw = Math.atan2(-toOpp.x, -toOpp.z);
    // Smooth shortest-angle interpolation
    let diffYaw = desiredYaw - this.playerYaw;
    while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
    while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
    this.playerYaw += diffYaw * Math.min(1, dt * 6.5);

    // Decay free-look offset softly back toward center while moving/fighting
    this.lookOffsetYaw = THREE.MathUtils.lerp(this.lookOffsetYaw, 0, dt * 2.2);
    this.lookOffsetPitch = THREE.MathUtils.lerp(this.lookOffsetPitch, 0, dt * 2.2);

    // Dynamic eye height + walk bob + camera shake/recoil
    const targetPitch = this.oppState === 'downed' ? -0.36 : -0.05;
    this.playerPitch = THREE.MathUtils.lerp(this.playerPitch, targetPitch, dt * 6);

    const bobY = Math.abs(Math.sin(elapsed * 8.4)) * 0.038 * moveMag;
    const guardDip = this.playerBlocking ? -0.06 : 0;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.6);
    const sx = (Math.random() - 0.5) * 0.14 * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * 0.14 * this.shakeIntensity;

    this.camRoll = THREE.MathUtils.lerp(this.camRoll, 0, dt * 9);
    this.camKickPitch = THREE.MathUtils.lerp(this.camKickPitch, 0, dt * 10);
    this.camKickYaw = THREE.MathUtils.lerp(this.camKickYaw, 0, dt * 10);

    this.camera.position.set(
      this.playerPos.x + sx,
      EYE_HEIGHT + bobY + guardDip + sy,
      this.playerPos.z
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(
      this.playerPitch + this.lookOffsetPitch + this.camKickPitch,
      this.playerYaw + this.lookOffsetYaw + this.camKickYaw,
      this.camRoll
    );

    // Dynamic FOV punch
    this.targetFov = this.playerMomentum >= 100 ? 71 : 68;
    if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, dt * 6);
      this.camera.updateProjectionMatrix();
    }

    // Update Opponent mesh transform & animation
    if (this.slamCinematicTimer <= 0) {
      this.opponent.root.position.set(this.oppPos.x, 0, this.oppPos.z);
    }
    this.opponent.root.rotation.y = this.oppYaw;
    const oppMoveSpeed = this.oppVel.length() / 2.5;
    this.opponent.updateAnimation(dt, elapsed, oppMoveSpeed);

    // Update First-Person Arms Rig
    const fatigue = 1 - this.playerStamina / 100;
    this.fpRig.update(dt, elapsed, moveMag, fatigue);

    // Adrenaline lighting boost when Finisher is charged
    if (this.playerMomentum >= 100) {
      this.fxAdrenaline = THREE.MathUtils.lerp(this.fxAdrenaline, 0.85, dt * 3);
      this.arena.setLightingMood('finisher');
    } else {
      this.fxAdrenaline = THREE.MathUtils.lerp(this.fxAdrenaline, 0, dt * 3);
      this.arena.setLightingMood('normal');
    }
  }

  private resolvePlayerStrike(type: 'jab' | 'cross' | 'chop' | 'heavy' | 'running_lariat'): void {
    const dist = this.playerPos.distanceTo(this.oppPos);
    const reach = type === 'running_lariat' ? 2.5 : type === 'heavy' ? 2.2 : 1.98;
    if (dist > reach || this.oppState === 'downed') return;

    // Facing cone check
    const toOpp = new THREE.Vector3().subVectors(this.oppPos, this.playerPos).setY(0).normalize();
    const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    if (toOpp.dot(fwd) < 0.45) return;

    // Check if opponent is blocking (heavy/running lariat breaks guard!)
    if (this.oppState === 'block' && type !== 'heavy' && type !== 'running_lariat') {
      this.sound.playBlock();
      this.oppStamina = Math.max(0, this.oppStamina - 12);
      this.shakeIntensity = 0.14;
      this.triggerCallout('BLOCKED — USE HEAVY [K]!', 'white', 0.85);
      this.setCommentary(`${this.opponent.profile.name} shells up! Break his guard with a Heavy Lariat [K] or Grapple [E]!`);
      return;
    }

    const isReboundBonus = this.oppState === 'whip_rebound';
    this.strikesLanded++;

    if (type === 'jab') {
      this.sound.playPunch(false);
      this.applyDamageToOpponent(7, 9, 'hit_left', 0.45, false);
      this.camKickYaw = -0.03;
      this.setCommentary(`Crisp left jab snaps ${this.opponent.profile.name}'s head back — keep chaining [J]!`);
    } else if (type === 'cross') {
      this.sound.playPunch(false);
      this.applyDamageToOpponent(9, 11, 'hit_right', 0.55, false);
      this.camKickYaw = 0.04;
      this.setCommentary('Heavy right cross on the jaw! One more [J] for a Knife-Edge Chop!');
    } else if (type === 'chop') {
      // Knife-Edge Chest Chop ("WOOO!")
      this.sound.playChestChop();
      this.applyDamageToOpponent(12, 16, 'hit_gut', 0.8, false);
      this.hitStopTimer = 0.055;
      this.shakeIntensity = 0.35;
      this.starPoints += 5;
      this.triggerCallout('KNIFE-EDGE CHOP! WOOO!', 'gold', 1.15);
      this.setCommentary('ECHOING KNIFE-EDGE CHOP ACROSS THE CHEST! The arena erupts "WOOO!"');
    } else if (type === 'heavy' || type === 'running_lariat') {
      const dmg = isReboundBonus ? 24 : type === 'running_lariat' ? 19 : 15;
      const knockDown = isReboundBonus || type === 'running_lariat' || this.oppState === 'stunned' || this.oppHp - dmg <= 20;
      this.sound.playPunch(true);
      this.hitStopTimer = knockDown ? 0.08 : 0.05;
      this.shakeIntensity = knockDown ? 0.58 : 0.38;
      this.fxAberration = knockDown ? 0.85 : 0.45;
      this.starPoints += isReboundBonus ? 14 : 6;

      if (knockDown) {
        this.oppState = 'downed';
        this.oppStateTimer = 3.5 + (1 - this.oppHp / this.oppMaxHp) * 2.4;
        this.applyDamageToOpponent(dmg, 22, 'downed', 1.35, true);
        this.arena.triggerMatSlam(1.0);
        this.sound.playMatSlam(0.95);
        this.triggerCallout(
          isReboundBonus ? 'REBOUND CLOTHESLINE!!' : 'POWER LARIAT KNOCKDOWN!',
          'gold',
          1.4
        );
        this.setCommentary(
          isReboundBonus
            ? 'CAUGHT RIGHT OFF THE ROPES WITH A DEVASTATING REBOUND CLOTHESLINE!'
            : 'TURNS HIM INSIDE OUT WITH A MASSIVE LARIAT! Press [P] to cover for the pin!'
        );
      } else {
        this.applyDamageToOpponent(dmg, 16, 'hit_right', 0.95, true);
        this.triggerCallout('HEAVY LARIAT!', 'gold', 0.95);
        this.setCommentary(`BOOM! Thunderous right lariat rocks ${this.opponent.profile.name} across the ring!`);
      }
    }
  }

  private applyDamageToOpponent(
    dmg: number,
    momentumGain: number,
    hitPose: 'hit_left' | 'hit_right' | 'hit_gut' | 'downed',
    knockback: number,
    bigSparks: boolean
  ): void {
    this.oppHp = Math.max(0, this.oppHp - dmg);
    this.playerMomentum = Math.min(100, this.playerMomentum + momentumGain);
    this.oppMomentum = Math.min(100, this.oppMomentum + dmg * 0.45);
    this.starPoints += dmg * 0.16;

    this.opponent.triggerHitFlash();
    this.spawnImpactBurst(this.getOppChestWorldPos(), bigSparks ? 28 : 14, bigSparks);

    // Push opponent back along hit direction
    const pushDir = new THREE.Vector3().subVectors(this.oppPos, this.playerPos).setY(0).normalize();
    this.oppVel.addScaledVector(pushDir, knockback * 4.5);

    if (hitPose === 'downed') {
      this.oppState = 'downed';
      this.opponent.setPose('downed');
    } else if (this.oppHp <= 0) {
      // Knock flat on canvas ready for dramatic pinfall!
      this.oppHp = 1; // Keep at 1 until pinned (classic WWE pinfall finish!) or allow second knockdown
      this.oppState = 'downed';
      this.oppStateTimer = 5.8;
      this.opponent.setPose('downed');
      this.arena.triggerMatSlam(1.1);
      this.sound.playMatSlam(1.0);
      this.triggerCallout('HE IS OUT COLD — PRESS [P] TO PIN!', 'gold', 1.8);
      this.setCommentary('THE OPPONENT IS FLAT ON THE CANVAS! Drop down and press [P] for the 1-2-3!');
    } else {
      this.oppState = 'hitstun';
      this.oppStateTimer = 0.36;
      this.opponent.setPose(hitPose);
    }

    if (this.playerMomentum >= 100) {
      this.arena.ledController.setBanner('FINISHER READY!', 'PRESS [R] — TITAN CHOKESLAM', '#f59e0b', '#dc2626');
    }
  }

  // ---- Opponent AI Wrestling Brain ----

  private updateOpponentAI(dt: number, elapsed: number): void {
    const profile = this.opponent.profile;
    const diffAggro = this.difficulty === 'rookie' ? 0.65 : this.difficulty === 'legend' ? 1.32 : 1.0;

    // Apply opponent velocity & check elastic ring ropes!
    this.oppPos.addScaledVector(this.oppVel, dt);
    this.oppVel.multiplyScalar(Math.exp(-7.5 * dt));

    const toPlayer = new THREE.Vector3().subVectors(this.playerPos, this.oppPos).setY(0);
    const dist = toPlayer.length();
    const targetOppYaw = Math.atan2(toPlayer.x, toPlayer.z);

    this.oppStateTimer -= dt;

    // Special Irish Whip Rocket to Ropes -> Elastic Rope Rebound!
    if (this.oppState === 'whipped_to_rope') {
      const speed = 6.2;
      this.oppPos.addScaledVector(this.whipDir, speed * dt);
      this.oppYaw = Math.atan2(this.whipDir.x, this.whipDir.z);

      // Detect rope contact on any of the 4 sides
      const ropeLimit = RING_INNER_HALF + 0.08;
      let hitSide: 'north' | 'south' | 'east' | 'west' | null = null;
      let impactU = 0;
      if (this.oppPos.z <= -ropeLimit) { hitSide = 'north'; impactU = this.oppPos.x / ropeLimit; }
      else if (this.oppPos.z >= ropeLimit) { hitSide = 'south'; impactU = this.oppPos.x / ropeLimit; }
      else if (this.oppPos.x >= ropeLimit) { hitSide = 'east'; impactU = this.oppPos.z / ropeLimit; }
      else if (this.oppPos.x <= -ropeLimit) { hitSide = 'west'; impactU = this.oppPos.z / ropeLimit; }

      if (hitSide || this.oppStateTimer <= 0) {
        this.whipRopeSide = hitSide || 'north';
        this.arena.triggerRopeImpact(this.whipRopeSide, impactU, 1.45);
        this.sound.playRopeBounce();
        this.clampToRing(this.oppPos);
        this.oppState = 'whip_rebound';
        this.oppStateTimer = 1.25;
        this.opponent.setPose('irish_whip_run');
        this.setCommentary('BOUNCED OFF THE ROPES! Hit [K] right now for a Rebound Clothesline!');
      }
      return;
    }

    if (this.oppState === 'whip_rebound') {
      const dirBack = toPlayer.clone().normalize();
      this.oppPos.addScaledVector(dirBack, 5.2 * dt);
      this.oppYaw = Math.atan2(dirBack.x, dirBack.z);
      this.clampToRing(this.oppPos);
      if (dist < 1.35 || this.oppStateTimer <= 0) {
        // If player didn't clothesline them, opponent collides with a running shoulder block!
        this.oppState = 'recover';
        this.oppStateTimer = 0.55;
        if (dist < 1.45) {
          this.applyDamageToPlayer(12, true);
          this.setCommentary('Rebound shoulder tackle knocks you off balance!');
        }
      }
      return;
    }

    this.clampToRing(this.oppPos);

    // Face player except when downed or pinned
    if (this.oppState !== 'downed' && this.oppState !== 'pinned') {
      let dy = targetOppYaw - this.oppYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.oppYaw += dy * Math.min(1, dt * 8.5);
    }

    if (this.oppState === 'grappled') return;

    if (this.oppState === 'downed') {
      if (this.oppStateTimer <= 0) {
        // Opponent rises back to feet (with small recovery HP floor so match continues if you didn't pin!)
        this.oppHp = Math.max(this.oppHp, Math.round(this.oppMaxHp * 0.14));
        this.oppState = 'recover';
        this.oppStateTimer = 0.6;
        this.opponent.setPose('idle');
        this.setCommentary(`${profile.name} climbs back to his feet!`);
      }
      return;
    }

    if (this.oppState === 'stunned') {
      if (this.oppStateTimer <= 0) {
        this.oppState = 'circle';
        this.oppStateTimer = 0.8;
        this.opponent.setPose('idle');
      }
      return;
    }

    if (this.oppState === 'hitstun' || this.oppState === 'recover') {
      if (this.oppStateTimer <= 0) {
        this.chooseNextAIMove(dist, diffAggro);
      }
      return;
    }

    if (this.oppState === 'block') {
      if (this.oppStateTimer <= 0 || dist > 2.6) {
        this.chooseNextAIMove(dist, diffAggro);
      }
      return;
    }

    if (this.oppState === 'approach') {
      this.opponent.setPose('walk', false);
      const dir = toPlayer.clone().normalize();
      this.oppPos.addScaledVector(dir, profile.moveSpeed * dt);
      if (dist < 1.72 || this.oppStateTimer <= 0) {
        this.chooseNextAIMove(dist, diffAggro);
      }
      return;
    }

    if (this.oppState === 'circle') {
      this.opponent.setPose('walk', false);
      const tangent = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize().multiplyScalar(this.oppCircleDir);
      const radial = toPlayer.clone().normalize().multiplyScalar(dist > 2.3 ? 0.55 : dist < 1.55 ? -0.45 : 0);
      const move = tangent.add(radial).normalize();
      this.oppPos.addScaledVector(move, profile.moveSpeed * 0.72 * dt);
      if (this.oppStateTimer <= 0) {
        this.chooseNextAIMove(dist, diffAggro);
      }
      return;
    }

    // ---- Telegraphed Opponent Attacks (with Reversal Windows!) ----

    if (this.oppState === 'windup_jab') {
      if (this.oppStateTimer <= 0) {
        this.oppState = 'strike_jab';
        this.oppStateTimer = 0.28;
        this.oppAttackHitApplied = false;
        this.opponent.setPose('strike_jab');
        this.sound.playWhoosh(1.05);
      }
      return;
    }

    if (this.oppState === 'strike_jab') {
      if (!this.oppAttackHitApplied && this.oppStateTimer < 0.2) {
        this.oppAttackHitApplied = true;
        if (dist < 2.05 && this.playerDodgeTimer <= 0) {
          this.applyDamageToPlayer(Math.round(8 * profile.damageMult), false);
        } else {
          this.triggerCallout('SLIPPED!', 'white', 0.7);
        }
      }
      if (this.oppStateTimer <= 0) {
        this.oppState = 'recover';
        this.oppStateTimer = 0.42;
        this.opponent.setPose('idle');
      }
      return;
    }

    if (this.oppState === 'windup_heavy') {
      // Open crisp [F] REVERSAL window during the big telegraphed haymaker/lariat windup!
      if (this.oppStateTimer <= 0.42 && this.oppStateTimer > 0.04) {
        this.reversalWindowTimer = 0.12;
      }
      if (this.oppStateTimer <= 0) {
        this.oppState = 'strike_heavy';
        this.oppStateTimer = 0.36;
        this.oppAttackHitApplied = false;
        this.opponent.setPose('strike_heavy');
        this.sound.playWhoosh(0.68);
        // Lunge slightly forward
        this.oppVel.addScaledVector(toPlayer.clone().normalize(), 3.8);
      }
      return;
    }

    if (this.oppState === 'strike_heavy') {
      if (!this.oppAttackHitApplied && this.oppStateTimer < 0.26) {
        this.oppAttackHitApplied = true;
        if (dist < 2.35 && this.playerDodgeTimer <= 0) {
          this.applyDamageToPlayer(Math.round(16 * profile.damageMult), true);
        } else {
          this.starPoints += 4;
          this.triggerCallout('DODGED LARIAT!', 'gold', 0.9);
        }
      }
      if (this.oppStateTimer <= 0) {
        this.oppState = 'recover';
        this.oppStateTimer = 0.65;
        this.opponent.setPose('idle');
      }
      return;
    }

    if (this.oppState === 'windup_grapple') {
      if (this.oppStateTimer <= 0.45 && this.oppStateTimer > 0.05) {
        this.reversalWindowTimer = 0.12;
      }
      if (this.oppStateTimer <= 0) {
        if (dist < 2.1 && this.playerDodgeTimer <= 0) {
          // Opponent lands a heavy spinebuster slam on player!
          this.applyDamageToPlayer(Math.round(18 * profile.damageMult), true);
          this.arena.triggerMatSlam(1.1);
          this.sound.playMatSlam(1.0);
          this.setCommentary(`${profile.name} plants you with a spinebuster onto the canvas!`);
        }
        this.oppState = 'recover';
        this.oppStateTimer = 0.72;
        this.opponent.setPose('idle');
      }
    }
  }

  private chooseNextAIMove(dist: number, diffAggro: number): void {
    const profile = this.opponent.profile;
    const roll = Math.random();

    if (dist > 2.25) {
      if (roll < 0.78) {
        this.oppState = 'approach';
        this.oppStateTimer = 1.2;
      } else {
        this.oppState = 'circle';
        this.oppCircleDir = Math.random() < 0.5 ? -1 : 1;
        this.oppStateTimer = 0.9;
      }
      return;
    }

    // In striking range!
    if (roll < profile.blockChance * 0.85) {
      this.oppState = 'block';
      this.oppStateTimer = 0.75 + Math.random() * 0.45;
      this.opponent.setPose('block');
    } else if (roll < profile.blockChance + 0.32 * diffAggro) {
      this.oppState = 'windup_jab';
      this.oppStateTimer = this.difficulty === 'rookie' ? 0.42 : 0.3;
      this.opponent.setPose('windup_jab');
    } else if (roll < profile.blockChance + 0.58 * diffAggro) {
      // Big telegraphed Lariat — prime target for player [F] Reversal!
      this.oppState = 'windup_heavy';
      this.oppStateTimer = this.difficulty === 'rookie' ? 0.65 : this.difficulty === 'legend' ? 0.46 : 0.55;
      this.opponent.setPose('windup_heavy');
    } else if (roll < profile.blockChance + 0.76 * diffAggro) {
      this.oppState = 'windup_grapple';
      this.oppStateTimer = 0.58;
      this.opponent.setPose('windup_grapple');
    } else {
      this.oppState = 'circle';
      this.oppCircleDir = Math.random() < 0.5 ? -1 : 1;
      this.oppStateTimer = 0.75 + Math.random() * 0.45;
    }
  }

  private applyDamageToPlayer(rawDmg: number, isHeavy: boolean): void {
    let dmg = rawDmg;
    if (this.playerBlocking && !isHeavy) {
      dmg = Math.max(1, Math.round(rawDmg * 0.2));
      this.playerStamina = Math.max(0, this.playerStamina - 10);
      this.fpRig.triggerBlockImpact();
      this.sound.playBlock();
      this.shakeIntensity = 0.18;
      return;
    }
    if (this.playerBlocking && isHeavy) {
      dmg = Math.round(rawDmg * 0.45);
      this.playerStamina = Math.max(0, this.playerStamina - 22);
      this.fpRig.triggerBlockImpact();
      this.sound.playPunch(true);
      this.shakeIntensity = 0.42;
      this.triggerCallout('GUARD CRUSHED!', 'red', 0.9);
    } else {
      this.sound.playPunch(isHeavy);
      this.shakeIntensity = isHeavy ? 0.72 : 0.38;
      this.fxAberration = isHeavy ? 1.0 : 0.45;
      this.fxDamage = isHeavy ? 1.0 : 0.55;
      this.camKickPitch = isHeavy ? 0.2 : 0.08;
      this.camKickYaw = (Math.random() < 0.5 ? -1 : 1) * (isHeavy ? 0.22 : 0.1);
      this.camRoll = (Math.random() < 0.5 ? -1 : 1) * (isHeavy ? 0.18 : 0.08);
      this.onDamageFlash?.(isHeavy ? 1.0 : 0.55);
    }

    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.playerMomentum = Math.min(100, this.playerMomentum + dmg * 0.55);

    // Push player back slightly
    const away = new THREE.Vector3().subVectors(this.playerPos, this.oppPos).setY(0).normalize();
    this.playerVel.addScaledVector(away, isHeavy ? 3.8 : 1.8);

    // If Player HP drops to 0 (or heavy hit below 10 HP), Opponent drops for a Pin! (Kickout Mini-Game!)
    if (this.playerHp <= 0) {
      this.startPlayerPinned();
    }
  }

  private startPlayerPinned(): void {
    this.phase = 'player_pinned';
    this.inGrapple = false;
    this.pendingStrike = null;
    this.pinTimer = 0;
    this.pinLastCount = 0;

    // Set interactive kickout zone difficulty
    const zoneW = this.difficulty === 'rookie' ? 0.3 : this.difficulty === 'legend' ? 0.16 : 0.22;
    this.kickoutZoneWidth = zoneW;
    this.kickoutZoneStart = 0.25 + Math.random() * (0.5 - zoneW);
    this.kickoutCursor = 0.05;
    this.kickoutDir = 1;

    this.oppState = 'pinning_player';
    this.opponent.setPose('grapple_clinch');
    this.arena.triggerMatSlam(1.1);
    this.sound.playMatSlam(1.1);
    this.arena.ledController.setBanner('PIN ATTEMPT!', 'HIT SPACE TO KICK OUT!', '#dc2626', '#ffffff');
    this.setCommentary('YOU ARE DOWN! Hit [SPACE] inside the gold timing zone before the count of THREE!');
  }

  // ---- Finisher Cinematic & Pin Loops ----

  private updateFinisherCinematic(dt: number, elapsed: number): void {
    this.finisherTimer += dt;
    const t = this.finisherTimer;
    const fwd = new THREE.Vector3(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    this.oppPos.copy(this.playerPos).addScaledVector(fwd, 1.15);
    this.clampToRing(this.oppPos);
    this.oppYaw = Math.atan2(-fwd.x, -fwd.z);

    if (t < 0.35) {
      // Grab throat & zoom slightly
      this.opponent.setPose('grapple_clinch');
      this.opponent.root.position.set(this.oppPos.x, 0, this.oppPos.z);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 60, dt * 8);
      this.camera.updateProjectionMatrix();
    } else if (t < 0.95) {
      // Hoist opponent high into the overhead spotlight beams!
      const p = (t - 0.35) / 0.6;
      this.opponent.setPose('lifted');
      this.opponent.root.position.set(this.oppPos.x, THREE.MathUtils.lerp(0.05, 0.95, p), this.oppPos.z);
      this.playerPitch = THREE.MathUtils.lerp(this.playerPitch, 0.32, dt * 7);
      this.fxAdrenaline = 1.0;
    } else {
      // SLAM STRAIGHT THROUGH THE RING CANVAS!
      const p = Math.min(1, (t - 0.95) / 0.25);
      this.opponent.root.position.set(this.oppPos.x, THREE.MathUtils.lerp(0.95, 0, p), this.oppPos.z);
      this.playerPitch = THREE.MathUtils.lerp(this.playerPitch, -0.34, dt * 15);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 74, dt * 12);
      this.camera.updateProjectionMatrix();

      if (!this.finisherSlamDone && p > 0.72) {
        this.finisherSlamDone = true;
        this.oppHp = Math.max(1, this.oppHp - 38);
        this.oppState = 'downed';
        this.oppStateTimer = 6.2;
        this.opponent.setPose('downed');
        this.opponent.triggerHitFlash();
        this.arena.triggerMatSlam(1.7);
        this.arena.triggerStagePyro(150);
        this.sound.playMatSlam(1.4);
        this.sound.playPyroBoom();
        this.spawnImpactBurst(this.oppPos.clone().setY(0.35), 48, true);
        this.hitStopTimer = 0.1;
        this.shakeIntensity = 1.1;
        this.fxAberration = 1.25;
        this.triggerCallout('CHOKESLAM! PRESS [P] TO PIN!', 'gold', 2.2);
        this.setCommentary('EARTH-SHATTERING TITAN CHOKESLAM!! COVER HIM WITH [P] RIGHT NOW!');
      }
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.2);
    const sx = (Math.random() - 0.5) * 0.18 * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * 0.18 * this.shakeIntensity;
    this.camera.position.set(this.playerPos.x + sx, EYE_HEIGHT + sy, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);

    this.opponent.root.rotation.y = this.oppYaw;
    this.opponent.updateAnimation(dt, elapsed, 0);
    this.fpRig.update(dt, elapsed, 0, 0.2);

    if (t >= 1.55) {
      this.phase = 'fighting';
      this.arena.setLightingMood('normal');
      this.camera.fov = 68;
      this.camera.updateProjectionMatrix();
    }
  }

  private updatePinningOpponent(dt: number, elapsed: number): void {
    this.pinTimer += dt;

    // Drop First-Person Camera down to canvas level leaning over the pinned opponent!
    const offset = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw)).multiplyScalar(0.82);
    const targetCamPos = new THREE.Vector3(
      this.oppPos.x + offset.x,
      0.72 + Math.sin(elapsed * 5) * 0.015,
      this.oppPos.z + offset.z
    );
    this.camera.position.lerp(targetCamPos, Math.min(1, dt * 8));
    this.camera.lookAt(this.oppPos.x, 0.22, this.oppPos.z);

    this.opponent.updateAnimation(dt, elapsed, 0);
    this.fpRig.update(dt, elapsed, 0, 0.35);

    // Referee Counts: 1 (0.85s), 2 (1.85s), 3 (2.85s)!
    const countTimes = [0.85, 1.85, 2.85];
    for (let i = 0; i < countTimes.length; i++) {
      const c = (i + 1) as 1 | 2 | 3;
      if (this.pinTimer >= countTimes[i] && this.pinLastCount < c) {
        this.pinLastCount = c;
        this.sound.playRefCount(c);
        this.shakeIntensity = 0.28 + c * 0.1;
        this.arena.triggerMatSlam(0.42);
        this.arena.ledController.setBanner(`${c}...`, c === 3 ? 'RING THE BELL!!' : 'REFEREE COUNT', '#e5b84b', '#dc2626');
      }
    }

    // Check dramatic Opponent Kickout before 3!
    if (this.pinTimer >= this.oppKickoutTarget && this.pinLastCount < 3) {
      this.phase = 'fighting';
      this.nearFallsCount++;
      this.starPoints += 14;
      this.oppHp = Math.max(this.oppHp, Math.round(this.oppMaxHp * 0.12));
      this.oppState = 'recover';
      this.oppStateTimer = 0.85;
      this.opponent.setPose('idle');
      this.fpRig.playAction('idle', 0.2);

      // Push player cleanly back onto feet
      const back = new THREE.Vector3(Math.sin(this.playerYaw), 0, Math.cos(this.playerYaw));
      this.playerPos.copy(this.oppPos).addScaledVector(back, 1.75);
      this.clampToRing(this.playerPos);
      this.shakeIntensity = 0.5;
      this.sound.playMatSlam(0.75);
      this.sound.swellCrowd(0.95, 2.0);
      this.arena.ledController.setBanner('KICKOUT!', 'SO CLOSE — 2.9!!', '#dc2626', '#ffffff');
      this.triggerCallout(this.pinLastCount >= 2 ? 'NEAR FALL — 2.9 KICKOUT!' : 'KICKED OUT!', 'red', 1.6);
      this.setCommentary(
        this.pinLastCount >= 2
          ? 'OH! SHOULDER UP AT TWO AND THREE-QUARTERS! Weaken him more or hit a Finisher!'
          : `${this.opponent.profile.name} powers out easily! Wear him down before going for the pin!`
      );
      return;
    }

    // OFFICIAL 3-COUNT VICTORY!
    if (this.pinTimer >= 3.15 && this.pinLastCount >= 3) {
      this.phase = 'victory';
      this.starPoints += 15;
      this.fpRig.setVisible(false);
      this.sound.playRingBell(3);
      this.sound.playPyroBoom();
      this.arena.setLightingMood('victory');
      this.arena.triggerStagePyro(200);
      this.arena.ledController.setBanner('NEW CHAMPION!', 'WINNER BY PINFALL — 1, 2, 3!', '#e5b84b', '#ffffff');
      this.setCommentary('ONE! TWO! THREE! DING! DING! DING! HERE IS YOUR WINNER AND NEW CHAMPION!');
    }
  }

  private updatePlayerPinned(dt: number, elapsed: number): void {
    this.pinTimer += dt;
    this.fxDamage = 0.72;
    this.fxStun = 0.65;

    // Camera flat on mat looking up at stadium truss & opponent leaning down over you!
    this.camera.position.lerp(new THREE.Vector3(this.playerPos.x, 0.28, this.playerPos.z), Math.min(1, dt * 8));
    this.camera.lookAt(this.oppPos.x, 0.92, this.oppPos.z);

    // Move kickout bar cursor smoothly back and forth
    const cursorSpeed = this.difficulty === 'rookie' ? 1.15 : this.difficulty === 'legend' ? 1.85 : 1.48;
    this.kickoutCursor += this.kickoutDir * cursorSpeed * dt;
    if (this.kickoutCursor >= 1) {
      this.kickoutCursor = 1;
      this.kickoutDir = -1;
    } else if (this.kickoutCursor <= 0) {
      this.kickoutCursor = 0;
      this.kickoutDir = 1;
    }

    const countTimes = [0.95, 2.05, 3.15];
    for (let i = 0; i < countTimes.length; i++) {
      const c = (i + 1) as 1 | 2 | 3;
      if (this.pinTimer >= countTimes[i] && this.pinLastCount < c) {
        this.pinLastCount = c;
        this.sound.playRefCount(c);
        this.shakeIntensity = 0.35;
      }
    }

    this.opponent.updateAnimation(dt, elapsed, 0);
    this.fpRig.update(dt, elapsed, 0, 1.0);

    if (this.pinTimer >= 3.45 && this.pinLastCount >= 3) {
      this.phase = 'defeat';
      this.fpRig.setVisible(false);
      this.opponent.setPose('victory');
      this.sound.playRingBell(3);
      this.arena.ledController.setBanner(this.opponent.profile.name, 'WINS BY PINFALL!', '#dc2626', '#e5b84b');
      this.setCommentary(`ONE! TWO! THREE! ${this.opponent.profile.name} takes the victory by pinfall!`);
    }
  }

  // ---- Helpers ----

  private clampToRing(pos: THREE.Vector3, triggerRopeIfBumped = false): void {
    const limit = RING_INNER_HALF;
    if (pos.x > limit) {
      pos.x = limit;
      if (triggerRopeIfBumped && this.playerVel.x > 1.2) {
        this.arena.triggerRopeImpact('east', pos.z / limit, 0.55);
        this.sound.playRopeBounce();
      }
    } else if (pos.x < -limit) {
      pos.x = -limit;
      if (triggerRopeIfBumped && this.playerVel.x < -1.2) {
        this.arena.triggerRopeImpact('west', pos.z / limit, 0.55);
        this.sound.playRopeBounce();
      }
    }

    if (pos.z > limit) {
      pos.z = limit;
      if (triggerRopeIfBumped && this.playerVel.z > 1.2) {
        this.arena.triggerRopeImpact('south', pos.x / limit, 0.55);
        this.sound.playRopeBounce();
      }
    } else if (pos.z < -limit) {
      pos.z = -limit;
      if (triggerRopeIfBumped && this.playerVel.z < -1.2) {
        this.arena.triggerRopeImpact('north', pos.x / limit, 0.55);
        this.sound.playRopeBounce();
      }
    }
  }

  private getOppChestWorldPos(): THREE.Vector3 {
    return new THREE.Vector3(this.oppPos.x, this.oppState === 'downed' ? 0.25 : 1.38, this.oppPos.z);
  }

  private updateParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (p.life > 0) {
        anyActive = true;
        p.life -= dt;
        p.vel.y -= 9.4 * dt;
        p.pos.addScaledVector(p.vel, dt);
        const s = Math.max(0, p.life / p.maxLife);
        this.dummy.position.copy(p.pos);
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        if (p.isSpark) {
          this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
          this.dummy.scale.set(0, 0, 0);
          this.dummy.updateMatrix();
          this.sweatMesh.setMatrixAt(i, this.dummy.matrix);
        } else {
          this.sweatMesh.setMatrixAt(i, this.dummy.matrix);
          this.dummy.scale.set(0, 0, 0);
          this.dummy.updateMatrix();
          this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        }
      } else {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sweatMesh.setMatrixAt(i, this.dummy.matrix);
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    if (anyActive) {
      this.sweatMesh.instanceMatrix.needsUpdate = true;
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private syncPostFX(dt: number, postFX: PostFXUniforms): void {
    this.fxAberration = Math.max(0, this.fxAberration - dt * 2.8);
    this.fxDamage = Math.max(0, this.fxDamage - dt * 1.9);
    const lowHpDesat = this.phase === 'fighting' && this.playerHp < 28 ? (28 - this.playerHp) / 28 : 0;
    this.fxStun = THREE.MathUtils.lerp(this.fxStun, lowHpDesat, dt * 3);

    postFX.impactAberration.value = this.fxAberration * 0.014;
    postFX.damageVignette.value = Math.min(1, this.fxDamage + lowHpDesat * 0.45);
    postFX.adrenalineGlow.value = this.fxAdrenaline;
    postFX.stunDesat.value = this.fxStun;
  }

  private triggerCallout(text: string, accent: 'gold' | 'red' | 'white', duration = 1.2): void {
    this.calloutText = text;
    this.calloutAccent = accent;
    this.calloutTimer = duration;
  }

  private setCommentary(text: string): void {
    this.commentaryText = text;
  }

  private getStarRating(): number {
    return Math.min(5.0, Math.max(1.0, Math.round((1.0 + this.starPoints / 22) * 10) / 10));
  }

  private getOppStateLabel(): string {
    switch (this.oppState) {
      case 'block': return 'BLOCKING';
      case 'stunned': return 'STUNNED!';
      case 'downed': return 'DOWNED — PRESS [P] TO PIN';
      case 'pinned': return 'PINNED!';
      case 'whipped_to_rope':
      case 'whip_rebound': return 'REBOUNDING — HIT [K]!';
      case 'grappled': return 'IN CLINCH';
      case 'windup_heavy': return 'INCOMING LARIAT!';
      default: return this.oppHp < this.oppMaxHp * 0.25 ? 'CRITICAL' : 'FIGHTING';
    }
  }

  private buildSnapshot(): CombatUISnapshot {
    const dist = this.playerPos.distanceTo(this.oppPos);
    let contextPrompt: { key: string; label: string } | null = null;

    if (this.phase === 'fighting' && !this.inGrapple) {
      if (this.oppState === 'downed' && dist < 2.45) {
        contextPrompt = { key: 'P', label: 'PIN OPPONENT (3-COUNT)' };
      } else if (this.playerMomentum >= 100 && dist < 2.65 && this.oppState !== 'downed') {
        contextPrompt = { key: 'R', label: 'TITAN CHOKESLAM FINISHER!' };
      } else if (this.oppState === 'whip_rebound') {
        contextPrompt = { key: 'K', label: 'REBOUND CLOTHESLINE!' };
      } else if (this.oppState === 'stunned' && dist < 2.25) {
        contextPrompt = { key: 'E', label: 'GRAPPLE / BODY SLAM' };
      }
    }

    const starRating = this.getStarRating();

    return {
      phase: this.phase,
      playerHp: this.playerHp,
      playerMaxHp: this.playerMaxHp,
      playerStamina: this.playerStamina,
      playerMomentum: this.playerMomentum,
      oppName: this.opponent.profile.name,
      oppStyle: this.opponent.profile.styleTag,
      oppHp: this.oppHp,
      oppMaxHp: this.oppMaxHp,
      oppStamina: this.oppStamina,
      oppMomentum: this.oppMomentum,
      oppStateText: this.getOppStateLabel(),
      matchSeconds: this.matchSeconds,
      starRating,
      finisherReady: this.playerMomentum >= 100,
      showReversalPrompt: this.phase === 'fighting' && this.reversalWindowTimer > 0,
      contextPrompt,
      inGrapple: this.phase === 'fighting' && this.inGrapple,
      pinActive: this.phase === 'pinning_opp' || this.phase === 'player_pinned',
      pinCount: this.pinLastCount,
      pinLabel: this.phase === 'pinning_opp' ? 'REFEREE COUNTING — HOOK THE LEG!' : 'SHOULDERS ON THE MAT — KICK OUT!',
      kickoutActive: this.phase === 'player_pinned',
      kickoutCursor: this.kickoutCursor,
      kickoutZoneStart: this.kickoutZoneStart,
      kickoutZoneWidth: this.kickoutZoneWidth,
      calloutText: this.calloutTimer > 0 ? this.calloutText : '',
      calloutAccent: this.calloutAccent,
      commentaryText: this.commentaryText,
      stats: {
        elapsedSec: this.matchSeconds,
        strikesLanded: this.strikesLanded,
        slamsAndWhips: this.slamsAndWhips,
        reversals: this.reversalsCount,
        nearFalls: this.nearFallsCount,
        starRating,
      },
    };
  }
}
