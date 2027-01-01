import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export interface IntroSceneOptions {
  container: HTMLElement;
  onShowFinal: () => void;
}

export interface IntroSceneHandle {
  triggerReveal: () => void;
  setPointerNormalized: (nx: number, ny: number) => void;
  pulseTap: () => void;
  dispose: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function createFloorRoughnessTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "rgb(72,72,72)";
    ctx.fillRect(0, 0, size, size);
    // Subtle organic slate/wet micro-variation (deterministic pseudo-random)
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 58;
      const shade = Math.floor(28 + rand() * 75);
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${shade},${shade},${shade},0.28)`);
      grad.addColorStop(1, "rgba(72,72,72,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine horizontal brushed sheen lines
    ctx.strokeStyle = "rgba(180,180,180,0.06)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 160; i++) {
      const y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(rand() * size * 0.4, y);
      ctx.lineTo(size * (0.45 + rand() * 0.55), y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  return tex;
}

function createFloorGlowTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size / 2;

    // Subtle deep crimson reflection pool directly beneath T & B (absorbs smoothly to black)
    const pool = ctx.createRadialGradient(half - 44, half, 0, half, half, half * 0.56);
    pool.addColorStop(0.0, "rgba(180, 12, 20, 0.22)");
    pool.addColorStop(0.28, "rgba(105, 8, 14, 0.12)");
    pool.addColorStop(0.62, "rgba(24, 4, 8, 0.04)");
    pool.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = pool;
    ctx.fillRect(0, 0, size, size);

    // Very soft neutral reflection under the off-white B (no bright gray cast)
    const bPool = ctx.createRadialGradient(half + 115, half + 8, 0, half + 115, half + 8, half * 0.28);
    bPool.addColorStop(0.0, "rgba(165, 168, 178, 0.06)");
    bPool.addColorStop(0.55, "rgba(95, 98, 108, 0.02)");
    bPool.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = bPool;
    ctx.fillRect(0, 0, size, size);

    // Whisper-thin concentric crimson rings fading gracefully into pure black
    const drawRing = (radius: number, color: string, width: number) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(half, half, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    drawRing(size * 0.255, "rgba(210, 28, 36, 0.20)", 1.5);
    drawRing(size * 0.255, "rgba(229, 55, 60, 0.07)", 4.2);
    drawRing(size * 0.395, "rgba(180, 22, 30, 0.10)", 1.2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBrushedMetalTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "rgb(82,82,82)";
    ctx.fillRect(0, 0, size, size);
    let seed = 8831;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 420; i++) {
      const y = rand() * size;
      const v = Math.floor(62 + rand() * 54);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.32)`;
      ctx.lineWidth = 0.6 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y + (rand() - 0.5) * 4);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const half = size / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, "rgba(0, 0, 0, 0.90)");
    g.addColorStop(0.45, "rgba(0, 0, 0, 0.55)");
    g.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(c);
}

