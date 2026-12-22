import * as THREE from 'three';

// Visual only: the simulation still uses its original .4 collision radius.
export const DISC_RADIUS = .36;
// Ace stands 3.5 court units tall in the arena and 2.1 in the studio.
export const ATHLETE_SCALE = 3.5 / 2.1;
export const STUDIO_RADIUS = DISC_RADIUS / ATHLETE_SCALE;
export const GRIP_OFFSET = STUDIO_RADIUS - .024;
export const bankAngle = (charge, lefty = false) => (.16 + charge * .42) * (lefty ? -1 : 1);
const rimRadius = .42, rimTube = .042;
export const rimDepth = (radius, tilt) => radius * (rimRadius * tilt + rimTube) / (rimRadius + rimTube);

export function matchDisc(envMap, rim, radius = DISC_RADIUS) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(rimRadius, rimRadius, .07, 40),
    new THREE.MeshStandardMaterial({ color: 0x141c30, roughness: .22, metalness: .85, envMap }));
  body.scale.setScalar(radius / (rimRadius + rimTube));
  group.add(body);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(rimRadius, rimTube, 10, 64), rim);
  edge.rotation.x = Math.PI / 2;
  body.add(edge);
  const plate = new THREE.MeshStandardMaterial({ color: 0x070b14, roughness: .35, metalness: .9, envMap });
  const hub = new THREE.MeshBasicMaterial({ color: 0x02040a });
  for (const side of [1, -1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.245, .03, 10, 64), rim);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = .034 * side;
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(.19, .016, 8, 48), plate);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.y = .03 * side;
    const core = new THREE.Mesh(new THREE.CircleGeometry(.185, 40), hub);
    core.rotation.x = -Math.PI / 2 * side;
    core.position.y = .037 * side;
    body.add(ring, bezel, core);
  }
  return group;
}
