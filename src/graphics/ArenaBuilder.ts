import * as THREE from 'three/webgpu';
import {
  Fn,
  float,
  vec3,
  uv,
  time,
  sin,
  cos,
  pow,
  smoothstep,
  normalView,
  positionViewDirection,
  abs,
  dot,
  uniform,
} from 'three/tsl';
import {
  ArenaLEDController,
  createLeatherTextures,
  createRingMatTextures,
} from './ProceduralTextures';

export const RING_HALF = 3.05;
export const RING_INNER_HALF = 2.66;
export const ARENA_FLOOR_Y = -1.12;

interface RopeStrand {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  basePositions: Float32Array;
  side: 'north' | 'south' | 'east' | 'west';
  height: number;
  displacement: number;
  velocity: number;
  impactU: number; // -1..1 along rope length
}

interface PyroParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class ArenaScene {
  public readonly group = new THREE.Group();
  public readonly ledController = new ArenaLEDController();

  private readonly ropes: RopeStrand[] = [];
  private readonly matGroup = new THREE.Group();
  private matBounceY = 0;
  private matBounceVel = 0;

  private readonly spotRigGroup = new THREE.Group();
  private readonly movingBeams: { mesh: THREE.Mesh; baseRotZ: number; baseRotX: number; speed: number; phase: number }[] = [];
  private readonly beamColorUniform = uniform(new THREE.Color('#dbeafe'));
  private readonly beamIntensityUniform = uniform(0.16);

  // Crowd instanced meshes
  private crowdBodies!: THREE.InstancedMesh;
  private crowdHeads!: THREE.InstancedMesh;
  private crowdCount = 0;
  private crowdBasePos!: Float32Array;
  private crowdPhase!: Float32Array;
  private crowdExcitement = 0.25;
  private targetExcitement = 0.25;

  // Stadium camera flashbulbs
  private flashMesh!: THREE.InstancedMesh;
  private flashCount = 48;
  private flashData: { pos: THREE.Vector3; life: number; cooldown: number; scale: number }[] = [];

  // Stage pyro burst particles
  private pyroMesh!: THREE.InstancedMesh;
  private pyroParticles: PyroParticle[] = [];
  private readonly maxPyro = 220;

  // Dynamic ring rim lights (pulse on finisher / impact)
  private readonly mainOverheadSpot: THREE.SpotLight;
  private readonly rimRedLight: THREE.PointLight;
  private readonly rimBlueLight: THREE.PointLight;
  private readonly stageGlowLight: THREE.PointLight;

  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color('#05060a');
    scene.fog = new THREE.FogExp2('#070910', 0.019);

    // 1. Lighting Architecture — Cinematic WWE TV Broadcast Ring Rig
    const hemi = new THREE.HemisphereLight('#a8c4ef', '#1a1513', 0.36);
    this.group.add(hemi);

    // Primary overhead arena broadcast spotlight (sharp grounded shadows without blowing out matte canvas)
    this.mainOverheadSpot = new THREE.SpotLight('#f7f4ee', 50, 26, Math.PI * 0.34, 0.58, 1.4);
    this.mainOverheadSpot.position.set(0.4, 7.6, 0.6);
    this.mainOverheadSpot.target.position.set(0, 0, 0);
    this.mainOverheadSpot.castShadow = true;
    this.mainOverheadSpot.shadow.mapSize.set(2048, 2048);
    this.mainOverheadSpot.shadow.camera.near = 2.0;
    this.mainOverheadSpot.shadow.camera.far = 16.0;
    this.mainOverheadSpot.shadow.bias = -0.0005;
    this.group.add(this.mainOverheadSpot);
    this.group.add(this.mainOverheadSpot.target);

    // Secondary sculpted key light to carve pectoral/ab/face relief cleanly
    const keyDir = new THREE.DirectionalLight('#f4e2cf', 0.95);
    keyDir.position.set(4.5, 6.2, 4.2);
    this.group.add(keyDir);

    // Dramatic WWE crimson & cool arena blue rim lights from opposite corners
    this.rimRedLight = new THREE.PointLight('#ef4444', 22, 20, 1.5);
    this.rimRedLight.position.set(-5.6, 3.5, -4.6);
    this.group.add(this.rimRedLight);

    this.rimBlueLight = new THREE.PointLight('#38bdf8', 20, 20, 1.5);
    this.rimBlueLight.position.set(5.6, 3.5, 4.6);
    this.group.add(this.rimBlueLight);

    // Titantron stage backlight wash
    this.stageGlowLight = new THREE.PointLight('#f59e0b', 38, 26, 1.4);
    this.stageGlowLight.position.set(0, 4.2, -13.5);
    this.group.add(this.stageGlowLight);

