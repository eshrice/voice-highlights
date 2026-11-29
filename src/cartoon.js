// Рисование мультяшного персонажа с простым скелетом:
// корпус наклоняется, голова кивает и поворачивается к говорящему,
// руки — две «кости» (плечо->локоть->кисть), аниме-глаза с бликами,
// рот открывается, когда человек говорит. Всё на canvas, без внешних картинок.
const OUT = '#232633';
const FONT = 'bold 20px "Segoe UI", sans-serif';

const LEG = 52;
const TORSO_H = 88;
const TORSO_W = 78;
const HEAD_R = 34;
const ARM1 = 27;
const ARM2 = 25;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fillStroke(ctx, fill, lw) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = OUT;
    ctx.stroke();
  }
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * (1 + k))));
  return `rgb(${c(16)}, ${c(8)}, ${c(0)})`;
}

function capsule(ctx, x1, y1, x2, y2, w, color) {
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = w + 6;
  ctx.strokeStyle = OUT;
  ctx.stroke();
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

// ---------- волосы ----------

function hairBack(ctx, style, r, color) {
  if (['undercut', 'spiky', 'cap', 'buns'].includes(style)) return;
  ctx.fillStyle = color;
  ctx.strokeStyle = OUT;
  ctx.lineWidth = 4;

  if (style === 'wavy') {
    ctx.beginPath();
    ctx.moveTo(-r * 1.2, -r * 0.7);
    ctx.quadraticCurveTo(-r * 1.5, r * 0.7, -r * 1.12, r * 1.95);
    ctx.quadraticCurveTo(-r * 0.62, r * 2.25, -r * 0.36, r * 1.85);
    ctx.quadraticCurveTo(0, r * 2.2, r * 0.36, r * 1.85);
    ctx.quadraticCurveTo(r * 0.62, r * 2.25, r * 1.12, r * 1.95);
    ctx.quadraticCurveTo(r * 1.5, r * 0.7, r * 1.2, -r * 0.7);
    ctx.quadraticCurveTo(0, -r * 0.15, -r * 1.2, -r * 0.7);
    ctx.closePath();
    fillStroke(ctx, color, 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 3;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.75, -r * 0.1);
      ctx.quadraticCurveTo(s * r * 1.1, r * 0.8, s * r * 0.9, r * 1.7);
      ctx.stroke();
    }
  } else if (style === 'bob') {
    for (const s of [-1, 1]) {
      rr(ctx, s * r * 0.62, -r * 0.7, r * 0.58, r * 1.45, r * 0.3);
      fillStroke(ctx, color, 4);
    }
  } else if (style === 'ponytail') {
    ctx.beginPath();
    ctx.moveTo(r * 0.72, -r * 0.6);
    ctx.quadraticCurveTo(r * 1.85, -r * 0.25, r * 1.55, r * 1.6);
    ctx.quadraticCurveTo(r * 1.15, r * 1.25, r * 0.82, r * 0.45);
    ctx.closePath();
    fillStroke(ctx, color, 4);
    ctx.beginPath();
    ctx.arc(r * 0.92, -r * 0.28, r * 0.17, 0, Math.PI * 2);
    fillStroke(ctx, shade(color, -0.3), 3);
  } else if (style === 'curly') {
    for (const [x, y, rr_] of [
      [-r * 1.0, r * 0.15, r * 0.44], [r * 1.0, r * 0.15, r * 0.44],
      [-r * 0.92, r * 0.95, r * 0.4], [r * 0.92, r * 0.95, r * 0.4],
    ]) {
      ctx.beginPath();
      ctx.arc(x, y, rr_, 0, Math.PI * 2);
      fillStroke(ctx, color, 4);
    }
  } else if (style === 'afro') {
    ctx.beginPath();
    ctx.arc(0, -r * 0.1, r * 1.52, 0, Math.PI * 2);
    fillStroke(ctx, color, 4);
  } else if (style === 'manbun') {
    ctx.beginPath();
    ctx.arc(0, -r * 1.3, r * 0.44, 0, Math.PI * 2);
    fillStroke(ctx, color, 4);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.98, r * 0.5, r * 0.16, 0, 0, Math.PI * 2);
    fillStroke(ctx, shade(color, -0.25), 3);
  }
}

