const ROOM_BOUNDS = { minX: -5.94, maxX: 5.94, minZ: -5.94, maxZ: -0.05 };

const STANDING_EYE_HEIGHT = 1.3;

const BOUNDS_INSET = 0.45;
const DEBUG_LOG_INTERVAL = 60;

function getBounds() {
    let minX = Number(ROOM_BOUNDS.minX) + BOUNDS_INSET;
    let maxX = Number(ROOM_BOUNDS.maxX) - BOUNDS_INSET;
    let minZ = Number(ROOM_BOUNDS.minZ) + BOUNDS_INSET;
    let maxZ = Number(ROOM_BOUNDS.maxZ) - BOUNDS_INSET;
    if (!Number.isFinite(minX)) minX = -5.92;
    if (!Number.isFinite(maxX)) maxX = 5.92;
    if (!Number.isFinite(minZ)) minZ = -5.92;
    if (!Number.isFinite(maxZ)) maxZ = -0.07;
    if (minX > maxX) { minX = maxX = (minX + maxX) / 2; }
    if (minZ > maxZ) { minZ = maxZ = (minZ + maxZ) / 2; }
    return { minX, maxX, minZ, maxZ };
}

const DESK_COLLISION = { minX: -1, maxX: 1, minZ: -3.5, maxZ: -2.5 };
const FLOOR_Y = 0;

function isInDeskFootprint(x, z) {
    return x >= DESK_COLLISION.minX && x <= DESK_COLLISION.maxX && z >= DESK_COLLISION.minZ && z <= DESK_COLLISION.maxZ;
}

function clampOutOfDesk(newX, newZ, newY, velocity) {
    if (!isInDeskFootprint(newX, newZ)) return { x: newX, z: newZ };
    if (newY > FLOOR_Y + 0.1) return { x: newX, z: newZ };
    const dLeft = newX - DESK_COLLISION.minX;
    const dRight = DESK_COLLISION.maxX - newX;
    const dFront = newZ - DESK_COLLISION.minZ;
    const dBack = DESK_COLLISION.maxZ - newZ;
    const minD = Math.min(dLeft, dRight, dFront, dBack);
    if (minD === dLeft) { newX = DESK_COLLISION.minX; if (velocity) velocity.x = 0; }
    else if (minD === dRight) { newX = DESK_COLLISION.maxX; if (velocity) velocity.x = 0; }
    else if (minD === dFront) { newZ = DESK_COLLISION.minZ; if (velocity) velocity.z = 0; }
    else { newZ = DESK_COLLISION.maxZ; if (velocity) velocity.z = 0; }
    return { x: newX, z: newZ };
}

