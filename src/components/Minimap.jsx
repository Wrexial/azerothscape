import { useEffect, useRef } from 'react';
import { drawWorldMap } from './mapDraw.js';
import { ZONES } from '../game/worldData.js';
import { zoneAt } from '../game/world.js';

export function Minimap({ state, onOpenMap }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    drawWorldMap(canvasRef.current, state, { mode: 'mini', cssW: 172, cssH: 172 });
  });
  const zoneId = zoneAt(state.position.x, state.position.z);
  const zone = ZONES[zoneId] || ZONES.crossroads;
  return (
    <div className="minimap-wrap">
      <button className="minimap" onClick={onOpenMap} title="Open world map & flight paths (M)" aria-label="Open world map">
        <canvas ref={canvasRef} style={{ width: 172, height: 172 }} />
        <span className="minimap-compass">N</span>
      </button>
      <div className="minimap-info">
        <span className="minimap-zone">{zone.name}</span>
        <span className="minimap-coords">
          {Math.round(state.position.x)}, {Math.round(-state.position.z)}
        </span>
      </div>
    </div>
  );
}

export function WorldMapCanvas({ state, width = 640, height = 470 }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    drawWorldMap(canvasRef.current, state, { mode: 'full', cssW: width, cssH: height });
  });
  return <canvas ref={canvasRef} style={{ width, height, maxWidth: '100%' }} className="world-map-canvas" />;
}