function hairFront(ctx, style, r, color, ch) {
  ctx.fillStyle = color;
  ctx.strokeStyle = OUT;

  const top = () => {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.06, Math.PI * 1.01, Math.PI * 1.99);
    ctx.lineTo(r * 0.98, -r * 0.24);
    ctx.quadraticCurveTo(0, -r * 0.62, -r * 0.98, -r * 0.24);
    ctx.closePath();
    fillStroke(ctx, color, 4);
  };
  const blob = (x, y, rr_) => {
    ctx.beginPath();
    ctx.arc(x, y, rr_, 0, Math.PI * 2);
    fillStroke(ctx, color, 4);
  };

  switch (style) {
    case 'undercut':
      top();
      // чёлка набок
      ctx.beginPath();
      ctx.moveTo(-r * 0.15, -r * 1.02);
      ctx.quadraticCurveTo(r * 1.15, -r * 0.82, r * 0.98, -r * 0.12);
      ctx.quadraticCurveTo(r * 0.45, -r * 0.6, -r * 0.15, -r * 0.88);
      ctx.closePath();
      fillStroke(ctx, color, 4);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.95);
      ctx.quadraticCurveTo(-r * 1.0, -r * 0.9, -r * 0.95, -r * 0.3);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      break;
    case 'spiky': {
      ctx.beginPath();
      ctx.moveTo(-r * 1.02, -r * 0.35);
      for (let i = 0; i < 5; i++) {
        const x = -r + (i + 0.5) * ((r * 2) / 5);
        ctx.lineTo(x, -r * (i % 2 ? 1.5 : 1.18));
        ctx.lineTo(x + r * 0.2, -r * 0.72);
      }
      ctx.lineTo(r * 1.0, -r * 0.32);
      ctx.quadraticCurveTo(0, -r * 0.72, -r * 1.02, -r * 0.35);
      ctx.closePath();
      fillStroke(ctx, color, 4);
      break;
    }
    case 'cap': {
      const hat = ch.shirt2;
      ctx.beginPath();
      ctx.arc(0, -r * 0.3, r * 1.04, Math.PI * 1.02, Math.PI * 1.98);
      ctx.closePath();
      fillStroke(ctx, hat, 4);
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.24, r * 0.95, r * 0.24, -0.12, 0, Math.PI * 2);
      fillStroke(ctx, shade(hat, -0.12), 4);
      ctx.beginPath();
      ctx.arc(0, -r * 1.12, r * 0.1, 0, Math.PI * 2);
      fillStroke(ctx, shade(hat, -0.25), 2);
      break;
    }
    case 'afro':
      top();
      for (const [x, y, rr_] of [[-r * 0.72, -r * 0.62, r * 0.3], [0, -r * 0.92, r * 0.32], [r * 0.72, -r * 0.62, r * 0.3]]) {
        blob(x, y, rr_);
      }
      break;
    case 'manbun':
      top();
      break;
    case 'wavy':
      top();
      // косой пробор и волна набок
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.2, -r * 0.95);
        ctx.quadraticCurveTo(s * r * 1.12, -r * 0.6, s * r * 0.92, r * 0.25);
        ctx.quadraticCurveTo(s * r * 0.45, -r * 0.25, s * r * 0.2, -r * 0.7);
        ctx.closePath();
        fillStroke(ctx, color, 3);
      }
      break;
    case 'bob':
      top();
      ctx.beginPath();
      ctx.moveTo(-r * 0.98, -r * 0.4);
      ctx.quadraticCurveTo(-r * 0.2, -r * 0.78, r * 0.98, -r * 0.34);
      ctx.quadraticCurveTo(r * 0.5, -r * 0.15, 0, -r * 0.34);
      ctx.quadraticCurveTo(-r * 0.5, -r * 0.15, -r * 0.98, -r * 0.4);
      ctx.closePath();
      fillStroke(ctx, color, 3);
      break;
    case 'buns':
      top();
      blob(-r * 0.82, -r * 1.0, r * 0.4);
      blob(r * 0.82, -r * 1.0, r * 0.4);
      ctx.beginPath();
      ctx.arc(-r * 0.72, -r * 0.78, r * 0.14, 0, Math.PI * 2);
      fillStroke(ctx, shade(color, -0.3), 2);
      ctx.beginPath();
      ctx.arc(r * 0.72, -r * 0.78, r * 0.14, 0, Math.PI * 2);
      fillStroke(ctx, shade(color, -0.3), 2);
      break;
    case 'ponytail':
      top();
      ctx.beginPath();
      ctx.moveTo(-r * 0.2, -r * 0.98);
      ctx.quadraticCurveTo(r * 1.05, -r * 0.85, r * 0.95, -r * 0.15);
      ctx.quadraticCurveTo(r * 0.4, -r * 0.5, -r * 0.2, -r * 0.78);
      ctx.closePath();
      fillStroke(ctx, color, 3);
      break;
    case 'curly':
      top();
      for (const [x, y, rr_] of [[-r * 0.78, -r * 0.55, r * 0.3], [0, -r * 0.88, r * 0.32], [r * 0.78, -r * 0.55, r * 0.3]]) {
        blob(x, y, rr_);
      }
      break;
  }
}

