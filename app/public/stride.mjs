// Un ciclo completo incluye un apoyo de cada pie. Las distancias están en
// píxeles del mundo del juego, igual que el desplazamiento de la pista.
const support = 12;
const tau = 2 * Math.PI;

export function startStride(speed, landing = false) {
  const length = strideLength(speed);
  return { distance: landing ? length - support : 0, length };
}

function strideLength(speed) {
  return 144 * Math.sqrt(speed / 340);
}

export function advanceStride(step, travel, speed) {
  step.distance += travel;
  // Alargar la zancada solo al completar el ciclo mantiene el apoyo estable.
  while (step.distance >= step.length) {
    step.distance -= step.length;
    step.length = strideLength(speed);
  }
}

function leg(dx, lift, tilt, bob) {
  const hipX = -3, hipY = -19 - bob;
  const x = hipX + dx, y = -4 - lift;
  // Dos segmentos de 11 px. De las dos posiciones posibles de la rodilla
  // elegimos la que flexiona hacia delante, en el sentido de la carrera.
  const dy = y - hipY;
  const bend = Math.sqrt(Math.max(0, 121 / (dx*dx + dy*dy) - .25));
  const kneeX = hipX + .5*dx + dy*bend;
  const kneeY = hipY + .5*dy - dx*bend;
  return { path:[hipX, hipY, kneeX, kneeY, x, y], x, y, tilt };
}

function groundLeg(distance, length, bob) {
  const d = distance > length/2 ? distance - length : distance;
  // Durante el apoyo el zapato se desplaza a la izquierda junto al suelo.
  if (Math.abs(d) <= support) return leg(-d, 0, 0, bob);

  // El talón se recoge por detrás y la rodilla guía el regreso del pie.
  const t = (distance - support) / (length - 2*support);
  const swing = Math.sin(tau*t);
  const arc = Math.sin(Math.PI*t);
  const dx = -support * Math.cos(Math.PI*t) - 8*swing;
  return leg(dx, arc*(9 + 5*swing), arc*(.32 + .6*swing), bob);
}

export function runningPose({ distance, length }, grounded) {
  if (!grounded) {
    return { bob:1, drive:.9, legs:[leg(-15, 7, .7, 1), leg(12, 10, -.12, 1)] };
  }
  const phase = tau*distance/length;
  const bob = .6 - 1.4*Math.cos(2*phase);
  return {
    bob, drive:-Math.sin(phase - .35),
    legs:[groundLeg((distance + length/2) % length, length, bob), groundLeg(distance, length, bob)]
  };
}
