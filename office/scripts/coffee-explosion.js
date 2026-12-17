const EXPLOSION_FLOOR = -0.35;
const EXPLOSION_GRAVITY = 9.8;

let explosionPuffTexture = null;

function explosionPuff() {
    if (explosionPuffTexture) return explosionPuffTexture;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.35, "rgba(255,255,255,0.75)");
    gradient.addColorStop(0.7, "rgba(255,255,255,0.2)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    explosionPuffTexture = new THREE.CanvasTexture(canvas);
    return explosionPuffTexture;
}

function explosionSprite(colour, additive) {
    return new THREE.Sprite(new THREE.SpriteMaterial({
        map: explosionPuff(),
        color: colour,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    }));
}

function explosionGroundAt(x, y, z) {
    let ground = EXPLOSION_FLOOR;
    if (typeof COLLIDERS === "undefined") return ground;
    for (const collider of COLLIDERS) {
        const box = collider.worldBox && collider.worldBox();
        if (!box || box.ramp) continue;
        if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
        if (box.max.y <= y + 0.02) ground = Math.max(ground, box.max.y);
    }
    return ground;
}

function shatterObject(root, cells) {
    root.updateWorldMatrix(true, true);
    const buckets = new Map();
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3();
    root.traverse((mesh) => {
        if (!mesh.isMesh || !mesh.geometry) return;
        const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
        const position = geometry.attributes.position;
        const normal = geometry.attributes.normal;
        const uv = geometry.attributes.uv;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: position.count, materialIndex: 0 }];
        normalMatrix.getNormalMatrix(mesh.matrixWorld);
        for (const group of groups) {
            const material = materials[group.materialIndex || 0] || materials[0];
            for (let i = group.start; i + 2 < group.start + group.count; i += 3) {
                a.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
                b.fromBufferAttribute(position, i + 1).applyMatrix4(mesh.matrixWorld);
                c.fromBufferAttribute(position, i + 2).applyMatrix4(mesh.matrixWorld);
                const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
                const cell = [
                    Math.min(cells - 1, Math.floor((cx - box.min.x) / Math.max(size.x, 1e-6) * cells)),
                    Math.min(cells - 1, Math.floor((cy - box.min.y) / Math.max(size.y, 1e-6) * cells)),
                    Math.min(cells - 1, Math.floor((cz - box.min.z) / Math.max(size.z, 1e-6) * cells))
                ].join(",");
                let bucket = buckets.get(cell);
                if (!bucket) {
                    bucket = new Map();
                    buckets.set(cell, bucket);
                }
                let part = bucket.get(material);
                if (!part) {
                    part = { positions: [], normals: [], uvs: [] };
                    bucket.set(material, part);
                }
                part.positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
                if (normal) {
                    na.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize();
                    nb.fromBufferAttribute(normal, i + 1).applyMatrix3(normalMatrix).normalize();
                    nc.fromBufferAttribute(normal, i + 2).applyMatrix3(normalMatrix).normalize();
                    part.normals.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
                }
                if (uv) {
                    for (let k = 0; k < 3; k++) part.uvs.push(uv.getX(i + k), uv.getY(i + k));
                }
            }
        }
        if (geometry !== mesh.geometry) geometry.dispose();
    });
    const centre = box.getCenter(new THREE.Vector3());
    const pieces = [];
    for (const bucket of buckets.values()) {
        const piece = new THREE.Group();
        const bounds = new THREE.Box3();
        for (const part of bucket.values()) {
            for (let i = 0; i < part.positions.length; i += 3) bounds.expandByPoint(a.set(part.positions[i], part.positions[i + 1], part.positions[i + 2]));
        }
        const middle = bounds.getCenter(new THREE.Vector3());
        for (const [material, part] of bucket) {
            for (let i = 0; i < part.positions.length; i += 3) {
                part.positions[i] -= middle.x;
                part.positions[i + 1] -= middle.y;
                part.positions[i + 2] -= middle.z;
            }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute("position", new THREE.Float32BufferAttribute(part.positions, 3));
            if (part.normals.length) geometry.setAttribute("normal", new THREE.Float32BufferAttribute(part.normals, 3));
            else geometry.computeVertexNormals();
            if (part.uvs.length) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(part.uvs, 2));
            const clone = material.clone();
            clone.transparent = true;
            clone.side = THREE.DoubleSide;
            const mesh = new THREE.Mesh(geometry, clone);
            mesh.castShadow = true;
            piece.add(mesh);
        }
        piece.position.copy(middle);
        pieces.push({ object: piece, radius: Math.max(0.02, bounds.getSize(a).length() / 2), offset: middle.clone().sub(centre) });
    }
    return { pieces, centre, size };
}

