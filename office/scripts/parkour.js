const PARKOUR_COLOURS = ["#5b7fbf", "#e0a458", "#6aa87a", "#c46b6b", "#8e7cc3", "#4fa3a5"];
const PARKOUR_THICKNESS = 0.4;
const PARKOUR_FACE_SHADES = [0.78, 0.78, 1.12, 0.55, 0.9, 0.9];

let parkourRandom = Math.random;

function seededRandom(seed) {
    let state = seed >>> 0;
    return function () {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function randomBetween(min, max) {
    return min + parkourRandom() * (max - min);
}

function footprintsOverlap(a, b, margin) {
    return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + margin && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 + margin;
}

function edgeGap(a, b) {
    return Math.hypot(
        Math.max(0, Math.abs(a.x - b.x) - (a.width + b.width) / 2),
        Math.max(0, Math.abs(a.z - b.z) - (a.depth + b.depth) / 2)
    );
}

function pathCrosses(platform, path, margin) {
    for (let t = 0; t <= 1.0001; t += 0.1) {
        const x = path.from.x + (path.to.x - path.from.x) * t;
        const z = path.from.z + (path.to.z - path.from.z) * t;
        if (Math.abs(x - platform.x) < platform.width / 2 + margin && Math.abs(z - platform.z) < platform.depth / 2 + margin) return true;
    }
    return false;
}

function makePlatformMesh(platform, colour) {
    const geometry = new THREE.BoxGeometry(platform.width, PARKOUR_THICKNESS, platform.depth);
    const colours = new Float32Array(geometry.attributes.position.count * 3);
    const shade = new THREE.Color();
    for (let face = 0; face < 6; face++) {
        shade.copy(colour).multiplyScalar(PARKOUR_FACE_SHADES[face]);
        for (let v = face * 4; v < face * 4 + 4; v++) shade.toArray(colours, v * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
}

const PARKOUR_FLOOR_Y = -0.35;
const PARKOUR_BLOB_HEIGHT = 8;
let parkourBlobTexture = null;

function blobTexture() {
    if (parkourBlobTexture) return parkourBlobTexture;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(0, 0, 0, 1)");
    gradient.addColorStop(0.55, "rgba(0, 0, 0, 0.55)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    parkourBlobTexture = new THREE.CanvasTexture(canvas);
    return parkourBlobTexture;
}

function makeBlobShadow(platform) {
    const height = platform.top - PARKOUR_FLOOR_Y;
    if (height >= PARKOUR_BLOB_HEIGHT) return null;
    const fade = 1 - height / PARKOUR_BLOB_HEIGHT;
    const spread = 1.25 + height * 0.08;
    const blob = new THREE.Mesh(
        new THREE.PlaneGeometry(platform.width * spread + 0.3, platform.depth * spread + 0.3),
        new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.5 * fade, depthWrite: false })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = PARKOUR_FLOOR_Y + 0.004 - (platform.top - PARKOUR_THICKNESS / 2);
    blob.renderOrder = 1;
    return blob;
}

const PARKOUR_BEST_KEY = "officeParkourBest";

function loadParkourBest() {
    try {
        const stored = parseInt(localStorage.getItem(PARKOUR_BEST_KEY), 10);
        return Number.isFinite(stored) && stored > 0 ? stored : 0;
    } catch (error) {
        return 0;
    }
}

function saveParkourBest(value) {
    try {
        localStorage.setItem(PARKOUR_BEST_KEY, String(value));
    } catch (error) {
        return;
    }
}

AFRAME.registerComponent("parkour-course", {
    schema: {
        player: { type: "selector", default: "#camera-rig" },
        hud: { type: "selector", default: "#parkour-hud" },
        seed: { type: "int", default: 0 },
        start: { type: "vec3", default: { x: 0, y: -0.35, z: -2 } },
        minX: { type: "number", default: -4.3 },
        maxX: { type: "number", default: 4.3 },
        minZ: { type: "number", default: -9.3 },
        maxZ: { type: "number", default: -2.2 },
        spiral: { type: "vec2", default: { x: 3.4, y: 2.8 } },
        minRise: { type: "number", default: 0.5 },
        maxRise: { type: "number", default: 1.1 },
        headroom: { type: "number", default: 3.3 },
        ahead: { type: "number", default: 25 },
        behind: { type: "number", default: 15 },
        followBelow: { type: "number", default: 100 }
    },
    init: function () {
        this.platforms = [];
        this.seed = this.data.seed || Math.floor(Math.random() * 4294967296);
        this.follower = this.el.querySelector(".parkour-follow");
        this.plug = this.el.querySelector(".parkour-plug");
        this.local = new THREE.Vector3();
        this.best = loadParkourBest();
        this.current = 0;
        this.ready = false;
        this.syncedFeet = null;
    },
    remove: function () {
        this.clearPlatforms();
    },
    movement: function () {
        return this.data.player && this.data.player.components["player-movement"];
    },
    jumpTravel: function (rise) {
        const { jumpForce, gravity, maxVelocity } = this.movement().data;
        const discriminant = jumpForce * jumpForce + 2 * gravity * rise;
        if (discriminant < 0) return 0;
        return (-jumpForce - Math.sqrt(discriminant)) / gravity * maxVelocity;
    },
    clearPlatforms: function () {
        for (const platform of this.platforms) this.hide(platform);
        this.platforms = [];
        this.syncedFeet = null;
    },
    hide: function (platform) {
        if (!platform.el) return;
        for (const key of ["mesh", "blob"]) {
            const object = platform.el.getObject3D(key);
            if (!object) continue;
            object.geometry.dispose();
            object.material.dispose();
        }
        if (platform.el.parentNode) platform.el.parentNode.removeChild(platform.el);
        platform.el = null;
    },
    show: function (platform) {
        if (platform.el) return;
        const el = document.createElement("a-entity");
        el.setAttribute("position", { x: platform.x, y: platform.top - PARKOUR_THICKNESS / 2, z: platform.z });
        el.setAttribute("collider", "");
        el.addEventListener("loaded", () => {
            el.setObject3D("mesh", makePlatformMesh(platform, new THREE.Color(platform.colour)));
            const blob = makeBlobShadow(platform);
            if (blob) el.setObject3D("blob", blob);
        }, { once: true });
        this.el.appendChild(el);
        platform.el = el;
    },
    reset: function () {
        this.clearPlatforms();
        this.random = seededRandom(this.seed);
        const { start } = this.data;
        this.tip = { x: start.x, z: start.z, top: start.y, width: 1, depth: 1, index: 0 };
        this.platforms.push(this.tip);
        this.spin = this.random() < 0.5 ? 1 : -1;
        this.theta = Math.atan2(start.x - this.centreX(), start.z - this.centreZ());
        this.setCurrent(0);
        this.generateUntil(start.y + this.data.ahead);
        this.sync(start.y);
    },
    centreX: function () {
        return (this.data.minX + this.data.maxX) / 2;
    },
    centreZ: function () {
        return (this.data.minZ + this.data.maxZ) / 2;
    },
    pickShape: function () {
        const roll = parkourRandom();
        if (roll < 0.2) {
            const size = randomBetween(0.75, 0.95);
            return { width: size, depth: size };
        }
        if (roll < 0.35) {
            const length = randomBetween(1.8, 2.4);
            return parkourRandom() < 0.5 ? { width: length, depth: 0.65 } : { width: 0.65, depth: length };
        }
        return { width: randomBetween(1, 1.7), depth: randomBetween(1, 1.7) };
    },
    fits: function (candidate) {
        const count = this.platforms.length;
        for (let back = 2; back <= Math.min(14, count); back++) {
            const other = this.platforms[count - back];
            if (candidate.top - PARKOUR_THICKNESS - other.top >= this.data.headroom) continue;
            const margin = back === 2 ? 0 : 1;
            if (footprintsOverlap(candidate, other, 0.5 * margin)) return false;
            if (other.path && pathCrosses(candidate, other.path, 0.45 + 0.3 * margin)) return false;
        }
        return true;
    },
    placeOnSpiral: function (previous, shape, top, gap) {
        const d = this.data;
        const scale = randomBetween(0.72, 1);
        let theta = this.theta;
        for (let step = 0; step < 600; step++) {
            theta += this.spin * 0.02;
            const x = Math.max(d.minX + shape.width / 2, Math.min(d.maxX - shape.width / 2, this.centreX() + Math.sin(theta) * d.spiral.x * scale));
            const z = Math.max(d.minZ + shape.depth / 2, Math.min(d.maxZ - shape.depth / 2, this.centreZ() + Math.cos(theta) * d.spiral.y * scale));
            const candidate = { x, z, top, width: shape.width, depth: shape.depth, theta };
            if (edgeGap(candidate, previous) >= gap) return candidate;
        }
        return null;
    },
    nextPlatform: function () {
        const d = this.data;
        const previous = this.tip;
        for (let attempt = 0; attempt < 80; attempt++) {
            const rise = randomBetween(d.minRise, d.maxRise);
            const reach = this.jumpTravel(rise);
            const gap = attempt < 40 ? randomBetween(0.25, Math.max(0.35, reach * 0.6 + 0.25)) : randomBetween(0.2, reach * 0.8);
            const candidate = this.placeOnSpiral(previous, this.pickShape(), previous.top + rise, gap);
            if (!candidate || edgeGap(candidate, previous) > reach * 0.85) continue;
            candidate.path = { from: { x: previous.x, z: previous.z }, to: { x: candidate.x, z: candidate.z } };
            if (!this.fits(candidate)) continue;
            this.theta = candidate.theta;
            candidate.index = previous.index + 1;
            return candidate;
        }
        this.theta += this.spin * 0.5;
        const shape = { width: 1, depth: 1 };
        const candidate = this.placeOnSpiral(previous, shape, previous.top + d.minRise, 0.3);
        candidate.path = { from: { x: previous.x, z: previous.z }, to: { x: candidate.x, z: candidate.z } };
        this.theta = candidate.theta;
        candidate.index = previous.index + 1;
        return candidate;
    },
    generateUntil: function (top) {
        const previousRandom = parkourRandom;
        parkourRandom = this.random;
        try {
            while (this.tip.top < top) {
                const platform = this.nextPlatform();
                platform.colour = PARKOUR_COLOURS[Math.floor(parkourRandom() * PARKOUR_COLOURS.length)];
                platform.el = null;
                this.platforms.push(platform);
                this.tip = platform;
            }
        } finally {
            parkourRandom = previousRandom;
        }
    },
    sync: function (feet) {
        const bucket = Math.floor(feet);
        if (bucket === this.syncedFeet) return;
        this.syncedFeet = bucket;
        const low = feet - this.data.behind;
        const high = feet + this.data.ahead;
        for (const platform of this.platforms) {
            if (platform.index === 0) continue;
            if (platform.top >= low && platform.top <= high) this.show(platform);
            else this.hide(platform);
        }
    },
    setCurrent: function (value) {
        this.current = value;
        if (value > this.best) {
            this.best = value;
            saveParkourBest(value);
        }
        const hud = this.data.hud;
        if (!hud) return;
        hud.querySelector(".current").textContent = this.current;
        hud.querySelector(".best").textContent = this.best;
    },
    standingOn: function (feet) {
        const local = this.local;
        for (const platform of this.platforms) {
            if (!platform.el) continue;
            if (Math.abs(feet - platform.top) > 0.06) continue;
            if (footprintsOverlap({ x: local.x, z: local.z, width: 0, depth: 0 }, platform, this.movement().data.radius)) return platform;
        }
        return null;
    },
    followPlayer: function (y) {
        if (!this.follower) return;
        const target = Math.max(0, 2 * Math.round((y - this.data.followBelow) / 2));
        if (this.follower.object3D.position.y !== target) this.follower.object3D.position.y = target;
        if (this.plug) this.plug.object3D.visible = target > 0;
    },
    tick: function () {
        const player = this.data.player;
        const movement = this.movement();
        if (!player || !movement) return;
        if (!this.ready) {
            this.ready = true;
            this.reset();
        }
        const local = this.local.copy(player.object3D.position);
        this.el.object3D.updateWorldMatrix(true, false);
        this.el.object3D.worldToLocal(local);
        const inHall = local.z < 0 && local.z > this.data.minZ - 1 && local.x > this.data.minX - 1 && local.x < this.data.maxX + 1;
        if (inHall !== player.is("in-parkour")) {
            if (inHall) player.addState("in-parkour");
            else player.removeState("in-parkour");
            if (this.data.hud) this.data.hud.classList.toggle("shown", inHall);
        }
        if (!inHall) return;
        const feet = local.y - movement.data.feetBelowRig;
        this.followPlayer(feet);
        if (movement.onGround) {
            const platform = this.standingOn(feet);
            this.setCurrent(platform ? platform.index : 0);
        }
        this.generateUntil(feet + this.data.ahead);
        this.sync(feet);
    }
});
