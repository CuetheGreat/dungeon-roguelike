import * as THREE from 'three';
import type { RoomType } from '../dungeon/room';

/** What the 3D room needs to know. Plain data, so a changed view is easy to detect. */
export interface RoomView {
    id: string;
    type: RoomType;
    /** 0 to 3, top to bottom */
    region: number;
    /** Ways down, left to right */
    doors: string[];
    open: boolean;
    /** Whether the room's own business is finished, and whether it went badly */
    state: 'active' | 'done' | 'bad';
    chests: boolean[];
    altar: boolean;
    trap: 'none' | 'hidden' | 'armed' | 'sprung' | 'disarmed';
    fighting: boolean;
}

export interface Look { key: string; fog: number; sky: number; ground: number; torch: number; tint: number; rough: number }

const REGION_LOOKS: Look[] = [
    { key: 'cellars', fog: 0x13262b, sky: 0x7fa8ae, ground: 0x24383a, torch: 0xffa552, tint: 0xffffff, rough: 0 },
    { key: 'catacombs', fog: 0x171b36, sky: 0x8791d6, ground: 0x2a2c4a, torch: 0xffbd70, tint: 0xb9bdd8, rough: 0 },
    { key: 'crystal', fog: 0x24143a, sky: 0xa77be0, ground: 0x3b2359, torch: 0xc07bff, tint: 0xd8c4ff, rough: 0.55 },
    { key: 'furnace', fog: 0x2c0c08, sky: 0xc06a4c, ground: 0x5a1c10, torch: 0xff6a24, tint: 0xffd9cc, rough: 0.12 },
];

const HALF = 5.5; // half the room's width
const WALL = 3.4; // where the vault springs from
const BACK = -7;
const FRONT = 9;
const VAULT = 0.55; // how flat the vault is

const textureFiles = import.meta.glob<string>('../assets/rooms/*.jpg', { eager: true, query: '?url', import: 'default' });

const POST_FRAGMENT = /* glsl */ `
    uniform sampler2D tColor; uniform sampler2D tDepth;
    uniform vec2 px; uniform float ratio; uniform float fade; uniform float flash; uniform vec3 shade; uniform vec3 hurt;
    varying vec2 vUv;
    float depth(vec2 o) { return texture2D(tDepth, vUv + o * px).x; }
    float strokes(vec2 p, float spacing) { return abs(fract(p.x / spacing + sin(p.y * 0.045) * 0.13) - 0.5) * 2.0; }
    void main() {
        vec3 c = texture2D(tColor, vUv).rgb * 1.15;
        c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
        c = pow(c, vec3(1.0 / 2.2));

        // Depth is linear across a flat surface, so its second difference is zero except where shapes meet.
        float d = depth(vec2(0.0));
        float w = 1.25;
        float edge = abs(depth(vec2(w, 0.0)) + depth(vec2(-w, 0.0)) + depth(vec2(0.0, w)) + depth(vec2(0.0, -w)) - 4.0 * d) / (1.0 - d + 1e-5);
        float ink = smoothstep(0.012, 0.05, edge);

        // Engraver's shading: strokes thicken as the light falls off, then cross.
        float lum = dot(c, vec3(0.3, 0.59, 0.11));
        vec2 p = gl_FragCoord.xy / ratio;
        vec2 a = mat2(0.8, -0.6, 0.6, 0.8) * p;
        vec2 b = mat2(0.6, 0.8, -0.8, 0.6) * p;
        float dark = 1.0 - smoothstep(0.03, 0.42, lum);
        float hatch = smoothstep(1.0 - dark * 0.62, 1.12 - dark * 0.62, strokes(a, 5.5));
        float cross = smoothstep(0.0, 1.0, (0.17 - lum) * 9.0) * smoothstep(0.55, 0.75, strokes(b, 5.5));
        c = mix(c, c * 0.42 + shade * 0.12, max(hatch, cross * 0.8) * 0.75);
        c = mix(c, shade * 0.22, ink * 0.9);

        vec2 v = vUv - 0.5;
        c *= 1.0 - dot(v, v) * 1.05;
        c = mix(c, hurt, flash * (0.25 + dot(v, v)));
        gl_FragColor = vec4(mix(shade * 0.3, c, fade), 1.0);
    }`;

/** Repeatable dice for set dressing. The game's own seeded dice must not be touched by drawing. */
function diceFor(id: string): () => number {
    let h = 2166136261;
    for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
        h = Math.imul(h ^ (h >>> 15), h | 1);
        h ^= h + Math.imul(h ^ (h >>> 7), h | 61);
        return ((h ^ (h >>> 14)) >>> 0) / 4294967296;
    };
}

function painted(size: number, paint: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    paint(canvas.getContext('2d')!);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export const glowTexture = painted(64, g => {
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, 'rgba(255,255,255,1)');
    fill.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
});

/** A tongue of fire: round at the foot, drawn up to a point. */
const flameTexture = painted(64, g => {
    g.filter = 'blur(2.5px)';
    for (const [w, top, a] of [[19, 3, 0.45], [13, 17, 0.6], [7, 32, 0.9]]) {
        g.fillStyle = `rgba(255,255,255,${a})`;
        g.beginPath();
        g.moveTo(32, top);
        g.bezierCurveTo(32 + w * 0.3, top + 14, 32 + w * 1.3, 40, 32 + w * 0.7, 54);
        g.quadraticCurveTo(32, 64, 32 - w * 0.7, 54);
        g.bezierCurveTo(32 - w * 1.3, 40, 32 - w * 0.1, top + 20, 32, top);
        g.fill();
    }
});

/** Lit from below, like a stair with a torch at the bottom. */
export const stairGlow = painted(64, g => {
    const fill = g.createLinearGradient(0, 0, 0, 64);
    for (const [at, v] of [[0, 20], [0.45, 70], [0.8, 190], [1, 255]]) fill.addColorStop(at, `rgb(${v},${v},${v})`);
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
});

/** Wall and floor geometry has to repeat its texture per metre, whatever its size. */
export function tile(geometry: THREE.BufferGeometry, u: number, v: number): THREE.BufferGeometry {
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
    return geometry;
}

export function roughen(geometry: THREE.BufferGeometry, amount: number): THREE.BufferGeometry {
    if (!amount) return geometry;
    const at = geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
        const [x, y] = [at.getX(i), at.getY(i)];
        at.setZ(i, at.getZ(i) + amount * (Math.sin(x * 1.7 + y * 0.9) + Math.sin(x * 3.1 - y * 2.3) * 0.5 + Math.sin(y * 4.1 + x) * 0.3) * 0.6);
    }
    geometry.computeVertexNormals();
    return geometry;
}

type Tick = (time: number, dt: number) => void;