AFRAME.registerComponent("player-movement", {
    schema: {
        acceleration: { type: "number", default: 2 },
        maxVelocity: { type: "number", default: 0.08 },
        friction: { type: "number", default: 12 },
        jumpForce: { type: "number", default: 0.25 },
        gravity: { type: "number", default: -0.02 },
        groundY: { type: "number", default: 0 },
        crouchOffset: { type: "number", default: -0.4 },
        crouchSpeedMult: { type: "number", default: 0.5 }
    },
    init: function () {
        this.velocity = new THREE.Vector3(0, 0, 0);
        this.velocityY = 0;
        this.tickCount = 0;
        this.keys = { w: false, a: false, s: false, d: false, shift: false };
        this.forward = new THREE.Vector3();
        this.right = new THREE.Vector3();
        this.moveDir = new THREE.Vector3();
        this.currentCrouchOffset = 0;
        this.onKeyDown = this.onKeyDown.bind(this);
        this.onKeyUp = this.onKeyUp.bind(this);
        window.addEventListener("keydown", this.onKeyDown);
        window.addEventListener("keyup", this.onKeyUp);
    },
    onKeyDown: function (e) {
        const k = e.code;
        if (k === "KeyW" || k === "ArrowUp") { this.keys.w = true; e.preventDefault(); }
        if (k === "KeyS" || k === "ArrowDown") { this.keys.s = true; e.preventDefault(); }
        if (k === "KeyA" || k === "ArrowLeft") { this.keys.a = true; e.preventDefault(); }
        if (k === "KeyD" || k === "ArrowRight") { this.keys.d = true; e.preventDefault(); }
        if (k === "Space") {
            e.preventDefault();
            const y = this.el.object3D.position.y;
            if (y <= this.data.groundY + 0.01) this.velocityY = this.data.jumpForce;
        }
        if (k === "ShiftLeft" || k === "ShiftRight") {
            this.keys.shift = true;
        }
    },
    onKeyUp: function (e) {
        const k = e.code;
        if (k === "KeyW" || k === "ArrowUp") this.keys.w = false;
        if (k === "KeyS" || k === "ArrowDown") this.keys.s = false;
        if (k === "KeyA" || k === "ArrowLeft") this.keys.a = false;
        if (k === "KeyD" || k === "ArrowRight") this.keys.d = false;
        if (k === "ShiftLeft" || k === "ShiftRight") this.keys.shift = false;
    },
    tick: function (time, delta) {
        const dt = Math.min((delta || 16) / 1000, 0.1);
        const d = this.data;
        const b = getBounds();
        const obj = this.el.object3D;
        if (!obj) return;
        const px = obj.position.x, py = obj.position.y, pz = obj.position.z;

        const cameraEl = this.el.sceneEl && this.el.sceneEl.camera && this.el.sceneEl.camera.el ? this.el.sceneEl.camera.el : null;
        if (cameraEl && cameraEl.object3D) {
            cameraEl.object3D.updateMatrixWorld(true);
            this.forward.set(0, 0, -1).applyQuaternion(cameraEl.object3D.quaternion);
            this.forward.y = 0;
            if (this.forward.lengthSq() > 0.0001) this.forward.normalize();
            else this.forward.set(0, 0, 1);
            this.right.set(1, 0, 0).applyQuaternion(cameraEl.object3D.quaternion);
            this.right.y = 0;
            if (this.right.lengthSq() > 0.0001) this.right.normalize();
            else this.right.set(1, 0, 0);
        } else {
            this.forward.set(0, 0, -1);
            this.right.set(1, 0, 0);
        }

        const atMinX = px <= b.minX + 0.001, atMaxX = px >= b.maxX - 0.001;
        const atMinZ = pz <= b.minZ + 0.001, atMaxZ = pz >= b.maxZ - 0.001;
        const moveX = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
        const moveZ = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);

        const speedMult = this.keys.shift ? d.crouchSpeedMult : 1;
        const accel = d.acceleration * speedMult;
        const maxVel = d.maxVelocity * speedMult;

        this.moveDir.set(0, 0, 0);
        if (moveX !== 0 || moveZ !== 0) {
            this.moveDir.addScaledVector(this.forward, moveZ).addScaledVector(this.right, moveX);
            if (this.moveDir.lengthSq() > 0.0001) this.moveDir.normalize();
            if (!(atMaxX && this.moveDir.x > 0) && !(atMinX && this.moveDir.x < 0)) {
                this.velocity.x += this.moveDir.x * accel * dt;
            }
            if (!(atMaxZ && this.moveDir.z > 0) && !(atMinZ && this.moveDir.z < 0)) {
                this.velocity.z += this.moveDir.z * accel * dt;
            }
        }
        const speed = Math.sqrt(this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z);
        if (speed > maxVel) {
            const scale = maxVel / speed;
            this.velocity.x *= scale;
            this.velocity.z *= scale;
        }
        const frictionFactor = 1 - Math.min(1, d.friction * dt);
        if (moveX === 0 && moveZ === 0) {
            this.velocity.x *= frictionFactor;
            this.velocity.z *= frictionFactor;
        }

        let newX = px + this.velocity.x;
        let newZ = pz + this.velocity.z;
        let newY = py;

        if (isInDeskFootprint(newX, newZ)) {
            newY = py;
            this.velocityY = 0;
        } else {
            newY = py + this.velocityY;
            this.velocityY += d.gravity;
            if (newY <= d.groundY) {
                newY = d.groundY;
                this.velocityY = 0;
            }
            if (newY < d.groundY) newY = d.groundY;
        }

        const beforeClampX = newX, beforeClampZ = newZ;
        newX = Math.max(b.minX, Math.min(b.maxX, newX));
        newZ = Math.max(b.minZ, Math.min(b.maxZ, newZ));
        if (Math.abs(newX - beforeClampX) > 0.0001) {
            this.velocity.x = 0;
        }
        if (Math.abs(newZ - beforeClampZ) > 0.0001) {
            this.velocity.z = 0;
        }

        const deskClamp = clampOutOfDesk(newX, newZ, newY, this.velocity);
        newX = deskClamp.x;
        newZ = deskClamp.z;

        obj.position.set(newX, newY, newZ);
        this.el.setAttribute("position", { x: newX, y: newY, z: newZ });

        const targetCrouch = this.keys.shift ? d.crouchOffset : 0;
        const crouchSpeed = 8;
        this.currentCrouchOffset += (targetCrouch - this.currentCrouchOffset) * Math.min(1, crouchSpeed * dt);
        if (cameraEl && cameraEl.object3D) {
            cameraEl.object3D.position.y = STANDING_EYE_HEIGHT + this.currentCrouchOffset;
        }

        const hourHand = document.getElementById("hour-hand");
        const minuteHand = document.getElementById("minute-hand");
        const secondHand = document.getElementById("second-hand");
        const now = new Date();
        const hours = now.getHours();
        const minutes = now.getMinutes();
        const seconds = now.getSeconds();
        hourHand.setAttribute("rotation", `0 0 ${360 - (hours * 30 + minutes / 2)}`);
        minuteHand.setAttribute("rotation", `0 0 ${360 - (minutes * 6 + seconds / 12)}`);
        secondHand.setAttribute("rotation", `0 0 ${360 - (seconds * 6)}`);

        this.tickCount = (this.tickCount || 0) + 1;
    },
    remove: function () {
        window.removeEventListener("keydown", this.onKeyDown);
        window.removeEventListener("keyup", this.onKeyUp);
    }
});
