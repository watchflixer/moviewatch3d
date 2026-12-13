import React from 'react';
import * as ReactDOM from 'react-dom/client';
import { ThreeElements, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector2();

function defaultCalculatePosition(
  el: THREE.Object3D,
  camera: THREE.Camera,
  size: { width: number; height: number },
): number[] {
  const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
  objectPos.project(camera);
  const widthHalf = size.width / 2;
  const heightHalf = size.height / 2;
  return [objectPos.x * widthHalf + widthHalf, -(objectPos.y * heightHalf) + heightHalf];
}

function isObjectBehindCamera(el: THREE.Object3D, camera: THREE.Camera): boolean {
  const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
  const cameraPos = v2.setFromMatrixPosition(camera.matrixWorld);
  const deltaCamObj = objectPos.sub(cameraPos);
  const camDir = camera.getWorldDirection(v3);
  return deltaCamObj.angleTo(camDir) > Math.PI / 2;
}

function isObjectVisible(
  el: THREE.Object3D,
  camera: THREE.Camera,
  raycaster: THREE.Raycaster,
  occlude: THREE.Object3D[],
): boolean {
  const elPos = v1.setFromMatrixPosition(el.matrixWorld);
  const screenPos = elPos.clone();
  screenPos.project(camera);
  v4.set(screenPos.x, screenPos.y);
  raycaster.setFromCamera(v4, camera);
  const intersects = raycaster.intersectObjects(occlude, true);
  if (intersects.length) {
    const intersectionDistance = intersects[0].distance;
    const pointDistance = elPos.distanceTo(raycaster.ray.origin);
    return pointDistance < intersectionDistance;
  }
  return true;
}

function objectScale(el: THREE.Object3D, camera: THREE.Camera): number {
  if (camera instanceof THREE.OrthographicCamera) {
    return camera.zoom;
  }
  if (camera instanceof THREE.PerspectiveCamera) {
    const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
    const cameraPos = v2.setFromMatrixPosition(camera.matrixWorld);
    const vFOV = (camera.fov * Math.PI) / 180;
    const dist = objectPos.distanceTo(cameraPos);
    const scaleFOV = 2 * Math.tan(vFOV / 2) * dist;
    return 1 / scaleFOV;
  }
  return 1;
}

function objectZIndex(
  el: THREE.Object3D,
  camera: THREE.Camera,
  zIndexRange: number[],
): number | undefined {
  if (camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera) {
    const objectPos = v1.setFromMatrixPosition(el.matrixWorld);
    const cameraPos = v2.setFromMatrixPosition(camera.matrixWorld);
    const dist = objectPos.distanceTo(cameraPos);
    const A = (zIndexRange[1] - zIndexRange[0]) / (camera.far - camera.near);
    const B = zIndexRange[1] - A * camera.far;
    return Math.round(A * dist + B);
  }
  return undefined;
}

const epsilon = (value: number): number => (Math.abs(value) < 1e-10 ? 0 : value);

function getCSSMatrix(
  matrix: THREE.Matrix4,
  multipliers: number[],
  prepend = '',
): string {
  let matrix3d = 'matrix3d(';
  for (let i = 0; i !== 16; i++) {
    matrix3d += epsilon(multipliers[i] * matrix.elements[i]) + (i !== 15 ? ',' : ')');
  }
  return prepend + matrix3d;
}

const getCameraCSSMatrix = ((multipliers: number[]) => {
  return (matrix: THREE.Matrix4) => getCSSMatrix(matrix, multipliers);
})([1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1]);

const getObjectCSSMatrix = ((scaleMultipliers: (f: number) => number[]) => {
  return (matrix: THREE.Matrix4, factor: number) =>
    getCSSMatrix(matrix, scaleMultipliers(factor), 'translate(-50%,-50%)');
})((f: number) => [
  1 / f,
  1 / f,
  1 / f,
  1,
  -1 / f,
  -1 / f,
  -1 / f,
  -1,
  1 / f,
  1 / f,
  1 / f,
  1,
  1,
  1,
  1,
  1,
]);

function isRefObject(ref: unknown): ref is React.RefObject<THREE.Object3D> {
  return Boolean(ref && typeof ref === 'object' && 'current' in ref);
}

type PointerEventsProperty = React.CSSProperties['pointerEvents'];

export type CinemaHtmlProps = Omit<ThreeElements['group'], 'ref'> & {
  children?: React.ReactNode;
  eps?: number;
  style?: React.CSSProperties;
  className?: string;
  prepend?: boolean;
  center?: boolean;
  fullscreen?: boolean;
  portal?: React.RefObject<HTMLElement | null>;
  distanceFactor?: number;
  sprite?: boolean;
  transform?: boolean;
  occlude?: React.RefObject<THREE.Object3D>[] | boolean | 'raycast' | 'blending';
  onOcclude?: (hidden: boolean) => void;
  castShadow?: boolean;
  receiveShadow?: boolean;
  material?: React.ReactNode;
  geometry?: React.ReactNode;
  zIndexRange?: number[];
  calculatePosition?: typeof defaultCalculatePosition;
  as?: keyof HTMLElementTagNameMap;
  wrapperClass?: string;
  pointerEvents?: PointerEventsProperty;
};

/**
 * React 19-safe R3F Html portal that defers nested ReactDOM root unmounting out of React's
 * synchronous render/commit stack so unmounting Html (or the parent Canvas) never triggers
 * "Attempted to synchronously unmount a root while React was already rendering".
 */
export const CinemaHtml = React.forwardRef<HTMLDivElement, CinemaHtmlProps>(
  (
    {
      children,
      eps = 0.001,
      style,
      className,
      prepend,
      center,
      fullscreen,
      portal,
      distanceFactor,
      sprite = false,
      transform = false,
      occlude,
      onOcclude,
      castShadow,
      receiveShadow,
      material,
      geometry,
      zIndexRange = [16777271, 0],
      calculatePosition = defaultCalculatePosition,
      as = 'div',
      wrapperClass,
      pointerEvents = 'auto',
      ...props
    },
    ref,
  ) => {
    const { gl, camera, scene, size, raycaster, events, viewport } = useThree();
    const root = React.useRef<ReactDOM.Root | null>(null);
    const group = React.useRef<THREE.Group | null>(null);
    const oldZoom = React.useRef(0);
    const oldPosition = React.useRef([0, 0]);
    const transformOuterRef = React.useRef<HTMLDivElement | null>(null);
    const transformInnerRef = React.useRef<HTMLDivElement | null>(null);
    const occlusionMeshRef = React.useRef<THREE.Mesh | null>(null);
    const isMeshSizeSet = React.useRef(false);

    const target =
      portal?.current ||
      (events.connected as HTMLElement | undefined) ||
      (gl.domElement.parentNode as HTMLElement | null);

    // Create a dedicated DOM host element per (as, target, transform) lifecycle so
    // microtask unmount of a previous root never collides with a new createRoot().
    const el = React.useMemo(
      () => document.createElement(as),
      [as, target, transform],
    );

    const isRayCastOcclusion = React.useMemo(() => {
      return Boolean(
        (occlude && occlude !== 'blending') ||
          (Array.isArray(occlude) && occlude.length > 0 && isRefObject(occlude[0])),
      );
    }, [occlude]);

    React.useLayoutEffect(() => {
      const domEl = gl.domElement;
      if (occlude && occlude === 'blending') {
        domEl.style.zIndex = `${Math.floor(zIndexRange[0] / 2)}`;
        domEl.style.position = 'absolute';
        domEl.style.pointerEvents = 'none';
      } else {
        domEl.style.zIndex = '';
        domEl.style.position = '';
        domEl.style.pointerEvents = '';
      }
    }, [gl, occlude, zIndexRange]);

    React.useLayoutEffect(() => {
      if (!group.current) return;
      const currentRoot = (root.current = ReactDOM.createRoot(el));
      scene.updateMatrixWorld();

      if (transform) {
        el.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;overflow:hidden;';
      } else {
        const vec = calculatePosition(group.current, camera, size);
        el.style.cssText = `position:absolute;top:0;left:0;transform:translate3d(${vec[0]}px,${vec[1]}px,0);transform-origin:0 0;`;
      }

      if (target) {
        if (prepend) target.prepend(el);
        else target.appendChild(el);
      }

      return () => {
        if (root.current === currentRoot) {
          root.current = null;
        }
        if (el.parentNode) {
          el.parentNode.removeChild(el);
        }
        queueMicrotask(() => {
          try {
            currentRoot.unmount();
          } catch {
            // Ignore already-unmounted roots
          }
        });
      };
    }, [el, target, transform, prepend, scene]);

    React.useLayoutEffect(() => {
      if (wrapperClass) el.className = wrapperClass;
    }, [el, wrapperClass]);

    const styles = React.useMemo<React.CSSProperties>(() => {
      if (transform) {
        return {
          position: 'absolute',
          top: 0,
          left: 0,
          width: size.width,
          height: size.height,
          transformStyle: 'preserve-3d',
          pointerEvents: 'none',
        };
      }
      return {
        position: 'absolute',
        transform: center ? 'translate3d(-50%,-50%,0)' : 'none',
        ...(fullscreen && {
          top: -size.height / 2,
          left: -size.width / 2,
          width: size.width,
          height: size.height,
        }),
        ...style,
      };
    }, [style, center, fullscreen, size.width, size.height, transform]);

    const transformInnerStyles = React.useMemo<React.CSSProperties>(
      () => ({
        position: 'absolute',
        pointerEvents,
      }),
      [pointerEvents],
    );

    React.useLayoutEffect(() => {
      if (!root.current) return;
      isMeshSizeSet.current = false;
      if (transform) {
        root.current.render(
          <div ref={transformOuterRef} style={styles}>
            <div ref={transformInnerRef} style={transformInnerStyles}>
              <div ref={ref} className={className} style={style}>
                {children}
              </div>
            </div>
          </div>,
        );
      } else {
        root.current.render(
          <div ref={ref} style={styles} className={className}>
            {children}
          </div>,
        );
      }
    });

    const visible = React.useRef(true);

    useFrame(() => {
      if (group.current) {
        camera.updateMatrixWorld();
        group.current.updateWorldMatrix(true, false);
        const vec = transform ? oldPosition.current : calculatePosition(group.current, camera, size);

        if (
          transform ||
          Math.abs(oldZoom.current - camera.zoom) > eps ||
          Math.abs(oldPosition.current[0] - vec[0]) > eps ||
          Math.abs(oldPosition.current[1] - vec[1]) > eps
        ) {
          const isBehindCamera = isObjectBehindCamera(group.current, camera);
          let raytraceTarget: THREE.Object3D[] | false = false;
          if (isRayCastOcclusion) {
            if (Array.isArray(occlude)) {
              raytraceTarget = occlude.map((item) => item.current);
            } else if (occlude !== 'blending') {
              raytraceTarget = [scene];
            }
          }

          const previouslyVisible = visible.current;
          if (raytraceTarget) {
            const isVis = isObjectVisible(group.current, camera, raycaster, raytraceTarget);
            visible.current = isVis && !isBehindCamera;
          } else {
            visible.current = !isBehindCamera;
          }

          if (previouslyVisible !== visible.current) {
            if (onOcclude) onOcclude(!visible.current);
            else el.style.display = visible.current ? 'block' : 'none';
          }

          const halfRange = Math.floor(zIndexRange[0] / 2);
          const zRange = occlude
            ? isRayCastOcclusion
              ? [zIndexRange[0], halfRange]
              : [halfRange - 1, 0]
            : zIndexRange;
          const zIdx = objectZIndex(group.current, camera, zRange);
          if (zIdx !== undefined) {
            el.style.zIndex = `${zIdx}`;
          }

          if (transform) {
            const widthHalf = size.width / 2;
            const heightHalf = size.height / 2;
            const fov = camera.projectionMatrix.elements[5] * heightHalf;
            const isOrtho = camera instanceof THREE.OrthographicCamera;
            const cameraMatrix = getCameraCSSMatrix(camera.matrixWorldInverse);
            const cameraTransform = isOrtho
              ? `scale(${fov})translate(${epsilon(-(camera.right + camera.left) / 2)}px,${epsilon((camera.top + camera.bottom) / 2)}px)`
              : `translateZ(${fov}px)`;

            let matrix = group.current.matrixWorld;
            if (sprite) {
              matrix = camera.matrixWorldInverse
                .clone()
                .transpose()
                .copyPosition(matrix)
                .scale(group.current.scale);
              matrix.elements[3] = matrix.elements[7] = matrix.elements[11] = 0;
              matrix.elements[15] = 1;
            }

            el.style.width = `${size.width}px`;
            el.style.height = `${size.height}px`;
            el.style.perspective = isOrtho ? '' : `${fov}px`;

            if (transformOuterRef.current && transformInnerRef.current) {
              transformOuterRef.current.style.transform = `${cameraTransform}${cameraMatrix}translate(${widthHalf}px,${heightHalf}px)`;
              transformInnerRef.current.style.transform = getObjectCSSMatrix(
                matrix,
                1 / ((distanceFactor || 10) / 400),
              );
            }
          } else {
            const scaleVal =
              distanceFactor === undefined ? 1 : objectScale(group.current, camera) * distanceFactor;
            el.style.transform = `translate3d(${vec[0]}px,${vec[1]}px,0) scale(${scaleVal})`;
          }

          oldPosition.current = vec;
          oldZoom.current = camera.zoom;
        }
      }

      if (!isRayCastOcclusion && occlusionMeshRef.current && !isMeshSizeSet.current) {
        if (transform) {
          if (transformOuterRef.current) {
            const childEl = transformOuterRef.current.children[0] as HTMLElement | undefined;
            if (childEl?.clientWidth && childEl?.clientHeight) {
              const isOrtho = camera instanceof THREE.OrthographicCamera;
              if (isOrtho || geometry) {
                if (props.scale) {
                  if (typeof props.scale === 'number') {
                    occlusionMeshRef.current.scale.setScalar(1 / props.scale);
                  } else if (props.scale instanceof THREE.Vector3) {
                    occlusionMeshRef.current.scale.copy(props.scale);
                  } else if (Array.isArray(props.scale)) {
                    occlusionMeshRef.current.scale.set(
                      1 / (props.scale[0] ?? 1),
                      1 / (props.scale[1] ?? 1),
                      1 / (props.scale[2] ?? 1),
                    );
                  }
                }
              } else {
                const ratio = (distanceFactor || 10) / 400;
                const w = childEl.clientWidth * ratio;
                const h = childEl.clientHeight * ratio;
                occlusionMeshRef.current.scale.set(w, h, 1);
              }
              isMeshSizeSet.current = true;
            }
          }
        } else {
          const ele = el.children[0] as HTMLElement | undefined;
          if (ele?.clientWidth && ele?.clientHeight) {
            const ratio = 1 / viewport.factor;
            const w = ele.clientWidth * ratio;
            const h = ele.clientHeight * ratio;
            occlusionMeshRef.current.scale.set(w, h, 1);
            isMeshSizeSet.current = true;
          }
          occlusionMeshRef.current.lookAt(camera.position);
        }
      }
    });

    const shaders = React.useMemo(
      () => ({
        vertexShader: !transform
          ? /* glsl */ `
          #include <common>

          void main() {
            vec2 center = vec2(0., 1.);
            float rotation = 0.0;
            float size = 0.03;

            vec4 mvPosition = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
            vec2 scale;
            scale.x = length( vec3( modelMatrix[ 0 ].x, modelMatrix[ 0 ].y, modelMatrix[ 0 ].z ) );
            scale.y = length( vec3( modelMatrix[ 1 ].x, modelMatrix[ 1 ].y, modelMatrix[ 1 ].z ) );

            bool isPerspective = isPerspectiveMatrix( projectionMatrix );
            if ( isPerspective ) scale *= - mvPosition.z;

            vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale * size;
            vec2 rotatedPosition;
            rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
            rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
            mvPosition.xy += rotatedPosition;

            gl_Position = projectionMatrix * mvPosition;
          }
        `
          : undefined,
        fragmentShader: /* glsl */ `
          void main() {
            gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
          }
        `,
      }),
      [transform],
    );

    return (
      <group {...props} ref={group}>
        {occlude && !isRayCastOcclusion && (
          <mesh castShadow={castShadow} receiveShadow={receiveShadow} ref={occlusionMeshRef}>
            {geometry || <planeGeometry />}
            {material || (
              <shaderMaterial
                side={THREE.DoubleSide}
                vertexShader={shaders.vertexShader}
                fragmentShader={shaders.fragmentShader}
              />
            )}
          </mesh>
        )}
      </group>
    );
  },
);

CinemaHtml.displayName = 'CinemaHtml';