function createGlintTexture(isCool: boolean): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (ctx) {
    const cx = w / 2;
    const cy = h / 2;

    // Sharp horizontal anamorphic streak
    const hGrad = ctx.createLinearGradient(0, cy, w, cy);
    if (isCool) {
      hGrad.addColorStop(0.0, "rgba(180,210,255,0)");
      hGrad.addColorStop(0.35, "rgba(205,222,255,0.22)");
      hGrad.addColorStop(0.5, "rgba(255,255,255,0.95)");
      hGrad.addColorStop(0.65, "rgba(205,222,255,0.22)");
      hGrad.addColorStop(1.0, "rgba(180,210,255,0)");
    } else {
      hGrad.addColorStop(0.0, "rgba(229,9,20,0)");
      hGrad.addColorStop(0.32, "rgba(255,48,58,0.26)");
      hGrad.addColorStop(0.5, "rgba(255,235,230,0.98)");
      hGrad.addColorStop(0.68, "rgba(255,48,58,0.26)");
      hGrad.addColorStop(1.0, "rgba(229,9,20,0)");
    }
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, cy - 2.2, w, 4.4);

    // Core bloom
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 52);
    if (isCool) {
      core.addColorStop(0.0, "rgba(255,255,255,0.95)");
      core.addColorStop(0.22, "rgba(200,220,255,0.35)");
      core.addColorStop(1.0, "rgba(140,170,255,0)");
    } else {
      core.addColorStop(0.0, "rgba(255,245,242,0.98)");
      core.addColorStop(0.24, "rgba(255,55,60,0.42)");
      core.addColorStop(1.0, "rgba(229,9,20,0)");
    }
    ctx.fillStyle = core;
    ctx.fillRect(cx - 56, 0, 112, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBokehParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, "rgba(255, 240, 225, 1.0)");
    grad.addColorStop(0.32, "rgba(255, 130, 72, 0.72)");
    grad.addColorStop(0.68, "rgba(229, 24, 30, 0.22)");
    grad.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBackdropShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec2 uPointer;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.02;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        vec2 skyUv = vec2(d.x - uPointer.x * 0.05, d.y - uPointer.y * 0.04);

        vec3 black = vec3(0.008, 0.007, 0.009);
        vec3 darkWine = vec3(0.055, 0.006, 0.010);
        vec3 crimson = vec3(0.68, 0.032, 0.052);

        // Restrained cinema halo directly behind the interlocking TB monolith
        float frontMask = smoothstep(-0.92, 0.08, -d.z);
        float cDist = length(vec2(skyUv.x * 0.88, skyUv.y * 1.48 + 0.06));
        float coreGlow = exp(-cDist * cDist * 5.2) * frontMask;

        // Barely perceptible deep-crimson volumetric smoke along the horizon
        float mistBand = exp(-abs(d.y + 0.12) * 6.4) * frontMask;
        vec2 mistUv = vec2(skyUv.x * 2.1 + uTime * 0.026, skyUv.y * 2.6 - uTime * 0.011);
        float n1 = fbm(mistUv);
        float n2 = fbm(mistUv * 1.5 - vec2(uTime * 0.020, -uTime * 0.009));
        float smoke = smoothstep(0.32, 0.88, n1 * 0.62 + n2 * 0.38);

        // Cinematic radial vignette keeping outer corners velvet black
        float radialV = smoothstep(1.18, 0.24, length(vec2(d.x * 1.15, d.y * 1.25)));

        vec3 col = black;
        col = mix(col, darkWine, mistBand * 0.48 * radialV);
        col += crimson * coreGlow * 0.14 * uIntensity * radialV;
        col += vec3(0.32, 0.035, 0.048) * smoke * mistBand * 0.28 * uIntensity * radialV;

        // Ultra-subtle cinema film grain
        float grain = (hash(gl_FragCoord.xy + fract(uTime) * 53.7) - 0.5) * 0.016;
        col = max(col + grain, 0.0);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createMistLayerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.24 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float xFade = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
        float yFade = smoothstep(0.0, 0.38, vUv.y) * smoothstep(1.0, 0.12, vUv.y);
        float n = fbm(vec2(vUv.x * 3.8 + uTime * 0.055, vUv.y * 2.2 - uTime * 0.018));
        float density = smoothstep(0.28, 0.85, n) * xFade * yFade;
        vec3 col = mix(vec3(0.42, 0.04, 0.06), vec3(0.75, 0.12, 0.14), density);
        gl_FragColor = vec4(col, density * uOpacity);
      }
    `,
  });
}

function createStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float x = abs(vUv.x - 0.5) * 2.0;
        float y = abs(vUv.y - 0.5) * 2.0;
        float beam = exp(-x * x * 5.0) * exp(-y * y * 50.0);
        float hot = exp(-x * x * 20.0) * exp(-y * y * 120.0);
        vec3 col = mix(vec3(0.95, 0.06, 0.12), vec3(1.0, 0.90, 0.88), hot);
        gl_FragColor = vec4(col, (beam * 0.9 + hot * 0.85) * uOpacity);
      }
    `,
  });
}

// Precision interlocking T shape matching reference silhouette
function buildLetterTGeometry(): { front: THREE.ExtrudeGeometry; trim: THREE.ExtrudeGeometry } {
  const s = new THREE.Shape();
  s.moveTo(-2.02, 1.10);
  s.lineTo(-0.18, 1.10);
  s.lineTo(-0.60, 0.54);
  s.lineTo(-0.92, 0.54);
  s.lineTo(-0.92, -1.10);
  s.lineTo(-1.46, -1.10);
  s.lineTo(-1.46, 0.54);
  s.lineTo(-2.02, 0.54);
  s.closePath();

  const front = new THREE.ExtrudeGeometry(s, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.036,
    bevelSegments: 6,
    curveSegments: 16,
  });
  front.translate(0, 0, -0.21);

  // Subtle recessed dark-chrome outer rim shell for metallic crispness
  const trim = new THREE.ExtrudeGeometry(s, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.056,
    bevelSegments: 3,
    curveSegments: 12,
  });
  trim.translate(0, 0, -0.24);

  return { front, trim };
}

