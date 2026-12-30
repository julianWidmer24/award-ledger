// The six level icons (LevelIcons.dc.html): ribboned certificates for the first three, medals for the rest.
import { LEVELS, type LevelId } from '../data';
import { LEVEL_ICON_ART } from './art';

const indexOf = (id: LevelId) => Math.max(0, LEVELS.findIndex(l => l.id === id));

/** The icon drawn around (0, 0), for placing inside a larger SVG. */
export function LevelIconArt({ level }: { level: LevelId }) {
  const Art = LEVEL_ICON_ART[indexOf(level)];
  return <Art />;
}

/** The icon on its own. Decorative: the level's name is always written beside it. */
export function LevelIcon({ level, size = 96 }: { level: LevelId; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={Math.round(size * 126 / 100)} viewBox="-50 -63 100 126" style={{ flex: 'none', display: 'block' }}>
      <LevelIconArt level={level} />
    </svg>
  );
}
