// 3D-vyn. Bygger upp en three.js-scen från konstruktionens delar.
// Dra för att snurra, scrolla för att zooma, högerklicka och dra för att flytta.
// Klicka på en del för att markera den.

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { type Category, type Drawing, type Part, drawingBounds } from './model'

const CATEGORY_COLOR: Record<Category, number> = {
  stomme: 0xc9a77c,
  mekanik: 0x8a94a6,
  elektronik: 0x2f9e6e,
  'fläkt/filter': 0x5b8def,
  fästelement: 0x9a9a9a,
  övrigt: 0xb07cc6,
}
const SELECTED_COLOR = 0xff8a1f

interface Props {
  drawing: Drawing
  selectedId: string | null
  onSelect: (id: string | null) => void
  /** Ökas för att be vyn rikta in kameran mot hela modellen igen. */
  fitSignal: number
}

// I three.js pekar y uppåt. Vi mappar modellens (x, y, z) till (x, z, -y)
// så att höjden blir uppåt och djupet går bort från kameran.
function toThree(x: number, y: number, z: number) {
  return new THREE.Vector3(x, z, -y)
}

function buildMesh(p: Part, selected: boolean): THREE.Object3D {
  const color = selected ? SELECTED_COLOR : CATEGORY_COLOR[p.category]
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: p.category === 'mekanik' ? 0.3 : 0 })
  let geometry: THREE.BufferGeometry
  if (p.kind === 'cylinder') {
    // Cylinder i three.js ligger längs sin y-axel; vi skalar och vrider den.
    geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 32)
  } else {
    geometry = new THREE.BoxGeometry(1, 1, 1)
  }
  const mesh = new THREE.Mesh(geometry, material)
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 30),
    new THREE.LineBasicMaterial({ color: selected ? 0x7a3a00 : 0x2b2b2b, transparent: true, opacity: 0.55 }),
  )
  const group = new THREE.Group()
  group.add(mesh, edges)

  // Storlek i three-koordinater: (sx, sz, sy).
  const size = new THREE.Vector3(p.sx, p.sz, p.sy)
  if (p.kind === 'cylinder') {
    if (p.axis === 'z') group.scale.set(size.x, size.y, size.z)
    if (p.axis === 'x') {
      group.rotation.z = Math.PI / 2
      group.scale.set(size.y, size.x, size.z)
    }
    if (p.axis === 'y') {
      group.rotation.x = Math.PI / 2
      group.scale.set(size.x, size.z, size.y)
    }
  } else {
    group.scale.copy(size)
  }
  group.position.copy(toThree(p.x + p.sx / 2, p.y + p.sy / 2, p.z + p.sz / 2))
  mesh.userData.partId = p.id
  return group
}

export function ThreeView({ drawing, selectedId, onSelect, fitSignal }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const ctx = useRef<{
    renderer: THREE.WebGLRenderer
    scene: THREE.Scene
    camera: THREE.PerspectiveCamera
    controls: OrbitControls
    parts: THREE.Group
    grid: THREE.GridHelper
  } | null>(null)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect

  // Skapa scenen en gång.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      host.textContent = '3D-vyn kunde inte startas i den här webbläsaren (WebGL saknas).'
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, 1, 1, 100000)
    camera.position.set(400, 350, 500)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6))
    const sun = new THREE.DirectionalLight(0xffffff, 1.8)
    sun.position.set(1, 2, 1.5)
    scene.add(sun)
    const grid = new THREE.GridHelper(1000, 20, 0x999999, 0xcccccc)
    ;(grid.material as THREE.Material).transparent = true
    ;(grid.material as THREE.Material).opacity = 0.5
    scene.add(grid)
    const parts = new THREE.Group()
    scene.add(parts)

    ctx.current = { renderer, scene, camera, controls, parts, grid }

    const resize = () => {
      const w = host.clientWidth
      const h = host.clientHeight
      renderer.setSize(w, h)
      camera.aspect = w / Math.max(h, 1)
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(host)
    resize()

    // Klick (utan att dra) markerar en del.
    let down: { x: number; y: number } | null = null
    const raycaster = new THREE.Raycaster()
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY })
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return
      const rect = renderer.domElement.getBoundingClientRect()
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(ndc, camera)
      const hit = raycaster.intersectObjects(parts.children, true).find((h) => h.object.userData.partId)
      onSelectRef.current(hit ? (hit.object.userData.partId as string) : null)
    }
    renderer.domElement.addEventListener('pointerdown', onDown)
    renderer.domElement.addEventListener('pointerup', onUp)

    let frame = 0
    const loop = () => {
      frame = requestAnimationFrame(loop)
      controls.update()
      renderer.render(scene, camera)
    }
    loop()

    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      renderer.domElement.removeEventListener('pointerdown', onDown)
      renderer.domElement.removeEventListener('pointerup', onUp)
      controls.dispose()
      renderer.dispose()
      host.removeChild(renderer.domElement)
      ctx.current = null
    }
  }, [])

  // Bygg om delarna när konstruktionen eller markeringen ändras.
  useEffect(() => {
    const c = ctx.current
    if (!c) return
    for (const child of [...c.parts.children]) {
      c.parts.remove(child)
      child.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
          o.geometry.dispose()
          ;(o.material as THREE.Material).dispose()
        }
      })
    }
    for (const p of drawing.parts) c.parts.add(buildMesh(p, p.id === selectedId))
  }, [drawing.parts, selectedId])

  // Rikta kameran mot hela modellen.
  useEffect(() => {
    const c = ctx.current
    if (!c) return
    const b = drawingBounds(drawing)
    const min = b ? toThree(b.min[0], b.max[1], b.min[2]) : new THREE.Vector3(-100, 0, -100)
    const max = b ? toThree(b.max[0], b.min[1], b.max[2]) : new THREE.Vector3(100, 100, 100)
    const center = min.clone().add(max).multiplyScalar(0.5)
    const radius = Math.max(max.clone().sub(min).length() / 2, 50)
    const dist = radius / Math.sin((c.camera.fov * Math.PI) / 360)
    c.controls.target.copy(center)
    c.camera.position.copy(center).add(new THREE.Vector3(0.55, 0.45, 0.7).normalize().multiplyScalar(dist))
    c.camera.near = dist / 100
    c.camera.far = dist * 100
    c.camera.updateProjectionMatrix()
    // Rutnätet på golvet, under modellen och lagom stort.
    const size = Math.max(radius * 4, 200)
    c.grid.scale.setScalar(size / 1000)
    c.grid.position.set(center.x, min.y, center.z)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal])

  return <div className="three-view" ref={hostRef} role="img" aria-label="3D-vy av konstruktionen" />
}