// Precision interlocking pearl-white B shape wrapping the smoked Play notch
function buildLetterBGeometry(): { front: THREE.ExtrudeGeometry; trim: THREE.ExtrudeGeometry } {
  const s = new THREE.Shape();
  s.moveTo(0.02, 1.10);
  s.lineTo(1.12, 1.10);
  s.bezierCurveTo(1.68, 1.10, 1.88, 0.80, 1.88, 0.48);
  s.bezierCurveTo(1.88, 0.22, 1.72, 0.07, 1.48, 0.02);
  s.bezierCurveTo(1.82, -0.05, 1.96, -0.26, 1.96, -0.56);
  s.bezierCurveTo(1.96, -0.92, 1.66, -1.10, 1.16, -1.10);
  s.lineTo(-0.74, -1.10);
  s.lineTo(-0.74, -0.62);
  // Crisp V-notch carved cleanly for the smoked obsidian Play triangle
  s.lineTo(0.32, -0.01);
  s.lineTo(-0.44, 0.50);
  s.closePath();

  // Upper rounded-D counter hole
  const h1 = new THREE.Path();
  h1.moveTo(0.64, 0.70);
  h1.lineTo(1.06, 0.70);
  h1.quadraticCurveTo(1.30, 0.70, 1.30, 0.48);
  h1.quadraticCurveTo(1.30, 0.26, 1.06, 0.26);
  h1.lineTo(0.64, 0.26);
  h1.closePath();
  s.holes.push(h1);

  // Lower rounded-D counter hole
  const h2 = new THREE.Path();
  h2.moveTo(0.64, -0.26);
  h2.lineTo(1.10, -0.26);
  h2.quadraticCurveTo(1.36, -0.26, 1.36, -0.49);
  h2.quadraticCurveTo(1.36, -0.72, 1.10, -0.72);
  h2.lineTo(0.64, -0.72);
  h2.closePath();
  s.holes.push(h2);

  const front = new THREE.ExtrudeGeometry(s, {
    depth: 0.42,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.036,
    bevelSegments: 6,
    curveSegments: 24,
  });
  front.translate(0, 0, -0.21);

  const trim = new THREE.ExtrudeGeometry(s, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.052,
    bevelSegments: 3,
    curveSegments: 18,
  });
  trim.translate(0, 0, -0.24);

  return { front, trim };
}

// Sleek beveled smoked-obsidian Play triangle nestled inside B's V-notch
function buildPlayGeometry(): {
  body: THREE.ExtrudeGeometry;
  rim: THREE.ExtrudeGeometry;
  core: THREE.ExtrudeGeometry;
} {
  const s = new THREE.Shape();
  s.moveTo(-0.78, 0.40);
  s.lineTo(-0.04, -0.01);
  s.lineTo(-0.78, -0.42);
  s.closePath();

  const body = new THREE.ExtrudeGeometry(s, {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.048,
    bevelSize: 0.034,
    bevelSegments: 6,
  });
  body.translate(0, 0, -0.16);

  const rim = new THREE.ExtrudeGeometry(s, {
    depth: 0.28,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.048,
    bevelSegments: 3,
  });
  rim.translate(0, 0, -0.18);

  // Subtle recessed inner glowing crimson play core (echoes luxury reference)
  const sc = new THREE.Shape();
  sc.moveTo(-0.66, 0.23);
  sc.lineTo(-0.26, -0.01);
  sc.lineTo(-0.66, -0.25);
  sc.closePath();
  const core = new THREE.ExtrudeGeometry(sc, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.010,
    bevelSegments: 3,
  });
  core.translate(0, 0, 0.165);

  return { body, rim, core };
}

