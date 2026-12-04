'use strict';

// Géométrie pure du panneau docké (aucune dépendance Electron -> testable).
const MIN_WIDTH = 300;
const MAX_WIDTH = 900;
const MIN_HEIGHT = 300;
const EDGE = 6; // largeur de la languette en masquage auto

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function clampWidth(width, area) {
  const max = Math.min(MAX_WIDTH, area.width);
  return Math.round(clamp(Number.isFinite(width) ? width : 400, Math.min(MIN_WIDTH, max), max));
}

/** Rectangle du panneau collé au bord `dock` ('left'|'right') de la zone de travail. */
function dockBounds({ dock, width, area, collapsed = false }) {
  const w = collapsed ? EDGE : clampWidth(width, area);
  return { x: dock === 'left' ? area.x : area.x + area.width - w, y: area.y, width: w, height: area.height };
}

/** Bord le plus proche d'une fenêtre (pour re-coller après un déplacement à la souris). */
const sideFor = (b, area) => (b.x + b.width / 2 < area.x + area.width / 2 ? 'left' : 'right');

function floatDefault(area) {
  const width = Math.min(420, area.width);
  const height = Math.min(680, Math.max(MIN_HEIGHT, area.height - 80));
  return { x: area.x + Math.min(80, Math.max(0, area.width - width)), y: area.y + 40, width, height };
}

/** Ramène un rectangle flottant entièrement dans la zone (écran débranché, résolution changée…). */
function ensureVisible(b, area) {
  const width = Math.min(b.width, area.width);
  const height = Math.min(b.height, area.height);
  return {
    width, height,
    x: clamp(b.x, area.x, area.x + area.width - width),
    y: clamp(b.y, area.y, area.y + area.height - height)
  };
}

const pointInside = (p, b) => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;

module.exports = { MIN_WIDTH, MAX_WIDTH, MIN_HEIGHT, EDGE, clampWidth, dockBounds, sideFor, floatDefault, ensureVisible, pointInside };
