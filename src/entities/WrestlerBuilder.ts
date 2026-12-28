import * as THREE from 'three/webgpu';
import {
  uniform,
  float,
  mix,
  vec3,
  normalWorld,
  positionWorld,
  cameraPosition,
  normalize,
  dot,
  max,
  pow,
} from 'three/tsl';
import {
  createFaceTextures,
  createLeatherTextures,
  createLuchadorMaskTexture,
  createSkinTextures,
  createTorsoSkinTextures,
  createWristTapeTextures,
  PBRTextureSet,
} from '../graphics/ProceduralTextures';

export type OpponentId = 'titan' | 'luchador' | 'viper';

export interface OpponentProfile {
  id: OpponentId;
  name: string;
  alias: string;
  styleTag: string;
  weightLbs: number;
  heightScale: number;
  widthScale: number;
  skinBase: string;
  skinShadow: string;
  hairColor: string;
  eyeColor: string;
  trunksColor: string;
  accentColor: string;
  hasMask: boolean;
  hasTattoos: boolean;
  withChestHair: boolean;
  beardStyle: 'stubble' | 'full_trim' | 'clean';
  maxHp: number;
  damageMult: number;
  moveSpeed: number;
  aggression: number;
  blockChance: number;
}

export const OPPONENT_PROFILES: Record<OpponentId, OpponentProfile> = {
  titan: {
    id: 'titan',
    name: 'BROCK VANCE',
    alias: '"THE TITAN"',
    styleTag: 'POWERHOUSE',
    weightLbs: 285,
    heightScale: 1.07,
    widthScale: 1.14,
    skinBase: '#c68d6c',
    skinShadow: '#a66b4c',
    hairColor: '#241c17',
    eyeColor: '#2d3b46',
    trunksColor: '#14151a',
    accentColor: '#e5b84b',
    hasMask: false,
    hasTattoos: false,
    withChestHair: true,
    beardStyle: 'full_trim',
    maxHp: 135,
    damageMult: 1.18,
    moveSpeed: 2.35,
    aggression: 0.72,
    blockChance: 0.28,
  },
  luchador: {
    id: 'luchador',
    name: 'RICO VEGA',
    alias: '"EL RELÁMPAGO"',
    styleTag: 'HIGH-FLYER',
    weightLbs: 208,
    heightScale: 0.96,
    widthScale: 0.94,
    skinBase: '#ba7e58',
    skinShadow: '#955d3b',
    hairColor: '#161412',
    eyeColor: '#281810',
    trunksColor: '#92141a',
    accentColor: '#e5b84b',
    hasMask: true,
    hasTattoos: false,
    withChestHair: false,
    beardStyle: 'clean',
    maxHp: 110,
    damageMult: 0.92,
    moveSpeed: 3.15,
    aggression: 0.82,
    blockChance: 0.22,
  },
  viper: {
    id: 'viper',
    name: 'KANE MERCER',
    alias: '"THE VIPER"',
    styleTag: 'STRIKER',
    weightLbs: 245,
    heightScale: 1.03,
    widthScale: 1.02,
    skinBase: '#c18a6b',
    skinShadow: '#9e684b',
    hairColor: '#161518',
    eyeColor: '#3f535c',
    trunksColor: '#18181d',
    accentColor: '#dc2626',
    hasMask: false,
    hasTattoos: true,
    withChestHair: false,
    beardStyle: 'stubble',
    maxHp: 122,
    damageMult: 1.05,
    moveSpeed: 2.75,
    aggression: 0.68,
    blockChance: 0.42,
  },
};

export type WrestlerPoseState =
  | 'idle'
  | 'walk'
  | 'block'
  | 'windup_jab'
  | 'strike_jab'
  | 'windup_heavy'
  | 'strike_heavy'
  | 'windup_grapple'
  | 'grapple_clinch'
  | 'irish_whip_run'
  | 'lifted'
  | 'hit_left'
  | 'hit_right'
  | 'hit_gut'
  | 'stunned'
  | 'downed'
  | 'pinned'
  | 'taunt'
  | 'victory';