export function createIntroScene(options: IntroSceneOptions): IntroSceneHandle | null {
  const { container, onShowFinal } = options;
  const isSoftwareGl = detectSoftwareGl();

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: "high-performance",
    });
  } catch {
    return null;
  }

  const width = Math.max(container.clientWidth, window.innerWidth, 1);
  const height = Math.max(container.clientHeight, window.innerHeight, 1);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";
  renderer.shadowMap.enabled = false;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030203);
  scene.fog = new THREE.FogExp2(0x030203, 0.056);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRt = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRt.texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
  camera.position.set(0, 0.24, 11.2);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // 1) Cinematic Dark Obsidian-Burgundy Backdrop Dome
  const domeGeo = new THREE.SphereGeometry(28, 36, 24);
  const domeMat = createBackdropShaderMaterial();
  geometries.push(domeGeo);
  materials.push(domeMat);
  scene.add(new THREE.Mesh(domeGeo, domeMat));

  // 2) Low Drifting Volumetric Stage Mist planes (left/right horizon haze)
  const mistMat = createMistLayerMaterial();
  const mistGeo = new THREE.PlaneGeometry(18, 4.4);
  geometries.push(mistGeo);
  materials.push(mistMat);
  const mistBack = new THREE.Mesh(mistGeo, mistMat);
  mistBack.position.set(0, -0.35, -3.2);
  mistBack.renderOrder = 1;
  scene.add(mistBack);

  // 3) Luxury Satin-Lacquered Cinema Materials (no blown-out white)
  const brushedTex = createBrushedMetalTexture();
  textures.push(brushedTex);

  const crimsonLacquer = new THREE.MeshPhysicalMaterial({
    color: 0xa80710,
    emissive: 0x260104,
    emissiveIntensity: 0.30,
    roughness: 0.28,
    roughnessMap: brushedTex,
    metalness: 0.80,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
    reflectivity: 0.95,
  });
  const crimsonChromeTrim = new THREE.MeshStandardMaterial({
    color: 0x421216,
    roughness: 0.26,
    metalness: 0.92,
  });
  // Off-white / matte-satin pearl ivory (prevents blown-out highlights)
  const pearlWhite = new THREE.MeshPhysicalMaterial({
    color: 0xd5d6dd,
    roughness: 0.38,
    metalness: 0.08,
    clearcoat: 0.42,
    clearcoatRoughness: 0.30,
  });
  const pearlTrim = new THREE.MeshStandardMaterial({
    color: 0x9da1ac,
    roughness: 0.36,
    metalness: 0.56,
  });
  const playObsidian = new THREE.MeshPhysicalMaterial({
    color: 0x16161a,
    emissive: 0x140203,
    emissiveIntensity: 0.18,
    roughness: 0.22,
    metalness: 0.68,
    clearcoat: 0.95,
    clearcoatRoughness: 0.09,
  });
  const playSilverRim = new THREE.MeshStandardMaterial({
    color: 0xa2a6b2,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    roughness: 0.28,
    metalness: 0.88,
  });
  const playCoreMat = new THREE.MeshStandardMaterial({
    color: 0xff2836,
    emissive: 0xe50914,
    emissiveIntensity: 1.45,
    roughness: 0.22,
    metalness: 0.2,
  });
  materials.push(
    crimsonLacquer,
    crimsonChromeTrim,
    pearlWhite,
    pearlTrim,
    playObsidian,
    playSilverRim,
    playCoreMat
  );

  // Build Hero 3D Monogram (centered slightly higher so bottom label breathes)
  const FLOOR_Y = -1.18;
  const logoGroup = new THREE.Group();
  scene.add(logoGroup);

  const tGeos = buildLetterTGeometry();
  const tGroup = new THREE.Group();
  tGroup.add(new THREE.Mesh(tGeos.front, crimsonLacquer));
  tGroup.add(new THREE.Mesh(tGeos.trim, crimsonChromeTrim));
  geometries.push(tGeos.front, tGeos.trim);

  const bGeos = buildLetterBGeometry();
  const bGroup = new THREE.Group();
  bGroup.add(new THREE.Mesh(bGeos.front, pearlWhite));
  bGroup.add(new THREE.Mesh(bGeos.trim, pearlTrim));
  geometries.push(bGeos.front, bGeos.trim);

  const pGeos = buildPlayGeometry();
  const playGroup = new THREE.Group();
  playGroup.add(new THREE.Mesh(pGeos.body, playObsidian));
  playGroup.add(new THREE.Mesh(pGeos.rim, playSilverRim));
  playGroup.add(new THREE.Mesh(pGeos.core, playCoreMat));
  geometries.push(pGeos.body, pGeos.rim, pGeos.core);

  // Precision Anamorphic Glint Flares anchored right on the metal bevels
  const redGlintTex = createGlintTexture(false);
  const coolGlintTex = createGlintTexture(true);
  textures.push(redGlintTex, coolGlintTex);

  const tGlintMat = new THREE.SpriteMaterial({
    map: redGlintTex,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bGlintMat = new THREE.SpriteMaterial({
    map: coolGlintTex,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(tGlintMat, bGlintMat);

  const tGlintSprite = new THREE.Sprite(tGlintMat);
  tGlintSprite.position.set(-1.38, 1.09, 0.3);
  tGlintSprite.scale.set(2.8, 0.55, 1);
  tGroup.add(tGlintSprite);

  const bGlintSprite = new THREE.Sprite(bGlintMat);
  bGlintSprite.position.set(1.22, -1.07, 0.3);
  bGlintSprite.scale.set(2.5, 0.48, 1);
  bGroup.add(bGlintSprite);

  logoGroup.add(tGroup, bGroup, playGroup);

  // 4) Real Mirrored 3D Floor Reflection Clone (below wet translucent obsidian floor!)
  const reflectionGroup = new THREE.Group();
  const reflRedMat = new THREE.MeshStandardMaterial({
    color: 0x7e0a12,
    emissive: 0x360307,
    emissiveIntensity: 0.34,
    roughness: 0.56,
    metalness: 0.32,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
  });
  const reflWhiteMat = new THREE.MeshStandardMaterial({
    color: 0x9fa3ae,
    emissive: 0x16171d,
    emissiveIntensity: 0.22,
    roughness: 0.65,
    metalness: 0.12,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  const reflPlayMat = new THREE.MeshStandardMaterial({
    color: 0x26262e,
    roughness: 0.58,
    metalness: 0.30,
    transparent: true,
    opacity: 0.10,
    depthWrite: false,
  });
  materials.push(reflRedMat, reflWhiteMat, reflPlayMat);

  const rtMesh = new THREE.Mesh(tGeos.front, reflRedMat);
  const rbMesh = new THREE.Mesh(bGeos.front, reflWhiteMat);
  const rpMesh = new THREE.Mesh(pGeos.body, reflPlayMat);
  reflectionGroup.add(rtMesh, rbMesh, rpMesh);
  reflectionGroup.scale.set(1, -0.78, 1);
  reflectionGroup.position.set(0, FLOOR_Y * 1.78, 0);
  reflectionGroup.renderOrder = 0;
  scene.add(reflectionGroup);

  // 5) Dark Light-Absorbing Obsidian Floor fading seamlessly to black
  const roughTex = createFloorRoughnessTexture();
  textures.push(roughTex);
  const floorGeo = new THREE.PlaneGeometry(34, 34);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x040305,
    roughness: 0.64,
    roughnessMap: roughTex,
    metalness: 0.38,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = FLOOR_Y;
  floorMesh.renderOrder = 1;
  geometries.push(floorGeo);
  materials.push(floorMat);
  scene.add(floorMesh);

  const floorGlowTex = createFloorGlowTexture();
  floorGlowTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  textures.push(floorGlowTex);
  const floorGlowGeo = new THREE.PlaneGeometry(11.6, 11.6);
  const floorGlowMat = new THREE.MeshBasicMaterial({
    map: floorGlowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.96,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const floorGlowMesh = new THREE.Mesh(floorGlowGeo, floorGlowMat);
  floorGlowMesh.rotation.x = -Math.PI / 2;
  floorGlowMesh.position.y = FLOOR_Y + 0.012;
  floorGlowMesh.renderOrder = 2;
  geometries.push(floorGlowGeo);
  materials.push(floorGlowMat);
  scene.add(floorGlowMesh);

  // Soft contact shadows grounding T stem and B base directly onto the wet obsidian floor
  const shadowTex = createContactShadowTexture();
  textures.push(shadowTex);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  materials.push(shadowMat);
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  geometries.push(shadowGeo);
  const tShadow = new THREE.Mesh(shadowGeo, shadowMat);
  tShadow.rotation.x = -Math.PI / 2;
  tShadow.position.set(-1.18, FLOOR_Y + 0.018, 0);
  tShadow.scale.set(1.5, 1.35, 1);
  tShadow.renderOrder = 3;
  const bShadow = new THREE.Mesh(shadowGeo, shadowMat);
  bShadow.rotation.x = -Math.PI / 2;
  bShadow.position.set(0.62, FLOOR_Y + 0.018, 0);
  bShadow.scale.set(3.4, 1.5, 1);
  bShadow.renderOrder = 3;
  scene.add(tShadow, bShadow);

  // 6) Reveal Anamorphic Streak + Shockwave Ring
  const streakGeo = new THREE.PlaneGeometry(15, 1.45);
  const streakMat = createStreakMaterial();
  geometries.push(streakGeo);
  materials.push(streakMat);
  const streakMesh = new THREE.Mesh(streakGeo, streakMat);
  streakMesh.position.set(0, 0, 0.45);
  streakMesh.renderOrder = 10;
  scene.add(streakMesh);

  const shockGeo = new THREE.RingGeometry(0.6, 0.67, 64);
  const shockRingMat = new THREE.MeshBasicMaterial({
    color: 0xff2a38,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  geometries.push(shockGeo);
  materials.push(shockRingMat);
  const shockMesh = new THREE.Mesh(shockGeo, shockRingMat);
  shockMesh.position.set(-0.4, 0, 0.15);
  shockMesh.scale.setScalar(0.5);
  scene.add(shockMesh);

  // 7) Subtle Floating Warm Amber & Crimson Cinema Embers (refined density)
  const particleCount = 72;
  const pPos = new Float32Array(particleCount * 3);
  const pBaseX = new Float32Array(particleCount);
  const pBaseY = new Float32Array(particleCount);
  const pSpeed = new Float32Array(particleCount);
  const pPhase = new Float32Array(particleCount);
  const pColors = new Float32Array(particleCount * 3);

  const cAmber = new THREE.Color(0xff7236);
  const cCrimson = new THREE.Color(0xe51520);
  const cSoft = new THREE.Color(0xffb48a);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < particleCount; i++) {
    const x = (Math.random() - 0.5) * 14.5;
    const y = FLOOR_Y + 0.25 + Math.random() * 6.4;
    const z = -4.2 + Math.random() * 6.4;
    pPos[i * 3] = x;
    pPos[i * 3 + 1] = y;
    pPos[i * 3 + 2] = z;
    pBaseX[i] = x;
    pBaseY[i] = y;
    pSpeed[i] = 0.06 + Math.random() * 0.16;
    pPhase[i] = Math.random() * Math.PI * 2;
    const r = Math.random();
    if (r < 0.5) tmpColor.copy(cCrimson);
    else if (r < 0.85) tmpColor.copy(cAmber);
    else tmpColor.copy(cSoft);
    pColors[i * 3] = tmpColor.r;
    pColors[i * 3 + 1] = tmpColor.g;
    pColors[i * 3 + 2] = tmpColor.b;
  }

  const particleGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pPos, 3);
  particleGeo.setAttribute("position", posAttr);
  particleGeo.setAttribute("color", new THREE.BufferAttribute(pColors, 3));
  const bokehTex = createBokehParticleTexture();
  textures.push(bokehTex);
  const particleMat = new THREE.PointsMaterial({
    size: 0.11,
    map: bokehTex,
    transparent: true,
    opacity: 0.65,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  geometries.push(particleGeo);
  materials.push(particleMat);
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  // 8) Calibrated Cinema Studio Lighting Rig (sculpts relief without crushing black or blowing white)
  scene.add(new THREE.HemisphereLight(0xcdd3e2, 0x160305, 0.50));

  const keyLight = new THREE.DirectionalLight(0xfff1e4, 1.82);
  keyLight.position.set(3.6, 5.2, 6.4);
  scene.add(keyLight);

  const rimLeft = new THREE.DirectionalLight(0xeb2a36, 1.48);
  rimLeft.position.set(-5.8, 2.8, -2.2);
  scene.add(rimLeft);

  const rimRight = new THREE.DirectionalLight(0xbcc8de, 0.96);
  rimRight.position.set(5.4, 1.4, -3.0);
  scene.add(rimRight);

  const coreRedLight = new THREE.PointLight(0xdc0b16, 2.75, 10.5, 1.8);
  coreRedLight.position.set(-0.55, 0.08, 1.6);
  scene.add(coreRedLight);

  const floorBounce = new THREE.PointLight(0x9e121a, 1.25, 8.5, 2.0);
  floorBounce.position.set(-0.6, FLOOR_Y + 0.3, 1.1);
  scene.add(floorBounce);

  if (!isSoftwareGl) {
    try {
      renderer.compile(scene, camera);
    } catch {
      // ignore
    }
  }

  let baseFitScale = 1.0;
  const updateResponsiveFraming = (w: number, h: number) => {
    const aspect = w / Math.max(h, 1);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    baseFitScale = aspect < 0.65 ? 0.56 : aspect < 0.85 ? 0.68 : aspect < 1.15 ? 0.84 : 0.98;
    logoGroup.scale.setScalar(baseFitScale);
    reflectionGroup.scale.set(baseFitScale, -0.78 * baseFitScale, baseFitScale);
    const floorLift = FLOOR_Y * baseFitScale;
    floorMesh.position.y = floorLift;
    floorGlowMesh.position.y = floorLift + 0.012;
    tShadow.position.set(-1.18 * baseFitScale, floorLift + 0.018, 0);
    tShadow.scale.set(1.5 * baseFitScale, 1.35 * baseFitScale, 1);
    bShadow.position.set(0.62 * baseFitScale, floorLift + 0.018, 0);
    bShadow.scale.set(3.4 * baseFitScale, 1.5 * baseFitScale, 1);
    reflectionGroup.position.y = floorLift * 1.78 - 0.04;
  };
  updateResponsiveFraming(width, height);

  // State
  let pointerTargetX = 0;
  let pointerTargetY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let tapImpulse = 0;
  let revealed = false;
  let revealStartSec = 0;
  let finalShown = false;
  let disposed = false;
  let frameId = 0;
  let lastNow = performance.now();
  const startNow = lastNow;

  const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
  const easeOutQuint = (x: number) => 1 - Math.pow(1 - x, 5);

  const scheduleNext = (cb: () => void) => {
    if (disposed) return;
    if (isSoftwareGl) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === "function") {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    } else {
      frameId = window.requestAnimationFrame(cb);
    }
  };

  const tick = () => {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min((now - lastNow) / 1000, 0.05);
    lastNow = now;
    const elapsed = (now - startNow) / 1000;

    pointerX = THREE.MathUtils.damp(pointerX, pointerTargetX, 5.2, dt);
    pointerY = THREE.MathUtils.damp(pointerY, pointerTargetY, 5.2, dt);
    tapImpulse = THREE.MathUtils.damp(tapImpulse, 0, 7.0, dt);

    domeMat.uniforms.uTime.value = elapsed;
    domeMat.uniforms.uPointer.value.set(pointerX, pointerY);
    mistMat.uniforms.uTime.value = elapsed;

    // Gentle floating embers rising softly
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < particleCount; i++) {
      const idx = i * 3;
      arr[idx] = pBaseX[i] + Math.sin(elapsed * pSpeed[i] * 2.0 + pPhase[i]) * 0.24 - pointerX * 0.14;
      let y = pBaseY[i] + ((elapsed * pSpeed[i] * 0.35 + pPhase[i]) % 6.2) - 1.2;
      if (y > 5.0) y -= 6.2;
      arr[idx + 1] = y - pointerY * 0.08;
    }
    posAttr.needsUpdate = true;

    if (!revealed) {
      // First frame: smooth cinematic ZOOM IN from deep stage to hero sculpture
      const introZoomT = easeOutQuint(Math.min(Math.max(elapsed / 1.45, 0), 1));
      const idleScale = 0.78 + introZoomT * 0.22;
      logoGroup.scale.setScalar(baseFitScale * idleScale);
      reflectionGroup.scale.set(
        baseFitScale * idleScale,
        -0.78 * baseFitScale * idleScale,
        baseFitScale * idleScale
      );

      // Elegant heroic resting sculpture: subtly alive, deeply grounded, reacting to pointer/touch
      const targetRotY = pointerX * 0.28 + Math.sin(elapsed * 0.55) * 0.045;
      const targetRotX = -pointerY * 0.14 + Math.cos(elapsed * 0.42) * 0.015;
      logoGroup.rotation.y = THREE.MathUtils.damp(logoGroup.rotation.y, targetRotY, 5.5, dt);
      logoGroup.rotation.x = THREE.MathUtils.damp(logoGroup.rotation.x, targetRotX, 5.5, dt);

      // Sync reflection clone rotation & subtle position with hero sculpture
      reflectionGroup.rotation.y = logoGroup.rotation.y;
      reflectionGroup.rotation.x = -logoGroup.rotation.x * 0.35;

      // Subtle precision breath on Play core & soft anamorphic glints
      const breath = 0.5 + 0.5 * Math.sin(elapsed * 1.45);
      tGlintMat.opacity = (0.58 + breath * 0.18 + tapImpulse * 0.30) * (0.35 + introZoomT * 0.65);
      bGlintMat.opacity = (0.34 + (1 - breath) * 0.14 + tapImpulse * 0.20) * (0.35 + introZoomT * 0.65);
      playCoreMat.emissiveIntensity = 1.25 + breath * 0.55 + tapImpulse * 1.4;
      coreRedLight.intensity = (2.4 + breath * 0.85 + tapImpulse * 2.2) * (0.55 + introZoomT * 0.45);
      keyLight.position.x = 3.6 + pointerX * 2.4;
      keyLight.position.y = 5.2 + pointerY * 1.4;

      // Camera smoothly ZOOMS IN from z=11.2 to poised z=7.05
      const restZ = 11.2 - introZoomT * 4.15;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, pointerX * 0.48, 4.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 0.16 + (1 - introZoomT) * 0.08 + pointerY * 0.24, 4.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, restZ - tapImpulse * 0.38, 4.8, dt);
      camera.lookAt(0, -0.06, 0);
    } else {
      // Dramatic reveal triggered by click / tap / any keypress!
      const rElapsed = (now - revealStartSec) / 1000;
      const split = easeOutCubic(Math.min(Math.max(rElapsed / 0.90, 0), 1));
      const surge = easeOutQuint(Math.min(Math.max(rElapsed / 1.15, 0), 1));
      const ignite = Math.min(Math.max(rElapsed / 0.38, 0), 1);
      const flareEnv =
        Math.sin(Math.min(Math.max((rElapsed - 0.04) / 0.85, 0), 1) * Math.PI);

      // Smoked obsidian Play triangle ignites smoothly into warm crimson!
      playObsidian.color.setHex(0x16161a).lerp(new THREE.Color(0xff1e2c), ignite);
      playObsidian.emissive.setHex(0xe50914);
      playObsidian.emissiveIntensity = ignite * (1.1 + flareEnv * 1.9);
      playCoreMat.emissiveIntensity = 1.6 + flareEnv * 2.8;
      playSilverRim.emissive.setHex(0xff303c);
      playSilverRim.emissiveIntensity = ignite * (0.4 + flareEnv * 0.75);

      // T splits left, B splits right, Play punches toward camera!
      tGroup.position.x = -split * 1.48;
      bGroup.position.x = split * 1.48;
      tGroup.rotation.y = split * 0.30;
      bGroup.rotation.y = -split * 0.30;
      tGroup.position.z = -split * 0.35;
      bGroup.position.z = -split * 0.35;

      // Mirror split on floor reflection
      rtMesh.position.x = tGroup.position.x;
      rbMesh.position.x = bGroup.position.x;
      rtMesh.rotation.y = tGroup.rotation.y;
      rbMesh.rotation.y = bGroup.rotation.y;
      rpMesh.position.z = surge * 1.1;
      reflRedMat.opacity = 0.20 * (1 - split * 0.78);
      reflWhiteMat.opacity = 0.13 * (1 - split * 0.78);
      reflPlayMat.opacity = 0.10 * (1 - split * 0.85);
      shadowMat.opacity = 0.72 * (1 - split * 0.85);

      const pScale = 1.0 + surge * 0.45;
      playGroup.scale.setScalar(pScale);
      playGroup.position.z = surge * 1.38;
      playGroup.position.x = surge * 0.42;

      tGlintMat.opacity = (1 - split) * 0.95;
      bGlintMat.opacity = (1 - split) * 0.75;

      // Anamorphic flash streak & shockwave burst
      streakMat.uniforms.uOpacity.value = 0.08 + flareEnv * 0.92;
      const shockP = Math.min(Math.max(rElapsed / 1.02, 0), 1);
      shockMesh.scale.setScalar(0.5 + easeOutCubic(shockP) * 5.6);
      shockRingMat.opacity = (1 - shockP) * (shockP > 0 ? 0.62 : 0);

      // Push hero group rapidly past camera right as final lockup ZOOMS OUT
      const fadeStart = 0.88;
      if (rElapsed > fadeStart) {
        const f = Math.min((rElapsed - fadeStart) / 0.52, 1);
        logoGroup.scale.setScalar(baseFitScale * (1 + f * 0.42));
        logoGroup.position.z = f * 2.65;
        if (f >= 0.98) {
          logoGroup.visible = false;
          reflectionGroup.visible = false;
        }
      }

      // Dramatic ZOOM IN camera push straight through the glowing Play triangle
      const camZ = 7.05 - surge * 3.65;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, pointerX * 0.24, 4.0, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 0.14 + pointerY * 0.16, 4.0, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, camZ, 5.4, dt);
      camera.lookAt(0, -0.04, 0);

      coreRedLight.intensity = 4.8 + flareEnv * 11.5;
      domeMat.uniforms.uIntensity.value = 1.0 + flareEnv * 0.95;
      mistMat.uniforms.uOpacity.value = 0.24 + flareEnv * 0.32;
      floorGlowMat.opacity = 0.96 + flareEnv * 0.4;

      if (!finalShown && rElapsed >= 1.12) {
        finalShown = true;
        onShowFinal();
      }
    }

    renderer.render(scene, camera);
    scheduleNext(tick);
  };

  const onResize = () => {
    if (disposed) return;
    const w = Math.max(container.clientWidth, window.innerWidth, 1);
    const h = Math.max(container.clientHeight, window.innerHeight, 1);
    renderer.setSize(w, h, false);
    updateResponsiveFraming(w, h);
  };
  window.addEventListener("resize", onResize);

  scheduleNext(tick);

  return {
    triggerReveal: () => {
      if (revealed) return;
      revealed = true;
      revealStartSec = performance.now();
      tapImpulse = 1.0;
    },
    setPointerNormalized: (nx: number, ny: number) => {
      pointerTargetX = THREE.MathUtils.clamp(nx, -1, 1);
      pointerTargetY = THREE.MathUtils.clamp(ny, -1, 1);
    },
    pulseTap: () => {
      tapImpulse = 1.0;
    },
    dispose: () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener("resize", onResize);

      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      envRt.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
