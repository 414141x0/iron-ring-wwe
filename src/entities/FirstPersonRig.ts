import * as THREE from 'three/webgpu';
import { uniform, float, mix, vec3, normalWorld, positionWorld, cameraPosition, normalize, dot, max, pow } from 'three/tsl';
import {
  createLeatherTextures,
  createSkinTextures,
  createWristTapeTextures,
} from '../graphics/ProceduralTextures';

export type FPActionType =
  | 'idle'
  | 'block'
  | 'jab_left'
  | 'cross_right'
  | 'chop_right'
  | 'heavy_lariat'
  | 'grapple_hold'
  | 'grapple_knee'
  | 'slam_throw'
  | 'irish_whip'
  | 'reversal'
  | 'finisher_chokeslam'
  | 'pin_cover';

/**
 * First-Person Viewmodel Fighter Arms:
 * Sculpted muscular forearms, wrapped WWE white athletic wrist tape,
 * fingerless pebbled-leather grappling gloves with knuckles & thumbs,
 * and dynamic WebGPU TSL sweat glistening.
 */
export class FirstPersonRig {
  public readonly root = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();

  private readonly sweatUniform = uniform(0.25);

  private currentAction: FPActionType = 'idle';
  private actionTimer = 0;
  private actionDuration = 0.3;
  private isBlocking = false;
  private blockHitRecoil = 0;

  // Base resting positions relative to FPS camera (authentic raised ready-guard framing both corners)
  private readonly lRestPos = new THREE.Vector3(-0.33, -0.28, -0.45);
  private readonly lRestRot = new THREE.Euler(0.48, 0.42, -0.28);
  private readonly rRestPos = new THREE.Vector3(0.35, -0.31, -0.44);
  private readonly rRestRot = new THREE.Euler(0.52, -0.44, 0.28);

  constructor(camera: THREE.Camera) {
    const skinTex = createSkinTextures({
      baseHex: '#c38c6c',
      shadowHex: '#a36b4c',
      seed: 551,
      withTattoo: false,
    });
    const tapeTex = createWristTapeTextures();
    const gloveTex = createLeatherTextures('#16171d', '#e5b84b');

    const skinMat = new THREE.MeshPhysicalNodeMaterial({
      map: skinTex.map,
      bumpMap: skinTex.bumpMap,
      bumpScale: 0.011,
      roughnessMap: skinTex.roughnessMap,
      roughness: 0.65,
      metalness: 0.0,
      clearcoat: 0.14,
      clearcoatRoughness: 0.38,
      sheen: 0.24,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#e6b499'),
    });
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const fresnel = pow(float(1.0).sub(max(dot(normalize(normalWorld), viewDir), float(0.0))), float(3.8));
    skinMat.emissiveNode = vec3(0.84, 0.72, 0.58).mul(fresnel).mul(this.sweatUniform.mul(0.14));
    skinMat.roughnessNode = mix(float(0.68), float(0.36), this.sweatUniform);
    skinMat.clearcoatNode = mix(float(0.12), float(0.58), this.sweatUniform);

    const tapeMat = new THREE.MeshStandardNodeMaterial({
      map: tapeTex.map,
      bumpMap: tapeTex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.84,
      metalness: 0.02,
    });

    const gloveMat = new THREE.MeshStandardNodeMaterial({
      map: gloveTex.map,
      bumpMap: gloveTex.bumpMap,
      bumpScale: 0.016,
      roughness: 0.36,
      metalness: 0.2,
    });

    const goldStrapMat = new THREE.MeshStandardNodeMaterial({
      color: '#d9ab43',
      roughness: 0.24,
      metalness: 0.86,
    });

    const buildFPArm = (side: -1 | 1, armGroup: THREE.Group) => {
      // Sculpted Forearm (extending back toward camera shoulder, fist forward along -Z / +Y local)
      const pts = [
        new THREE.Vector2(0.072, -0.42),
        new THREE.Vector2(0.068, -0.22),
        new THREE.Vector2(0.052, -0.06),
        new THREE.Vector2(0.044, 0.03),
      ];
      const forearmGeo = new THREE.LatheGeometry(pts, 16);
      const forearm = new THREE.Mesh(forearmGeo, skinMat);
      armGroup.add(forearm);

      // Athletic White Wrist Tape Wrap
      const wristTape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.047, 0.052, 0.135, 16),
        tapeMat
      );
      wristTape.position.y = 0.035;
      armGroup.add(wristTape);

