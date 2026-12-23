import * as THREE from 'three'
import {
  CELL_SIZE,
  CORES,
  EXIT,
  MAZE_LAYOUT,
  PLAYER_RADIUS,
  SPAWN,
  gridToWorld,
  isWall,
  moveWithCollisions,
  type WorldPoint,
} from './maze'
import type { FrameEvents, GameError, GamePhase, PauseReason } from './gameReducer'

const EYE_HEIGHT = 1.58
const WALK_SPEED = 3.25
const SPRINT_SPEED = 5.4
const MOUSE_SENSITIVITY = 0.0021
const CONTROL_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Escape'])

interface EngineCallbacks {
  onReady: () => void
  onError: (error: GameError) => void
  onFrame: (deltaMs: number, events: FrameEvents) => void
  onPause: (reason: PauseReason) => void
  onControlAcquired: () => void
}

export class MazeEngine {
  readonly canvas: HTMLCanvasElement
  private readonly container: HTMLElement
  private readonly callbacks: EngineCallbacks
  private readonly renderer: THREE.WebGLRenderer
  private readonly softwareRenderer: boolean
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(72, 1, 0.05, 110)
  private readonly clock = new THREE.Clock()
  private readonly keys = new Set<string>()
  private readonly collected = new Set<string>()
  private readonly coreGroups = new Map<string, THREE.Group>()
  private readonly resizeObserver: ResizeObserver
  private player: WorldPoint = gridToWorld(SPAWN)
  private phase: GamePhase = 'loading'
  private yaw = -Math.PI / 2
  private pitch = 0
  private elapsed = 0
  private lastRenderTime = 0
  private lastShadowUpdate = 0
  private animationId = 0
  private disposed = false
  private exitLockedGroup!: THREE.Group
  private exitOpenGroup!: THREE.Group
  private exitPillarMaterial!: THREE.MeshStandardMaterial
  private exitLabelCanvas!: HTMLCanvasElement
  private exitLabelTexture!: THREE.CanvasTexture

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container
    this.callbacks = callbacks
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.canvas = this.renderer.domElement
    this.canvas.tabIndex = 0
    this.canvas.dataset.testid = 'game-canvas'
    this.canvas.setAttribute('aria-label', '3D 迷宫场景')
    this.canvas.style.display = 'block'
    this.canvas.style.outline = 'none'
    const gl = this.renderer.getContext()
    const rendererInfo = gl.getExtension('WEBGL_debug_renderer_info')
    const rendererName = rendererInfo ? String(gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL)) : ''
    this.softwareRenderer = /swiftshader|llvmpipe|software/i.test(rendererName)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.softwareRenderer ? 1 : 1.5))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08
    this.renderer.shadowMap.enabled = !this.softwareRenderer
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.needsUpdate = true
    this.container.appendChild(this.canvas)

    this.scene.background = new THREE.Color(0x142631)
    this.scene.fog = new THREE.Fog(0x142631, 15, 58)
    this.camera.rotation.order = 'YXZ'
    this.buildLights()
    this.buildMaze()
    this.buildCores()
    this.buildExit()
    this.buildAtmosphere()
    this.reset()
    this.resize()

    window.addEventListener('keydown', this.handleKeyDown, { passive: false })
    window.addEventListener('keyup', this.handleKeyUp)
    window.addEventListener('blur', this.handleWindowBlur)
    document.addEventListener('mousemove', this.handleMouseMove)
    document.addEventListener('pointerlockchange', this.handlePointerLockChange)
    document.addEventListener('pointerlockerror', this.handlePointerLockError)
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost)
    this.resizeObserver = new ResizeObserver(this.resize)
    this.resizeObserver.observe(this.container)

    this.renderer.render(this.scene, this.camera)
    this.clock.start()
    this.animationId = requestAnimationFrame(this.animate)
    this.callbacks.onReady()
  }

  setPhase(phase: GamePhase) {
    if (this.phase !== phase) this.keys.clear()
    this.phase = phase
  }

  setCollected(ids: string[]) {
    this.collected.clear()
    ids.forEach((id) => this.collected.add(id))
    this.coreGroups.forEach((group, id) => { group.visible = !this.collected.has(id) })
    this.setExitUnlocked(this.collected.size === CORES.length)
  }

  reset() {
    this.player = gridToWorld(SPAWN)
    this.yaw = -Math.PI / 2
    this.pitch = 0
    this.keys.clear()
    this.collected.clear()
    this.coreGroups.forEach((group) => { group.visible = true })
    this.setExitUnlocked(false)
    this.renderer.shadowMap.needsUpdate = true
    this.updateCamera()
    this.clock.getDelta()
  }

  requestControl() {
    this.canvas.focus()
    try {
      const request = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined
      if (request) request.catch(() => this.callbacks.onPause('pointer'))
    } catch {
      this.callbacks.onPause('pointer')
    }
  }

  releaseControl() {
    this.keys.clear()
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.animationId)
    this.resizeObserver.disconnect()
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
    window.removeEventListener('blur', this.handleWindowBlur)
    document.removeEventListener('mousemove', this.handleMouseMove)
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange)
    document.removeEventListener('pointerlockerror', this.handlePointerLockError)
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite)) return
      object.geometry?.dispose()
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach((material) => {
        if (material instanceof THREE.SpriteMaterial) material.map?.dispose()
        material.dispose()
      })
    })
    this.renderer.dispose()
    this.canvas.remove()
  }

  private buildLights() {
    const sky = new THREE.HemisphereLight(0xb9dce4, 0x3a3028, 1.65)
    this.scene.add(sky)
    const sun = new THREE.DirectionalLight(0xffe7bd, 2.4)
    sun.position.set(12, 24, 8)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -30
    sun.shadow.camera.right = 30
    sun.shadow.camera.top = 30
    sun.shadow.camera.bottom = -30
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 80
    sun.shadow.bias = -0.0005
    this.scene.add(sun)
  }

  private buildMaze() {
    const width = MAZE_LAYOUT[0].length * CELL_SIZE
    const depth = MAZE_LAYOUT.length * CELL_SIZE
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 12, depth + 12),
      new THREE.MeshStandardMaterial({ color: 0x706d5d, roughness: 1 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.09
    ground.receiveShadow = true
    this.scene.add(ground)

    const floorCells: Array<{ col: number; row: number }> = []
    const wallCells: Array<{ col: number; row: number }> = []
    MAZE_LAYOUT.forEach((line, row) => {
      ;[...line].forEach((cell, col) => {
        if (cell === '#') wallCells.push({ col, row })
        else floorCells.push({ col, row })
      })
    })

    const transform = new THREE.Object3D()
    const floor = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(CELL_SIZE * 0.965, CELL_SIZE * 0.965),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 }),
      floorCells.length,
    )
    floorCells.forEach((point, index) => {
      const position = gridToWorld(point)
      transform.position.set(position.x, -0.025, position.z)
      transform.rotation.set(-Math.PI / 2, 0, 0)
      transform.updateMatrix()
      floor.setMatrixAt(index, transform.matrix)
      floor.setColorAt(index, new THREE.Color((point.col + point.row) % 2 === 0 ? 0xb8b095 : 0xc8bea2))
    })
    floor.receiveShadow = true
    this.scene.add(floor)

    const walls = new THREE.InstancedMesh(
      new THREE.BoxGeometry(CELL_SIZE, 2.8, CELL_SIZE),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.05 }),
      wallCells.length,
    )
    const caps = new THREE.InstancedMesh(
      new THREE.BoxGeometry(CELL_SIZE * 0.94, 0.13, CELL_SIZE * 0.94),
      new THREE.MeshStandardMaterial({ color: 0x718078, roughness: 0.8 }),
      wallCells.length,
    )
    wallCells.forEach((point, index) => {
      const position = gridToWorld(point)
      transform.rotation.set(0, 0, 0)
      transform.position.set(position.x, 1.4, position.z)
      transform.updateMatrix()
      walls.setMatrixAt(index, transform.matrix)
      const shade = 0.88 + ((point.col * 7 + point.row * 3) % 5) * 0.035
      walls.setColorAt(index, new THREE.Color(0x53636a).multiplyScalar(shade))
      transform.position.y = 2.865
      transform.updateMatrix()
      caps.setMatrixAt(index, transform.matrix)
    })
    walls.castShadow = true
    walls.receiveShadow = true
    caps.castShadow = true
    this.scene.add(walls, caps)
  }

  private buildCores() {
    CORES.forEach((core, index) => {
      const group = new THREE.Group()
      const position = gridToWorld(core)
      group.position.set(position.x, 1.02, position.z)
      group.userData.baseY = group.position.y
      group.userData.phase = index * 2.1

      const material = new THREE.MeshStandardMaterial({
        color: core.color,
        emissive: core.color,
        emissiveIntensity: 1.3,
        roughness: 0.24,
        metalness: 0.28,
      })
      const crystal = new THREE.Mesh(new THREE.IcosahedronGeometry(0.39, 0), material)
      crystal.castShadow = true
      const cage = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.63, 1),
        new THREE.MeshBasicMaterial({ color: core.color, wireframe: true, transparent: true, opacity: 0.34 }),
      )
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.69, 0.035, 6, 28),
        new THREE.MeshBasicMaterial({ color: core.color, transparent: true, opacity: 0.85 }),
      )
      ring.rotation.x = Math.PI / 2
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.3, 3.1, 6, 1, true),
        new THREE.MeshBasicMaterial({ color: core.color, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }),
      )
      beam.position.y = 0.55
      const glow = new THREE.PointLight(core.color, 2.1, 5.5, 2)
      group.add(crystal, cage, ring, beam)
      if (!this.softwareRenderer) group.add(glow)
      this.coreGroups.set(core.id, group)
      this.scene.add(group)

      const marker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.72, 0.82, 0.12, 8),
        new THREE.MeshStandardMaterial({ color: 0x283d42, emissive: core.color, emissiveIntensity: 0.22, roughness: 0.7 }),
      )
      marker.position.set(position.x, 0.02, position.z)
      marker.receiveShadow = true
      this.scene.add(marker)
    })
  }

  private buildExit() {
    const group = new THREE.Group()
    const position = gridToWorld(EXIT)
    group.position.set(position.x, 0, position.z)
    if (!isWall(EXIT.col, EXIT.row - 1) || !isWall(EXIT.col, EXIT.row + 1)) group.rotation.y = 0
    else group.rotation.y = Math.PI / 2

    this.exitPillarMaterial = new THREE.MeshStandardMaterial({
      color: 0x875d56,
      emissive: 0xe56b5d,
      emissiveIntensity: 0.18,
      roughness: 0.55,
      metalness: 0.32,
    })
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.55, 0.32), this.exitPillarMaterial)
    left.position.set(-0.98, 1.275, 0)
    const right = left.clone()
    right.position.x = 0.98
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.26, 0.34), this.exitPillarMaterial)
    top.position.y = 2.5
    left.castShadow = right.castShadow = top.castShadow = true
    group.add(left, right, top)

    this.exitLockedGroup = new THREE.Group()
    const lockedPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.74, 2.2),
      new THREE.MeshBasicMaterial({ color: 0xe56b5d, transparent: true, opacity: 0.19, side: THREE.DoubleSide, depthWrite: false }),
    )
    lockedPlane.position.y = 1.22
    this.exitLockedGroup.add(lockedPlane)
    for (const angle of [-0.62, 0.62]) {
      const brace = new THREE.Mesh(
        new THREE.BoxGeometry(1.62, 0.07, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xffa08e }),
      )
      brace.position.set(0, 1.2, 0.035)
      brace.rotation.z = angle
      this.exitLockedGroup.add(brace)
    }

    this.exitOpenGroup = new THREE.Group()
    const portal = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.075, 8, 36),
      new THREE.MeshStandardMaterial({ color: 0x72f1c8, emissive: 0x43e6b5, emissiveIntensity: 1.4 }),
    )
    portal.position.y = 1.25
    portal.scale.y = 1.32
    const portalPlane = new THREE.Mesh(
      new THREE.CircleGeometry(0.77, 32),
      new THREE.MeshBasicMaterial({ color: 0x5ce8ca, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    )
    portalPlane.position.y = 1.25
    portalPlane.scale.y = 1.32
    this.exitOpenGroup.add(portal, portalPlane)
    const exitLight = new THREE.PointLight(0x54ebbd, 2.5, 6, 2)
    exitLight.position.y = 1.3
    if (!this.softwareRenderer) this.exitOpenGroup.add(exitLight)
    group.add(this.exitLockedGroup, this.exitOpenGroup)

    this.exitLabelCanvas = document.createElement('canvas')
    this.exitLabelCanvas.width = 512
    this.exitLabelCanvas.height = 144
    this.exitLabelTexture = new THREE.CanvasTexture(this.exitLabelCanvas)
    this.exitLabelTexture.colorSpace = THREE.SRGBColorSpace
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.exitLabelTexture, transparent: true }))
    label.position.y = 3.12
    label.scale.set(2.75, 0.78, 1)
    group.add(label)
    this.scene.add(group)
  }

  private buildAtmosphere() {
    const points: number[] = []
    for (let index = 0; index < 90; index += 1) {
      points.push(
        ((index * 17) % 47) - 23,
        2.8 + ((index * 13) % 17) / 8,
        ((index * 29) % 47) - 23,
      )
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    const particles = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color: 0xb8e4dd, size: 0.035, transparent: true, opacity: 0.42, depthWrite: false }),
    )
    this.scene.add(particles)
  }

  private setExitUnlocked(unlocked: boolean) {
    if (!this.exitLockedGroup || !this.exitOpenGroup) return
    this.exitLockedGroup.visible = !unlocked
    this.exitOpenGroup.visible = unlocked
    this.exitPillarMaterial.color.setHex(unlocked ? 0x4b8b7b : 0x875d56)
    this.exitPillarMaterial.emissive.setHex(unlocked ? 0x43e6b5 : 0xe56b5d)
    const context = this.exitLabelCanvas.getContext('2d')
    if (context) {
      context.clearRect(0, 0, 512, 144)
      context.fillStyle = 'rgba(10, 24, 29, 0.88)'
      context.roundRect(10, 10, 492, 124, 22)
      context.fill()
      context.strokeStyle = unlocked ? '#72f1c8' : '#ffa08e'
      context.lineWidth = 4
      context.stroke()
      context.fillStyle = '#f5f4df'
      context.font = '600 45px sans-serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(unlocked ? 'EXIT · 出口已开启' : 'EXIT · 出口锁定', 256, 73)
      this.exitLabelTexture.needsUpdate = true
    }
  }

  private updatePlayer(deltaSeconds: number) {
    const forwardInput = Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS'))
    const sideInput = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'))
    if (forwardInput === 0 && sideInput === 0) return
    const inputLength = Math.hypot(forwardInput, sideInput)
    const forward = forwardInput / inputLength
    const side = sideInput / inputLength
    const speed = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? SPRINT_SPEED : WALK_SPEED
    const dx = (-Math.sin(this.yaw) * forward + Math.cos(this.yaw) * side) * speed * deltaSeconds
    const dz = (-Math.cos(this.yaw) * forward - Math.sin(this.yaw) * side) * speed * deltaSeconds
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (PLAYER_RADIUS * 0.45)))
    for (let step = 0; step < steps; step += 1) {
      this.player = moveWithCollisions(this.player, dx / steps, dz / steps)
    }
    this.updateCamera()
  }

  private updateCamera() {
    this.camera.position.set(this.player.x, EYE_HEIGHT, this.player.z)
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
  }

  private collectAndCheckExit(): FrameEvents {
    const collectedIds: string[] = []
    CORES.forEach((core) => {
      if (this.collected.has(core.id)) return
      const position = gridToWorld(core)
      if (Math.hypot(this.player.x - position.x, this.player.z - position.z) < 0.76) {
        this.collected.add(core.id)
        this.coreGroups.get(core.id)!.visible = false
        collectedIds.push(core.id)
      }
    })
    const exit = gridToWorld(EXIT)
    return {
      collectedIds,
      atExit: Math.hypot(this.player.x - exit.x, this.player.z - exit.z) < 1.08,
    }
  }

  private animate = (time: number) => {
    if (this.disposed) return
    const delta = this.clock.getDelta()
    this.elapsed += delta
    this.coreGroups.forEach((group) => {
      group.rotation.y += delta * 0.75
      group.position.y = group.userData.baseY + Math.sin(this.elapsed * 1.8 + group.userData.phase) * 0.12
      if (group.children[1]) group.children[1].rotation.x += delta * 0.35
      if (group.children[2]) group.children[2].rotation.z += delta * 0.55
    })
    if (this.exitOpenGroup?.visible) this.exitOpenGroup.rotation.z = Math.sin(this.elapsed * 0.7) * 0.035

    const activelyPlaying = this.phase === 'playing' && document.pointerLockElement === this.canvas
    if (activelyPlaying) {
      this.updatePlayer(delta)
      this.callbacks.onFrame(delta * 1000, this.collectAndCheckExit())
    }
    if (!activelyPlaying && time - this.lastRenderTime < 50) {
      this.animationId = requestAnimationFrame(this.animate)
      return
    }
    this.lastRenderTime = time
    if (this.renderer.shadowMap.enabled && this.elapsed - this.lastShadowUpdate > 0.3) {
      this.renderer.shadowMap.needsUpdate = true
      this.lastShadowUpdate = this.elapsed
    }
    this.renderer.render(this.scene, this.camera)
    this.animationId = requestAnimationFrame(this.animate)
  }

  private resize = () => {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height, false)
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    if (!CONTROL_KEYS.has(event.code) || this.phase !== 'playing') return
    event.preventDefault()
    if (event.code === 'Escape') {
      this.callbacks.onPause('manual')
      this.releaseControl()
      return
    }
    if (document.pointerLockElement === this.canvas) this.keys.add(event.code)
  }

  private handleKeyUp = (event: KeyboardEvent) => {
    if (CONTROL_KEYS.has(event.code)) this.keys.delete(event.code)
  }

  private handleMouseMove = (event: MouseEvent) => {
    if (this.phase !== 'playing' || document.pointerLockElement !== this.canvas) return
    this.yaw -= event.movementX * MOUSE_SENSITIVITY
    this.pitch = THREE.MathUtils.clamp(this.pitch - event.movementY * MOUSE_SENSITIVITY, -1.35, 1.35)
    this.updateCamera()
  }

  private handlePointerLockChange = () => {
    this.keys.clear()
    if (document.pointerLockElement === this.canvas) {
      this.callbacks.onControlAcquired()
      return
    }
    if (this.phase === 'playing') this.callbacks.onPause('pointer')
  }

  private handlePointerLockError = () => {
    this.keys.clear()
    this.callbacks.onPause('pointer')
  }

  private handleWindowBlur = () => {
    this.keys.clear()
    if (this.phase === 'playing') {
      this.callbacks.onPause('focus')
      this.releaseControl()
    }
  }

  private handleVisibilityChange = () => {
    if (!document.hidden) return
    this.handleWindowBlur()
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault()
    this.keys.clear()
    this.callbacks.onError('resource')
  }
}
