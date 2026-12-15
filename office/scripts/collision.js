const COLLIDERS = new Set();

function colliderBoxes() {
    const boxes = [];
    for (const collider of COLLIDERS) {
        const box = collider.worldBox();
        if (box) boxes.push(box);
    }
    return boxes;
}

AFRAME.registerComponent("collider", {
    schema: {
        size: { type: "vec3", default: { x: 0, y: 0, z: 0 } },
        offset: { type: "vec3", default: { x: 0, y: 0, z: 0 } }
    },
    init: function () {
        this.box = new THREE.Box3();
        this.measuredMatrix = new THREE.Matrix4();
        this.stale = true;
        this.markStale = () => { this.stale = true; };
        this.el.addEventListener("object3dset", this.markStale);
        this.el.addEventListener("model-loaded", this.markStale);
        this.el.sceneEl.addEventListener("loaded", this.markStale);
    },
    update: function () {
        this.stale = true;
    },
    play: function () {
        COLLIDERS.add(this);
    },
    pause: function () {
        COLLIDERS.delete(this);
    },
    remove: function () {
        COLLIDERS.delete(this);
        this.el.removeEventListener("object3dset", this.markStale);
        this.el.removeEventListener("model-loaded", this.markStale);
        this.el.sceneEl.removeEventListener("loaded", this.markStale);
    },
    hasExplicitSize: function () {
        const { x, y, z } = this.data.size;
        return x > 0 && y > 0 && z > 0;
    },
    worldBox: function () {
        const object = this.el.object3D;
        object.updateWorldMatrix(true, false);
        if (!this.stale && this.measuredMatrix.equals(object.matrixWorld)) return this.box;
        if (this.hasExplicitSize()) {
            const { size, offset } = this.data;
            const local = new THREE.Box3(
                new THREE.Vector3(offset.x - size.x / 2, offset.y - size.y / 2, offset.z - size.z / 2),
                new THREE.Vector3(offset.x + size.x / 2, offset.y + size.y / 2, offset.z + size.z / 2)
            );
            this.box.copy(local).applyMatrix4(object.matrixWorld);
        } else {
            const mesh = this.el.getObject3D("mesh");
            if (!mesh) return null;
            this.box.setFromObject(mesh);
        }
        if (this.box.isEmpty()) return null;
        this.measuredMatrix.copy(object.matrixWorld);
        this.stale = false;
        return this.box;
    }
});

const COLLISION_STEP_HEIGHT = 0.05;

function overlapsFootprint(box, x, z, radius) {
    const nearestX = Math.max(box.min.x, Math.min(x, box.max.x));
    const nearestZ = Math.max(box.min.z, Math.min(z, box.max.z));
    const dx = x - nearestX, dz = z - nearestZ;
    return dx * dx + dz * dz < radius * radius;
}

function pushOutOfBox(box, body) {
    const { x, z, radius } = body;
    const inside = x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;
    if (inside) {
        const exits = [
            { distance: x - box.min.x + radius, nx: -1, nz: 0 },
            { distance: box.max.x - x + radius, nx: 1, nz: 0 },
            { distance: z - box.min.z + radius, nx: 0, nz: -1 },
            { distance: box.max.z - z + radius, nx: 0, nz: 1 }
        ];
        const exit = exits.reduce((best, e) => e.distance < best.distance ? e : best);
        return { dx: exit.nx * exit.distance, dz: exit.nz * exit.distance, nx: exit.nx, nz: exit.nz };
    }
    const nearestX = Math.max(box.min.x, Math.min(x, box.max.x));
    const nearestZ = Math.max(box.min.z, Math.min(z, box.max.z));
    const dx = x - nearestX, dz = z - nearestZ;
    const distance = Math.sqrt(dx * dx + dz * dz);
    if (distance >= radius || distance === 0) return null;
    const nx = dx / distance, nz = dz / distance, depth = radius - distance;
    return { dx: nx * depth, dz: nz * depth, nx, nz };
}

function resolveCollisions(boxes, body, previousFeet, velocity) {
    let ground = -Infinity, ceiling = Infinity;
    for (const box of boxes) {
        if (!overlapsFootprint(box, body.x, body.z, body.radius)) continue;
        if (box.max.y <= previousFeet + COLLISION_STEP_HEIGHT) ground = Math.max(ground, box.max.y);
        else if (box.min.y >= previousFeet + body.height - COLLISION_STEP_HEIGHT) ceiling = Math.min(ceiling, box.min.y);
    }
    body.onGround = false;
    if (body.feet <= ground) {
        body.feet = ground;
        body.onGround = true;
    }
    if (body.feet + body.height > ceiling) {
        body.feet = ceiling - body.height;
        body.hitCeiling = true;
    }

    const bodyBottom = body.feet + COLLISION_STEP_HEIGHT;
    const bodyTop = body.feet + body.height;
    for (let pass = 0; pass < 4; pass++) {
        let maxX = 0, minX = 0, maxZ = 0, minZ = 0;
        const normals = [];
        for (const box of boxes) {
            if (box.max.y <= bodyBottom || box.min.y >= bodyTop) continue;
            const push = pushOutOfBox(box, body);
            if (!push) continue;
            maxX = Math.max(maxX, push.dx);
            minX = Math.min(minX, push.dx);
            maxZ = Math.max(maxZ, push.dz);
            minZ = Math.min(minZ, push.dz);
            normals.push(push);
        }
        if (!normals.length) break;
        const shiftX = maxX + minX, shiftZ = maxZ + minZ;
        body.x += shiftX;
        body.z += shiftZ;
        const shift = Math.sqrt(shiftX * shiftX + shiftZ * shiftZ);
        const contacts = shift > 1e-9 ? [{ nx: shiftX / shift, nz: shiftZ / shift }, ...normals] : normals;
        for (const push of contacts) {
            const into = velocity.x * push.nx + velocity.z * push.nz;
            if (into < 0) {
                velocity.x -= into * push.nx;
                velocity.z -= into * push.nz;
            }
        }
        if (normals.some((push) => velocity.x * push.nx + velocity.z * push.nz < -1e-6)) {
            velocity.x = 0;
            velocity.z = 0;
        }
    }
    return body;
}