export class RoomRenderer {
    private renderer: THREE.WebGLRenderer;
    protected scene = new THREE.Scene();
    protected camera = new THREE.PerspectiveCamera(50, 1, 0.3, 40);
    private target: THREE.WebGLRenderTarget;
    private postScene = new THREE.Scene();
    private postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private post: THREE.ShaderMaterial;
    private textures = new Map<string, THREE.Texture>();
    protected room?: THREE.Group;
    private view?: RoomView;
    private pending?: RoomView;
    protected ticks: Tick[] = [];
    protected dice = Math.random;
    protected look = REGION_LOOKS[0];

    private frame = 0;
    private last = 0;
    private fade = 0;
    private walkTo = 0;
    protected lift = 0;
    protected jolt = 0;
    /** Darkens the picture, on top of the fade between rooms */
    protected dim = 1;
    private flash = 0;
    protected pointer = { x: 0, y: 0 };
    protected readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    private readonly watcher: ResizeObserver;

    /** `stage` is the part of the canvas not covered by panels; the room is centred on it. */
    constructor(private canvas: HTMLCanvasElement, private stage: () => Element | null) {
        this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'low-power' });
        this.renderer.shadowMap.enabled = true;
        this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
        this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
        this.post = new THREE.ShaderMaterial({
            uniforms: {
                tColor: { value: this.target.texture }, tDepth: { value: this.target.depthTexture }, px: { value: new THREE.Vector2() },
                ratio: { value: 1 }, fade: { value: 0 }, flash: { value: 0 }, shade: { value: new THREE.Vector3() }, hurt: { value: new THREE.Vector3(0.62, 0.12, 0.09) },
            },
            vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
            fragmentShader: POST_FRAGMENT, depthTest: false, depthWrite: false,
        });
        this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post));
        this.watcher = new ResizeObserver(() => this.resize());
        this.watcher.observe(canvas);
        addEventListener('pointermove', this.onPointer);
        this.schedule();
    }

    dispose(): void {
        cancelAnimationFrame(this.frame);
        this.watcher.disconnect();
        removeEventListener('pointermove', this.onPointer);
        this.clear();
        for (const texture of this.textures.values()) texture.dispose();
        this.target.dispose();
        this.post.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss(); // browsers allow only a few at once, and the title and game each make one
    }

    private onPointer = (e: PointerEvent) => {
        this.pointer = { x: e.clientX / innerWidth - 0.5, y: e.clientY / innerHeight - 0.5 };
    };

    show(view: RoomView): void {
        const current = this.pending ?? this.view;
        if (current?.id !== view.id) {
            const door = this.view?.doors.indexOf(view.id) ?? -1;
            this.walkTo = door >= 0 ? this.doorPositions(this.view!.doors.length)[door] : 0;
            this.pending = view;
            if (!this.view || this.calm) this.enter();
        } else if (this.pending) {
            this.pending = view;
        } else {
            this.view = view;
        }
        this.schedule();
    }

    /** A blow landing: on the player it jolts the view, on an enemy it only flares. */
    hit(onPlayer: boolean, hard: boolean): void {
        if (this.calm) return;
        this.jolt = Math.max(this.jolt, onPlayer ? (hard ? 1 : 0.55) : hard ? 0.35 : 0.12);
        if (onPlayer) this.flash = hard ? 1 : 0.6;
    }

    // ------------------------------------------------------------------ Frame

    private schedule(): void {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(this.draw);
    }

    private resize(): void {
        const { clientWidth: w, clientHeight: h } = this.canvas;
        if (!w || !h) return;
        this.renderer.setSize(w, h, false);
        const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
        this.target.setSize(size.x, size.y);
        this.post.uniforms.px.value.set(1 / size.x, 1 / size.y);
        this.post.uniforms.ratio.value = this.renderer.getPixelRatio();
        this.camera.aspect = w / h;
        this.camera.fov = w < h ? 66 : 50;
        this.schedule();
    }

    private draw = (now: number): void => {
        if (!this.calm) this.frame = requestAnimationFrame(this.draw);
        // shortcut: capped near 40 frames a second to spare laptops and phones, lift it if motion looks rough
        if (!this.calm && now - this.last < 24) return;
        const dt = Math.min(0.1, (now - this.last) / 1000);
        this.last = now;
        const { clientWidth: w, clientHeight: h } = this.canvas;
        if (!w || !h || !this.view) return;

        // Walking out: move toward the chosen door as the light goes, then come up in the next room.
        if (this.pending) {
            this.fade = Math.max(0, this.fade - dt * 2.6);
            if (this.fade === 0) this.enter();
        } else {
            this.fade = this.calm ? 1 : Math.min(1, this.fade + dt * 1.5);
        }
        const leaving = this.pending ? 1 - this.fade : 0;
        const arriving = this.pending ? 0 : (1 - this.fade) ** 2;

        const time = this.calm ? 2 : now / 1000;
        for (const tick of this.ticks) tick(time, this.calm ? 10 : dt);

        const decay = Math.exp(-dt * 7);
        this.jolt *= decay;
        this.flash *= decay;
        const stage = this.stage()?.getBoundingClientRect();
        const box = this.canvas.getBoundingClientRect();
        const aside = stage ? (box.left + box.width / 2) - (stage.left + stage.width / 2) : 0;
        const shift = this.aim(now, time, dt, leaving, arriving) * aside;
        this.camera.setViewOffset(w, h, shift, h * this.lift, w, h);

        this.post.uniforms.fade.value = this.fade * this.dim;
        this.post.uniforms.flash.value = this.flash;
        this.renderer.setRenderTarget(this.target);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(null);
        this.renderer.render(this.postScene, this.postCamera);
    };

    /** Places the camera. Returns how far to keep the scene centred on the stage: 1 fully, 0 on the whole canvas. */
    protected aim(now: number, time: number, dt: number, leaving: number, arriving: number): number {
        const wantLift = this.view!.fighting ? 0.02 : 0.17;
        this.lift += (wantLift - this.lift) * (this.calm ? 1 : Math.min(1, dt * 3));

        const sway = this.calm ? 0 : 1;
        this.camera.position.set(
            this.walkTo * leaving * 0.8 + (Math.sin(time * 0.37) * 0.07 + this.pointer.x * 0.5) * sway + Math.sin(now * 0.09) * this.jolt * 0.22,
            1.95 + Math.sin(time * 0.61) * 0.03 * sway - this.pointer.y * 0.2 * sway + Math.cos(now * 0.11) * this.jolt * 0.16,
            6.4 - leaving * 7 + arriving * 2);
        this.camera.lookAt(this.walkTo * leaving, 1.75, BACK);
        return 1;
    }

    // ------------------------------------------------------------------ Building blocks

    private texture(name: string, colour: boolean): THREE.Texture {
        let texture = this.textures.get(name);
        if (!texture) {
            texture = new THREE.TextureLoader().load(textureFiles[`../assets/rooms/${name}.jpg`], () => this.schedule());
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.anisotropy = 4;
            if (colour) texture.colorSpace = THREE.SRGBColorSpace;
            this.textures.set(name, texture);
        }
        return texture;
    }

    protected surface(name: string, color: number = this.look.tint): THREE.MeshStandardMaterial {
        return new THREE.MeshStandardMaterial({ map: this.texture(name, true), normalMap: this.texture(`${name}-n`, false), color, roughness: 0.92, side: THREE.DoubleSide });
    }

    protected plain = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
    protected lit = (color: number, power = 1.6) => this.plain(0x000000, { emissive: color, emissiveIntensity: power });

    protected add<T extends THREE.Object3D>(object: T, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.room!): T {
        object.position.set(x, y, z);
        parent.add(object);
        return object;
    }

    protected mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D): THREE.Mesh {
        const mesh = this.add(new THREE.Mesh(geometry, material), x, y, z, parent);
        mesh.castShadow = mesh.receiveShadow = true;
        return mesh;
    }

    protected box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
    protected rod = (top: number, bottom: number, h: number, sides = 10) => new THREE.CylinderGeometry(top, bottom, h, sides);

    protected light(color: number, power: number, reach: number, x: number, y: number, z: number, wobble = 0.14): THREE.PointLight {
        const light = this.add(new THREE.PointLight(color, power, reach), x, y, z);
        const beat = this.dice() * 9;
        if (wobble) this.ticks.push(t => { light.intensity = light.userData.power * (1 + wobble * (Math.sin(t * 9 + beat) * 0.6 + Math.sin(t * 23 + beat * 2) * 0.4)); });
        light.userData.power = power;
        return light;
    }

    protected flame(color: number, size: number, x: number, y: number, z: number, tongues = 3): THREE.Group {
        const fire = this.add(new THREE.Group(), x, y, z);
        for (let i = 0; i < tongues; i++) {
            const core = i === tongues - 1;
            const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTexture, color: core ? 0xffe9b8 : color, blending: THREE.AdditiveBlending, depthWrite: false, opacity: core ? 0.8 : 0.7 }));
            const beat = this.dice() * 9;
            // Outer tongues stand side by side and lower toward the edges; the pale core sits in front.
            const lean = core || tongues < 3 ? 0 : i / (tongues - 2) - 0.5;
            const tall = 1 - Math.abs(lean) * 0.7;
            fire.add(sprite);
            this.ticks.push(t => {
                const s = size * (core ? 0.75 : 1) * (1 + 0.1 * Math.sin(t * 11 + beat));
                const h = s * tall * (core ? 1.25 : 1) * (1.6 + 0.3 * Math.sin(t * 7.3 + beat));
                sprite.scale.set(s, h, 1);
                sprite.position.set(lean * size * 0.5 + Math.sin(t * 5 + beat) * size * 0.04, h * 0.45 - size * 0.1, 0);
                sprite.material.rotation = lean * 0.4 + Math.sin(t * 4 + beat) * 0.07;
            });
        }
        return fire;
    }

    protected brazier(x: number, z: number, color = this.look.torch): void {
        const iron = this.plain(0x2b2a2c, { roughness: 0.5, metalness: 0.6 });
        this.mesh(this.rod(0.42, 0.24, 0.3, 8), iron, x, 0.95, z);
        for (let i = 0; i < 3; i++) {
            const leg = this.mesh(this.rod(0.04, 0.04, 1), iron, x + Math.cos(i * 2.1) * 0.24, 0.45, z + Math.sin(i * 2.1) * 0.24);
            leg.rotation.set(Math.sin(i * 2.1) * 0.25, 0, -Math.cos(i * 2.1) * 0.25);
        }
        this.flame(color, 0.75, x, 1.05, z);
        this.light(color, 16, 9, x, 1.7, z);
    }

    protected skull(x: number, y: number, z: number, bone: THREE.Material = this.plain(0xd6cdb4), socket: THREE.Material = this.plain(0x16120f)): THREE.Group {
        const skull = this.add(new THREE.Group(), x, y, z);
        this.mesh(new THREE.SphereGeometry(0.18, 10, 8), bone, 0, 0, 0, skull);
        this.mesh(this.box(0.17, 0.13, 0.16), bone, 0, -0.13, 0.07, skull);
        for (const side of [-1, 1]) this.mesh(new THREE.SphereGeometry(0.05, 6, 5), socket, side * 0.07, 0, 0.15, skull);
        return skull;
    }

    private skulls(x: number, z: number, count: number): void {
        for (let i = 0; i < count; i++) {
            const layer = i < count * 0.6 ? 0 : i < count * 0.9 ? 1 : 2;
            const spread = (0.75 - layer * 0.24) * Math.sqrt(count / 9);
            const skull = this.skull(x + (this.dice() - 0.5) * spread * 2, 0.17 + layer * 0.27, z + (this.dice() - 0.5) * spread);
            skull.rotation.set((this.dice() - 0.5) * 0.7, (this.dice() - 0.5) * 1.8, (this.dice() - 0.5) * 0.6);
        }
    }

    private crystals(x: number, z: number, size: number, color = 0xb57bff): void {
        const glass = this.plain(color, { emissive: color, emissiveIntensity: 0.45, roughness: 0.2, flatShading: true });
        for (let i = 0; i < 6; i++) {
            const h = size * (0.5 + this.dice() * 0.9);
            const shard = this.mesh(new THREE.ConeGeometry(h * 0.17, h, 5), glass, x + (this.dice() - 0.5) * size * 0.7, h * 0.42, z + (this.dice() - 0.5) * size * 0.5);
            shard.rotation.set((this.dice() - 0.5) * 0.8, this.dice() * 3, (this.dice() - 0.5) * 0.9);
        }
    }

    private doorPositions = (count: number) => (count === 1 ? [0] : count === 2 ? [-2.1, 2.1] : [-3.3, 0, 3.3]);

    // ------------------------------------------------------------------ The room

    private clear(): void {
        this.ticks = [];
        this.room?.traverse(object => {
            const { geometry, material } = object as THREE.Mesh;
            geometry?.dispose();
            // Textures are kept for the next room, apart from ones painted for this one.
            const { map } = (material ?? {}) as THREE.MeshStandardMaterial;
            if (map instanceof THREE.CanvasTexture && ![glowTexture, flameTexture, stairGlow].includes(map)) map.dispose();
            (material as THREE.Material | undefined)?.dispose();
            (object as THREE.SpotLight).shadow?.dispose();
        });
        this.scene.clear();
    }

    private enter(): void {
        const view = this.pending!;
        this.pending = undefined;
        this.view = view;
        this.walkTo = 0;
        this.fade = 0;
        this.lift = view.fighting ? 0.02 : 0.17;
        this.clear();
        this.dice = diceFor(view.id);
        this.look = this.lookOf(view);
        this.room = new THREE.Group();
        this.scene.add(this.room);
        const fog = new THREE.Color(this.look.fog);
        this.scene.background = fog;
        this.scene.fog = new THREE.Fog(fog, 9, 21);
        const srgb = fog.clone().convertLinearToSRGB();
        this.post.uniforms.shade.value.set(srgb.r, srgb.g, srgb.b);

        this.build(view);
        this.addDust();
    }

    protected lookOf(view: RoomView): Look {
        return REGION_LOOKS[view.region];
    }

    protected build(view: RoomView): void {
        this.buildShell(view);
        this.dressRegion(view);
        this.furnish(view);
    }

    private buildShell(view: RoomView): void {
        const { key, rough, sky, ground, torch } = this.look;
        const wall = this.surface(`${key}-wall`);
        const floor = this.surface(`${key}-floor`);
        const length = FRONT - BACK;
        const grand = view.type === 'boss';

        this.add(new THREE.HemisphereLight(sky, ground, 1.15));
        const key1 = this.add(new THREE.SpotLight(0xfff0d8, 170, 24, 0.75, 0.8), 2.6, 5.4, 5);
        key1.target.position.set(-0.4, 0, -3.4);
        this.room!.add(key1.target);
        key1.castShadow = true;
        key1.shadow.mapSize.set(1024, 1024);
        key1.shadow.bias = -0.002;

        const ground1 = this.mesh(roughen(tile(new THREE.PlaneGeometry(HALF * 2 + 1, length, 36, 48), 4, 5.4), rough * 0.22), floor, 0, 0, (FRONT + BACK) / 2);
        ground1.rotation.x = -Math.PI / 2;
        for (const side of [-1, 1]) {
            const plane = this.mesh(roughen(tile(new THREE.PlaneGeometry(length, WALL + 0.6, 48, 12), 5.6, 1.4), rough), wall, side * HALF, WALL / 2, (FRONT + BACK) / 2);
            plane.rotation.y = -side * Math.PI / 2;
        }
        const vault = this.mesh(tile(new THREE.CylinderGeometry(HALF + 0.1, HALF + 0.1, length, 28, 20, true, -Math.PI / 2, Math.PI), 6, 5), wall, 0, WALL, (FRONT + BACK) / 2);
        vault.rotation.x = -Math.PI / 2;
        vault.scale.z = VAULT;
        vault.castShadow = false;

        // Back wall, with an arch cut for every way down.
        const spots = view.doors.length ? this.doorPositions(view.doors.length) : [];
        const face = new THREE.Shape().moveTo(-HALF - 0.5, -0.1).lineTo(HALF + 0.5, -0.1).lineTo(HALF + 0.5, 7).lineTo(-HALF - 0.5, 7);
        for (const x of spots) {
            const hole = new THREE.Path().moveTo(x - 0.85, -0.05).lineTo(x - 0.85, 1.9);
            hole.absarc(x, 1.9, 0.85, Math.PI, 0, true);
            hole.lineTo(x + 0.85, -0.05);
            face.holes.push(hole);
        }
        this.mesh(tile(new THREE.ExtrudeGeometry(face, { depth: 0.6, bevelEnabled: false, curveSegments: 14 }), 0.36, 0.36), wall, 0, 0, BACK - 0.6);
        for (const x of spots) this.buildDoor(x);

        if (rough < 0.5) {
            for (const z of [-4.6, -0.6, 3.4]) {
                for (const side of [-1, 1]) {
                    this.mesh(tile(this.box(0.7, WALL, 0.8), 0.4, 1.4), wall, side * (HALF - 0.2), WALL / 2, z);
                    this.mesh(this.box(0.95, 0.24, 1.05), wall, side * (HALF - 0.25), 0.12, z);
                    this.mesh(this.box(0.95, 0.2, 1.05), wall, side * (HALF - 0.25), WALL, z);
                }
                const rib = this.mesh(tile(new THREE.TorusGeometry(HALF - 0.15, 0.3, 4, 26, Math.PI), 9, 0.6), wall, 0, WALL, z);
                rib.scale.y = VAULT;
            }
        } else {
            for (let i = 0; i < 16; i++) {
                const h = 0.5 + this.dice() * 1.3;
                const spike = this.mesh(new THREE.ConeGeometry(h * 0.2, h, 6), wall, (this.dice() - 0.5) * 9, 0, -5.5 + this.dice() * 9);
                spike.position.y = WALL + VAULT * Math.sqrt(Math.max(0, HALF ** 2 - spike.position.x ** 2)) - h * 0.42;
                spike.rotation.x = Math.PI;
            }
        }

        if (view.type === 'rest') return; // the fire does the work
        for (const side of [-1, 1]) {
            for (const z of grand ? [-4.6, -0.6] : [-4.6]) {
                if (rough > 0.5) {
                    this.crystals(side * 4.7, z + 0.6, 1.5);
                } else {
                    const iron = this.plain(0x2b2a2c);
                    const arm = this.mesh(this.rod(0.045, 0.03, 0.75), iron, side * (HALF - 0.72), 2.25, z);
                    arm.rotation.z = side * 0.45;
                    this.flame(torch, 0.55, side * (HALF - 0.88), 2.6, z);
                }
                this.light(torch, 26, 11, side * (HALF - 1.2), 2.7, z);
            }
        }
    }

    private buildDoor(x: number): void {
        const { torch, fog, key } = this.look;
        const stone = this.surface(`${key}-wall`, 0xffffff);
        for (let i = 0; i < 9; i++) { // the arch stones
            const angle = Math.PI * (i + 0.5) / 9;
            const block = this.mesh(this.box(0.34, 0.31, 0.3), stone, x + Math.cos(angle) * 1.02, 1.9 + Math.sin(angle) * 1.02, BACK + 0.06);
            block.rotation.z = angle;
        }
        for (const side of [-1, 1]) for (let i = 0; i < 4; i++) this.mesh(this.box(i % 2 ? 0.3 : 0.4, 0.46, 0.3), stone, x + side * 1.02, 0.24 + i * 0.475, BACK + 0.06);

        // Stairs going down toward a light.
        const passage = this.add(new THREE.Group(), x, 0, BACK - 0.6);
        const wash = new THREE.MeshBasicMaterial({ map: stairGlow, fog: false, side: THREE.DoubleSide });
        for (const side of [-1, 1]) {
            const cheek = this.mesh(new THREE.PlaneGeometry(4, 3.6), wash, side * 0.86, 1.1, -2, passage);
            cheek.rotation.y = -side * Math.PI / 2;
        }
        this.mesh(new THREE.PlaneGeometry(1.8, 4), stone, 0, 2.75, -2, passage).rotation.x = Math.PI / 2;
        for (let i = 0; i < 6; i++) this.mesh(this.box(1.7, 0.2, 0.42), stone, 0, -0.12 - i * 0.2, -0.2 - i * 0.42, passage);
        const glow = new THREE.MeshBasicMaterial({ map: stairGlow, fog: false });
        const far = this.add(new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3.6), glow), 0, 1.1, -2.6, passage);
        far.renderOrder = -1;
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: torch, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        this.add(halo, 0, 0.3, -1.2, passage).scale.set(1.9, 2, 1);

        const iron = this.plain(0x4a4643, { roughness: 0.45, metalness: 0.55 });
        const gate = this.add(new THREE.Group(), x, this.view!.open ? 2.85 : 0, BACK - 0.3);
        for (let i = -3; i <= 3; i++) {
            this.mesh(this.rod(0.04, 0.04, 2.8, 6), iron, i * 0.25, 1.45, 0, gate);
            this.mesh(new THREE.ConeGeometry(0.06, 0.16, 6), iron, i * 0.25, 0.05, 0, gate).rotation.x = Math.PI;
        }
        for (let i = 0; i < 5; i++) this.mesh(this.box(1.7, 0.06, 0.06), iron, 0, 0.4 + i * 0.52, 0, gate);
        const dark = new THREE.Color(fog);
        const bright = new THREE.Color(torch);
        this.ticks.push((t, dt) => {
            const { open } = this.view!;
            gate.position.y += ((open ? 2.85 : 0) - gate.position.y) * Math.min(1, dt * (open ? 2.2 : 9));
            glow.color.lerpColors(dark, bright, open ? 0.75 + Math.sin(t * 3 + x) * 0.05 : 0.12);
            wash.color.copy(glow.color).multiplyScalar(0.55);
            halo.material.opacity = open ? 0.75 : 0.12;
        });
    }

    /** What the region leaves lying around the edges of any room. */
    private dressRegion(view: RoomView): void {
        const spot = () => [this.dice() < 0.5 ? -1 : 1, -5.6 + this.dice() * 6] as const;
        switch (view.region) {
            case 0:
                for (let i = 0; i < 4; i++) {
                    const [side, z] = spot();
                    const x = side * (3.75 + this.dice() * 0.6);
                    this.barrel(x, z);
                }
                break;
            case 1:
                for (const side of [-1, 1]) {
                    const tomb = this.surface('catacombs-floor');
                    this.mesh(this.box(1.1, 0.75, 2.3), tomb, side * 4.3, 0.37, -2.6);
                    const lid = this.mesh(this.box(1.3, 0.18, 2.5), tomb, side * 4.3, 0.84, -2.6);
                    lid.rotation.y = this.dice() * 0.35 - 0.1;
                    for (let i = 0; i < 4; i++) {
                        const [cx, cz, h] = [side * (3.9 + this.dice() * 0.7), -3.5 + this.dice() * 1.8, 0.14 + this.dice() * 0.22];
                        this.mesh(this.rod(0.06, 0.07, h), this.plain(0xe6dcc0), cx, 0.93 + h / 2, cz);
                        this.flame(0xffc070, 0.17, cx, 0.95 + h, cz, 2);
                    }
                }
                break;
            case 2:
                for (let i = 0; i < 5; i++) {
                    const [side, z] = spot();
                    this.crystals(side * (3.7 + this.dice()), z, 0.5 + this.dice() * 0.9, [0xb57bff, 0x7f8cff, 0xe07bd6][i % 3]);
                }
                break;
            default:
                for (const side of [-1, 1]) {
                    const lava = this.lit(0xff4a10, 2.4);
                    const channel = this.mesh(new THREE.PlaneGeometry(0.75, FRONT - BACK), lava, side * 4.45, 0.03, (FRONT + BACK) / 2);
                    channel.rotation.x = -Math.PI / 2;
                    this.ticks.push(t => { lava.emissiveIntensity = 2.2 + Math.sin(t * 1.3 + side) * 0.5; });
                    this.mesh(this.box(0.16, 0.18, FRONT - BACK), this.surface('furnace-wall'), side * 4, 0.08, (FRONT + BACK) / 2);
                    this.light(0xff5a1c, 13, 7, side * 4.3, 0.6, -2.5);
                    const iron = this.plain(0x2b2a2c);
                    const [cx, cz] = [side * (2 + this.dice()), -3 + this.dice() * 2];
                    for (let i = 0; i < 11; i++) {
                        const link = this.mesh(new THREE.TorusGeometry(0.1, 0.03, 5, 8), iron, cx, 5.9 - i * 0.17, cz);
                        link.rotation.y = i % 2 ? Math.PI / 2 : 0;
                    }
                }
        }
    }

    private barrel(x: number, z: number): void {
        const profile = [[0.34, 0], [0.43, 0.3], [0.45, 0.5], [0.43, 0.7], [0.34, 1], [0, 1]].map(([r, y]) => new THREE.Vector2(r, y));
        this.mesh(tile(new THREE.LatheGeometry(profile, 16), 2, 0.6), this.surface('wood', 0xd9a878), x, 0, z);
        for (const y of [0.2, 0.78]) this.mesh(new THREE.TorusGeometry(0.42, 0.025, 5, 18), this.plain(0x3a3a3e), x, y, z).rotation.x = Math.PI / 2;
    }

    private chest(x: number, z: number, size: number, turn: number, index: number): void {
        const wood = this.surface('wood', 0xe0a468);
        const brass = this.plain(0xc99a3c, { roughness: 0.35, metalness: 0.5 });
        const chest = this.add(new THREE.Group(), x, 0, z);
        chest.scale.setScalar(size);
        chest.rotation.y = turn;
        this.mesh(tile(this.box(1.5, 0.65, 0.9), 1, 0.5), wood, 0, 0.33, 0, chest);
        const hinge = this.add(new THREE.Group(), 0, 0.66, -0.45, chest);
        const lid = this.mesh(tile(new THREE.CylinderGeometry(0.45, 0.45, 1.5, 14, 1, false, 0, Math.PI), 1, 1), wood, 0, 0, 0.45, hinge);
        lid.rotation.z = Math.PI / 2;
        for (const bx of [-0.6, 0, 0.6]) {
            this.mesh(this.box(0.1, 0.68, 0.94), brass, bx, 0.33, 0, chest);
            const band = this.mesh(new THREE.TorusGeometry(0.455, 0.035, 5, 14, Math.PI), brass, bx, 0, 0.45, hinge);
            band.rotation.y = Math.PI / 2;
        }
        this.mesh(this.box(0.2, 0.24, 0.08), brass, 0, 0.6, 0.48, chest);
        const shine = this.lit(0xffc94d, 1.8);
        this.mesh(this.box(1.3, 0.04, 0.7), shine, 0, 0.64, 0, chest);
        const spill = this.light(0xffc04a, 0, 6, x, 1.3 * size, z, 0);
        this.ticks.push((_, dt) => {
            const open = this.view!.chests[index];
            hinge.rotation.x += ((open ? -1.75 : 0) - hinge.rotation.x) * Math.min(1, dt * 5);
            spill.intensity += ((open ? 14 : 0) - spill.intensity) * Math.min(1, dt * 4);
        });
    }

    private coins(x: number, z: number, count: number, spread: number): void {
        const heap = this.add(new THREE.InstancedMesh(this.rod(0.075, 0.075, 0.025, 10), this.plain(0xf0b93a, { roughness: 0.3, metalness: 0.45, emissive: 0x6b4300, emissiveIntensity: 0.6 }), count), x, 0, z);
        heap.castShadow = true;
        const at = new THREE.Object3D();
        for (let i = 0; i < count; i++) {
            const r = this.dice() ** 0.7 * spread;
            const a = this.dice() * Math.PI * 2;
            at.position.set(Math.cos(a) * r, 0.02 + Math.max(0, (1 - r / spread)) * spread * 0.45 * this.dice() ** 0.4, Math.sin(a) * r * 0.7);
            at.rotation.set(this.dice() * 0.9, 0, this.dice() * 0.9);
            at.updateMatrix();
            heap.setMatrixAt(i, at.matrix);
        }
    }

    private spikes(x: number, z: number): void {
        const plate = this.add(new THREE.Group(), x, 0, z);
        this.mesh(this.box(1.5, 0.06, 1.1), this.plain(0x3b3634), 0, 0.02, 0, plate);
        const seam = this.lit(0xff3b20, 0.9);
        for (const side of [-1, 1]) {
            this.mesh(this.box(1.5, 0.03, 0.04), seam, 0, 0.05, side * 0.55, plate);
            this.mesh(this.box(0.04, 0.03, 1.1), seam, side * 0.75, 0.05, 0, plate);
        }
        const teeth = this.add(new THREE.Group(), x, -0.7, z);
        const steel = this.plain(0xb9bcc0, { roughness: 0.3, metalness: 0.5 });
        for (let i = 0; i < 12; i++) this.mesh(new THREE.ConeGeometry(0.07, 0.65, 6), steel, (i % 4) * 0.36 - 0.54, 0.32, Math.floor(i / 4) * 0.36 - 0.36, teeth);
        this.ticks.push((t, dt) => {
            const { trap } = this.view!;
            teeth.position.y += ((trap === 'sprung' ? 0.02 : -0.7) - teeth.position.y) * Math.min(1, dt * 16);
            teeth.visible = teeth.position.y > -0.65;
            seam.emissiveIntensity = trap === 'armed' ? 1.1 + Math.sin(t * 3) * 0.5 : 0.05;
            plate.visible = trap !== 'hidden'; // no spoilers for a trap nobody has noticed
        });
    }

    private altarStone(x: number, z: number): void {
        const stone = this.surface(`${this.look.key}-floor`, 0xffffff);
        this.mesh(this.box(1.3, 0.2, 0.9), stone, x, 0.1, z);
        this.mesh(this.box(0.8, 0.7, 0.55), stone, x, 0.55, z);
        this.mesh(this.box(1.25, 0.16, 0.8), stone, x, 0.96, z);
        this.mesh(this.rod(0.24, 0.12, 0.16, 12), this.plain(0xc99a3c, { metalness: 0.5, roughness: 0.35 }), x, 1.12, z);
        const fire = this.flame(0x8fd6ff, 0.42, x, 1.18, z);
        this.ticks.push(() => { fire.visible = this.view!.altar; });
    }

    /** What makes each kind of room itself. */
    private furnish(view: RoomView): void {
        const wood = () => this.surface('wood', 0xc99566);
        const stone = this.surface(`${this.look.key}-wall`, 0xffffff);

        if (view.type !== 'treasure') view.chests.forEach((_, i) => this.chest(-2.9 - i * 0.4, -4.6 + i * 1.7, 0.72, 0.45, i));
        if (view.altar) this.altarStone(3, -4.4);
        if (view.trap !== 'none') this.spikes(view.type === 'treasure' ? 0 : -2.2, view.type === 'treasure' ? -0.9 : -2.8);

        switch (view.type) {
            case 'entrance': {
                // Daylight from the way you came in.
                const beam = painted(128, g => {
                    const across = g.createLinearGradient(0, 0, 128, 0);
                    for (const [at, a] of [[0, 0], [0.3, 0.55], [0.5, 1], [0.62, 0.6], [1, 0]]) across.addColorStop(at, `rgba(255,255,255,${a})`);
                    g.fillStyle = across;
                    g.fillRect(0, 0, 128, 128);
                    const down = g.createLinearGradient(0, 0, 0, 128);
                    down.addColorStop(0, 'rgba(0,0,0,0)');
                    down.addColorStop(1, 'rgba(0,0,0,1)');
                    g.globalCompositeOperation = 'destination-out';
                    g.fillStyle = down;
                    g.fillRect(0, 0, 128, 128);
                });
                for (const [x, w, o] of [[0.3, 3.4, 0.3], [0.7, 1.6, 0.28]]) {
                    const ray = this.add(new THREE.Mesh(new THREE.PlaneGeometry(w, 6.6), new THREE.MeshBasicMaterial({
                        map: beam, color: 0xbfe0e6, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
                    })), x, 3.1, -2.4);
                    ray.rotation.z = -0.2;
                }
                this.light(0xcdeaf0, 40, 9, 0.6, 3.2, -2.2, 0);
                for (let i = 0; i < 7; i++) this.rubble(stone, (this.dice() - 0.5) * 3.4, -3 + this.dice() * 1.4, 0.12 + this.dice() * 0.2);
                break;
            }
            case 'combat': {
                for (let i = 0; i < 12; i++) this.rubble(stone, (this.dice() - 0.5) * 8, -5.5 + this.dice() * 5, 0.1 + this.dice() * 0.28);
                const column = this.mesh(tile(this.rod(0.38, 0.42, 1.2 + this.dice() * 0.8, 12), 2, 1), stone, 3.1, 0.7, -4.4);
                column.rotation.z = 0.06;
                const fallen = this.mesh(tile(this.rod(0.36, 0.38, 1.7, 12), 2, 1), stone, 2.6, 0.37, -2.4);
                fallen.rotation.set(Math.PI / 2, 0, 0.9);
                this.skulls(-3.1, -2.6, 3);
                this.sword(-1.7, -4.4, 0.3);
                this.sword(1.4, -3.6, -0.4);
                break;
            }
            case 'elite': {
                this.skulls(-3, -3.7, 13);
                this.skulls(3.1, -3.9, 11);
                this.brazier(-2.4, -1.9, 0xff5a2c);
                this.brazier(2.4, -1.9, 0xff5a2c);
                for (const side of [-1, 1]) this.banner(side * (HALF - 0.62), -4.6, side);
                this.sword(0.8, -4.2, 0.25);
                this.sword(-0.9, -4.5, -0.3);
                break;
            }
            case 'boss': {
                for (let i = 0; i < 4; i++) this.mesh(tile(this.box(6 - i * 0.9, 0.24, 3.4 - i * 0.6), 2, 0.2), stone, 0, 0.12 + i * 0.24, -5.2 - i * 0.15);
                const seat = this.add(new THREE.Group(), 0, 0.96, -5.8);
                const black = this.surface('furnace-wall', 0xcfc4c0);
                this.mesh(this.box(1.7, 0.7, 1), black, 0, 0.35, 0, seat);
                this.mesh(this.box(1.7, 2.6, 0.3), black, 0, 1.3, -0.5, seat);
                for (const side of [-1, 1]) this.mesh(this.box(0.3, 1.15, 1.1), black, side * 0.95, 0.57, 0, seat);
                for (let i = -3; i <= 3; i++) this.mesh(new THREE.ConeGeometry(0.13, 1.5 - Math.abs(i) * 0.26, 5), black, i * 0.29, 3.2 - Math.abs(i) * 0.12, -0.5, seat).rotation.z = -i * 0.12;
                this.skulls(-3.2, -3.4, 15);
                this.skulls(3.2, -3.4, 15);
                this.brazier(-2.7, -2.4);
                this.brazier(2.7, -2.4);
                this.light(0xff3a14, 34, 9, 0, 1.2, -6.4);
                break;
            }
            case 'treasure': {
                const n = view.chests.length;
                view.chests.forEach((_, i) => this.chest(n === 1 ? 0 : i * 2.1 - 1, -2.7 - (i % 2) * 0.5, i ? 0.8 : 1.15, i ? -0.4 : 0.18, i));
                this.coins(-1.7, -2.9, 260, 1);
                this.coins(1.9, -3.5, 220, 0.9);
                this.coins(0, -1.7, 70, 1.5);
                this.light(0xffc04a, 18, 7, 0, 1.6, -1.6, 0.05);
                const gold = this.plain(0xe0ac3a, { metalness: 0.5, roughness: 0.3 });
                this.mesh(this.rod(0.2, 0.07, 0.24, 12), gold, -1.5, 0.75, -2.7);
                this.mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 16), gold, 2, 0.55, -3.1).rotation.x = 1.1;
                break;
            }
            case 'rest': {
                for (let i = 0; i < 10; i++) this.rubble(stone, Math.cos(i * 0.63) * 0.85, -2.2 + Math.sin(i * 0.63) * 0.6, 0.2);
                for (let i = 0; i < 4; i++) {
                    const log = this.mesh(this.rod(0.09, 0.11, 1.15, 8), wood(), 0, 0.2, -2.2);
                    log.rotation.set(1.25, 0, i * 0.8, 'YXZ');
                    log.rotation.y = i * 0.8;
                }
                const fire = this.flame(0xff8a30, 1.25, 0, 0.25, -2.2, 5);
                const glow = this.light(0xff9a45, 95, 15, 0, 1.3, -1.9, 0.2);
                glow.castShadow = true;
                const seat = this.mesh(this.rod(0.27, 0.3, 2, 12), wood(), -2.4, 0.27, -2.6);
                seat.rotation.set(Math.PI / 2, 0, 0.5);
                const roll = this.mesh(this.box(0.95, 0.12, 2), this.plain(0x7c3b34), 2.4, 0.07, -2.7);
                roll.rotation.y = -0.5;
                this.mesh(this.rod(0.16, 0.16, 0.9, 12), this.plain(0xcdbf9f), 2.85, 0.22, -3.5).rotation.set(0, 0.5, Math.PI / 2);
                this.ticks.push((_, dt) => {
                    const spent = this.view!.state !== 'active';
                    fire.scale.setScalar(fire.scale.x + ((spent ? 0.35 : 1) - fire.scale.x) * Math.min(1, dt * 1.5));
                    glow.userData.power += ((spent ? 26 : 95) - glow.userData.power) * Math.min(1, dt * 1.5);
                });
                break;
            }
            case 'shop': this.stall(wood()); break;
            case 'event': {
                const colours = { active: 0xb48cff, done: 0x8fdc7a, bad: 0xff4a35 };
                this.mesh(this.rod(1.5, 1.6, 0.16, 8), stone, 0, 0.08, -2.8);
                this.mesh(this.rod(0.42, 0.6, 0.85, 8), stone, 0, 0.55, -2.8);
                const heart = this.lit(colours.active, 1.3);
                heart.flatShading = true;
                const gem = this.mesh(new THREE.OctahedronGeometry(0.42), heart, 0, 1.75, -2.8);
                gem.scale.y = 1.5;
                const circle = this.mesh(new THREE.RingGeometry(1.18, 1.27, 40), heart, 0, 0.18, -2.8);
                circle.rotation.x = -Math.PI / 2;
                const motes = Array.from({ length: 6 }, () => this.mesh(new THREE.TetrahedronGeometry(0.09), heart));
                const light = this.light(colours.active, 38, 10, 0, 1.9, -2.2, 0.08);
                const want = new THREE.Color();
                this.ticks.push((t, dt) => {
                    want.set(colours[this.view!.state]);
                    heart.emissive.lerp(want, Math.min(1, dt * 3));
                    light.color.lerp(want, Math.min(1, dt * 3));
                    gem.rotation.y = t * 0.7;
                    gem.position.y = 1.75 + Math.sin(t * 1.4) * 0.09;
                    motes.forEach((m, i) => {
                        const a = t * 0.6 + i * 1.05;
                        m.position.set(Math.cos(a) * 1.05, 1.5 + Math.sin(t * 1.1 + i * 2) * 0.4, -2.8 + Math.sin(a) * 1.05);
                        m.rotation.set(t, t * 1.3, 0);
                    });
                });
                break;
            }
            case 'puzzle': {
                const brass = this.plain(0xc59a4a, { metalness: 0.5, roughness: 0.35, emissive: 0x000000 });
                this.mesh(this.rod(1.15, 1.35, 0.3, 6), stone, 0, 0.15, -2.9);
                this.mesh(this.rod(0.16, 0.3, 0.7, 8), stone, 0, 0.6, -2.9);
                const rings = [1.05, 0.82, 0.6].map(r => {
                    const ring = this.mesh(new THREE.TorusGeometry(r, 0.05, 8, 44), brass, 0, 1.95, -2.9);
                    for (let i = 0; i < 6; i++) this.mesh(this.box(0.13, 0.13, 0.13), brass, Math.cos(i * 1.047) * r, Math.sin(i * 1.047) * r, 0, ring);
                    return ring;
                });
                const core = this.lit(0xffd070, 1.2);
                this.mesh(new THREE.IcosahedronGeometry(0.2), core, 0, 1.95, -2.9);
                const light = this.light(0xffd070, 26, 9, 0, 2.1, -2.2, 0.05);
                const angle = [0, 0, 0];
                this.ticks.push((_, dt) => {
                    const { state } = this.view!;
                    rings.forEach((ring, i) => {
                        // Spinning while unsolved; solved rings settle flat together, failed ones jam.
                        if (state === 'active') angle[i] += dt * (0.5 + i * 0.35) * (i % 2 ? -1 : 1);
                        else if (state === 'done') angle[i] += (Math.round(angle[i] / Math.PI) * Math.PI - angle[i]) * Math.min(1, dt * 2.5);
                        ring.rotation.set(i === 1 ? angle[i] : 0, i === 1 ? 0 : angle[i], angle[i] * 0.4);
                    });
                    const bad = state === 'bad';
                    core.emissive.set(bad ? 0xff3a20 : 0xffd070);
                    light.color.set(bad ? 0xff3a20 : 0xffd070);
                    light.userData.power = state === 'done' ? 48 : bad ? 14 : 26;
                });
            }
        }
    }

    private rubble(material: THREE.Material, x: number, z: number, size: number): void {
        const rock = this.mesh(new THREE.DodecahedronGeometry(size), material, x, size * 0.55, z);
        rock.rotation.set(this.dice() * 3, this.dice() * 3, this.dice() * 3);
    }

    private sword(x: number, z: number, lean: number): void {
        const sword = this.add(new THREE.Group(), x, 0, z);
        this.mesh(this.box(0.09, 1.1, 0.025), this.plain(0xb9bcc0, { roughness: 0.3, metalness: 0.5 }), 0, 0.5, 0, sword);
        this.mesh(this.box(0.42, 0.07, 0.07), this.plain(0x8a6a35), 0, 1.06, 0, sword);
        this.mesh(this.rod(0.035, 0.035, 0.28), this.plain(0x3a2418), 0, 1.22, 0, sword);
        sword.rotation.set(-0.1, lean * 2, lean);
    }

    private banner(x: number, z: number, side: number): void {
        const cloth = this.mesh(new THREE.PlaneGeometry(1.1, 2.3, 6, 10), this.plain(0x8e1f1b, { side: THREE.DoubleSide, roughness: 1 }), x - side * 0.5, 2.5, z + 0.75);
        cloth.rotation.y = -side * 0.5;
        const at = cloth.geometry.attributes.position;
        const rest = Float32Array.from(at.array);
        this.ticks.push(t => {
            for (let i = 0; i < at.count; i++) at.setZ(i, rest[i * 3 + 2] + Math.sin(t * 1.6 + rest[i * 3 + 1] * 2.2 + side) * 0.07 * (1.15 - rest[i * 3 + 1]));
            at.needsUpdate = true;
        });
        const sigil = this.mesh(new THREE.RingGeometry(0.2, 0.28, 5), this.plain(0xe0b04a, { side: THREE.DoubleSide }), 0, 0.2, 0.1, cloth);
        sigil.castShadow = false;
    }

    private stall(wood: THREE.Material): void {
        const z = -3;
        this.mesh(tile(this.box(3.8, 0.95, 0.8), 2, 0.6), wood, 0, 0.47, z);
        this.mesh(this.box(4.1, 0.1, 1), wood, 0, 0.99, z);
        for (const side of [-1, 1]) this.mesh(this.box(0.14, 3, 0.14), wood, side * 1.9, 1.5, z - 0.3);
        const stripes = painted(128, g => {
            for (let i = 0; i < 8; i++) {
                g.fillStyle = i % 2 ? '#d9cba6' : '#8f2f28';
                g.fillRect(i * 16, 0, 16, 128);
            }
        });
        const awning = this.mesh(new THREE.PlaneGeometry(4.3, 1.5), this.plain(0xffffff, { map: stripes, side: THREE.DoubleSide, roughness: 1 }), 0, 2.95, z + 0.35);
        awning.rotation.x = -0.95;

        for (let i = 0; i < 9; i++) {
            const color = [0xd8443a, 0x4b8fe0, 0x6cc45a, 0xc77be0][i % 4];
            const x = -1.6 + i * 0.4 + this.dice() * 0.12;
            if (Math.abs(x) < 0.45) continue; // leave room for the merchant
            const glass = this.plain(color, { emissive: color, emissiveIntensity: 0.5, roughness: 0.15 });
            this.mesh(new THREE.SphereGeometry(0.12, 10, 8), glass, x, 1.15, z + 0.12);
            this.mesh(this.rod(0.035, 0.05, 0.16), glass, x, 1.3, z + 0.12);
        }
        // The merchant: a hood, a cloak, two eyes.
        const cloak = this.plain(0x3a3348, { roughness: 1 });
        this.mesh(new THREE.ConeGeometry(0.62, 1.9, 12), cloak, 0, 1.15, z - 0.75);
        const hood = this.mesh(new THREE.SphereGeometry(0.34, 14, 12), cloak, 0, 2, z - 0.72);
        hood.scale.set(1, 1.2, 1);
        this.mesh(new THREE.SphereGeometry(0.25, 12, 10), this.plain(0x060507), 0, 1.97, z - 0.55);
        const eyes = [-1, 1].map(side => this.mesh(new THREE.SphereGeometry(0.035, 8, 6), this.lit(0xffd76a, 3), side * 0.09, 2, z - 0.31));
        this.ticks.push(t => { for (const eye of eyes) eye.scale.y = t % 4.3 < 0.12 ? 0.1 : 1; });

        for (const side of [-1, 1]) {
            this.mesh(this.box(0.2, 0.3, 0.2), this.lit(0xffb74d, 2.2), side * 1.5, 2.25, z + 0.3);
            this.light(0xffb060, 20, 8, side * 1.5, 2.1, z + 0.7, 0.05);
        }
        this.barrel(-2.9, z + 0.1);
        this.mesh(tile(this.box(0.9, 0.8, 0.8), 0.6, 0.5), wood, 2.9, 0.4, z).rotation.y = 0.3;
        this.mesh(tile(this.box(0.6, 0.55, 0.6), 0.5, 0.4), wood, 2.8, 1.08, z).rotation.y = -0.2;
        this.coins(1.15, z + 1.1, 24, 0.35);
    }

    /** Dust drifting in the light, or embers rising in the furnace. */
    protected addDust(): void {
        const embers = this.look.key === 'furnace';
        const count = 130;
        const at = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) at.set([(Math.random() - 0.5) * 10, Math.random() * 5, -6.5 + Math.random() * 11], i * 3);
        const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3));
        const points = this.add(new THREE.Points(geometry, new THREE.PointsMaterial({
            map: glowTexture, color: embers ? 0xff8a3a : 0xe9dcc0, size: embers ? 0.09 : 0.055, transparent: true, opacity: embers ? 0.9 : 0.4, blending: THREE.AdditiveBlending, depthWrite: false,
        })));
        points.frustumCulled = false;
        this.ticks.push((t, dt) => {
            if (dt > 1) return;
            for (let i = 0; i < count; i++) {
                at[i * 3] += Math.sin(t * 0.5 + i) * dt * 0.08;
                at[i * 3 + 1] = (at[i * 3 + 1] + dt * (embers ? 0.45 : 0.04) * (1 + (i % 5) * 0.3)) % 5;
            }
            geometry.attributes.position.needsUpdate = true;
        });
    }
}