// ---------- лицо ----------

function drawEye(ctx, side, r, { blink, lookX, lookY, color }) {
  const x = side * r * 0.35;
  const y = -r * 0.04;
  const w = r * 0.3;
  const h = r * 0.36;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(side * 0.07);

  if (blink) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.95, 0);
    ctx.quadraticCurveTo(0, h * 0.45, w * 0.95, -h * 0.12);
    ctx.lineWidth = 3;
    ctx.strokeStyle = OUT;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.stroke();

  const ix = lookX * w * 0.3;
  const iy = lookY * h * 0.25 + h * 0.1;
  const ir = Math.min(w, h) * 0.8;
  const g = ctx.createRadialGradient(ix - ir * 0.3, iy - ir * 0.35, ir * 0.1, ix, iy, ir);
  g.addColorStop(0, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.55, color);
  g.addColorStop(1, shade(color, -0.35));
  ctx.beginPath();
  ctx.arc(ix, iy, ir, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ix, iy, ir * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = '#12121c';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ix - ir * 0.34, iy - ir * 0.38, ir * 0.32, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ix + ir * 0.3, iy + ir * 0.34, ir * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();

  // толстая линия века и «ресничка» наружу — аниме-акцент
  ctx.beginPath();
  ctx.ellipse(0, 0, w, h, 0, Math.PI * 1.02, Math.PI * 1.98);
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = OUT;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(side * w * 0.78, -h * 0.5);
  ctx.lineTo(side * w * 1.32, -h * 0.82);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = OUT;
  ctx.stroke();

  ctx.restore();
}