AFRAME.registerComponent("coffee-explosion", {
    schema: {
        cursor: { type: "selector", default: "#crosshair" },
        reach: { type: "number", default: 6 },
        shake: { type: "number", default: 1500 },
        linger: { type: "number", default: 6000 },
        fade: { type: "number", default: 1000 },
        cells: { type: "int", default: 4 }
    },
    init: function () {
        this.state = "idle";
        this.onClick = this.onClick.bind(this);
        document.addEventListener("click", this.onClick);
    },
    remove: function () {
        document.removeEventListener("click", this.onClick);
        this.clearDebris();
    },
    aimedAt: function () {
        const raycaster = this.data.cursor && this.data.cursor.components.raycaster;
        if (!raycaster) return false;
        const nearest = raycaster.intersections.find((hit) => isShown(hit.object));
        if (!nearest || nearest.distance > this.data.reach) return false;
        let object = nearest.object;
        while (object) {
            if (object === this.el.object3D) return true;
            object = object.parent;
        }
        return false;
    },
    onClick: function (evt) {
        if (this.state !== "idle" || !isAimedClick(evt) || !this.aimedAt()) return;
        const mesh = this.el.getObject3D("mesh");
        if (!mesh) return;
        this.mesh = mesh;
        this.basePosition = mesh.position.clone();
        this.baseRotation = mesh.rotation.clone();
        this.baseScale = mesh.scale.clone();
        this.state = "shaking";
        this.startedAt = performance.now();
    },
    explode: function () {
        const mesh = this.mesh;
        mesh.position.copy(this.basePosition);
        mesh.rotation.copy(this.baseRotation);
        mesh.scale.copy(this.baseScale);
        const scene = this.el.sceneEl.object3D;
        const { pieces, centre, size } = shatterObject(mesh, this.data.cells);
        mesh.visible = false;
        const blast = Math.max(size.x, size.y, size.z);
        this.debris = pieces.map((piece) => {
            const direction = piece.offset.clone();
            direction.y = Math.abs(direction.y) + blast * 0.6;
            direction.normalize();
            const speed = 2.2 + Math.random() * 2.6;
            scene.add(piece.object);
            return {
                object: piece.object,
                radius: piece.radius,
                velocity: direction.multiplyScalar(speed).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, Math.random() * 1.5, (Math.random() - 0.5) * 1.2)),
                spin: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18),
                resting: false
            };
        });
        this.effects = [];
        const spread = (amount) => new THREE.Vector3((Math.random() - 0.5) * amount, (Math.random() - 0.3) * amount, (Math.random() - 0.5) * amount);
        const flash = explosionSprite("#fff4d6", true);
        flash.position.copy(centre);
        scene.add(flash);
        this.effects.push({ object: flash, kind: "fire", size: blast * 4, life: 220, delay: 0, peak: 1 });
        for (let i = 0; i < 16; i++) {
            const fire = explosionSprite(i % 3 === 0 ? "#ffb02e" : i % 3 === 1 ? "#ff6a10" : "#e8380a", false);
            fire.position.copy(centre).add(spread(blast * 0.9));
            scene.add(fire);
            this.effects.push({
                object: fire,
                kind: "fire",
                size: blast * (2.2 + Math.random() * 1.6),
                life: 450 + Math.random() * 350,
                delay: Math.random() * 90,
                peak: 1,
                drift: spread(1.6).setY(0.6 + Math.random() * 0.8)
            });
        }
        for (let i = 0; i < 14; i++) {
            const shade = 0.12 + Math.random() * 0.14;
            const puff = explosionSprite(new THREE.Color(shade, shade, shade), false);
            puff.position.copy(centre).add(spread(blast * 0.8));
            puff.material.rotation = Math.random() * Math.PI * 2;
            scene.add(puff);
            this.effects.push({
                object: puff,
                kind: "smoke",
                size: blast * (1.2 + Math.random() * 1.2),
                life: 2400 + Math.random() * 1600,
                delay: 150 + Math.random() * 300,
                peak: 0.55,
                drift: spread(0.5).setY(0.35 + Math.random() * 0.45)
            });
        }
        this.state = "exploded";
        this.startedAt = performance.now();
        this.lastTime = this.startedAt;
    },
    clearDebris: function () {
        for (const list of [this.debris, this.effects]) {
            if (!list) continue;
            for (const item of list) {
                item.object.parent && item.object.parent.remove(item.object);
                item.object.traverse((o) => {
                    if (o.geometry && !o.isSprite) o.geometry.dispose();
                    if (o.material) o.material.dispose();
                });
            }
        }
        this.debris = null;
        this.effects = null;
    },
    tick: function (time) {
        if (this.state === "idle" || this.state === "gone") return;
        const now = performance.now();
        const elapsed = now - this.startedAt;
        if (typeof requestShadowUpdate === "function") requestShadowUpdate(1);
        if (this.state === "shaking") {
            const t = Math.min(1, elapsed / this.data.shake);
            const strength = t * t;
            const wobble = Math.sin(elapsed * 0.09) * (0.02 + 0.13 * strength);
            const rattle = Math.sin(elapsed * 0.23 + 1.3) * 0.05 * strength;
            this.mesh.rotation.set(this.baseRotation.x + rattle, this.baseRotation.y + wobble * 0.6, this.baseRotation.z + wobble);
            this.mesh.position.set(
                this.basePosition.x + (Math.random() - 0.5) * 0.03 * strength,
                this.basePosition.y + Math.abs(Math.sin(elapsed * 0.05)) * 0.02 * strength,
                this.basePosition.z + (Math.random() - 0.5) * 0.03 * strength
            );
            this.mesh.scale.copy(this.baseScale).multiplyScalar(1 + 0.08 * strength * strength);
            if (t >= 1) this.explode();
            return;
        }
        if (this.state === "exploded") {
            const dt = Math.min(0.05, (now - this.lastTime) / 1000);
            this.lastTime = now;
            for (const piece of this.debris) {
                if (piece.resting) continue;
                const o = piece.object;
                piece.velocity.y -= EXPLOSION_GRAVITY * dt;
                const previousY = o.position.y;
                o.position.addScaledVector(piece.velocity, dt);
                o.rotation.x += piece.spin.x * dt;
                o.rotation.y += piece.spin.y * dt;
                o.rotation.z += piece.spin.z * dt;
                const ground = explosionGroundAt(o.position.x, previousY - piece.radius * 0.5, o.position.z) + piece.radius * 0.5;
                if (o.position.y < ground && piece.velocity.y < 0) {
                    o.position.y = ground;
                    piece.velocity.y *= -0.35;
                    piece.velocity.x *= 0.6;
                    piece.velocity.z *= 0.6;
                    piece.spin.multiplyScalar(0.5);
                    if (Math.abs(piece.velocity.y) < 0.4) piece.resting = true;
                }
            }
            for (const effect of this.effects) {
                const local = elapsed - effect.delay;
                const p = Math.max(0, Math.min(1, local / effect.life));
                effect.object.visible = local > 0 && p < 1;
                if (!effect.object.visible) continue;
                if (effect.drift) effect.object.position.addScaledVector(effect.drift, dt * (1 - p));
                if (effect.kind === "fire") {
                    effect.object.scale.setScalar(effect.size * (0.3 + 0.7 * (1 - Math.pow(1 - p, 3))));
                    effect.object.material.opacity = effect.peak * Math.pow(1 - p, 1.5);
                } else {
                    effect.object.scale.setScalar(effect.size * (0.5 + 0.8 * Math.sqrt(p)));
                    effect.object.material.opacity = effect.peak * Math.min(1, p * 6) * (1 - p);
                    effect.object.material.rotation += dt * 0.3;
                }
            }
            if (elapsed > this.data.linger) {
                const fade = Math.min(1, (elapsed - this.data.linger) / this.data.fade);
                for (const piece of this.debris) piece.object.traverse((o) => { if (o.material) o.material.opacity = 1 - fade; });
                if (fade >= 1) {
                    this.clearDebris();
                    this.state = "gone";
                }
            }
            return;
        }
    }
});
