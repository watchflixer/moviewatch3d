import React, { useMemo } from 'react';
import * as THREE from 'three';
import { SeatPosition3D } from '../../../types/allflix';
import { HALL_DIMENSIONS } from '../utils/cinemaConstants';
import { useCinemaAssets } from '../hooks/useCinemaAssets';

interface HallArchitectureProps {
  seats: SeatPosition3D[];
  assets: ReturnType<typeof useCinemaAssets>;
  isSoftwareGl: boolean;
}

const ROW_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export const HallArchitecture: React.FC<HallArchitectureProps> = ({
  seats,
  assets,
  isSoftwareGl,
}) => {
  const rowCount = useMemo(() => {
    const maxRow = seats.reduce((acc, s) => Math.max(acc, s.rowIndex + 1), 3);
    return Math.max(4, Math.min(10, maxRow));
  }, [seats]);

  const rowsMeta = useMemo(() => {
    return Array.from({ length: rowCount }, (_, r) => ({
      rowIndex: r,
      label: ROW_LETTERS[r] ?? `R${r + 1}`,
      y: 0.26 + r * 0.42,
      z: -3.6 + r * 1.48,
    }));
  }, [rowCount]);

  // Curved handrail tube geometry along side stairs
  const handrailGeos = useMemo(() => {
    const lastRow = rowsMeta[rowsMeta.length - 1];
    const startZ = -4.2;
    const endZ = lastRow.z + 0.65;
    const startY = 1.05;
    const endY = lastRow.y + 0.92;

    const buildRail = (xPos: number) => {
      const curve = new THREE.LineCurve3(
        new THREE.Vector3(xPos, startY, startZ),
        new THREE.Vector3(xPos, endY, endZ),
      );
      return new THREE.TubeGeometry(curve, 12, 0.035, 8, false);
    };

    return {
      leftOuter: buildRail(-8.15),
      rightOuter: buildRail(8.15),
      centerLeft: buildRail(-1.12),
      centerRight: buildRail(1.12),
    };
  }, [rowsMeta]);

  const { width, length, height } = HALL_DIMENSIONS;

  return (
    <group name="commercial-cinema-hall">
      {/* Main Carpeted Auditorium Floor (20m x 25m) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow={!isSoftwareGl}
        material={assets.carpetMat}
      >
        <planeGeometry args={[width, length]} />
      </mesh>

      {/* Glossy Floor Aisle Reflector Stripes (catches screen glow) */}
      {[-1.08, 1.08, -6.55, 6.55].map((xPos, idx) => (
        <mesh
          key={`aisle-gloss-${idx}`}
          position={[xPos, 0.015, 2.2]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={assets.glossyAisleTrimMat}
        >
          <planeGeometry args={[0.16, 17.5]} />
        </mesh>
      ))}

      {/* Tiered Stadium Risers (left & right banks + intermediate aisle steps) */}
      {rowsMeta.map((row) => {
        const tierHeight = row.y;
        return (
          <group key={`tier-${row.label}`}>
            {/* Left & right seating tier decks */}
            <mesh
              position={[-3.75, tierHeight / 2, row.z]}
              receiveShadow={!isSoftwareGl}
              castShadow={!isSoftwareGl}
              material={assets.riserMat}
            >
              <boxGeometry args={[5.35, tierHeight, 1.46]} />
            </mesh>
            <mesh
              position={[3.75, tierHeight / 2, row.z]}
              receiveShadow={!isSoftwareGl}
              castShadow={!isSoftwareGl}
              material={assets.riserMat}
            >
              <boxGeometry args={[5.35, tierHeight, 1.46]} />
            </mesh>

            {/* Center aisle intermediate steps */}
            <mesh
              position={[0, tierHeight / 2, row.z]}
              receiveShadow={!isSoftwareGl}
              material={assets.riserMat}
            >
              <boxGeometry args={[2.1, tierHeight, 1.44]} />
            </mesh>

            {/* Side aisle steps */}
            <mesh
              position={[-7.55, tierHeight / 2, row.z]}
              receiveShadow={!isSoftwareGl}
              material={assets.riserMat}
            >
              <boxGeometry args={[2.2, tierHeight, 1.44]} />
            </mesh>
            <mesh
              position={[7.55, tierHeight / 2, row.z]}
              receiveShadow={!isSoftwareGl}
              material={assets.riserMat}
            >
              <boxGeometry args={[2.2, tierHeight, 1.44]} />
            </mesh>

            {/* Warm Amber Step LED Edge Strips (Center + Side Aisles) */}
            <mesh position={[0, tierHeight + 0.015, row.z - 0.71]} material={assets.aisleLedMat}>
              <boxGeometry args={[1.95, 0.025, 0.035]} />
            </mesh>
            <mesh position={[-7.55, tierHeight + 0.015, row.z - 0.71]} material={assets.aisleLedMat}>
              <boxGeometry args={[2.0, 0.025, 0.035]} />
            </mesh>
            <mesh position={[7.55, tierHeight + 0.015, row.z - 0.71]} material={assets.aisleLedMat}>
              <boxGeometry args={[2.0, 0.025, 0.035]} />
            </mesh>

            {/* Row Letter Illuminated Step Markers (A - J) */}
            <mesh position={[-1.08, tierHeight + 0.11, row.z - 0.68]} material={assets.rowLetterMats[row.label]}>
              <planeGeometry args={[0.2, 0.2]} />
            </mesh>
            <mesh position={[1.08, tierHeight + 0.11, row.z - 0.68]} material={assets.rowLetterMats[row.label]}>
              <planeGeometry args={[0.2, 0.2]} />
            </mesh>
          </group>
        );
      })}

      {/* Brushed Metallic Stair Handrails & Stanchions */}
      <mesh geometry={handrailGeos.leftOuter} material={assets.brushedMetalMat} />
      <mesh geometry={handrailGeos.rightOuter} material={assets.brushedMetalMat} />
      {rowsMeta.filter((_, idx) => idx % 2 === 0 || idx === rowsMeta.length - 1).map((row) => (
        <group key={`stanchion-${row.label}`}>
          <mesh position={[-8.15, row.y + 0.45, row.z]} material={assets.brushedMetalMat}>
            <cylinderGeometry args={[0.025, 0.03, 0.9, 8]} />
          </mesh>
          <mesh position={[8.15, row.y + 0.45, row.z]} material={assets.brushedMetalMat}>
            <cylinderGeometry args={[0.025, 0.03, 0.9, 8]} />
          </mesh>
        </group>
      ))}

      {/* Acoustic Side Walls, Front Wall, and Rear Wall */}
      <mesh position={[-9.95, height / 2, 0]} material={assets.wallAcousticMat} receiveShadow={!isSoftwareGl}>
        <boxGeometry args={[0.4, height, length]} />
      </mesh>
      <mesh position={[9.95, height / 2, 0]} material={assets.wallAcousticMat} receiveShadow={!isSoftwareGl}>
        <boxGeometry args={[0.4, height, length]} />
      </mesh>
      <mesh position={[0, height / 2, -12.35]} material={assets.matteBlackMaskMat}>
        <boxGeometry args={[width, height, 0.4]} />
      </mesh>
      <mesh position={[0, height / 2, 12.35]} material={assets.wallAcousticMat}>
        <boxGeometry args={[width, height, 0.4]} />
      </mesh>

      {/* Ceiling Slab, Acoustic Baffles, Exposed HVAC Ducts & Light Rails */}
      <mesh position={[0, height + 0.1, 0]} material={assets.ceilingSteelMat}>
        <boxGeometry args={[width, 0.3, length]} />
      </mesh>

      {/* Longitudinal Exposed HVAC Ducts */}
      {[-6.2, 6.2].map((xPos, idx) => (
        <mesh key={`hvac-${idx}`} position={[xPos, height - 0.55, 0.5]} material={assets.ceilingSteelMat}>
          <boxGeometry args={[0.95, 0.65, 22]} />
        </mesh>
      ))}

      {/* Exposed Ceiling Steel Truss Ribs & Recessed Light Rails */}
      {[-7.5, -3.5, 0.5, 4.5, 8.5].map((zPos, idx) => (
        <group key={`truss-${idx}`} position={[0, height - 0.25, zPos]}>
          <mesh material={assets.ceilingSteelMat}>
            <boxGeometry args={[18.8, 0.32, 0.28]} />
          </mesh>
          {/* Linear Ceiling Light Rails */}
          <mesh position={[-3.6, -0.17, 0]} material={assets.ceilingRailMat}>
            <boxGeometry args={[5.2, 0.04, 0.1]} />
          </mesh>
          <mesh position={[3.6, -0.17, 0]} material={assets.ceilingRailMat}>
            <boxGeometry args={[5.2, 0.04, 0.1]} />
          </mesh>
        </group>
      ))}

      {/* Heavy Pleated Velvet Side Curtains Flanking the Screen Proscenium */}
      <mesh position={[-8.35, 4.6, -10.15]} material={assets.curtainMat}>
        <boxGeometry args={[2.8, 8.8, 0.45]} />
      </mesh>
      <mesh position={[8.35, 4.6, -10.15]} material={assets.curtainMat}>
        <boxGeometry args={[2.8, 8.8, 0.45]} />
      </mesh>

      {/* Architectural Wall Sconces & Surround Cinema Speaker Grilles */}
      {[-6.0, -2.0, 2.0, 6.0, 9.6].map((zPos, idx) => (
        <group key={`wall-fixtures-${idx}`}>
          {/* Left & Right Wall Sconces */}
          <group position={[-9.65, 4.2, zPos]}>
            <mesh material={assets.brushedMetalMat}>
              <boxGeometry args={[0.14, 0.72, 0.24]} />
            </mesh>
            <mesh position={[0.06, 0, 0]} material={assets.sconceMat}>
              <boxGeometry args={[0.06, 0.56, 0.16]} />
            </mesh>
          </group>
          <group position={[9.65, 4.2, zPos]}>
            <mesh material={assets.brushedMetalMat}>
              <boxGeometry args={[0.14, 0.72, 0.24]} />
            </mesh>
            <mesh position={[-0.06, 0, 0]} material={assets.sconceMat}>
              <boxGeometry args={[0.06, 0.56, 0.16]} />
            </mesh>
          </group>

          {/* Dolby Surround Speaker Cabinets */}
          {idx % 2 === 0 && (
            <>
              <mesh position={[-9.58, 5.65, zPos + 1.4]} rotation={[0, 0, -0.18]} material={assets.matteBlackMaskMat}>
                <boxGeometry args={[0.32, 0.62, 0.44]} />
              </mesh>
              <mesh position={[9.58, 5.65, zPos + 1.4]} rotation={[0, 0, 0.18]} material={assets.matteBlackMaskMat}>
                <boxGeometry args={[0.32, 0.62, 0.44]} />
              </mesh>
            </>
          )}
        </group>
      ))}

      {/* Emergency Exit Doors & Glowing Green EXIT Signs (Front Left + Rear Right) */}
      {[
        { x: -9.72, y: 1.45, z: -7.6, rotY: Math.PI / 2 },
        { x: 9.72, y: 1.45, z: -7.6, rotY: -Math.PI / 2 },
      ].map((door, idx) => (
        <group key={`exit-door-${idx}`} position={[door.x, door.y, door.z]} rotation={[0, door.rotY, 0]}>
          {/* Door Frame & Leaf */}
          <mesh material={assets.brushedMetalMat}>
            <boxGeometry args={[1.38, 2.55, 0.12]} />
          </mesh>
          <mesh position={[0, -0.05, 0.04]} material={assets.matteBlackMaskMat}>
            <boxGeometry args={[1.18, 2.35, 0.08]} />
          </mesh>
          {/* Crash Bar */}
          <mesh position={[0, -0.1, 0.11]} material={assets.brushedMetalMat}>
            <boxGeometry args={[0.92, 0.06, 0.06]} />
          </mesh>
          {/* Glowing EXIT Sign */}
          <mesh position={[0, 1.52, 0.12]} material={assets.exitSignMat}>
            <boxGeometry args={[0.56, 0.22, 0.06]} />
          </mesh>
        </group>
      ))}

      {/* Lobby Side Illuminated Poster Display & Cinema Trash Receptacle */}
      <group position={[-9.66, 2.1, 8.8]} rotation={[0, Math.PI / 2, 0]}>
        <mesh material={assets.brushedMetalMat}>
          <boxGeometry args={[1.28, 1.88, 0.1]} />
        </mesh>
        <mesh position={[0, 0, 0.06]} material={assets.posterMat}>
          <planeGeometry args={[1.1, 1.68]} />
        </mesh>
      </group>

      {/* Recessed Cinema Lobby Trash Bin near Front Exit */}
      <group position={[-8.85, 0, -6.1]}>
        <mesh position={[0, 0.44, 0]} material={assets.brushedMetalMat}>
          <cylinderGeometry args={[0.26, 0.24, 0.88, 16]} />
        </mesh>
        <mesh position={[0, 0.89, 0]} material={assets.matteBlackMaskMat}>
          <cylinderGeometry args={[0.24, 0.24, 0.04, 16]} />
        </mesh>
      </group>

      {/* Rear Projection Booth Window & Optical Lens Aperture */}
      <group position={[0, HALL_DIMENSIONS.projectorY, HALL_DIMENSIONS.projectorZ]}>
        {/* Booth Wall Framing */}
        <mesh material={assets.matteBlackMaskMat}>
          <boxGeometry args={[3.4, 1.45, 0.35]} />
        </mesh>
        {/* Optical Projection Glass Window */}
        <mesh position={[0, 0, -0.14]}>
          <planeGeometry args={[2.8, 1.05]} />
          <meshPhysicalMaterial
            color={0x9fb8d8}
            roughness={0.08}
            metalness={0.1}
            transmission={isSoftwareGl ? 0 : 0.85}
            transparent
            opacity={isSoftwareGl ? 0.35 : 0.92}
            ior={1.52}
            thickness={0.15}
          />
        </mesh>
        {/* Projector Lens & Warm Booth Core */}
        <mesh position={[0, -0.05, -0.02]} rotation={[Math.PI / 2, 0, 0]} material={assets.brushedMetalMat}>
          <cylinderGeometry args={[0.22, 0.26, 0.32, 20]} />
        </mesh>
        <mesh position={[0, -0.05, -0.19]} material={assets.projectorLensMat}>
          <circleGeometry args={[0.16, 20]} />
        </mesh>
      </group>
    </group>
  );
};
