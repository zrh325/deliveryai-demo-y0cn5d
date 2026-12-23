export const CELL_SIZE = 2.6
export const PLAYER_RADIUS = 0.32
export const TOTAL_CORES = 3

export const MAZE_LAYOUT = [
  '###################',
  '#S......#..C#....C#',
  '#######.#.###.#.###',
  '#.....#.#.....#...#',
  '#.#####.#########.#',
  '#.#...#...#.....#.#',
  '#.#.#.###.#.###.#.#',
  '#...#...#...#.#.#.#',
  '#.#####.#####.#.#.#',
  '#.....#...#.....#.#',
  '#####.###.#.#####.#',
  '#...#.#.#...#.....#',
  '#.###.#.#####.###.#',
  '#...#...#.......#.#',
  '#.#.###.###.#####.#',
  '#.#...#...#C#.....#',
  '#.#.#####.###.###.#',
  '#.#...........#..E#',
  '###################',
] as const

export interface GridPoint {
  col: number
  row: number
}

export interface WorldPoint {
  x: number
  z: number
}

export interface CoreDefinition extends GridPoint {
  id: string
  color: number
}

function findMarker(marker: 'S' | 'E'): GridPoint {
  const row = MAZE_LAYOUT.findIndex((line) => line.includes(marker))
  const col = MAZE_LAYOUT[row].indexOf(marker)
  return { col, row }
}

export const SPAWN = findMarker('S')
export const EXIT = findMarker('E')
export const CORES: CoreDefinition[] = MAZE_LAYOUT.flatMap((line, row) =>
  [...line].flatMap((cell, col) => {
    if (cell !== 'C') return []
    const colors = [0x57e6d4, 0xffbf69, 0xf783ac]
    const index = MAZE_LAYOUT.slice(0, row).reduce((count, previous) => count + [...previous].filter((value) => value === 'C').length, 0)
      + [...line.slice(0, col)].filter((value) => value === 'C').length
    return [{ id: `core-${index + 1}`, color: colors[index], col, row }]
  }),
)

export function gridToWorld(point: GridPoint): WorldPoint {
  return {
    x: (point.col - (MAZE_LAYOUT[0].length - 1) / 2) * CELL_SIZE,
    z: (point.row - (MAZE_LAYOUT.length - 1) / 2) * CELL_SIZE,
  }
}

export function isWall(col: number, row: number): boolean {
  return row < 0
    || row >= MAZE_LAYOUT.length
    || col < 0
    || col >= MAZE_LAYOUT[0].length
    || MAZE_LAYOUT[row][col] === '#'
}

export function canOccupy(x: number, z: number, radius = PLAYER_RADIUS): boolean {
  const minCol = Math.floor((x - radius) / CELL_SIZE + (MAZE_LAYOUT[0].length - 1) / 2)
  const maxCol = Math.floor((x + radius) / CELL_SIZE + (MAZE_LAYOUT[0].length - 1) / 2)
  const minRow = Math.floor((z - radius) / CELL_SIZE + (MAZE_LAYOUT.length - 1) / 2)
  const maxRow = Math.floor((z + radius) / CELL_SIZE + (MAZE_LAYOUT.length - 1) / 2)

  for (let row = minRow; row <= maxRow; row += 1) {
    for (let col = minCol; col <= maxCol; col += 1) {
      if (!isWall(col, row)) continue
      const center = gridToWorld({ col, row })
      const nearestX = Math.max(center.x - CELL_SIZE / 2, Math.min(x, center.x + CELL_SIZE / 2))
      const nearestZ = Math.max(center.z - CELL_SIZE / 2, Math.min(z, center.z + CELL_SIZE / 2))
      if ((x - nearestX) ** 2 + (z - nearestZ) ** 2 < radius ** 2) return false
    }
  }
  return true
}

export function moveWithCollisions(position: WorldPoint, dx: number, dz: number): WorldPoint {
  const next = { ...position }
  if (canOccupy(next.x + dx, next.z)) next.x += dx
  if (canOccupy(next.x, next.z + dz)) next.z += dz
  return next
}