      // Gold Championship Wrist Strap
      const strap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.049, 0.049, 0.024, 16),
        goldStrapMat
      );
      strap.position.y = 0.075;
      armGroup.add(strap);

      // Fingerless Leather Grappling Glove Palm & Knuckles
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.095, 0.068), gloveMat);
      palm.position.set(0, 0.135, 0.008);
      armGroup.add(palm);

      // Padded Knuckle Ridge
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.048, 0.042), gloveMat);
      pad.position.set(0, 0.168, -0.018);
      armGroup.add(pad);

      // Curled Fingers (exposed fingertips like real WWE/MMA gloves)
      for (let f = 0; f < 4; f++) {
        const fx = (f - 1.5) * 0.022;
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.028, 4, 8), skinMat);
        finger.position.set(fx, 0.188, 0.018);
        finger.rotation.x = 0.85;
        armGroup.add(finger);
      }

      // Opposing Curled Thumb
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.036, 4, 8), skinMat);
      thumb.position.set(-side * 0.048, 0.145, 0.036);
      thumb.rotation.set(0.3, 0, side * 0.65);
      armGroup.add(thumb);
    };

    buildFPArm(-1, this.leftArm);
    buildFPArm(1, this.rightArm);

    this.leftArm.position.copy(this.lRestPos);
    this.leftArm.rotation.copy(this.lRestRot);
    this.rightArm.position.copy(this.rRestPos);
    this.rightArm.rotation.copy(this.rRestRot);

    this.root.add(this.leftArm);
    this.root.add(this.rightArm);
    camera.add(this.root);
  }

  public setSweat(level: number): void {
    this.sweatUniform.value = THREE.MathUtils.clamp(level, 0.2, 1.0);
  }

  public setBlocking(blocking: boolean): void {
    this.isBlocking = blocking;
  }

  public triggerBlockImpact(): void {
    this.blockHitRecoil = 1.0;
  }

  public playAction(action: FPActionType, duration = 0.34): void {
    this.currentAction = action;
    this.actionDuration = Math.max(0.12, duration);
    this.actionTimer = 0;
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public update(dt: number, elapsed: number, moveSpeedNorm: number, fatigue: number): void {
    this.blockHitRecoil = Math.max(0, this.blockHitRecoil - dt * 5.2);

    if (this.currentAction !== 'idle' && this.currentAction !== 'grapple_hold' && this.currentAction !== 'pin_cover') {
      this.actionTimer += dt;
      if (this.actionTimer >= this.actionDuration) {
        this.currentAction = 'idle';
        this.actionTimer = 0;
      }
    } else if (this.currentAction === 'grapple_hold' || this.currentAction === 'pin_cover') {
      this.actionTimer += dt;
    }

    // Idle breathing + footstep walk bob
    const breathSpeed = 2.8 + fatigue * 3.2;
    const breathAmp = 0.012 + fatigue * 0.014;
    const walkBobX = Math.cos(elapsed * 8.4) * 0.018 * moveSpeedNorm;
    const walkBobY = Math.abs(Math.sin(elapsed * 8.4)) * 0.022 * moveSpeedNorm;

    const lPos = this.lRestPos.clone();
    const lRot = this.lRestRot.clone();
    const rPos = this.rRestPos.clone();
    const rRot = this.rRestRot.clone();

    lPos.x += walkBobX;
    lPos.y += Math.sin(elapsed * breathSpeed) * breathAmp - walkBobY;
    rPos.x -= walkBobX;
    rPos.y += Math.sin(elapsed * breathSpeed + 0.5) * breathAmp - walkBobY;

    const p = THREE.MathUtils.clamp(this.actionTimer / this.actionDuration, 0, 1);

    if (this.currentAction === 'idle' && this.isBlocking) {
      // High WWE Defensive Forearm Guard!
      const recoilZ = this.blockHitRecoil * 0.09;
      lPos.set(-0.17, -0.15, -0.34 + recoilZ);
      lRot.set(0.32, 0.55, -0.58);
      rPos.set(0.17, -0.15, -0.34 + recoilZ);
      rRot.set(0.32, -0.55, 0.58);
    } else if (this.currentAction === 'jab_left') {
      // Snappy straight left jab punching forward into center frame
      const thrust = p < 0.32 ? p / 0.32 : 1 - (p - 0.32) / 0.68;
      const ease = Math.sin(thrust * Math.PI * 0.5);
      lPos.lerp(new THREE.Vector3(-0.07, -0.14, -0.82), ease);
      lRot.set(
        THREE.MathUtils.lerp(lRot.x, -1.25, ease),
        THREE.MathUtils.lerp(lRot.y, -0.1, ease),
        THREE.MathUtils.lerp(lRot.z, -0.85, ease)
      );
      rPos.z += ease * 0.05;
    } else if (this.currentAction === 'cross_right') {
      // Power right cross driving straight across center
      const thrust = p < 0.36 ? p / 0.36 : 1 - (p - 0.36) / 0.64;
      const ease = Math.sin(thrust * Math.PI * 0.5);
      rPos.lerp(new THREE.Vector3(0.05, -0.13, -0.86), ease);
      rRot.set(
        THREE.MathUtils.lerp(rRot.x, -1.32, ease),
        THREE.MathUtils.lerp(rRot.y, 0.15, ease),
        THREE.MathUtils.lerp(rRot.z, 0.95, ease)
      );
      lPos.z += ease * 0.06;
    } else if (this.currentAction === 'chop_right') {
      // Classic WWE Ric Flair Knife-Edge Chest Chop! Wide arc right-to-left slap!
      const swing = Math.sin(p * Math.PI);
      const sweepX = THREE.MathUtils.lerp(0.62, -0.38, Math.min(1, p * 1.45));
      rPos.set(sweepX, -0.14 + swing * 0.06, -0.45 - swing * 0.34);
      rRot.set(-0.95, -0.6 + p * 1.8, 1.35);
    } else if (this.currentAction === 'heavy_lariat') {
      // Massive sweeping WWE Clothesline Lariat!
      if (p < 0.32) {
        const w = p / 0.32;
        rPos.lerp(new THREE.Vector3(0.64, -0.22, -0.32), w);
        rRot.set(0.35, -1.05, 0.85);
      } else {
        const s = (p - 0.32) / 0.68;
        const swing = Math.sin(s * Math.PI);
        rPos.set(
          THREE.MathUtils.lerp(0.62, -0.42, Math.min(1, s * 1.3)),
          -0.12 + swing * 0.08,
          -0.44 - swing * 0.44
        );
        rRot.set(-1.12, -0.4 + s * 2.1, 1.25);
      }
    } else if (this.currentAction === 'grapple_hold') {
      // Both hands forward locked in Collar-and-Elbow wrestling tie-up
      const struggle = Math.sin(elapsed * 9.5) * 0.025;
      lPos.set(-0.22 + struggle, -0.17, -0.64);
      lRot.set(-0.85, 0.32, -0.25);
      rPos.set(0.22 + struggle, -0.17, -0.64);
      rRot.set(-0.85, -0.32, 0.25);
    } else if (this.currentAction === 'grapple_knee') {
      const hit = Math.sin(p * Math.PI);
      lPos.set(-0.18, -0.15 - hit * 0.14, -0.62 + hit * 0.14);
      lRot.set(-0.85, 0.35, -0.2);
      rPos.set(0.18, -0.15 - hit * 0.14, -0.62 + hit * 0.14);
      rRot.set(-0.85, -0.35, 0.2);
    } else if (this.currentAction === 'slam_throw') {
      // Lift up high then violently slam downward onto the ring mat!
      const liftY = p < 0.5 ? THREE.MathUtils.lerp(-0.15, 0.28, p * 2) : THREE.MathUtils.lerp(0.28, -0.46, (p - 0.5) * 2);
      lPos.set(-0.24, liftY, -0.64);
      lRot.set(-0.95 + (p > 0.5 ? 0.6 : -0.4), 0.25, -0.18);
      rPos.set(0.24, liftY, -0.64);
      rRot.set(-0.95 + (p > 0.5 ? 0.6 : -0.4), -0.25, 0.18);
    } else if (this.currentAction === 'irish_whip') {
      // Whip arm swing hurling rival into the ropes!
      const whip = Math.sin(p * Math.PI);
      lPos.set(-0.18 - whip * 0.28, -0.15 + whip * 0.08, -0.58 - whip * 0.18);
      lRot.set(-1.1, 0.6 * whip, -0.5);
      rPos.set(0.22 - whip * 0.45, -0.15 + whip * 0.1, -0.6 - whip * 0.22);
      rRot.set(-1.1, 0.9 * whip, 0.6);
    } else if (this.currentAction === 'reversal') {
      // Crisp parry swipe + counter elbow thrust!
      const s = Math.sin(p * Math.PI);
      lPos.set(-0.08 + s * 0.2, -0.12, -0.55 - s * 0.22);
      lRot.set(-0.75, 0.75, -0.9);
      rPos.set(0.12 - s * 0.2, -0.14, -0.58 - s * 0.28);
      rRot.set(-1.15, -0.2, 0.85);
    } else if (this.currentAction === 'finisher_chokeslam') {
      // Iconic First-Person TITAN CHOKESLAM:
      // 0..0.3: Right hand shoots out seizing throat
      // 0.3..0.68: Hoist opponent high toward stadium rafters!
      // 0.68..1.0: Violent earth-shattering slam through the canvas!
      if (p < 0.3) {
        const t = p / 0.3;
        rPos.lerp(new THREE.Vector3(0.05, -0.1, -0.76), t);
        rRot.set(-1.25, 0.08, 0.18);
        lPos.lerp(new THREE.Vector3(-0.36, -0.28, -0.4), t);
      } else if (p < 0.68) {
        const t = (p - 0.3) / 0.38;
        rPos.set(0.04, THREE.MathUtils.lerp(-0.1, 0.32, t), -0.72);
        rRot.set(THREE.MathUtils.lerp(-1.25, -1.65, t), 0.05, 0.12);
        lPos.set(-0.28, THREE.MathUtils.lerp(-0.28, 0.12, t), -0.52);
        lRot.set(-1.1, 0.3, -0.4);
      } else {
        const t = (p - 0.68) / 0.32;
        const slamEase = Math.min(1, t * 2.2);
        rPos.set(0.04, THREE.MathUtils.lerp(0.32, -0.45, slamEase), -0.76);
        rRot.set(THREE.MathUtils.lerp(-1.65, -0.55, slamEase), 0.05, 0.25);
        lPos.set(-0.28, THREE.MathUtils.lerp(0.12, -0.42, slamEase), -0.52);
      }
    } else if (this.currentAction === 'pin_cover') {
      // Hands pressing down hooking opponent on the canvas during 1-2-3 count
      const press = Math.sin(elapsed * 6) * 0.015;
      lPos.set(-0.2, -0.28 + press, -0.58);
      lRot.set(-0.45, 0.4, -0.2);
      rPos.set(0.2, -0.28 + press, -0.58);
      rRot.set(-0.45, -0.4, 0.2);
    }

    const follow = Math.min(1, dt * 22);
    this.leftArm.position.lerp(lPos, follow);
    this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, lRot.x, follow);
    this.leftArm.rotation.y = THREE.MathUtils.lerp(this.leftArm.rotation.y, lRot.y, follow);
    this.leftArm.rotation.z = THREE.MathUtils.lerp(this.leftArm.rotation.z, lRot.z, follow);

    this.rightArm.position.lerp(rPos, follow);
    this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, rRot.x, follow);
    this.rightArm.rotation.y = THREE.MathUtils.lerp(this.rightArm.rotation.y, rRot.y, follow);
    this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, rRot.z, follow);
  }
}
