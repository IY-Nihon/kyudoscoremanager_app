/**
 * ログイン画面の後ろで動く飾り（矢が 2 本と的の輪、金の星屑）のブラウザ用。
 * three.js を cdnjs から読んで、立体の線で描く（読めなければ何も出さない）。
 *
 * 端末用（SVG を Reanimated で回す）は KyudoBackgroundAnimation.js。Metro はブラウザでこちら（.web.js）を選ぶ。
 * 前は 1 つのファイルで分けていたので、ブラウザでは使わない react-native-reanimated（約 680KB）が
 * 束に入っていた（2026-12-04 本人 ⑧「起動を速くするのは小さくするだけ」。見た目と動きは同じ）
 */
import iroの組 from './iro.js';
const { 色 } = iroの組;
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from './rn';

/** '#E5C184' のような色を three.js の数（0xe5c184）にする */
const 数の色 = (字) => parseInt(字.slice(1), 16);

const KyudoBackgroundAnimation = () => {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);

  useEffect(() => {
    let renderer, scene, camera, animationFrameId;
    let active = true;

    const initThree = () => {
      if (!canvasRef.current || !containerRef.current) return;
      const THREE = window.THREE;
      if (!THREE) return;

      const 幅 = containerRef.current.offsetWidth || window.innerWidth;
      const 高さ = containerRef.current.offsetHeight || window.innerHeight;

      try {
        renderer = new THREE.WebGLRenderer({ canvas: canvasRef.current, alpha: true, antialias: true });
      } catch (誤り) {
        console.warn('WebGL initialization failed in background: ', 誤り);
        return;
      }

      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(幅, 高さ);

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(50, 幅 / 高さ, 0.1, 100);
      camera.position.z = 8;

      // 星屑粒子
      const count = 180;
      const geom = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      const speeds = [];
      for (let 番 = 0; 番 < count; 番++) {
        pos[番 * 3] = (Math.random() - 0.5) * 15;
        pos[番 * 3 + 1] = (Math.random() - 0.5) * 10;
        pos[番 * 3 + 2] = (Math.random() - 0.5) * 10 - 2;
        speeds.push(0.005 + Math.random() * 0.01);
      }
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        color: 数の色(色.金_明るい),
        size: 0.07,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
      });
      const stars = new THREE.Points(geom, mat);
      scene.add(stars);

      // 2 本の矢と輪をまとめて回す
      const arrowPairGroup = new THREE.Group();
      scene.add(arrowPairGroup);

      const createKyudoVectorArrow = () => {
        const arrow = new THREE.Group();
        const lineMat = new THREE.LineBasicMaterial({
          color: 数の色(色.金_明るい),
          transparent: true,
          opacity: 0.85,
        });
        const subMat = new THREE.LineBasicMaterial({
          color: 数の色(色.金),
          transparent: true,
          opacity: 0.45,
        });

        // シャフト
        const shaftPts = [new THREE.Vector3(0, -2.4, 0), new THREE.Vector3(0, 2.4, 0)];
        const shaftGeom = new THREE.BufferGeometry().setFromPoints(shaftPts);
        arrow.add(new THREE.Line(shaftGeom, lineMat));

        // 節
        [-1.3, 0.4, 1.7].forEach((yPos) => {
          const ringPts = [];
          for (let 角の番 = 0; 角の番 <= 16; 角の番++) {
            const theta = (角の番 / 16) * Math.PI * 2;
            ringPts.push(new THREE.Vector3(Math.cos(theta) * 0.035, yPos, Math.sin(theta) * 0.035));
          }
          const ringGeom = new THREE.BufferGeometry().setFromPoints(ringPts);
          arrow.add(new THREE.Line(ringGeom, subMat));
        });

        // 矢尻
        const tipPts = [
          new THREE.Vector3(0, 2.4, 0),
          new THREE.Vector3(-0.06, 2.2, 0),
          new THREE.Vector3(0.06, 2.2, 0),
          new THREE.Vector3(0, 2.4, 0),
        ];
        const tipGeom = new THREE.BufferGeometry().setFromPoints(tipPts);
        arrow.add(new THREE.Line(tipGeom, lineMat));

        // 筈 (切り込み)
        const nockPts = [
          new THREE.Vector3(-0.024, -2.4, 0),
          new THREE.Vector3(-0.024, -2.55, 0),
          new THREE.Vector3(0, -2.48, 0),
          new THREE.Vector3(0.024, -2.55, 0),
          new THREE.Vector3(0.024, -2.4, 0),
        ];
        const nockGeom = new THREE.BufferGeometry().setFromPoints(nockPts);
        arrow.add(new THREE.Line(nockGeom, lineMat));

        // 矧糸
        const createBinding = (yPos) => {
          const bindPts = [new THREE.Vector3(-0.028, yPos, 0), new THREE.Vector3(0.028, yPos, 0)];
          return new THREE.Line(new THREE.BufferGeometry().setFromPoints(bindPts), lineMat);
        };
        arrow.add(createBinding(-2.28));
        arrow.add(createBinding(-0.92));

        // 矢羽根
        const fPts = [
          new THREE.Vector3(0, -1.0, 0),
          new THREE.Vector3(0.22, -2.0, 0),
          new THREE.Vector3(0.15, -2.06, 0),
          new THREE.Vector3(0, -2.2, 0),
          new THREE.Vector3(0, -1.0, 0),
        ];
        const fGeom = new THREE.BufferGeometry().setFromPoints(fPts);
        const quillPts = [new THREE.Vector3(0.02, -1.0, 0), new THREE.Vector3(0.02, -2.18, 0)];
        const quillGeom = new THREE.BufferGeometry().setFromPoints(quillPts);

        for (let 輪の番 = 0; 輪の番 < 3; 輪の番++) {
          const angle = (輪の番 * Math.PI * 2) / 3;
          const feather = new THREE.Line(fGeom, lineMat);
          feather.rotation.y = angle;
          arrow.add(feather);

          const quill = new THREE.Line(quillGeom, subMat);
          quill.rotation.y = angle;
          arrow.add(quill);
        }

        return arrow;
      };

      const arrow1 = createKyudoVectorArrow();
      arrow1.position.set(-0.35, 0, 0);
      arrowPairGroup.add(arrow1);

      const arrow2 = createKyudoVectorArrow();
      arrow2.position.set(0.35, 0.3, -0.3);
      arrowPairGroup.add(arrow2);

      // 同心円の軌道
      const ringsGroup = new THREE.Group();
      arrowPairGroup.add(ringsGroup);

      const createRing = (半径, 不透明度) => {
        const pts = [];
        for (let 角の番 = 0; 角の番 <= 64; 角の番++) {
          const theta = (角の番 / 64) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(theta) * 半径, 0, Math.sin(theta) * 半径));
        }
        return new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: 数の色(色.金_明るい), transparent: true, opacity: 不透明度 })
        );
      };
      ringsGroup.add(createRing(1.2, 0.4));
      ringsGroup.add(createRing(2.0, 0.2));
      ringsGroup.add(createRing(2.8, 0.1));

      arrowPairGroup.rotation.x = 0.45;
      arrowPairGroup.rotation.y = -0.6;

      let 時 = 0;
      const animate = () => {
        if (!active) return;
        animationFrameId = requestAnimationFrame(animate);
        時 += 0.004;

        arrowPairGroup.rotation.y = 時 * 0.4;
        arrowPairGroup.rotation.z = Math.sin(時 * 0.25) * 0.12;
        ringsGroup.rotation.x = Math.cos(時 * 0.2) * 0.08;

        const arr = stars.geometry.attributes.position.array;
        for (let 番 = 0; 番 < count; 番++) {
          arr[番 * 3 + 1] -= speeds[番];
          if (arr[番 * 3 + 1] < -5) {
            arr[番 * 3 + 1] = 5;
          }
        }
        stars.geometry.attributes.position.needsUpdate = true;

        renderer.render(scene, camera);
      };

      animate();
    };

    // three.js を読む（一度読めば window.THREE に残る）
    if (!window.THREE) {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
      script.async = true;
      script.onload = () => {
        if (active) initThree();
      };
      document.body.appendChild(script);
    } else {
      initThree();
    }

    const handleResize = () => {
      if (!containerRef.current || !camera || !renderer) return;
      const 幅 = containerRef.current.offsetWidth;
      const 高さ = containerRef.current.offsetHeight;
      camera.aspect = 幅 / 高さ;
      camera.updateProjectionMatrix();
      renderer.setSize(幅, 高さ);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      active = false;
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      if (renderer) renderer.dispose();
    };
  }, []);

  return (
    <View ref={containerRef} style={styles.webContainer}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%' }} />
    </View>
  );
};

const styles = StyleSheet.create({
  webContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: -1,
    overflow: 'hidden',
  },
});

export default KyudoBackgroundAnimation;