    // 2. Build all architectural arena elements
    this.buildRingStructure();
    this.buildRingRopes();
    this.buildTurnbucklesAndPosts();
    this.buildRingsideProps();
    this.buildLightingTrussAndVolumetricBeams();
    this.buildTitantronStage();
    this.buildStadiumBowlAndCrowd();
    this.buildFlashbulbs();
    this.buildPyroSystem();

    scene.add(this.group);
  }

  private buildRingStructure(): void {
    const matTex = createRingMatTextures();
    const leatherTex = createLeatherTextures('#14151a', '#b91c1c');

    // Ring Mat top surface (subtle spring group)
    const matGeo = new THREE.BoxGeometry(RING_HALF * 2, 0.14, RING_HALF * 2, 8, 1, 8);
    const matMaterial = new THREE.MeshStandardNodeMaterial({
      map: matTex.map,
      bumpMap: matTex.bumpMap,
      bumpScale: 0.018,
      roughnessMap: matTex.roughnessMap,
      roughness: 0.86,
      metalness: 0.04,
    });
    const matMesh = new THREE.Mesh(matGeo, matMaterial);
    matMesh.position.y = -0.07;
    matMesh.receiveShadow = true;
    this.matGroup.add(matMesh);

    // Outer apron pad border (padded edge where ropes sit)
    const borderMat = new THREE.MeshStandardNodeMaterial({
      map: leatherTex.map,
      bumpMap: leatherTex.bumpMap,
      bumpScale: 0.012,
      roughness: 0.55,
      metalness: 0.1,
    });
    const apronThickness = 0.14;
    const apronWidth = RING_HALF * 2 + 0.56;
    const apronBase = new THREE.Mesh(
      new THREE.BoxGeometry(apronWidth, apronThickness, apronWidth),
      borderMat
    );
    apronBase.position.y = -0.14;
    apronBase.receiveShadow = true;
    this.matGroup.add(apronBase);

    this.group.add(this.matGroup);

    // Ring Apron Skirt + Glowing LED Apron Boards on all 4 sides
    const skirtH = Math.abs(ARENA_FLOOR_Y) - 0.14;
    const skirtCore = new THREE.Mesh(
      new THREE.BoxGeometry(apronWidth - 0.04, skirtH, apronWidth - 0.04),
      new THREE.MeshStandardNodeMaterial({
        color: '#0e0f13',
        roughness: 0.85,
        metalness: 0.2,
      })
    );
    skirtCore.position.y = ARENA_FLOOR_Y + skirtH * 0.5;
    skirtCore.receiveShadow = true;
    this.group.add(skirtCore);

    // Live LED Apron displays mounted onto the ring skirt faces
    const ledApronMat = new THREE.MeshStandardNodeMaterial({
      map: this.ledController.apronTexture,
      emissiveMap: this.ledController.apronTexture,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 0.95,
      roughness: 0.3,
      metalness: 0.1,
    });

    const ledW = RING_HALF * 2 - 0.4;
    const ledH = 0.72;
    const ledY = ARENA_FLOOR_Y + skirtH * 0.52;
    const apronDist = apronWidth * 0.5 + 0.01;
    const sides = [
      { pos: [0, ledY, apronDist], rotY: 0 },
      { pos: [0, ledY, -apronDist], rotY: Math.PI },
      { pos: [apronDist, ledY, 0], rotY: Math.PI / 2 },
      { pos: [-apronDist, ledY, 0], rotY: -Math.PI / 2 },
    ];
    for (const s of sides) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(ledW, ledH), ledApronMat);
      panel.position.set(s.pos[0], s.pos[1], s.pos[2]);
      panel.rotation.y = s.rotY;
      this.group.add(panel);
    }

    // Dark rubberized ringside protective floor mats
    const ringsideFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(16.5, 16.5),
      new THREE.MeshStandardNodeMaterial({
        color: '#121318',
        roughness: 0.75,
        metalness: 0.08,
      })
    );
    ringsideFloor.rotation.x = -Math.PI / 2;
    ringsideFloor.position.y = ARENA_FLOOR_Y;
    ringsideFloor.receiveShadow = true;
    this.group.add(ringsideFloor);

    // Outer stadium concrete arena floor
    const arenaFloor = new THREE.Mesh(
      new THREE.CircleGeometry(42, 48),
      new THREE.MeshStandardNodeMaterial({
        color: '#090a0e',
        roughness: 0.9,
        metalness: 0.05,
      })
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = ARENA_FLOOR_Y - 0.01;
    this.group.add(arenaFloor);
  }

  private buildRingRopes(): void {
    const heights = [0.46, 0.92, 1.38];
    const colors = ['#c81e1e', '#1e2026', '#c81e1e']; // Authentic crimson/black/crimson WWE ropes
    const ropeRadius = 0.024;
    const segs = 28;
    const ropeOffset = RING_HALF - 0.17; // 2.88m
    const halfSpan = ropeOffset - 0.14;

    const sideDefs: { side: RopeStrand['side']; axis: 'x' | 'z'; sign: number }[] = [
      { side: 'north', axis: 'z', sign: -1 },
      { side: 'south', axis: 'z', sign: 1 },
      { side: 'east', axis: 'x', sign: 1 },
      { side: 'west', axis: 'x', sign: -1 },
    ];

    for (let hIdx = 0; hIdx < heights.length; hIdx++) {
      const y = heights[hIdx];
      const ropeMat = new THREE.MeshStandardNodeMaterial({
        color: colors[hIdx],
        roughness: 0.42,
        metalness: 0.18,
      });

      for (const sd of sideDefs) {
        const cylGeo = new THREE.CylinderGeometry(ropeRadius, ropeRadius, halfSpan * 2, 10, segs, false);
        // Orient cylinder along X or Z
        if (sd.axis === 'z') {
          cylGeo.rotateZ(Math.PI / 2);
        } else {
          cylGeo.rotateX(Math.PI / 2);
        }
        const posAttr = cylGeo.attributes.position as THREE.BufferAttribute;
        const basePositions = new Float32Array(posAttr.array);

        const mesh = new THREE.Mesh(cylGeo, ropeMat);
        mesh.castShadow = true;
        if (sd.axis === 'z') {
          mesh.position.set(0, y, sd.sign * ropeOffset);
        } else {
          mesh.position.set(sd.sign * ropeOffset, y, 0);
        }
        this.group.add(mesh);

        this.ropes.push({
          mesh,
          geometry: cylGeo,
          basePositions,
          side: sd.side,
          height: y,
          displacement: 0,
          velocity: 0,
          impactU: 0,
        });
      }
    }
  }

  private buildTurnbucklesAndPosts(): void {
    const postDist = RING_HALF + 0.06;
    const postHeight = 1.65 - ARENA_FLOOR_Y;

    const steelPostMat = new THREE.MeshStandardNodeMaterial({
      color: '#1e2128',
      roughness: 0.28,
      metalness: 0.88,
    });
    const chromeMat = new THREE.MeshStandardNodeMaterial({
      color: '#d4d8e2',
      roughness: 0.18,
      metalness: 0.96,
    });
    const redPadMat = new THREE.MeshStandardNodeMaterial({
      color: '#b91c1c',
      roughness: 0.48,
      metalness: 0.08,
    });
    const goldAccentMat = new THREE.MeshStandardNodeMaterial({
      color: '#d4a13e',
      roughness: 0.25,
      metalness: 0.88,
    });

    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];

    for (const [cx, cz] of corners) {
      const px = cx * postDist;
      const pz = cz * postDist;

      // Thick steel structural ring post (LED-accented modern WWE style)
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, postHeight, 16), steelPostMat);
      post.position.set(px, ARENA_FLOOR_Y + postHeight * 0.5, pz);
      post.castShadow = true;
      this.group.add(post);

      // Glowing vertical LED accent strip facing into the ring on each steel post
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 1.38, 0.04),
        new THREE.MeshStandardNodeMaterial({
          color: '#ef4444',
          emissive: new THREE.Color('#dc2626'),
          emissiveIntensity: 2.2,
          roughness: 0.2,
        })
      );
      ledStrip.position.set(px - cx * 0.075, 0.78, pz - cz * 0.075);
      this.group.add(ledStrip);

      // Chrome cap ring on top of post
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.05, 16), goldAccentMat);
      cap.position.set(px, 1.66, pz);
      this.group.add(cap);

      // 3 Padded Turnbuckles + Steel Turnbuckle Bolts pointing toward ring center
      const dirToCenter = new THREE.Vector3(-cx, 0, -cz).normalize();
      const yaw = Math.atan2(dirToCenter.x, dirToCenter.z);

      for (const h of [0.46, 0.92, 1.38]) {
        const tbGroup = new THREE.Group();
        tbGroup.position.set(px, h, pz);
        tbGroup.rotation.y = yaw;

        // Steel tension rod
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), chromeMat);
        rod.rotation.x = Math.PI / 2;
        rod.position.z = 0.14;
        tbGroup.add(rod);

        // Padded leather turnbuckle cushion
        const pad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.28, 0.14), redPadMat);
        pad.position.z = 0.28;
        pad.castShadow = true;
        tbGroup.add(pad);

        // Gold trim band on cushion
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.114, 0.04, 0.144), goldAccentMat);
        trim.position.z = 0.28;
        tbGroup.add(trim);

        this.group.add(tbGroup);
      }
    }
  }

  private buildRingsideProps(): void {
    const steelMat = new THREE.MeshStandardNodeMaterial({
      color: '#8b929e',
      roughness: 0.35,
      metalness: 0.85,
    });
    const darkPanelMat = new THREE.MeshStandardNodeMaterial({
      color: '#111216',
      roughness: 0.5,
      metalness: 0.3,
    });

    // Steel Ring Steps at two opposite corners
    for (const [sx, sz, rotY] of [
      [-RING_HALF - 0.65, RING_HALF + 0.15, Math.PI / 2],
      [RING_HALF + 0.65, -RING_HALF - 0.15, -Math.PI / 2],
    ]) {
      const steps = new THREE.Group();
      steps.position.set(sx, ARENA_FLOOR_Y, sz);
      steps.rotation.y = rotY;

      const lowerStep = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.62), steelMat);
      lowerStep.position.set(0, 0.21, 0.35);
      steps.add(lowerStep);

      const upperStep = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 0.56), steelMat);
      upperStep.position.set(0, 0.41, -0.18);
      steps.add(upperStep);

      this.group.add(steps);
    }

    // Ringside Broadcast Announce Table (+ monitors & chairs)
    const tableGroup = new THREE.Group();
    tableGroup.position.set(0, ARENA_FLOOR_Y, RING_HALF + 2.65);

    const deskBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.92, 0.95), darkPanelMat);
    deskBody.position.y = 0.46;
    tableGroup.add(deskBody);

    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(2.74, 0.08, 1.08),
      new THREE.MeshStandardNodeMaterial({ color: '#1d1f26', roughness: 0.35, metalness: 0.4 })
    );
    deskTop.position.y = 0.94;
    tableGroup.add(deskTop);

    // Glowing broadcast desk monitors
    const monMat = new THREE.MeshStandardNodeMaterial({
      color: '#111827',
      emissive: new THREE.Color('#2563eb'),
      emissiveIntensity: 0.7,
      roughness: 0.2,
    });
    for (const mx of [-0.65, 0.65]) {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.06), monMat);
      mon.position.set(mx, 1.09, -0.05);
      mon.rotation.x = -0.35;
      tableGroup.add(mon);
    }
    this.group.add(tableGroup);

    // Padded Ringside Guardrail Barricade encircling the ringside area
    const railMat = new THREE.MeshStandardNodeMaterial({
      color: '#16171d',
      roughness: 0.68,
      metalness: 0.15,
    });
    const railH = 1.02;
    const railDist = 6.35;
    // South, East, West full barricades; North split for entrance ramp
    const railSegments: [number, number, number, number][] = [
      [0, railDist, railDist * 2, 0.22],
      [railDist, 0, 0.22, railDist * 2],
      [-railDist, 0, 0.22, railDist * 2],
      [-4.1, -railDist, 4.5, 0.22],
      [4.1, -railDist, 4.5, 0.22],
    ];
    for (const [rx, rz, rw, rd] of railSegments) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(rw, railH, rd), railMat);
      rail.position.set(rx, ARENA_FLOOR_Y + railH * 0.5, rz);
      this.group.add(rail);
    }
  }

  private buildLightingTrussAndVolumetricBeams(): void {
    const trussY = 7.45;
    const trussSpan = 6.9;
    const trussMat = new THREE.MeshStandardNodeMaterial({
      color: '#2c303a',
      roughness: 0.35,
      metalness: 0.85,
    });

    // Overhead rectangular steel box truss suspended directly above the ring
    const beamGeoX = new THREE.BoxGeometry(trussSpan, 0.28, 0.28);
    const beamGeoZ = new THREE.BoxGeometry(0.28, 0.28, trussSpan);
    for (const z of [-trussSpan * 0.5, trussSpan * 0.5]) {
      const b = new THREE.Mesh(beamGeoX, trussMat);
      b.position.set(0, trussY, z);
      this.spotRigGroup.add(b);
    }
    for (const x of [-trussSpan * 0.5, trussSpan * 0.5]) {
      const b = new THREE.Mesh(beamGeoZ, trussMat);
      b.position.set(x, trussY, 0);
      this.spotRigGroup.add(b);
    }
    // Cross-members
    const cross = new THREE.Mesh(new THREE.BoxGeometry(trussSpan, 0.22, 0.22), trussMat);
    cross.position.set(0, trussY, 0);
    this.spotRigGroup.add(cross);

    // Emissive stadium lamp banks under truss (gives crisp bloom!)
    const lampMat = new THREE.MeshStandardNodeMaterial({
      color: '#ffffff',
      emissive: new THREE.Color('#fff5e0'),
      emissiveIntensity: 3.6,
      roughness: 0.1,
    });
    for (let i = -2; i <= 2; i++) {
      for (const side of [-1, 1]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.28), lampMat);
        lamp.position.set(i * 1.25, trussY - 0.18, side * trussSpan * 0.5);
        this.spotRigGroup.add(lamp);
      }
    }

    // Custom TSL Volumetric Haze Spotlight Cones (WebGPU / TSL Node Material!)
    const createVolumetricBeamMat = (phaseOffset: number) => {
      const mat = new THREE.MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });

      const beamNode = Fn(() => {
        const vUv = uv();
        // Vertical attenuation: brighter near lamp (v=1), soft fade near floor (v=0)
        const verticalFade = smoothstep(float(0.0), float(0.85), vUv.y).mul(
          smoothstep(float(1.0), float(0.88), vUv.y)
        );
        // Soft grazing-angle Fresnel so cone edges never look like sharp polygons
        const ndotv = abs(dot(normalView, positionViewDirection));
        const edgeSoft = pow(ndotv, float(1.75));
        // Subtle animated drifting stadium haze / dust motes
        const haze = sin(vUv.y.mul(14.0).sub(time.mul(0.85)).add(float(phaseOffset)))
          .mul(0.14)
          .add(0.86);
        const alpha = verticalFade.mul(edgeSoft).mul(haze).mul(this.beamIntensityUniform);
        return this.beamColorUniform.mul(alpha);
      });

      mat.colorNode = beamNode();
      mat.opacityNode = float(1.0);
      return mat;
    };

    const beamOrigins: [number, number, number, number, number][] = [
      [-3.2, -3.2, 0.35, -0.35, 0.55],
      [3.2, -3.2, -0.35, -0.35, 0.48],
      [-3.2, 3.2, 0.35, 0.35, 0.62],
      [3.2, 3.2, -0.35, 0.35, 0.52],
      [-7.5, -12.0, 0.22, 0.18, 0.8],
      [7.5, -12.0, -0.22, 0.18, 0.72],
    ];

    beamOrigins.forEach(([bx, bz, rx, rz, speed], idx) => {
      const coneGeo = new THREE.ConeGeometry(2.4, 9.2, 24, 1, true);
      // Pivot at apex
      coneGeo.translate(0, -4.6, 0);
      const cone = new THREE.Mesh(coneGeo, createVolumetricBeamMat(idx * 1.3));
      cone.position.set(bx, trussY - 0.15, bz);
      cone.rotation.set(rx, 0, rz);
      this.spotRigGroup.add(cone);
      this.movingBeams.push({
        mesh: cone,
        baseRotX: rx,
        baseRotZ: rz,
        speed,
        phase: idx * 1.57,
      });
    });

    this.group.add(this.spotRigGroup);
  }

  private buildTitantronStage(): void {
    const stageZ = -16.5;

    // Elevated Entrance Ramp running from stage toward ringside
    const ramp = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 0.24, 10.6),
      new THREE.MeshStandardNodeMaterial({
        color: '#14161c',
        roughness: 0.32,
        metalness: 0.72,
      })
    );
    ramp.position.set(0, ARENA_FLOOR_Y + 0.12, -11.4);
    this.group.add(ramp);

    // Twin glowing crimson LED ramp edge strips
    const stripMat = new THREE.MeshStandardNodeMaterial({
      color: '#ef4444',
      emissive: new THREE.Color('#dc2626'),
      emissiveIntensity: 2.5,
      roughness: 0.2,
    });
    for (const sx of [-1.72, 1.72]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 10.5), stripMat);
      strip.position.set(sx, ARENA_FLOOR_Y + 0.26, -11.4);
      this.group.add(strip);
    }

    // Massive Titantron Steel Truss Frame
    const frameMat = new THREE.MeshStandardNodeMaterial({
      color: '#1b1d24',
      roughness: 0.4,
      metalness: 0.85,
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(13.2, 6.9, 0.6), frameMat);
    frame.position.set(0, 3.0, stageZ - 0.35);
    this.group.add(frame);

    // Side Stage Pillars with Gold LED accent panels
    for (const px of [-7.4, 7.4]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.6, 1.1), frameMat);
      pillar.position.set(px, 2.7, stageZ);
      this.group.add(pillar);

      const ledAccent = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 6.6, 0.12),
        new THREE.MeshStandardNodeMaterial({
          color: '#f59e0b',
          emissive: new THREE.Color('#e5b84b'),
          emissiveIntensity: 1.9,
        })
      );
      ledAccent.position.set(px, 2.7, stageZ + 0.56);
      this.group.add(ledAccent);
    }

    // Live Titantron Main LED Screen
    const screenMat = new THREE.MeshStandardNodeMaterial({
      map: this.ledController.titantronTexture,
      emissiveMap: this.ledController.titantronTexture,
      emissive: new THREE.Color('#ffffff'),
      emissiveIntensity: 1.25,
      roughness: 0.25,
      metalness: 0.05,
    });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 6.1), screenMat);
    screen.position.set(0, 3.0, stageZ + 0.02);
    this.group.add(screen);
  }

  private buildStadiumBowlAndCrowd(): void {
    // Tiered dark stadium bowl risers surrounding the arena
    const bowlMat = new THREE.MeshStandardNodeMaterial({
      color: '#0b0c12',
      roughness: 0.92,
      metalness: 0.08,
    });
    for (let tier = 0; tier < 7; tier++) {
      const innerR = 9.2 + tier * 2.1;
      const outerR = innerR + 2.05;
      const h = 0.65 + tier * 0.72;
      const riserGeo = new THREE.RingGeometry(innerR, outerR, 44, 1);
      riserGeo.rotateX(-Math.PI / 2);
      const riser = new THREE.Mesh(riserGeo, bowlMat);
      riser.position.y = ARENA_FLOOR_Y + h;
      this.group.add(riser);
    }

    // Generate ~1,500 Instanced Spectators across floor & tiered stadium bowl
    const positions: number[] = [];
    const phases: number[] = [];
    const bodyColors: THREE.Color[] = [];
    const headColors: THREE.Color[] = [];

    const shirtPalette = [
      '#111319', '#171922', '#1d202b', '#3a1216', '#4a151b',
      '#132238', '#18181b', '#222020', '#3d2410', '#202229',
    ];
    const skinPalette = ['#6b5244', '#5c4335', '#4a352a', '#745a4c', '#3c2920'];

    let seed = 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let tier = 0; tier < 7; tier++) {
      const radius = 9.8 + tier * 2.05;
      const y = ARENA_FLOOR_Y + 0.95 + tier * 0.72;
      const circumference = 2 * Math.PI * radius;
      const seatsInRing = Math.floor(circumference / 0.85);

      for (let s = 0; s < seatsInRing; s++) {
        const angle = (s / seatsInRing) * Math.PI * 2 + (rand() - 0.5) * 0.03;
        const x = Math.sin(angle) * radius;
        const z = Math.cos(angle) * radius;

        // Leave corridor open for the Titantron entrance ramp along -Z
        if (z < -7.5 && Math.abs(x) < 6.4) continue;
        // Slight organic seat occupancy gaps
        if (rand() < 0.08) continue;

        positions.push(x, y, z);
        phases.push(rand() * Math.PI * 2);

        const shirt = new THREE.Color(shirtPalette[Math.floor(rand() * shirtPalette.length)]);
        shirt.multiplyScalar(0.42 + rand() * 0.38);
        bodyColors.push(shirt);

        const skin = new THREE.Color(skinPalette[Math.floor(rand() * skinPalette.length)]);
        skin.multiplyScalar(0.55 + rand() * 0.25);
        headColors.push(skin);
      }
    }

    this.crowdCount = positions.length / 3;
    this.crowdBasePos = new Float32Array(positions);
    this.crowdPhase = new Float32Array(phases);

    // Broad-shouldered torso silhouette (flattened depth, wider shoulders — looks like seated fans, not bowling pins!)
    const bodyGeo = new THREE.CylinderGeometry(0.24, 0.19, 0.54, 7);
    bodyGeo.scale(1.0, 1.0, 0.52);
    const bodyMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.94,
      metalness: 0.02,
    });
    this.crowdBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, this.crowdCount);

    const headGeo = new THREE.SphereGeometry(0.115, 7, 6);
    headGeo.scale(0.92, 1.12, 0.96);
    const headMat = new THREE.MeshStandardNodeMaterial({
      roughness: 0.9,
      metalness: 0.0,
    });
    this.crowdHeads = new THREE.InstancedMesh(headGeo, headMat, this.crowdCount);

    for (let i = 0; i < this.crowdCount; i++) {
      const x = this.crowdBasePos[i * 3];
      const y = this.crowdBasePos[i * 3 + 1];
      const z = this.crowdBasePos[i * 3 + 2];
      const yaw = Math.atan2(-x, -z);

      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.crowdBodies.setMatrixAt(i, this.dummy.matrix);
      this.crowdBodies.setColorAt(i, bodyColors[i]);

      this.dummy.position.set(x, y + 0.38, z);
      this.dummy.updateMatrix();
      this.crowdHeads.setMatrixAt(i, this.dummy.matrix);
      this.crowdHeads.setColorAt(i, headColors[i]);
    }
    this.crowdBodies.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;
    if (this.crowdBodies.instanceColor) this.crowdBodies.instanceColor.needsUpdate = true;
    if (this.crowdHeads.instanceColor) this.crowdHeads.instanceColor.needsUpdate = true;

    this.group.add(this.crowdBodies);
    this.group.add(this.crowdHeads);
  }

  private buildFlashbulbs(): void {
    const geo = new THREE.PlaneGeometry(0.32, 0.32);
    const mat = new THREE.MeshBasicNodeMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flashMesh = new THREE.InstancedMesh(geo, mat, this.flashCount);
    for (let i = 0; i < this.flashCount; i++) {
      this.flashData.push({
        pos: new THREE.Vector3(0, -100, 0),
        life: 0,
        cooldown: Math.random() * 2.5,
        scale: 0.8 + Math.random() * 1.1,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.flashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.group.add(this.flashMesh);
  }

  private buildPyroSystem(): void {
    const geo = new THREE.OctahedronGeometry(0.08, 0);
    const mat = new THREE.MeshBasicNodeMaterial({
      color: '#ffcf66',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.pyroMesh = new THREE.InstancedMesh(geo, mat, this.maxPyro);
    for (let i = 0; i < this.maxPyro; i++) {
      this.pyroParticles.push({
        pos: new THREE.Vector3(0, -100, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
      });
      this.dummy.position.set(0, -100, 0);
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.pyroMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.group.add(this.pyroMesh);
  }

  /** Trigger ring canvas spring bounce when someone gets slammed! */
  public triggerMatSlam(intensity = 1.0): void {
    this.matBounceVel = -1.65 * Math.min(intensity, 1.8);
    this.pulseCrowdExcitement(Math.min(1.0, 0.55 + intensity * 0.4));
  }

  /** Trigger dynamic elastic spring wave on a ring rope side! */
  public triggerRopeImpact(side: RopeStrand['side'], impactU: number, strength = 1.0): void {
    for (const r of this.ropes) {
      if (r.side === side) {
        r.velocity += 5.4 * strength * (r.height > 0.6 ? 1.0 : 0.65);
        r.impactU = THREE.MathUtils.clamp(impactU, -0.85, 0.85);
      }
    }
  }

  /** Fire golden WWE stage pyro cannons beside the Titantron! */
  public triggerStagePyro(burstCount = 120): void {
    const emitters = [-5.4, -2.5, 2.5, 5.4];
    let spawned = 0;
    for (let i = 0; i < this.maxPyro && spawned < burstCount; i++) {
      const p = this.pyroParticles[i];
      if (p.life <= 0) {
        const ex = emitters[spawned % emitters.length];
        p.pos.set(ex + (Math.random() - 0.5) * 0.4, ARENA_FLOOR_Y + 0.4, -15.4);
        p.vel.set(
          (Math.random() - 0.5) * 3.8,
          6.2 + Math.random() * 7.5,
          (Math.random() - 0.5) * 2.4
        );
        p.maxLife = 0.8 + Math.random() * 0.85;
        p.life = p.maxLife;
        spawned++;
      }
    }
    this.stageGlowLight.intensity = 140;
    this.pulseCrowdExcitement(1.0);
  }

  public pulseCrowdExcitement(level: number): void {
    this.targetExcitement = Math.max(this.targetExcitement, THREE.MathUtils.clamp(level, 0.25, 1.0));
  }

  public setLightingMood(mode: 'normal' | 'finisher' | 'victory'): void {
    if (mode === 'finisher') {
      this.beamColorUniform.value.set('#fbbf24');
      this.beamIntensityUniform.value = 0.24;
      this.rimRedLight.intensity = 52;
    } else if (mode === 'victory') {
      this.beamColorUniform.value.set('#fde047');
      this.beamIntensityUniform.value = 0.26;
      this.rimRedLight.intensity = 38;
      this.rimBlueLight.intensity = 42;
    } else {
      this.beamColorUniform.value.set('#dbeafe');
      this.beamIntensityUniform.value = 0.16;
      this.rimRedLight.intensity = 28;
      this.rimBlueLight.intensity = 24;
    }
  }

  public update(dt: number, elapsed: number, cameraPos: THREE.Vector3): void {
    // 1. Live LED Titantron & Apron update
    this.ledController.update(elapsed);

    // 2. Mat spring bounce physics
    if (Math.abs(this.matBounceY) > 0.0005 || Math.abs(this.matBounceVel) > 0.001) {
      const k = 185;
      const damp = 14;
      const acc = -k * this.matBounceY - damp * this.matBounceVel;
      this.matBounceVel += acc * dt;
      this.matBounceY += this.matBounceVel * dt;
      this.matGroup.position.y = THREE.MathUtils.clamp(this.matBounceY, -0.11, 0.06);
    } else {
      this.matGroup.position.y = 0;
    }

    // 3. Elastic ring rope wave physics
    for (const r of this.ropes) {
      if (Math.abs(r.displacement) > 0.0005 || Math.abs(r.velocity) > 0.001) {
        const k = 210;
        const damp = 9.5;
        const acc = -k * r.displacement - damp * r.velocity;
        r.velocity += acc * dt;
        r.displacement += r.velocity * dt;

        const posAttr = r.geometry.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const base = r.basePositions;
        const isZSide = r.side === 'north' || r.side === 'south';
        const outSign = r.side === 'north' || r.side === 'west' ? -1 : 1;
        const halfSpan = RING_HALF - 0.31;

        for (let i = 0; i < arr.length; i += 3) {
          const along = isZSide ? base[i] : base[i + 2];
          const normT = THREE.MathUtils.clamp(along / halfSpan, -1, 1);
          // Smooth clamped sine envelope pinned at both corner posts
          const envelope = Math.cos(normT * Math.PI * 0.5);
          const impactBias = Math.exp(-Math.pow((normT - r.impactU) * 1.4, 2));
          const offset = r.displacement * envelope * (0.45 + 0.55 * impactBias) * outSign;

          if (isZSide) {
            arr[i + 2] = base[i + 2] + offset;
          } else {
            arr[i] = base[i] + offset;
          }
        }
        posAttr.needsUpdate = true;
      }
    }

    // 4. Sweeping arena volumetric spotlight cones
    for (const b of this.movingBeams) {
      b.mesh.rotation.x = b.baseRotX + Math.sin(elapsed * b.speed + b.phase) * 0.14;
      b.mesh.rotation.z = b.baseRotZ + Math.cos(elapsed * b.speed * 0.8 + b.phase) * 0.14;
    }

    // Stage light cool-down after pyro
    this.stageGlowLight.intensity = THREE.MathUtils.lerp(this.stageGlowLight.intensity, 45, dt * 3.5);

    // 5. Cheering stadium crowd animation (lightweight bounce wave)
    this.targetExcitement = Math.max(0.22, this.targetExcitement - dt * 0.14);
    this.crowdExcitement = THREE.MathUtils.lerp(this.crowdExcitement, this.targetExcitement, dt * 3.0);

    const bounceAmp = 0.035 + this.crowdExcitement * 0.14;
    const bounceSpeed = 4.5 + this.crowdExcitement * 6.5;
    for (let i = 0; i < this.crowdCount; i++) {
      const x = this.crowdBasePos[i * 3];
      const y = this.crowdBasePos[i * 3 + 1];
      const z = this.crowdBasePos[i * 3 + 2];
      const hop = Math.max(0, Math.sin(elapsed * bounceSpeed + this.crowdPhase[i])) * bounceAmp;
      const yaw = Math.atan2(-x, -z);

      this.dummy.position.set(x, y + hop, z);
      this.dummy.rotation.set(0, yaw, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.crowdBodies.setMatrixAt(i, this.dummy.matrix);

      this.dummy.position.set(x, y + 0.38 + hop, z);
      this.dummy.updateMatrix();
      this.crowdHeads.setMatrixAt(i, this.dummy.matrix);
    }
    this.crowdBodies.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;

    // 6. Camera flashbulbs popping in the dark stadium stands
    const flashRateBoost = 1 + this.crowdExcitement * 2.5;
    for (let i = 0; i < this.flashCount; i++) {
      const f = this.flashData[i];
      if (f.life > 0) {
        f.life -= dt;
        const s = Math.max(0, (f.life / 0.12) * f.scale);
        this.dummy.position.copy(f.pos);
        this.dummy.lookAt(cameraPos);
        this.dummy.scale.set(s, s, s);
      } else {
        f.cooldown -= dt * flashRateBoost;
        if (f.cooldown <= 0) {
          const angle = Math.random() * Math.PI * 2;
          const r = 10.5 + Math.random() * 12;
          f.pos.set(Math.sin(angle) * r, 0.5 + Math.random() * 5.2, Math.cos(angle) * r);
          f.life = 0.08 + Math.random() * 0.07;
          f.cooldown = 0.7 + Math.random() * 3.4;
          f.scale = 0.65 + Math.random() * 1.05;
        }
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
      }
      this.dummy.updateMatrix();
      this.flashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.flashMesh.instanceMatrix.needsUpdate = true;

    // 7. Pyro spark particles
    let pyroActive = false;
    for (let i = 0; i < this.maxPyro; i++) {
      const p = this.pyroParticles[i];
      if (p.life > 0) {
        pyroActive = true;
        p.life -= dt;
        p.vel.y -= 11.5 * dt;
        p.pos.addScaledVector(p.vel, dt);
        const s = Math.max(0, (p.life / p.maxLife) * 1.4);
        this.dummy.position.copy(p.pos);
        this.dummy.rotation.set(elapsed * 4, elapsed * 3, 0);
        this.dummy.scale.set(s, s * 2.4, s);
        this.dummy.updateMatrix();
        this.pyroMesh.setMatrixAt(i, this.dummy.matrix);
      } else {
        this.dummy.position.set(0, -100, 0);
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.pyroMesh.setMatrixAt(i, this.dummy.matrix);
      }
    }
    if (pyroActive || this.stageGlowLight.intensity > 46) {
      this.pyroMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
