import { Box, Grid3x3, RotateCcw, RotateCw } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ProceduralAssetPreset } from '../../types/protocol';

interface GlbViewerProps {
  url?: string;
  preset?: ProceduralAssetPreset;
  theme?: 'light' | 'dark';
  polyCount?: number;
  className?: string;
}

function buildProceduralStudioMesh(preset: ProceduralAssetPreset): THREE.Group {
  const group = new THREE.Group();

  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.28,
    metalness: 0.72,
  });
  const aluminumMat = new THREE.MeshStandardMaterial({
    color: 0xd8dce2,
    roughness: 0.32,
    metalness: 0.65,
  });
  const alabasterMat = new THREE.MeshStandardMaterial({
    color: 0xf1f2f4,
    roughness: 0.62,
    metalness: 0.08,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x15803d,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  if (preset === 'audio-console') {
    // Dieter Rams / Tactile Monochrome Industrial Audio Console
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 1.55), aluminumMat);
    chassis.position.y = 0.17;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.06, 1.4), obsidianMat);
    topPlate.position.y = 0.36;
    group.add(topPlate);

    // 4 sculpted obsidian encoder knobs
    for (let i = 0; i < 4; i++) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.2, 32), obsidianMat);
      knob.position.set(-0.82 + i * 0.54, 0.48, -0.34);
      knob.castShadow = true;
      group.add(knob);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.014, 12, 32), aluminumMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(-0.82 + i * 0.54, 0.58, -0.34);
      group.add(ring);
    }

    // 3 tactile fader tracks + sliders
    for (let i = 0; i < 3; i++) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.62), alabasterMat);
      track.position.set(-0.7 + i * 0.34, 0.395, 0.24);
      group.add(track);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.18), aluminumMat);
      cap.position.set(-0.7 + i * 0.34, 0.43, 0.12 + i * 0.1);
      group.add(cap);
    }

    // Recessed OLED readout block + status LED
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.03, 0.46), obsidianMat);
    screen.position.set(0.58, 0.395, 0.24);
    group.add(screen);

    const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 16), accentMat);
    led.position.set(0.95, 0.42, -0.52);
    group.add(led);
  } else if (preset === 'studio-lamp') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 0.14, 48), obsidianMat);
    base.position.y = 0.07;
    group.add(base);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.55, 24), aluminumMat);
    stem.position.set(-0.18, 0.84, 0);
    stem.rotation.z = -0.14;
    group.add(stem);

    const shade = new THREE.Mesh(
      new THREE.SphereGeometry(0.58, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.52),
      alabasterMat
    );
    shade.position.set(0.1, 1.48, 0);
    group.add(shade);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffbeb, emissiveIntensity: 1.1 })
    );
    bulb.position.set(0.1, 1.38, 0);
    group.add(bulb);
  } else {
    // Architectural sculptural monolith
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.0, 0.18, 48), alabasterMat);
    pedestal.position.y = 0.09;
    group.add(pedestal);

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.68, 1), obsidianMat);
    core.position.y = 0.96;
    group.add(core);

    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 20, 64), aluminumMat);
    halo.position.y = 0.96;
    halo.rotation.x = Math.PI / 3;
    halo.rotation.y = Math.PI / 5;
    group.add(halo);
  }

  return group;
}

export const GlbViewer: React.FC<GlbViewerProps> = ({
  url,
  preset = 'audio-console',
  theme = 'light',
  polyCount = 42680,
  className = 'h-[360px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(true);
  const [loadStatus, setLoadStatus] = useState<string>(url ? '加载 GLB 资产中...' : 'Studio PBR 预览');
  const controlsRef = useRef<OrbitControls | null>(null);
  const rootObjectRef = useRef<THREE.Object3D | null>(null);
  const autoRotateRef = useRef(autoRotate);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    const obj = rootObjectRef.current;
    if (!obj) return;
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mat = (child as THREE.Mesh).material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => {
            if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          });
        } else if (mat && 'wireframe' in mat) {
          (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
        }
      }
    });
  }, [wireframe]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = el.clientWidth || 640;
    const height = el.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(theme === 'dark' ? 0x121418 : 0xeeeff1);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(2.8, 2.0, 3.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setLoadStatus('当前浏览器未启用 WebGL');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    // Studio Neutral Lighting matching Tactile Monochrome Editorial
    const hemi = new THREE.HemisphereLight(0xffffff, theme === 'dark' ? 0x1e2028 : 0xcbd5e1, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(4, 6, 4);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.1);
    rimLight.position.set(-4, 3, -3);
    scene.add(rimLight);

    const grid = new THREE.GridHelper(
      8,
      16,
      theme === 'dark' ? 0x2c303a : 0xc5c9d1,
      theme === 'dark' ? 0x1f2229 : 0xdfe2e7
    );
    scene.add(grid);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.4;
    controls.target.set(0, 0.55, 0);
    controls.update();
    controlsRef.current = controls;

    const mountModel = (obj: THREE.Object3D) => {
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 2.1 / maxDim;
      obj.scale.setScalar(scale);
      obj.position.sub(center.multiplyScalar(scale));
      obj.position.y += (size.y * scale) / 2;
      scene.add(obj);
      rootObjectRef.current = obj;
    };

    if (url) {
      const loader = new GLTFLoader();
      loader.load(
        url,
        (gltf) => {
          mountModel(gltf.scene);
          setLoadStatus('GLB 实时渲染');
        },
        undefined,
        () => {
          mountModel(buildProceduralStudioMesh(preset));
          setLoadStatus('离线回退 · Studio PBR 网格');
        }
      );
    } else {
      mountModel(buildProceduralStudioMesh(preset));
      setLoadStatus('Studio PBR 实时预览');
    }

    let raf = 0;
    const animate = () => {
      raf = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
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
      rootObjectRef.current = null;
    };
  }, [url, preset, theme]);

  const handleReset = () => {
    const c = controlsRef.current;
    if (!c) return;
    c.object.position.set(2.8, 2.0, 3.2);
    c.target.set(0, 0.55, 0);
    c.update();
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl ${className}`}
      style={{ border: '1px solid var(--border-subtle)' }}
    >
      <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

      {/* Top-left Monochrome Status Pill */}
      <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
        <span className="badge-obsidian-alert inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium">
          <Box className="h-3 w-3" />
          <span>GLB · {loadStatus}</span>
        </span>
        <span
          className="font-mono-num rounded-full px-2.5 py-1 text-[11px] font-medium"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {(polyCount / 1000).toFixed(1)}K tris
        </span>
      </div>

      {/* Bottom-right Tactile Controls */}
      <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setWireframe((v) => !v)}
          title="切换线框模式"
          className="btn-tactile inline-flex h-8 items-center gap-1 rounded-[9px] px-2.5 text-[11.5px] font-medium cursor-pointer"
          style={
            wireframe
              ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-surface)' }
              : undefined
          }
        >
          <Grid3x3 className="h-3.5 w-3.5" />
          <span>线框</span>
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate((v) => !v)}
          title="自动旋转"
          className="btn-tactile flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
          style={
            autoRotate
              ? { backgroundColor: 'var(--text-primary)', color: 'var(--bg-surface)' }
              : undefined
          }
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleReset}
          title="重置视角"
          className="btn-tactile flex h-8 w-8 items-center justify-center rounded-[9px] cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
