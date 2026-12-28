import * as THREE from 'three';
import { RoomType } from '../dungeon/room';
import { Look, RoomRenderer, RoomView, glowTexture, roughen, stairGlow, tile } from './room3d';

const NIGHT: Look = { key: 'gate', fog: 0x101c26, sky: 0x7d9cba, ground: 0x141a1c, torch: 0xff7430, tint: 0xaebccb, rough: 0 };
const GATE: RoomView = { id: 'the-gate', type: RoomType.ENTRANCE, region: 0, doors: [], open: false, state: 'active', chests: [], altar: false, trap: 'none', fighting: false };

const FACE = -4; // front of the gatehouse
const HALF = 1.75; // half the gateway's width
const SPRING = 2.5; // where its arch begins
const END = -19;

/** 0 before `from`, 1 after `to`, eased between. */
const ramp = (t: number, from: number, to: number) => THREE.MathUtils.smoothstep(t, from, to);

/** The way in, at night. Shut until open() is called; then the bar drops, the gates swing and you walk through. */
export class GateRenderer extends RoomRenderer {
    private openedAt = 0;

    constructor(canvas: HTMLCanvasElement, stage: () => Element | null) {
        super(canvas, stage);
        this.show(GATE);
    }

    open(): void {
        this.openedAt = performance.now();
    }

    /** Seconds since the gates were told to open. Everything that moves is timed from this. */
    private get since(): number {
        return this.openedAt ? Math.max(0, (performance.now() - this.openedAt) / 1000) : 0;
    }

    protected lookOf(): Look {
        return NIGHT;
    }

    protected aim(now: number, time: number): number {
        const t = this.since;
        const walk = ramp(t, 1.5, 5.1); // still speeding up when the light goes
        const sway = this.calm ? 0 : 1 - ramp(t, 0.8, 1.8);
        const step = Math.min(1, walk * 6) * (this.calm ? 0 : 1);
        const z = 9.5 - walk * 20;
        this.camera.position.set(
            (Math.sin(time * 0.3) * 0.12 + this.pointer.x * 0.7) * sway + Math.sin(t * 7.4) * 0.045 * step + Math.sin(now * 0.09) * this.jolt * 0.2,
            1.5 + (Math.sin(time * 0.5) * 0.04 - this.pointer.y * 0.25) * sway + Math.abs(Math.sin(t * 7.4)) * 0.09 * step + Math.cos(now * 0.11) * this.jolt * 0.15,
            z);
        this.camera.lookAt(0, 2.75 - walk * 1.2, Math.min(FACE, z - 7));
        const narrow = this.camera.aspect < 1;
        this.lift = (narrow ? 0.24 : 0) * (1 - ramp(t, 0.2, 1.6));
        this.dim = 1 - ramp(t, 3.5, 4.2);
        return 1 - ramp(t, 0.2, 1.8);
    }

    protected build(): void {
        this.scene.fog = new THREE.Fog(NIGHT.fog, 11, 36);
        this.add(new THREE.HemisphereLight(NIGHT.sky, NIGHT.ground, 0.75));
        const moon = this.add(new THREE.SpotLight(0xb4cdf0, 620, 40, 0.62, 0.7), -6, 11, 9);
        moon.target.position.set(0, 1.5, FACE);
        this.room!.add(moon.target);
        moon.castShadow = true;
        moon.shadow.mapSize.set(1024, 1024);
        moon.shadow.bias = -0.002;

        this.sky();
        this.gatehouse();
        this.gates();
        this.tunnel();
        this.approach();
        this.bats();
    }