function createSculptedLimbGeo(
  length: number,
  profile: [number, number][],
  radialSegs = 18
): THREE.BufferGeometry {
  const pts = profile.map(([t, r]) => new THREE.Vector2(Math.max(0.002, r), -t * length));
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted muscular torso with organic pecs, lat flare, 6-pack abs, serratus, and back spine.
 */
function createSculptedTorsoGeo(widthScale: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.24 * widthScale, 0.175 * widthScale, 0.56, 32, 20, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const yn = (v.y + 0.28) / 0.56;
    const angle = Math.atan2(v.x, v.z);
    const frontness = Math.cos(angle);
    const sideness = Math.abs(Math.sin(angle));

    v.z *= 0.72;

    const latFlare = Math.sin(Math.pow(yn, 0.85) * Math.PI) * 0.052 * widthScale;
    v.x += Math.sign(v.x) * latFlare * sideness;

    // Pectorals
    if (frontness > 0.15 && yn > 0.54 && yn < 0.92) {
      const pecY = Math.sin(((yn - 0.54) / 0.38) * Math.PI);
      const sternumSplit = 1 - Math.exp(-Math.pow(Math.abs(v.x) * 18, 2)) * 0.48;
      v.z += pecY * Math.pow(frontness, 1.45) * sternumSplit * 0.055 * widthScale;
    }

    // Sculpted 6-Pack Abdominals
    if (frontness > 0.42 && yn > 0.1 && yn < 0.54) {
      const abWave = Math.abs(Math.sin(((yn - 0.1) / 0.44) * Math.PI * 3));
      const midlineDip = 1 - Math.exp(-Math.pow(Math.abs(v.x) * 24, 2)) * 0.5;
      const abFade = Math.sin(((yn - 0.1) / 0.44) * Math.PI);
      v.z += abWave * midlineDip * abFade * Math.pow(frontness, 2) * 0.022;
    }

    // Spine groove & upper back lats
    if (frontness < -0.2) {
      const backDepth = Math.abs(frontness);
      const spineGroove = Math.exp(-Math.pow(Math.abs(v.x) * 20, 2)) * 0.024;
      v.z -= Math.sin(yn * Math.PI) * 0.028 * backDepth - spineGroove;
    }

    if (yn > 0.92) {
      const cap = (yn - 0.92) / 0.08;
      v.x *= 1 - cap * 0.24;
      v.z *= 1 - cap * 0.26;
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Anatomically realistic sculpted human head.
 * Note: SphereGeometry has UV u=0.5 facing -X initially; we build geometry rotated so u=0.5 faces +Z!
 */
function createSculptedHeadGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.118, 32, 24);
  geo.rotateY(-Math.PI / 2); // Align UV u=0.5 cleanly onto +Z front face!
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Natural human cranium proportions
    v.y *= 1.16;
    v.x *= 0.91;
    v.z *= 1.03;

    // Masculine square jaw & chin (+Z is front)
    if (v.y < -0.01) {
      const jawT = Math.min(1, (-v.y) / 0.13);
      v.x *= 1 - jawT * 0.18;
      if (v.z > 0) {
        v.z += jawT * 0.018;
      } else {
        // Tuck occipital back of skull
        v.z *= 1 - jawT * 0.28;
      }
    }

    // Subtle sculpted brow ridge
    if (v.z > 0.04 && v.y > 0.015 && v.y < 0.058) {
      const brow = Math.sin(((v.y - 0.015) / 0.043) * Math.PI);
      v.z += brow * 0.012;
    }

    // Sculpted nose bridge protruding smoothly from mesh (no glued cone!)
    if (v.z > 0.06 && Math.abs(v.x) < 0.022 && v.y > -0.032 && v.y < 0.026) {
      const nx = Math.cos((v.x / 0.022) * Math.PI * 0.5);
      const ny = Math.sin(((v.y + 0.032) / 0.058) * Math.PI * 0.85);
      v.z += nx * ny * 0.024;
    }

    // Subtle eye socket depression
    if (v.z > 0.05 && v.y > -0.012 && v.y < 0.024 && Math.abs(v.x) > 0.018 && Math.abs(v.x) < 0.064) {
      v.z -= 0.01;
    }

    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export class WrestlerCharacter {
  public readonly root = new THREE.Group();
  public readonly profile: OpponentProfile;

  public readonly hips = new THREE.Group();
  public readonly torso = new THREE.Group();
  public readonly neck = new THREE.Group();
  public readonly head = new THREE.Group();

  public readonly lShoulder = new THREE.Group();
  public readonly lElbow = new THREE.Group();
  public readonly rShoulder = new THREE.Group();
  public readonly rElbow = new THREE.Group();

  public readonly lHip = new THREE.Group();
  public readonly lKnee = new THREE.Group();
  public readonly rHip = new THREE.Group();
  public readonly rKnee = new THREE.Group();

  public readonly sweatUniform = uniform(0.2);
  public readonly bruiseUniform = uniform(0.0);
  public readonly flashUniform = uniform(0.0);

  private poseState: WrestlerPoseState = 'idle';
  private poseTime = 0;
  private hitFlash = 0;

  constructor(profile: OpponentProfile) {
    this.profile = profile;
    const w = profile.widthScale;
    const h = profile.heightScale;

    const seed = profile.id === 'titan' ? 101 : profile.id === 'luchador' ? 202 : 303;

    const torsoTex = createTorsoSkinTextures({
      baseHex: profile.skinBase,
      shadowHex: profile.skinShadow,
      seed,
      withChestHair: profile.withChestHair,
      withTattoo: profile.hasTattoos,
    });
    const limbTex = createSkinTextures({
      baseHex: profile.skinBase,
      shadowHex: profile.skinShadow,
      seed: seed + 17,
      withTattoo: false,
    });
    const armTex = profile.hasTattoos
      ? createSkinTextures({
          baseHex: profile.skinBase,
          shadowHex: profile.skinShadow,
          seed: 707,
          withTattoo: true,
        })
      : limbTex;

    // Gritty, realistic human skin material (natural matte baseline, subtle sweat sheen, zero plastic look!)
    const makeSkinMaterial = (texSet: PBRTextureSet) => {
      const mat = new THREE.MeshPhysicalNodeMaterial({
        map: texSet.map,
        bumpMap: texSet.bumpMap,
        bumpScale: 0.012,
        roughnessMap: texSet.roughnessMap,
        roughness: 0.66,
        metalness: 0.0,
        clearcoat: 0.16,
        clearcoatRoughness: 0.36,
        sheen: 0.25,
        sheenRoughness: 0.72,
        sheenColor: new THREE.Color('#e6b499'),
      });

      const viewDir = normalize(cameraPosition.sub(positionWorld));
      const fresnel = pow(float(1.0).sub(max(dot(normalize(normalWorld), viewDir), float(0.0))), float(3.8));
      const sweatRim = vec3(0.85, 0.72, 0.6).mul(fresnel).mul(this.sweatUniform.mul(0.14));
      const damageTint = vec3(0.45, 0.06, 0.04).mul(this.bruiseUniform.mul(0.2));
      const hitGlow = vec3(0.75, 0.24, 0.12).mul(this.flashUniform.mul(0.42));
      mat.emissiveNode = sweatRim.add(damageTint).add(hitGlow);
      mat.roughnessNode = mix(float(0.68), float(0.36), this.sweatUniform);
      mat.clearcoatNode = mix(float(0.12), float(0.62), this.sweatUniform);
      return mat;
    };

    const torsoSkinMat = makeSkinMaterial(torsoTex);
    const limbSkinMat = makeSkinMaterial(limbTex);
    const armSkinMat = makeSkinMaterial(armTex);

    const trunksTex = createLeatherTextures(profile.trunksColor, profile.accentColor);
    const trunksMat = new THREE.MeshStandardNodeMaterial({
      map: trunksTex.map,
      bumpMap: trunksTex.bumpMap,
      bumpScale: 0.014,
      roughness: 0.56,
      metalness: 0.1,
    });

    const accentMat = new THREE.MeshStandardNodeMaterial({
      color: profile.accentColor,
      roughness: 0.34,
      metalness: 0.72,
    });

    const bootTex = createLeatherTextures('#131418', profile.accentColor);
    const bootMat = new THREE.MeshStandardNodeMaterial({
      map: bootTex.map,
      bumpMap: bootTex.bumpMap,
      bumpScale: 0.016,
      roughness: 0.44,
      metalness: 0.18,
    });

    const tapeTex = createWristTapeTextures();
    const tapeMat = new THREE.MeshStandardNodeMaterial({
      map: tapeTex.map,
      bumpMap: tapeTex.bumpMap,
      bumpScale: 0.015,
      roughness: 0.88,
      metalness: 0.0,
    });

    // 2. Pelvis & Compression Fight Trunks (seamless, zero clipping!)
    this.hips.position.y = 0.96;
    this.root.add(this.hips);

    const pelvisMesh = new THREE.Mesh(
      createSculptedLimbGeo(0.24, [
        [0.0, 0.184 * w],
        [0.4, 0.2 * w],
        [0.85, 0.186 * w],
        [1.0, 0.145 * w],
      ]),
      trunksMat
    );
    pelvisMesh.position.y = 0.11;
    pelvisMesh.scale.z = 0.78;
    pelvisMesh.castShadow = true;
    this.hips.add(pelvisMesh);

    const waistband = new THREE.Mesh(
      new THREE.CylinderGeometry(0.186 * w, 0.19 * w, 0.046, 24),
      accentMat
    );
    waistband.position.y = 0.095;
    waistband.scale.z = 0.78;
    this.hips.add(waistband);

    // 3. Sculpted Muscular Torso
    this.torso.position.y = 0.11;
    this.hips.add(this.torso);

    const torsoMesh = new THREE.Mesh(createSculptedTorsoGeo(w), torsoSkinMat);
    torsoMesh.position.y = 0.28;
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.torso.add(torsoMesh);

    // Broad organic Trapezius / Collar bridge seamlessly merging neck into shoulders
    const trapMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088 * w, 0.23 * w, 0.14, 20),
      limbSkinMat
    );
    trapMesh.position.set(0, 0.56, -0.012);
    trapMesh.scale.z = 0.62;
    trapMesh.castShadow = true;
    this.torso.add(trapMesh);

    // 4. Muscular Neck & Photorealistic Sculpted Head
    this.neck.position.set(0, 0.585, 0.008);
    this.torso.add(this.neck);

    const neckMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068 * w, 0.084 * w, 0.125, 16),
      limbSkinMat
    );
    neckMesh.position.y = 0.045;
    neckMesh.castShadow = true;
    this.neck.add(neckMesh);

    this.head.position.set(0, 0.165, 0.012);
    this.neck.add(this.head);

    const headGeo = createSculptedHeadGeo();
    if (profile.hasMask) {
      const maskTex = createLuchadorMaskTexture();
      const maskMat = new THREE.MeshPhysicalNodeMaterial({
        map: maskTex,
        roughness: 0.44,
        metalness: 0.12,
        sheen: 0.5,
        sheenColor: new THREE.Color('#ffd166'),
      });
      const maskHead = new THREE.Mesh(headGeo, maskMat);
      maskHead.castShadow = true;
      this.head.add(maskHead);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.042, 0.15), accentMat);
      crest.position.set(0, 0.125, 0.01);
      this.head.add(crest);
    } else {
      const faceTex = createFaceTextures({
        baseHex: profile.skinBase,
        shadowHex: profile.skinShadow,
        hairHex: profile.hairColor,
        eyeHex: profile.eyeColor,
        beardStyle: profile.beardStyle,
        seed: seed + 99,
      });
      const faceMat = makeSkinMaterial(faceTex);
      const headMesh = new THREE.Mesh(headGeo, faceMat);
      headMesh.castShadow = true;
      this.head.add(headMesh);

      // Sculpted anatomical ears tucked cleanly against skull sides
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.023, 10, 8), limbSkinMat);
        ear.scale.set(0.38, 1.18, 0.68);
        ear.position.set(side * 0.105, -0.002, -0.006);
        this.head.add(ear);
      }
    }

    // 5. Seamless Muscular Arms (Teardrop Deltoid -> Bicep/Tricep -> Tapered Forearm -> Tape -> Sculpted Knuckle Fist)
    const buildArm = (side: -1 | 1, shoulderPivot: THREE.Group, elbowPivot: THREE.Group) => {
      // Tucked closer to torso collar for realistic muscular silhouette (zero detached ball shoulders!)
      shoulderPivot.position.set(side * 0.242 * w, 0.485, 0.0);
      this.torso.add(shoulderPivot);

      // Anatomical teardrop deltoid cap wrapping smoothly into bicep
      const deltoid = new THREE.Mesh(
        createSculptedLimbGeo(0.18, [
          [0.0, 0.045 * w],
          [0.25, 0.094 * w],
          [0.62, 0.088 * w],
          [1.0, 0.068 * w],
        ]),
        armSkinMat
      );
      deltoid.position.set(side * 0.01, 0.055, 0);
      deltoid.scale.set(0.95, 1.0, 0.88);
      deltoid.castShadow = true;
      shoulderPivot.add(deltoid);

      // Peaked Upper Arm (Bicep / Tricep)
      const upperArm = new THREE.Mesh(
        createSculptedLimbGeo(0.32, [
          [0.0, 0.072 * w],
          [0.42, 0.08 * w],
          [0.78, 0.066 * w],
          [1.0, 0.058 * w],
        ]),
        armSkinMat
      );
      upperArm.castShadow = true;
      shoulderPivot.add(upperArm);

      // Seamless Elbow Pivot with internal anatomical joint cap (zero gap even on extreme windups)
      elbowPivot.position.set(0, -0.3, 0);
      shoulderPivot.add(elbowPivot);

      const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.056 * w, 14, 12), armSkinMat);
      elbowCap.scale.set(0.96, 1.05, 0.96);
      elbowPivot.add(elbowCap);

      // Sculpted Forearm overlapping elbow cleanly
      const forearm = new THREE.Mesh(
        createSculptedLimbGeo(0.31, [
          [0.0, 0.058 * w],
          [0.14, 0.067 * w],
          [0.45, 0.064 * w],
          [0.82, 0.047 * w],
          [1.0, 0.042 * w],
        ]),
        armSkinMat
      );
      forearm.position.y = 0.032;
      forearm.castShadow = true;
      elbowPivot.add(forearm);

      // Athletic WWE White Wrist Tape Wrap
      const wristTape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048 * w, 0.044 * w, 0.095, 16),
        tapeMat
      );
      wristTape.position.y = -0.228;
      wristTape.castShadow = true;
      elbowPivot.add(wristTape);

      // Fingerless Leather / Taped Grappling Glove with Sculpted Fingers
      const gloveMat = profile.id === 'titan' ? bootMat : tapeMat;
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.074 * w, 0.078, 0.062 * w), gloveMat);
      palm.position.set(0, -0.295, 0.01);
      palm.castShadow = true;
      elbowPivot.add(palm);

      for (let f = 0; f < 4; f++) {
        const fx = (f - 1.5) * 0.017 * w;
        const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.009 * w, 0.024, 4, 6), armSkinMat);
        finger.position.set(fx, -0.335, 0.02);
        finger.rotation.x = 0.85;
        elbowPivot.add(finger);
      }

      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.03, 4, 8), armSkinMat);
      thumb.position.set(-side * 0.038 * w, -0.305, 0.032);
      thumb.rotation.z = side * 0.55;
      elbowPivot.add(thumb);
    };

    buildArm(-1, this.lShoulder, this.lElbow);
    buildArm(1, this.rShoulder, this.rElbow);

    // 6. Seamless Muscular Legs with Compression Shorts Thigh Cuffs (clean clearance, ZERO z-fighting!)
    const buildLeg = (side: -1 | 1, hipPivot: THREE.Group, kneePivot: THREE.Group) => {
      hipPivot.position.set(side * 0.108 * w, -0.01, 0);
      this.hips.add(hipPivot);

      // Compression Wrestling Shorts Thigh Sleeve (strictly larger outer radius than thigh inside)
      const shortCuff = new THREE.Mesh(
        createSculptedLimbGeo(0.21, [
          [0.0, 0.132 * w],
          [0.45, 0.128 * w],
          [0.92, 0.122 * w],
          [1.0, 0.118 * w],
        ]),
        trunksMat
      );
      shortCuff.position.y = 0.045;
      shortCuff.castShadow = true;
      hipPivot.add(shortCuff);

      // Gold/Crimson Side Trim Stripe on Wrestling Shorts
      const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.16, 0.042), accentMat);
      sideTrim.position.set(side * 0.126 * w, -0.06, 0);
      hipPivot.add(sideTrim);

      // Muscular Quadriceps & Hamstrings emerging cleanly below shorts cuff (strictly narrower inside cuff)
      const thigh = new THREE.Mesh(
        createSculptedLimbGeo(0.41, [
          [0.0, 0.098 * w],
          [0.32, 0.106 * w],
          [0.45, 0.11 * w],
          [0.78, 0.092 * w],
          [1.0, 0.076 * w],
        ]),
        limbSkinMat
      );
      thigh.position.y = -0.045;
      thigh.castShadow = true;
      hipPivot.add(thigh);

      // Knee Pivot
      kneePivot.position.set(0, -0.44, 0);
      hipPivot.add(kneePivot);

      // Classic WWE Padded Black Leather Knee Pad
      const kneePad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.082 * w, 0.077 * w, 0.155, 16),
        bootMat
      );
      kneePad.castShadow = true;
      kneePivot.add(kneePad);

      // Sculpted Calf
      const calf = new THREE.Mesh(
        createSculptedLimbGeo(0.44, [
          [0.0, 0.074 * w],
          [0.28, 0.085 * w],
          [0.65, 0.064 * w],
          [1.0, 0.052 * w],
        ]),
        limbSkinMat
      );
      calf.castShadow = true;
      kneePivot.add(calf);

      // High-Top Laced Wrestling Boot
      const bootShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.069 * w, 0.056 * w, 0.24, 14),
        bootMat
      );
      bootShaft.position.y = -0.34;
      bootShaft.castShadow = true;
      kneePivot.add(bootShaft);

      const bootCuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072 * w, 0.071 * w, 0.026, 14),
        accentMat
      );
      bootCuff.position.y = -0.225;
      kneePivot.add(bootCuff);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.105 * w, 0.082, 0.24), bootMat);
      foot.position.set(0, -0.46, 0.055);
      foot.castShadow = true;
      kneePivot.add(foot);
    };

    buildLeg(-1, this.lHip, this.lKnee);
    buildLeg(1, this.rHip, this.rKnee);

    this.root.scale.set(1, h, 1);
  }

  public setPose(state: WrestlerPoseState, resetTime = true): void {
    if (this.poseState !== state || resetTime) {
      this.poseState = state;
      if (resetTime) this.poseTime = 0;
    }
  }

  public triggerHitFlash(): void {
    this.hitFlash = 1.0;
  }

  public setCondition(sweat: number, bruise: number): void {
    this.sweatUniform.value = THREE.MathUtils.clamp(sweat, 0.14, 1.0);
    this.bruiseUniform.value = THREE.MathUtils.clamp(bruise, 0, 1);
  }

  public updateAnimation(dt: number, elapsed: number, moveSpeedNorm = 0): void {
    this.poseTime += dt;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
    this.flashUniform.value = this.hitFlash;

    const lerpAmt = Math.min(1, dt * 16);
    const lerpRot = (obj: THREE.Object3D, x: number, y: number, z: number, spd = lerpAmt) => {
      obj.rotation.x = THREE.MathUtils.lerp(obj.rotation.x, x, spd);
      obj.rotation.y = THREE.MathUtils.lerp(obj.rotation.y, y, spd);
      obj.rotation.z = THREE.MathUtils.lerp(obj.rotation.z, z, spd);
    };

    let targetHipsY = 0.96;
    let targetHipsRotX = 0;
    let targetHipsRotZ = 0;

    let torsoX = 0.14;
    let torsoY = -0.18;
    let torsoZ = 0;
    let headX = -0.06;
    let headY = 0.18;
    let headZ = 0;

    const breath = Math.sin(elapsed * 3.6);
    let lShX = -0.82 + breath * 0.04;
    let lShY = 0.24;
    let lShZ = -0.22;
    let lElX = -1.42;

    let rShX = -0.92 - breath * 0.04;
    let rShY = -0.26;
    let rShZ = 0.22;
    let rElX = -1.52;

    let lHipX = -0.18;
    let lKneeX = 0.28;
    let rHipX = 0.16;
    let rKneeX = 0.24;

    if (this.poseState === 'walk' || this.poseState === 'irish_whip_run') {
      const runBoost = this.poseState === 'irish_whip_run' ? 2.1 : 1.0;
      const stride = Math.sin(elapsed * 8.5 * runBoost);
      const mag = Math.min(1.25, Math.max(0.45, moveSpeedNorm * runBoost));
      lHipX = stride * 0.52 * mag;
      rHipX = -stride * 0.52 * mag;
      lKneeX = Math.max(0.15, -stride * 0.65 * mag + 0.25);
      rKneeX = Math.max(0.15, stride * 0.65 * mag + 0.25);
      targetHipsY = 0.94 + Math.abs(stride) * 0.04;
      torsoX = this.poseState === 'irish_whip_run' ? 0.38 : 0.18;
      if (this.poseState === 'irish_whip_run') {
        lShX = -stride * 0.8 - 0.3;
        rShX = stride * 0.8 - 0.3;
        lElX = -1.1;
        rElX = -1.1;
      }
    } else if (this.poseState === 'idle') {
      targetHipsY = 0.94 + Math.sin(elapsed * 3.6) * 0.022;
      torsoY = -0.16 + Math.sin(elapsed * 1.9) * 0.06;
    } else if (this.poseState === 'block') {
      targetHipsY = 0.88;
      torsoX = 0.22;
      torsoY = 0;
      lShX = -1.38;
      lShY = 0.58;
      lShZ = -0.16;
      lElX = -1.78;
      rShX = -1.38;
      rShY = -0.58;
      rShZ = 0.16;
      rElX = -1.78;
      lHipX = -0.32;
      lKneeX = 0.58;
      rHipX = -0.22;
      rKneeX = 0.48;
    } else if (this.poseState === 'windup_jab') {
      torsoY = -0.45;
      lShX = -0.55;
      lShZ = -0.4;
      lElX = -1.55;
      rShX = -0.75;
      rElX = -1.5;
    } else if (this.poseState === 'strike_jab') {
      torsoY = 0.55;
      torsoX = 0.24;
      lShX = -1.55;
      lShY = 0.15;
      lShZ = -0.05;
      lElX = -0.12;
      rShX = -0.55;
      rElX = -1.6;
    } else if (this.poseState === 'windup_heavy') {
      targetHipsY = 0.91;
      torsoY = -0.78;
      torsoX = 0.1;
      rShX = -0.95;
      rShY = -0.75;
      rShZ = 1.05;
      rElX = -0.45;
      lShX = -1.05;
      lElX = -1.1;
    } else if (this.poseState === 'strike_heavy') {
      targetHipsY = 0.93;
      torsoY = 0.85;
      torsoX = 0.28;
      rShX = -1.48;
      rShY = 0.65;
      rShZ = 0.35;
      rElX = -0.18;
      lShX = -0.35;
      lShZ = -0.5;
      lElX = -1.2;
    } else if (this.poseState === 'windup_grapple') {
      torsoX = 0.28;
      torsoY = 0;
      lShX = -1.18;
      lShZ = -0.38;
      lElX = -0.55;
      rShX = -1.18;
      rShZ = 0.38;
      rElX = -0.55;
    } else if (this.poseState === 'grapple_clinch') {
      targetHipsY = 0.9;
      torsoX = 0.25;
      torsoY = Math.sin(elapsed * 7) * 0.1;
      lShX = -1.35;
      lShY = 0.25;
      lElX = -0.75;
      rShX = -1.35;
      rShY = -0.25;
      rElX = -0.75;
      lHipX = -0.35;
      lKneeX = 0.55;
      rHipX = 0.15;
      rKneeX = 0.35;
    } else if (this.poseState === 'lifted') {
      targetHipsY = 1.65;
      targetHipsRotX = -0.35;
      torsoX = -0.25;
      headX = -0.35;
      lShX = -2.1;
      lShZ = -0.65;
      lElX = -0.4;
      rShX = -2.1;
      rShZ = 0.65;
      rElX = -0.4;
      lHipX = 0.25 + Math.sin(elapsed * 18) * 0.25;
      rHipX = 0.25 - Math.sin(elapsed * 18) * 0.25;
      lKneeX = 0.8;
      rKneeX = 0.65;
    } else if (this.poseState === 'hit_left' || this.poseState === 'hit_right') {
      const dir = this.poseState === 'hit_left' ? 1 : -1;
      torsoX = -0.18;
      torsoY = dir * 0.42;
      torsoZ = -dir * 0.14;
      headX = -0.32;
      headY = dir * 0.55;
      headZ = -dir * 0.22;
      lShX = -0.45;
      lShZ = -0.5;
      rShX = -0.45;
      rShZ = 0.5;
    } else if (this.poseState === 'hit_gut') {
      targetHipsY = 0.82;
      torsoX = 0.58;
      headX = 0.25;
      lShX = -0.75;
      lShY = 0.45;
      lElX = -1.5;
      rShX = -0.75;
      rShY = -0.45;
      rElX = -1.5;
      lHipX = -0.38;
      lKneeX = 0.65;
      rHipX = -0.38;
      rKneeX = 0.65;
    } else if (this.poseState === 'stunned') {
      const sway = Math.sin(elapsed * 4.5);
      targetHipsY = 0.85;
      torsoX = 0.28;
      torsoZ = sway * 0.22;
      headX = 0.22;
      headZ = -sway * 0.3;
      lShX = -0.35 + sway * 0.2;
      lShZ = -0.42;
      lElX = -0.8;
      rShX = -0.35 - sway * 0.2;
      rShZ = 0.42;
      rElX = -0.8;
      lHipX = -0.3;
      lKneeX = 0.55;
      rHipX = -0.25;
      rKneeX = 0.5;
    } else if (this.poseState === 'downed' || this.poseState === 'pinned') {
      targetHipsY = 0.16;
      targetHipsRotX = -Math.PI * 0.49;
      torsoX = 0.05 + Math.sin(elapsed * 4.2) * 0.03;
      torsoY = 0;
      headX = 0.18;
      headY = this.poseState === 'pinned' ? Math.sin(elapsed * 9) * 0.25 : 0.28;
      lShX = -0.25;
      lShZ = -0.95;
      lElX = -0.45;
      rShX = -0.25;
      rShZ = 0.95;
      rElX = -0.45;
      lHipX = this.poseState === 'pinned' ? -0.85 : -0.12;
      lKneeX = this.poseState === 'pinned' ? 1.15 : 0.22;
      rHipX = -0.08;
      rKneeX = 0.15;
    } else if (this.poseState === 'taunt' || this.poseState === 'victory') {
      targetHipsY = 0.98;
      torsoX = -0.14;
      torsoY = Math.sin(elapsed * 2.5) * 0.15;
      headX = -0.22;
      lShX = -2.45;
      lShZ = -0.68;
      lElX = -0.65;
      rShX = -2.45;
      rShZ = 0.68;
      rElX = -0.65;
    }

    this.hips.position.y = THREE.MathUtils.lerp(this.hips.position.y, targetHipsY, lerpAmt);
    lerpRot(this.hips, targetHipsRotX, 0, targetHipsRotZ);
    lerpRot(this.torso, torsoX, torsoY, torsoZ);
    lerpRot(this.head, headX, headY, headZ);

    lerpRot(this.lShoulder, lShX, lShY, lShZ);
    lerpRot(this.lElbow, lElX, 0, 0);
    lerpRot(this.rShoulder, rShX, rShY, rShZ);
    lerpRot(this.rElbow, rElX, 0, 0);

    lerpRot(this.lHip, lHipX, 0, -0.05);
    lerpRot(this.lKnee, lKneeX, 0, 0);
    lerpRot(this.rHip, rHipX, 0, 0.05);
    lerpRot(this.rKnee, rKneeX, 0, 0);
  }
}
