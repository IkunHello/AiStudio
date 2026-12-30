import { Eye, Orbit, RotateCcw, Sparkles } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ProceduralAssetPreset } from '../../types/protocol';

interface GaussianSplatViewerProps {
  url?: string;
  preset?: ProceduralAssetPreset;
  splatCount?: number;
  fileSizeMb?: number;
  className?: string;
}

/**
 * Parses standard 32-byte binary .splat format (antimatter15 / SuperSplat / Brush export):
 * float32[3] position, float32[3] scale, uint8[4] rgba, uint8[4] rotation
 */
function parseBinarySplat(buffer: ArrayBuffer): {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  count: number;
} | null {
  const rowBytes = 32;
  const count = Math.min(Math.floor(buffer.byteLength / rowBytes), 180000);
  if (count < 50) return null;

  const view = new DataView(buffer);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  let validCount = 0;

  for (let i = 0; i < count; i++) {
    const off = i * rowBytes;
    const x = view.getFloat32(off, true);
    const y = -view.getFloat32(off + 4, true);
    const z = -view.getFloat32(off + 8, true);

    if (
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      Number.isFinite(z) &&
      Math.abs(x) + Math.abs(y) + Math.abs(z) > 1e-6
    ) {
      validCount++;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    const sx = view.getFloat32(off + 12, true);
    const sy = view.getFloat32(off + 16, true);
    const sz = view.getFloat32(off + 20, true);
    sizes[i] = Math.max(0.02, Math.min(0.45, (sx + sy + sz) * 1.8));

    colors[i * 3] = view.getUint8(off + 24) / 255;
    colors[i * 3 + 1] = view.getUint8(off + 25) / 255;
    colors[i * 3 + 2] = view.getUint8(off + 26) / 255;
  }

  if (validCount < 50) return null;
  return { positions, colors, sizes, count };
}

/**
 * Generates an atmospheric volumetric 3D Gaussian Splat cloud for offline/simulation preview.
 */
function generateProceduralSplatCloud(preset: ProceduralAssetPreset): {
  positions: Float32Array;
  colors: Float32Array;
  sizes: Float32Array;
  count: number;
} {
  const count = 26000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  let idx = 0;
  const pushSplat = (x: number, y: number, z: number, r: number, g: number, b: number, s: number) => {
    if (idx >= count) return;
    positions[idx * 3] = x;
    positions[idx * 3 + 1] = y;
    positions[idx * 3 + 2] = z;
    colors[idx * 3] = r;
    colors[idx * 3 + 1] = g;
    colors[idx * 3 + 2] = b;
    sizes[idx] = s;
    idx++;
  };

  const rand = (a: number, b: number) => a + Math.random() * (b - a);

  if (preset === 'desk-setup-splat') {
    // Minimalist Studio Desk Surface
    for (let i = 0; i < 8000; i++) {
      const x = rand(-2.2, 2.2);
      const z = rand(-1.0, 1.0);
      const shade = 0.72 + Math.sin(x * 1.4) * 0.08 + rand(-0.04, 0.04);
      pushSplat(x, rand(-0.03, 0.03), z, shade, shade * 0.99, shade * 0.97, rand(0.08, 0.16));
    }
    // Ultrawide Curved Monitor
    for (let i = 0; i < 7500; i++) {
      const t = rand(-1.0, 1.0);
      const x = t * 1.35;
      const z = -0.58 + t * t * 0.18 + rand(-0.02, 0.02);
      const y = rand(0.45, 1.25);
      const glow = 0.25 + (1 - Math.abs(t)) * 0.55;
      pushSplat(x, y, z, glow * 0.86, glow * 0.92, glow, rand(0.06, 0.13));
    }
    // Matte Obsidian RTX 4070 Ti Tower on Right
    for (let i = 0; i < 6500; i++) {
      const face = Math.floor(Math.random() * 4);
      const x = face < 2 ? rand(1.45, 1.98) : face === 2 ? 1.45 : 1.98;
      const z = face >= 2 ? rand(-0.65, 0.45) : face === 0 ? -0.65 : 0.45;
      const y = rand(0.02, 1.15);
      const isGlowStrip = Math.abs(x - 1.45) < 0.05 && y > 0.3 && y < 0.85;
      pushSplat(
        x + rand(-0.02, 0.02),
        y,
        z + rand(-0.02, 0.02),
        isGlowStrip ? 0.88 : 0.16,
        isGlowStrip ? 0.94 : 0.18,
        isGlowStrip ? 0.98 : 0.22,
        rand(0.07, 0.14)
      );
    }
    // Ambient architectural dust / skylight
    while (idx < count) {
      pushSplat(rand(-2.5, 2.5), rand(0.05, 1.9), rand(-1.4, 1.4), 0.78, 0.8, 0.84, rand(0.04, 0.09));
    }
  } else {
    // Minimalist Concrete Courtyard + Central Sculpture + Diagonal Morning Sunbeam
    for (let i = 0; i < 9500; i++) {
      const x = rand(-2.6, 2.6);
      const z = rand(-2.6, 2.6);
      const inSun = x + z > -0.4 && x + z < 1.2;
      const base = inSun ? 0.86 : 0.48;
      pushSplat(x, rand(-0.03, 0.03), z, base, base * 0.99, base * 0.96, rand(0.09, 0.18));
    }
    // 4 Architectural Columns
    const cols = [
      [-1.7, -1.7],
      [1.7, -1.7],
      [-1.7, 1.7],
      [1.7, 1.7],
    ];
    for (const [cx, cz] of cols) {
      for (let i = 0; i < 1800; i++) {
        const a = rand(0, Math.PI * 2);
        const r = rand(0.18, 0.24);
        const y = rand(0, 2.2);
        const shade = 0.65 + (y / 2.2) * 0.22;
        pushSplat(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, shade, shade, shade * 0.98, rand(0.07, 0.13));
      }
    }
    // Central Obsidian Torus / Sculptural Focal Point
    for (let i = 0; i < 6200; i++) {
      const u = rand(0, Math.PI * 2);
      const v = rand(0, Math.PI * 2);
      const R = 0.78;
      const r = 0.24;
      const x = (R + r * Math.cos(v)) * Math.cos(u);
      const y = 1.0 + r * Math.sin(v) + Math.sin(u) * 0.15;
      const z = (R + r * Math.cos(v)) * Math.sin(u);
      const sheen = 0.18 + Math.max(0, Math.sin(v)) * 0.42;
      pushSplat(x, y, z, sheen, sheen * 1.02, sheen * 1.08, rand(0.07, 0.14));
    }
    // Soft sunbeam volumetric splats
    while (idx < count) {
      const t = rand(0, 1);
      pushSplat(
        -1.2 + t * 2.4 + rand(-0.35, 0.35),
        2.3 - t * 2.1 + rand(-0.2, 0.2),
        -0.8 + t * 1.6 + rand(-0.35, 0.35),
        0.95,
        0.96,
        0.98,
        rand(0.05, 0.11)
      );
    }
  }

  return { positions, colors, sizes, count: idx };
}

export const GaussianSplatViewer: React.FC<GaussianSplatViewerProps> = ({
  url,
  preset = 'courtyard-splat',
  splatCount = 284500,
  fileSizeMb = 16.8,
  className = 'h-[360px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const shaderMatRef = useRef<THREE.ShaderMaterial | null>(null);
  const [renderMode, setRenderMode] = useState<'splat' | 'point'>('splat');
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [fps, setFps] = useState(60);
  const [sourceLabel, setSourceLabel] = useState(url ? '加载 .splat 中...' : 'Brush .ksplat 实时渲染');

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoOrbit;
    }
  }, [autoOrbit]);

  useEffect(() => {
    if (shaderMatRef.current) {
      shaderMatRef.current.uniforms.uPointScale.value = renderMode === 'splat' ? 1.0 : 0.32;
      shaderMatRef.current.uniforms.uSoftness.value = renderMode === 'splat' ? 3.2 : 12.0;
    }
  }, [renderMode]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = el.clientWidth || 640;
    const height = el.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0f1013);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.05, 100);
    camera.position.set(3.2, 2.1, 3.6);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setSourceLabel('WebGL 不可用');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = autoOrbit;
    controls.autoRotateSpeed = 1.1;
    controls.target.set(0, 0.75, 0);
    controls.update();
    controlsRef.current = controls;

    const mountCloud = (data: {
      positions: Float32Array;
      colors: Float32Array;
      sizes: Float32Array;
    }) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(data.sizes, 1));

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
          uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
          uPointScale: { value: renderMode === 'splat' ? 1.0 : 0.32 },
          uSoftness: { value: renderMode === 'splat' ? 3.2 : 12.0 },
        },
        vertexShader: `
          attribute float aSize;
          attribute vec3 color;
          varying vec3 vColor;
          uniform float uPixelRatio;
          uniform float uPointScale;
          void main() {
            vColor = color;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            float dist = max(0.5, -mvPosition.z);
            gl_PointSize = clamp((aSize * 210.0 * uPixelRatio * uPointScale) / dist, 1.5, 42.0);
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          uniform float uSoftness;
          void main() {
            vec2 coord = gl_PointCoord * 2.0 - 1.0;
            float r2 = dot(coord, coord);
            if (r2 > 1.0) discard;
            float alpha = exp(-r2 * uSoftness) * 0.88;
            gl_FragColor = vec4(vColor, alpha);
          }
        `,
      });
      shaderMatRef.current = mat;
      const points = new THREE.Points(geo, mat);
      scene.add(points);
    };

    if (url) {
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('fetch failed'))))
        .then((buf) => {
          const parsed = parseBinarySplat(buf);
          if (parsed) {
            mountCloud(parsed);
            setSourceLabel('真实 .splat 流式渲染');
          } else {
            mountCloud(generateProceduralSplatCloud(preset));
            setSourceLabel('Brush 3DGS · 演示高斯场');
          }
        })
        .catch(() => {
          mountCloud(generateProceduralSplatCloud(preset));
          setSourceLabel('Brush 3DGS · 演示高斯场');
        });
    } else {
      mountCloud(generateProceduralSplatCloud(preset));
      setSourceLabel('Brush 3DGS · 实时高斯场');
    }

    let raf = 0;
    let frames = 0;
    let lastTime = performance.now();
    const animate = () => {
      raf = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      frames++;
      const now = performance.now();
      if (now - lastTime >= 800) {
        setFps(Math.round((frames * 1000) / (now - lastTime)));
        frames = 0;
        lastTime = now;
      }
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!el) return;
      const w = el.clientWidth || 640;
      const h = el.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(el);

    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      shaderMatRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, preset]);

  const setCameraPreset = (view: 'orbit' | 'top' | 'close') => {
    const c = controlsRef.current;
    if (!c) return;
    if (view === 'top') {
      c.object.position.set(0.2, 4.6, 1.4);
      c.target.set(0, 0.3, 0);
    } else if (view === 'close') {
      c.object.position.set(1.6, 1.25, 1.9);
      c.target.set(0, 0.85, 0);
    } else {
      c.object.position.set(3.2, 2.1, 3.6);
      c.target.set(0, 0.75, 0);
    }
    c.update();
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl ${className}`}
      style={{ border: '1px solid var(--border-subtle)', backgroundColor: '#0f1013' }}
    >
      <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Top-left 3DGS Telemetry */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
        <span className="badge-obsidian-alert inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium">
          <Sparkles className="h-3 w-3" />
          <span>3DGS · {sourceLabel}</span>
        </span>
        <span
          className="font-mono-num rounded-full px-2.5 py-1 text-[11px]"
          style={{
            backgroundColor: 'rgba(23,25,30,0.82)',
            border: '1px solid rgba(255,255,255,0.12)',
            color: '#e5e7eb',
          }}
        >
          {(splatCount / 1000).toFixed(0)}K splats · {fileSizeMb} MB · {fps} FPS
        </span>
      </div>

      {/* Bottom-left Camera Presets */}
      <div className="absolute bottom-3 left-3 flex items-center gap-1">
        {(
          [
            { id: 'orbit', label: '环绕' },
            { id: 'top', label: '鸟瞰' },
            { id: 'close', label: '特写' },
          ] as const
        ).map((cam) => (
          <button
            key={cam.id}
            type="button"
            onClick={() => setCameraPreset(cam.id)}
            className="rounded-lg px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: 'rgba(23,25,30,0.84)',
              border: '1px solid rgba(255,255,255,0.12)',
              color: '#f2f3f5',
            }}
          >
            {cam.label}
          </button>
        ))}
      </div>

      {/* Bottom-right Splat Controls */}
      <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setRenderMode((m) => (m === 'splat' ? 'point' : 'splat'))}
          className="inline-flex h-8 items-center gap-1 rounded-[9px] px-2.5 text-[11.5px] font-medium cursor-pointer"
          style={{
            backgroundColor: 'rgba(23,25,30,0.88)',
            border: '1px solid rgba(255,255,255,0.14)',
            color: '#f2f3f5',
          }}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>{renderMode === 'splat' ? '高斯体' : '点云'}</span>
        </button>
        <button
          type="button"
          onClick={() => setAutoOrbit((v) => !v)}
          title="自动环绕"
          className="flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
          style={{
            backgroundColor: autoOrbit ? '#f3f4f6' : 'rgba(23,25,30,0.88)',
            color: autoOrbit ? '#0f1013' : '#f2f3f5',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <Orbit className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setCameraPreset('orbit')}
          title="重置视角"
          className="flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
          style={{
            backgroundColor: 'rgba(23,25,30,0.88)',
            border: '1px solid rgba(255,255,255,0.14)',
            color: '#f2f3f5',
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