    private sky(): void {
        this.add(new THREE.Mesh(new THREE.CircleGeometry(2.1, 40), new THREE.MeshBasicMaterial({ color: 0xdfe6da, fog: false })), -4.4, 13.4, -24);
        const halo = this.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x86a5bd, opacity: 0.6, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })), -4.4, 13.4, -24.5);
        halo.scale.set(15, 15, 1);
        // Crags on both sides, well clear of the tunnel.
        const rock = this.surface('crystal-wall', 0x9fb0be);
        for (const side of [-1, 1]) {
            for (const [x, z, r, h] of [[8.5, -7, 4.6, 11], [13, -10, 6, 15], [6.6, -12, 4, 8.5]]) {
                const crag = this.mesh(tile(new THREE.ConeGeometry(r, h, 7, 6), 4, 3), rock, side * x, h / 2 - 0.6, z);
                crag.rotation.y = this.dice() * 6;
            }
        }
    }

    private gatehouse(): void {
        const stone = this.surface('catacombs-wall');
        // A broken battlement, with the gateway cut out of it.
        const face = new THREE.Shape().moveTo(-6, -0.2).lineTo(6, -0.2);
        for (const [x, y] of [[6, 4.3], [5.4, 4.5], [5.2, 5.5], [4.2, 5.5], [4.2, 5], [3, 5.1], [3, 6.2], [1.8, 6.2], [1.8, 5.6], [0.7, 5.6], [0.7, 6.4], [-0.7, 6.4], [-0.7, 5.6], [-1.8, 5.6], [-1.8, 6.2], [-3, 6.1], [-3.2, 5.2], [-4.4, 5.3], [-4.9, 4.4], [-6, 4.1]]) face.lineTo(x, y);
        const hole = new THREE.Path().moveTo(-HALF, -0.1).lineTo(-HALF, SPRING);
        hole.absarc(0, SPRING, HALF, Math.PI, 0, true);
        hole.lineTo(HALF, -0.1);
        face.holes.push(hole);
        this.mesh(tile(new THREE.ExtrudeGeometry(face, { depth: 1.2, bevelEnabled: false, curveSegments: 18 }), 0.3, 0.3), stone, 0, 0, FACE - 1.2);

        const trim = this.surface('catacombs-wall', 0xe3e8ec);
        for (let i = 0; i < 11; i++) {
            const angle = Math.PI * (i + 0.5) / 11;
            const block = this.mesh(this.box(0.55, 0.52, 0.5), trim, Math.cos(angle) * (HALF + 0.24), SPRING + Math.sin(angle) * (HALF + 0.24), FACE + 0.12);
            block.rotation.z = angle;
        }
        for (const side of [-1, 1]) {
            for (let i = 0; i < 5; i++) this.mesh(this.box(i % 2 ? 0.45 : 0.62, 0.49, 0.5), trim, side * (HALF + 0.24), 0.24 + i * 0.5, FACE + 0.12);
            // Towers, one of them fallen in at the top.
            const h = side < 0 ? 7.6 : 6.3;
            this.mesh(tile(this.rod(1.05, 1.25, h, 10), 3, 2.6), stone, side * 4.1, h / 2, FACE + 0.3);
            this.mesh(this.rod(1.3, 1.08, 0.4, 10), stone, side * 4.1, h, FACE + 0.3);
            for (let i = 0; i < (side < 0 ? 5 : 3); i++) this.mesh(this.box(0.5, 0.6, 0.4), stone, side * 4.1 + Math.cos(i * 1.26 + 0.6) * 0.95, h + 0.45, FACE + 0.3 + Math.sin(i * 1.26 + 0.6) * 0.95).rotation.y = -i * 1.26;
            this.brazier(side * 2.75, FACE + 1.7);
        }

        // The skull over the arch. Its eyes light as the gates give way.
        const eyes = this.lit(0xff3a18, 0.02);
        const skull = this.skull(0, 5.15, FACE + 0.1, this.surface('catacombs-floor', 0xffffff), eyes);
        skull.scale.setScalar(4);
        for (const side of [-1, 1]) {
            const horn = this.mesh(new THREE.ConeGeometry(0.05, 0.3, 7), this.plain(0x2d2a28), side * 0.21, 0.13, 0, skull);
            horn.rotation.z = -side * 0.75;
        }
        const glare = this.light(0xff3a18, 0, 7, 0, 5.1, FACE + 1.6, 0);
        this.ticks.push(time => {
            const wake = ramp(this.since, 0.7, 1.3);
            eyes.emissiveIntensity = 0.02 + wake * 3;
            glare.intensity = wake * (12 + Math.sin(time * 11) * 2);
        });
    }

    private gates(): void {
        const iron = this.plain(0x4d5154, { roughness: 0.42, metalness: 0.55 });
        const z = FACE - 0.5;
        const leaves = [-1, 1].map(side => {
            const leaf = this.add(new THREE.Group(), side * HALF, 0, z);
            for (let i = 0; i < 7; i++) {
                const along = 0.06 + i * 0.27; // from the hinge to the middle
                const h = SPRING + Math.sqrt(HALF ** 2 - (HALF - along) ** 2) - 0.08;
                this.mesh(this.rod(0.045, 0.045, h, 6), iron, -side * along, h / 2, 0, leaf);
                this.mesh(new THREE.OctahedronGeometry(0.085), iron, -side * along, 2.02, 0, leaf).scale.y = 1.6;
            }
            for (const y of [0.3, 1.15, 1.75, 2.45]) this.mesh(this.box(HALF - 0.04, 0.1, 0.09), iron, -side * HALF / 2, y, 0, leaf);
            this.mesh(new THREE.TorusGeometry(0.17, 0.035, 6, 14), iron, -side * (HALF - 0.26), 0.85, 0.08, leaf);
            return leaf;
        });

        // The iron bar that holds them shut, resting in brackets on the wall.
        const bar = this.add(new THREE.Group(), 0, 1.45, FACE + 0.42);
        this.mesh(this.box(4.5, 0.26, 0.2), this.plain(0x5f5a55, { roughness: 0.4, metalness: 0.6 }), 0, 0, 0, bar);
        for (let i = -4; i <= 4; i++) this.mesh(new THREE.SphereGeometry(0.05, 6, 5), iron, i * 0.5, 0, 0.11, bar);
        for (const side of [-1, 1]) {
            this.mesh(this.box(0.16, 0.2, 0.42), iron, side * 2.05, 1.22, FACE + 0.44);
            this.mesh(this.box(0.16, 0.44, 0.1), iron, side * 2.05, 1.34, FACE + 0.62);
        }

        let landed = false;
        this.ticks.push(() => {
            const t = this.since;
            const fall = Math.max(0, t - 0.42);
            const y = 1.45 + ramp(t, 0, 0.42) * 0.4 - 6.5 * fall * fall;
            bar.position.set(fall ? Math.min(fall, 0.5) * 0.5 : 0, Math.max(0.13, y), FACE + 0.42 + ramp(t, 0.1, 0.75) * 0.75);
            bar.rotation.z = y > 0.13 ? -fall * 0.35 : 0;
            bar.rotation.y = ramp(t, 0.42, 0.95) * 0.16;
            if (t && y <= 0.13 && !landed) {
                landed = true;
                this.jolt = 0.8;
            }
            // They stick, give, then swing in.
            const swing = ramp(t, 0.95, 1.15) * 0.07 + ramp(t, 1.2, 2.7) * 1.4;
            leaves.forEach((leaf, i) => { leaf.rotation.y = (i ? -1 : 1) * swing; });
        });
    }

    private tunnel(): void {
        const wall = this.surface('catacombs-wall');
        const back = FACE - 1.2;
        const length = back - END;
        const middle = (back + END) / 2;
        this.mesh(tile(new THREE.PlaneGeometry(4.4, length), 2, 6), this.surface('catacombs-floor'), 0, 0.01, middle).rotation.x = -Math.PI / 2;
        for (const side of [-1, 1]) this.mesh(tile(new THREE.PlaneGeometry(length, 2.7), 5, 1), wall, side * 2.05, 1.35, middle).rotation.y = -side * Math.PI / 2;
        const vault = this.mesh(tile(new THREE.CylinderGeometry(2.05, 2.05, length, 18, 1, true, -Math.PI / 2, Math.PI), 2.4, 5), wall, 0, 2.6, middle);
        vault.rotation.x = -Math.PI / 2;
        const far = new THREE.MeshBasicMaterial({ map: stairGlow, fog: false });
        this.add(new THREE.Mesh(new THREE.PlaneGeometry(4.2, 5), far), 0, 2.3, END);

        // Torches catch one pair after another, going down.
        const torches = [-7.6, -10.8, -14].map((z, i) => {
            const flames = [-1, 1].map(side => {
                this.mesh(this.rod(0.05, 0.03, 0.7), this.plain(0x2b2a2c), side * 1.86, 1.95, z).rotation.z = side * 0.4;
                return this.flame(NIGHT.torch, 0.5, side * 1.72, 2.3, z);
            });
            return { flames, light: this.light(NIGHT.torch, 0, 9, 0, 2.5, z), at: 1.35 + i * 0.4 };
        });
        const [dark, bright] = [new THREE.Color(0x0b0605), new THREE.Color(0xff5a20)];
        this.ticks.push(() => {
            const t = this.since;
            for (const { flames, light, at } of torches) {
                const lit = ramp(t, at, at + 0.25);
                for (const flame of flames) {
                    flame.visible = lit > 0;
                    flame.scale.setScalar(lit || 0.01);
                }
                light.userData.power = lit * 30;
            }
            far.color.lerpColors(dark, bright, 0.22 + ramp(t, 1.2, 2.8) * 0.5);
        });
    }

    private approach(): void {
        const ground = this.mesh(roughen(tile(new THREE.PlaneGeometry(44, 30, 50, 36), 14, 10), 0.18), this.surface('crystal-floor', 0x8d9a9c), 0, -0.2, 8);
        ground.rotation.x = -Math.PI / 2;
        this.mesh(tile(new THREE.PlaneGeometry(3.9, 18), 1.6, 7), this.surface('cellars-floor'), 0, 0.02, FACE - 1.2 + 9).rotation.x = -Math.PI / 2;

        const stone = this.surface('catacombs-wall', 0xffffff);
        for (let i = 0; i < 16; i++) {
            const size = 0.12 + this.dice() * 0.38;
            const rock = this.mesh(new THREE.DodecahedronGeometry(size), stone, (this.dice() < 0.5 ? -1 : 1) * (2.3 + this.dice() * 4), size * 0.4, FACE + 1 + this.dice() * 8);
            rock.rotation.set(this.dice() * 3, this.dice() * 3, 0);
        }
        // Those who came before, set along the path.
        for (const side of [-1, 1]) {
            for (const [z, h] of [[0.4, 1.7], [3.4, 1.45]]) {
                const pike = this.mesh(this.rod(0.03, 0.04, h, 6), this.plain(0x4a3524), side * 2.35, h / 2, z);
                pike.rotation.z = (this.dice() - 0.5) * 0.16;
                this.skull(side * 2.35 - pike.rotation.z * h / 2, h + 0.1, z).rotation.set(0.15, -side * 0.35, pike.rotation.z);
            }
        }
        const bark = this.plain(0x2a2724, { roughness: 1 });
        for (const [x, z, size, lean] of [[-6.2, 0.6, 1.9, -0.1], [6.6, -0.8, 2.1, 0.12], [-8.6, -2.6, 2.3, 0.1], [4.9, 3.4, 1.4, 0.16]]) {
            const tree = this.add(new THREE.Group(), x, -0.2, z);
            tree.rotation.z = lean;
            this.branch(tree, size, size * 0.085, 4, bark);
        }

        // Low mist sliding across.
        for (let i = 0; i < 12; i++) {
            const mist = this.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0x7f9dad, opacity: 0.16, depthWrite: false })), 0, 0.35 + this.dice() * 0.4, FACE + 0.8 + this.dice() * 9);
            mist.scale.set(6 + this.dice() * 4, 1.3 + this.dice(), 1);
            const [from, speed] = [this.dice() * 20, 0.12 + this.dice() * 0.22];
            this.ticks.push(time => {
                mist.position.x = (from + time * speed) % 20 - 10;
                mist.material.opacity = 0.17 * Math.min(1, (10 - Math.abs(mist.position.x)) / 3);
            });
        }
    }

    /** A bare limb, and the smaller ones it splits into. */
    private branch(parent: THREE.Object3D, length: number, width: number, depth: number, bark: THREE.Material): void {
        this.mesh(this.rod(width * 0.65, width, length, 5), bark, 0, length / 2, 0, parent);
        if (depth === 0) return;
        for (let i = 0; i < (depth > 2 ? 3 : 2); i++) {
            const fork = this.add(new THREE.Group(), 0, length * (0.72 + this.dice() * 0.26), 0, parent);
            fork.rotation.set((this.dice() - 0.5) * 1.1, 0, (i % 2 ? -1 : 1) * (0.35 + this.dice() * 0.6));
            this.branch(fork, length * (0.55 + this.dice() * 0.2), width * 0.62, depth - 1, bark);
        }
    }

    /** A few circle the towers. The rest are waiting inside. */
    private bats(): void {
        const skin = new THREE.MeshBasicMaterial({ color: 0x06080a, side: THREE.DoubleSide });
        for (let i = 0; i < 14; i++) {
            const bat = this.add(new THREE.Group());
            const wings = [-1, 1].map(side => {
                const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.06, side * 0.42, 0.04, -0.12, side * 0.26, 0, 0.12, 0, 0, -0.06, side * 0.26, 0, 0.12, 0, 0, 0.14], 3));
                return this.add(new THREE.Mesh(shape, skin), 0, 0, 0, bat);
            });
            const [beat, spread, rise] = [this.dice() * 9, (this.dice() - 0.5) * 7, 1.2 + this.dice() * 3.4];
            const [delay, circles] = [1.25 + this.dice() * 0.6, i < 4];
            this.ticks.push(time => {
                const flap = Math.sin(time * (circles ? 11 : 22) + beat) * 0.8;
                wings[0].rotation.z = -flap;
                wings[1].rotation.z = flap;
                if (circles) {
                    const a = time * (0.45 + i * 0.06) + beat;
                    bat.position.set(Math.cos(a) * (3 + i), 7.6 + Math.sin(time * 0.8 + beat) * 0.5, FACE - 2 + Math.sin(a) * 2.4);
                    bat.rotation.y = -a;
                } else {
                    const out = (this.since - delay) / 1.3;
                    bat.visible = out > 0 && out < 1;
                    bat.position.set(spread * out + Math.sin(time * 9 + beat) * 0.12, 1.9 + rise * out * out, FACE - 3 + out * 13);
                }
            });
        }
    }
}