function face(ctx, r, mouth, t, phase, ch, look) {
  const blink = (t + phase) % 3.6 < 0.09;
  const lookX = look?.x ?? 0;
  const lookY = look?.y ?? 0;

  for (const side of [-1, 1]) {
    drawEye(ctx, side, r, { blink, lookX, lookY, color: ch.eye });
    // брови
    ctx.beginPath();
    const by = -r * 0.55;
    ctx.moveTo(side * r * 0.13, by + r * 0.06);
    ctx.quadraticCurveTo(side * r * 0.38, by - r * 0.08, side * r * 0.6, by + r * 0.02);
    ctx.lineWidth = ch.kind === 'f' ? 2.6 : 3.4;
    ctx.strokeStyle = ch.brow;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // нос
  ctx.beginPath();
  ctx.moveTo(0, r * 0.2);
  ctx.quadraticCurveTo(r * 0.09, r * 0.3, 0, r * 0.33);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'rgba(60,40,30,0.4)';
  ctx.stroke();

  // румянец
  if (ch.blush) {
    ctx.fillStyle = 'rgba(255,120,140,0.32)';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.55, r * 0.32, r * 0.2, r * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // рот
  if (mouth <= 0.02) {
    ctx.beginPath();
    ctx.moveTo(-r * 0.16, r * 0.5);
    ctx.quadraticCurveTo(0, r * 0.58, r * 0.16, r * 0.5);
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = '#7a3a3a';
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    const h = 2.4 + mouth * 7;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.5, r * 0.16, h, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7f2d38';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, r * 0.5 + h * 0.45, r * 0.09, h * 0.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#e8798b';
    ctx.fill();
  }
}

// ---------- одежда ----------

function drawOutfit(ctx, ch) {
  const o = ch.outfit;
  if (o === 'hoodie') {
    ctx.beginPath();
    ctx.ellipse(0, -TORSO_H + 8, 30, 14, 0, Math.PI, 0);
    ctx.closePath();
    fillStroke(ctx, shade(ch.shirt, -0.14), 4);
    rr(ctx, -24, -36, 48, 18, 8);
    fillStroke(ctx, shade(ch.shirt, -0.1), 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.2;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 7, -TORSO_H + 16);
      ctx.lineTo(s * 8, -TORSO_H + 34);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s * 8, -TORSO_H + 36, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fill();
    }
  } else if (o === 'bomber') {
    rr(ctx, -27, -TORSO_H - 3, 54, 13, 6);
    fillStroke(ctx, shade(ch.shirt, -0.18), 4);
    ctx.beginPath();
    ctx.moveTo(0, -TORSO_H + 8);
    ctx.lineTo(0, 4);
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#e5e7eb';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(17, -62, 7, 0, Math.PI * 2);
    fillStroke(ctx, ch.shirt2, 3);
    ctx.beginPath();
    ctx.moveTo(14, -62);
    ctx.lineTo(20, -62);
    ctx.moveTo(17, -65);
    ctx.lineTo(17, -59);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = ch.shirt;
    ctx.stroke();
  } else if (o === 'sweater') {
    rr(ctx, -17, -TORSO_H - 9, 34, 20, 9);
    fillStroke(ctx, shade(ch.shirt, -0.16), 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = 2;
    for (const x of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.moveTo(x, -TORSO_H - 5);
      ctx.lineTo(x, -TORSO_H + 8);
      ctx.stroke();
    }
    ctx.fillStyle = ch.shirt2;
    ctx.fillRect(-TORSO_W / 2 + 4, -44, TORSO_W - 8, 9);
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 3;
    ctx.strokeRect(-TORSO_W / 2 + 4, -44, TORSO_W - 8, 9);
  } else if (o === 'tee') {
    ctx.beginPath();
    ctx.arc(0, -TORSO_H + 7, 15, 0, Math.PI);
    ctx.closePath();
    fillStroke(ctx, ch.skin, 3);
  } else if (o === 'overalls') {
    rr(ctx, -22, -TORSO_H + 16, 44, 56, 8);
    fillStroke(ctx, ch.shirt2, 4);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 18, -TORSO_H + 18);
      ctx.lineTo(s * 13, -TORSO_H - 2);
      ctx.lineWidth = 9;
      ctx.strokeStyle = OUT;
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.strokeStyle = ch.shirt2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(s * 15, -TORSO_H + 16, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = OUT;
      ctx.stroke();
    }
    rr(ctx, -13, -58, 26, 16, 5);
    fillStroke(ctx, shade(ch.shirt2, -0.14), 3);
  } else if (o === 'cardigan') {
    ctx.beginPath();
    ctx.moveTo(-15, -TORSO_H);
    ctx.lineTo(0, 5);
    ctx.lineTo(15, -TORSO_H);
    ctx.closePath();
    fillStroke(ctx, ch.shirt2, 3);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 3, -TORSO_H + 12);
      ctx.lineTo(s * 3, 0);
      ctx.stroke();
    }
    for (const y of [-70, -48, -26]) {
      ctx.beginPath();
      ctx.arc(0, y, 2.4, 0, Math.PI * 2);
      ctx.fillStyle = '#fde68a';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = OUT;
      ctx.stroke();
    }
  } else if (o === 'turtleneck') {
    rr(ctx, -16, -TORSO_H - 12, 32, 22, 10);
    fillStroke(ctx, shade(ch.shirt, -0.16), 4);
    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 2;
    for (const x of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.moveTo(x, -TORSO_H - 8);
      ctx.lineTo(x, -TORSO_H + 8);
      ctx.stroke();
    }
  } else if (o === 'varsity') {
    rr(ctx, -27, -TORSO_H - 2, 54, 12, 5);
    fillStroke(ctx, ch.shirt2, 4);
    ctx.strokeStyle = OUT;
    ctx.lineWidth = 2;
    for (const x of [-16, 0, 16]) {
      ctx.beginPath();
      ctx.arc(x, -TORSO_H + 4, 2, 0, Math.PI * 2);
      ctx.fillStyle = '#e5e7eb';
      ctx.fill();
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(18, -62);
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fillStyle = ch.shirt2;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = OUT;
    ctx.stroke();
    ctx.fillStyle = ch.shirt;
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('V', 0, 1);
    ctx.restore();
  } else if (o === 'dress') {
    ctx.beginPath();
    ctx.moveTo(-TORSO_W * 0.42, -12);
    ctx.quadraticCurveTo(-TORSO_W * 0.58, 18, -TORSO_W * 0.62, 30);
    ctx.quadraticCurveTo(0, 40, TORSO_W * 0.62, 30);
    ctx.quadraticCurveTo(TORSO_W * 0.58, 18, TORSO_W * 0.42, -12);
    ctx.closePath();
    fillStroke(ctx, ch.shirt, 5);
    ctx.beginPath();
    ctx.arc(0, -TORSO_H + 8, 14, 0, Math.PI);
    ctx.closePath();
    fillStroke(ctx, ch.shirt2, 3);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(-TORSO_W / 2 + 8, 8, TORSO_W - 16, 4);
  }
}

