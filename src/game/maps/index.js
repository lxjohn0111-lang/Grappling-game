import skyline from './skyline.js';
import dockyard from './dockyard.js';
import ruins from './ruins.js';

export const MAPS = [skyline, dockyard, ruins];
export function getMap(id) {
  return MAPS.find((m) => m.id === id) || MAPS[0];
}