// ---------- персонаж ----------

function drawBubble(ctx, x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  rr(ctx, -22, -15, 44, 28, 12);
  fillStroke(ctx, '#ffffff', 3);
  ctx.beginPath();
  ctx.moveTo(-12, 11);
  ctx.lineTo(-16, 20);
  ctx.lineTo(-4, 12);
  ctx.closePath();
  fillStroke(ctx, '#ffffff', 3);
  for (let i = 0; i < 3; i++) {
    const lift = Math.sin(t * 8 + i * 0.9) * 2;
    ctx.beginPath();
    ctx.arc(-9 + i * 9, 1 + lift, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = '#475569';
    ctx.fill();
  }
  ctx.restore();
}

export function drawCharacter(ctx, ch, {
  x, feetY, scale, t, talking, active, name, lookX = 0, nod = 0,
}) {
  const S = scale;
  const phase = (ch.__phase ?? 0) + x * 0.013;
  const bob = Math.sin(t * 2.1 + phase) * 3 + (talking ? Math.abs(Math.sin(t * 9)) * 7 : 0);
  const lean = Math.sin(t * 1.6 + phase) * 0.025 + (talking ? Math.sin(t * 7) * 0.045 : 0) + lookX * 0.03;
  const mouth = talking ? 0.35 + 0.65 * Math.abs(Math.sin(t * 16 + phase)) : 0;

  ctx.save();
  ctx.translate(x, feetY);
  ctx.scale(S, S);

  // тень
  ctx.fillStyle = 'rgba(30,40,20,0.20)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 46, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // ноги и ботинки
  for (const side of [-1, 1]) {
    rr(ctx, side * 20 - 11, -LEG - 6, 22, LEG, 10);
    fillStroke(ctx, ch.pants, 5);
    ctx.beginPath();
    ctx.ellipse(side * 20, -2, 15, 8, 0, 0, Math.PI * 2);
    fillStroke(ctx, '#2b2f3a', 4);
    ctx.beginPath();
    ctx.ellipse(side * 20, -4, 15, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fill();
  }

  // корпус — «позвоночник», наклоняется
  ctx.translate(0, -LEG);
  ctx.rotate(lean);
  ctx.translate(0, -bob * 0.35);

  rr(ctx, -TORSO_W / 2, -TORSO_H, TORSO_W, TORSO_H + 10, 21);
  fillStroke(ctx, ch.shirt, 5);
  drawOutfit(ctx, ch);

  // руки — две кости
  for (const side of [-1, 1]) {
    const sx = side * TORSO_W * 0.42;
    const sy = -TORSO_H * 0.78;
    const lift = talking ? 0.55 * Math.abs(Math.sin(t * 6.5 + phase + side)) : 0;
    const a1 = Math.PI / 2 - side * (0.38 + lift) + Math.sin(t * 2.3 + phase + side) * 0.08;
    const a2 = a1 - side * 0.35;
    const ex = sx + Math.cos(a1) * ARM1;
    const ey = sy + Math.sin(a1) * ARM1;
    const hx = ex + Math.cos(a2) * ARM2;
    const hy = ey + Math.sin(a2) * ARM2;
    capsule(ctx, sx, sy, ex, ey, 13, ch.shirt);
    capsule(ctx, ex, ey, hx, hy, 12, ch.skin);
    ctx.beginPath();
    ctx.arc(hx, hy, 8, 0, Math.PI * 2);
    fillStroke(ctx, ch.skin, 4);
  }

  // шея и голова
  ctx.beginPath();
  ctx.arc(0, -TORSO_H - 4, 10, 0, Math.PI * 2);
  fillStroke(ctx, ch.skin, 4);

  ctx.save();
  ctx.translate(0, -TORSO_H - HEAD_R * 0.82 - 4 + nod * 3);
  ctx.rotate(
    Math.sin(t * 1.9 + phase) * 0.035
    + (talking ? Math.sin(t * 8) * 0.05 : 0)
    + lookX * 0.07
    + nod * 0.03,
  );
  hairBack(ctx, ch.hairStyle, HEAD_R, ch.hair);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * HEAD_R * 0.98, HEAD_R * 0.08, HEAD_R * 0.22, HEAD_R * 0.3, 0, 0, Math.PI * 2);
    fillStroke(ctx, ch.skin, 4);
  }
  ctx.beginPath();
  ctx.arc(0, 0, HEAD_R, 0, Math.PI * 2);
  fillStroke(ctx, ch.skin, 5);
  hairFront(ctx, ch.hairStyle, HEAD_R, ch.hair, ch);
  face(ctx, HEAD_R, mouth, t, phase, ch, { x: lookX, y: 0 });
  ctx.restore();

  if (talking) {
    drawBubble(ctx, HEAD_R + 18, -(LEG + TORSO_H + HEAD_R * 1.82 + 10) + nod * 3, t);
  }

  ctx.restore();

  // имя под персонажем
  ctx.save();
  ctx.translate(x, feetY + 22 * S);
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(name).width;
  if (active) {
    rr(ctx, -tw / 2 - 10, -14, tw + 20, 28, 12);
    fillStroke(ctx, '#fbbf24', 3);
    ctx.fillStyle = OUT;
  } else {
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.strokeText(name, 0, 0);
    ctx.fillStyle = '#2b2f3a';
  }
  ctx.fillText(name, 0, 0);
  ctx.restore();
}

export function drawBackground(ctx, w, h) {
  const groundY = h * 0.72;

  const sky = ctx.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, '#6fc3f7');
  sky.addColorStop(0.6, '#b8e6ff');
  sky.addColorStop(1, '#e8f7ff');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, groundY);

  // солнце
  const sun = ctx.createRadialGradient(w * 0.84, h * 0.16, 8, w * 0.84, h * 0.16, h * 0.24);
  sun.addColorStop(0, 'rgba(255,247,180,0.95)');
  sun.addColorStop(0.4, 'rgba(255,236,140,0.55)');
  sun.addColorStop(1, 'rgba(255,236,140,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, groundY);

  // облака
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [fx, fy, s] of [[0.12, 0.14, 1], [0.36, 0.09, 0.75], [0.6, 0.2, 0.6], [0.25, 0.28, 0.45]]) {
    const cx = w * fx;
    const cy = h * fy;
    ctx.beginPath();
    ctx.arc(cx, cy, 26 * s, 0, Math.PI * 2);
    ctx.arc(cx + 30 * s, cy + 6 * s, 19 * s, 0, Math.PI * 2);
    ctx.arc(cx - 30 * s, cy + 7 * s, 17 * s, 0, Math.PI * 2);
    ctx.arc(cx + 4 * s, cy - 14 * s, 18 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // дальние холмы
  ctx.fillStyle = '#9fd97a';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.quadraticCurveTo(w * 0.22, groundY - h * 0.14, w * 0.46, groundY);
  ctx.quadraticCurveTo(w * 0.72, groundY - h * 0.18, w, groundY - h * 0.02);
  ctx.lineTo(w, groundY);
  ctx.closePath();
  ctx.fill();

  // трава
  const grass = ctx.createLinearGradient(0, groundY, 0, h);
  grass.addColorStop(0, '#8fd063');
  grass.addColorStop(1, '#68ab45');
  ctx.fillStyle = grass;
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = '#a8e07d';
  ctx.fillRect(0, groundY, w, 8);

  // кустики травы и цветы
  ctx.strokeStyle = 'rgba(60,120,50,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const gx = ((i * 137) % 100) / 100 * w;
    const gy = groundY + 14 + (((i * 53) % 100) / 100) * (h - groundY - 20);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx - 5, gy - 12);
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + 6, gy - 10);
    ctx.stroke();
  }
  for (const [fx, fy, color] of [[0.08, 0.88, '#fff59d'], [0.3, 0.8, '#fbcfe8'], [0.55, 0.9, '#fff59d'], [0.78, 0.84, '#fbcfe8'], [0.92, 0.93, '#ffffff']]) {
    ctx.beginPath();
    ctx.arc(w * fx, h * fy, 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w * fx, h * fy, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
  }
}
